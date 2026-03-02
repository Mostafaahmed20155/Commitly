import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import {
  ExtractionInput,
  ExtractionResult,
  ExtractedActionItem,
  LLMExtractionResponse,
} from './types/extraction.types';
import {
  PROMPT_VERSION,
  buildSystemPrompt,
  buildUserMessage,
  formatPromptForLogging,
  resolveRelativeDeadline,
} from './prompts/extraction.prompt';

// Minimum confidence threshold — items below this are discarded
const MIN_CONFIDENCE = 0.5;

// Maximum transcript length to send (characters) — prevents excessive token use
const MAX_TRANSCRIPT_CHARS = 120_000;

export class ExtractionError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = 'ExtractionError';
  }
}

/**
 * Core AI service for extracting action items from meeting transcripts.
 *
 * Design principles:
 * - Prompt versioning for analytics and A/B comparison
 * - Exponential backoff retry on transient errors
 * - JSON schema validation on LLM output
 * - Rate limit awareness
 * - Strict confidence filtering
 * - Relative deadline resolution
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly client: OpenAI;
  private readonly model: string;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;

  constructor(private readonly config: ConfigService) {
    this.client = new OpenAI({
      apiKey: this.config.get<string>('openai.apiKey'),
      maxRetries: 0, // We handle retries ourselves for better control
      timeout: this.config.get<number>('openai.timeoutMs') ?? 60_000,
    });
    this.model = this.config.get<string>('openai.model') ?? 'gpt-4o';
    this.maxRetries = this.config.get<number>('openai.maxRetries') ?? 3;
    this.timeoutMs = this.config.get<number>('openai.timeoutMs') ?? 60_000;
  }

  /**
   * Main entry point: extract action items from a transcript.
   *
   * Implements:
   * - Input size guard
   * - Retry with exponential backoff
   * - Output validation
   * - Confidence filtering
   * - Relative deadline resolution
   */
  async extractActionItems(input: ExtractionInput): Promise<ExtractionResult> {
    this.logger.log(`Starting extraction: ${formatPromptForLogging(input)}`);

    // Guard: truncate excessively long transcripts
    const truncatedInput = this.truncateTranscriptIfNeeded(input);
    if (truncatedInput !== input) {
      this.logger.warn(`Transcript truncated for meeting: ${input.meetingTitle}`);
    }

    const systemPrompt = buildSystemPrompt();
    const userMessage = buildUserMessage(truncatedInput);

    let lastError: ExtractionError | null = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const result = await this.callOpenAI(systemPrompt, userMessage, input.meetingDate);
        this.logger.log(
          `Extraction complete: ${result.actionItems.length} items extracted (attempt ${attempt}/${this.maxRetries})`,
        );
        return result;
      } catch (err: unknown) {
        lastError = this.classifyError(err);
        this.logger.warn(
          `Extraction attempt ${attempt}/${this.maxRetries} failed: ${lastError.message} [retryable=${lastError.retryable}]`,
        );

        if (!lastError.retryable || attempt === this.maxRetries) break;

        // Exponential backoff: 1s, 2s, 4s
        const delay = Math.pow(2, attempt - 1) * 1000;
        this.logger.debug(`Retrying in ${delay}ms...`);
        await this.sleep(delay);
      }
    }

    throw lastError ?? new ExtractionError('Extraction failed after all retries');
  }

  /**
   * Direct OpenAI API call with structured output request.
   */
  private async callOpenAI(
    systemPrompt: string,
    userMessage: string,
    meetingDate: string,
  ): Promise<ExtractionResult> {
    const startTime = Date.now();

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.1, // Low temperature for deterministic extraction
      max_tokens: 4096,
      response_format: { type: 'json_object' },
    });

    const durationMs = Date.now() - startTime;
    const choice = response.choices[0];

    if (!choice?.message?.content) {
      throw new ExtractionError('OpenAI returned empty response', null, false);
    }

    this.logger.debug(
      `OpenAI call: ${durationMs}ms | tokens: ${response.usage?.prompt_tokens}in + ${response.usage?.completion_tokens}out`,
    );

    // Parse and validate the JSON response
    const raw = this.parseAndValidateResponse(choice.message.content);

    // Transform to internal format
    const actionItems = this.transformActionItems(raw, meetingDate);

    return {
      actionItems,
      promptVersion: PROMPT_VERSION,
      modelUsed: response.model,
      extractedAt: new Date(),
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
    };
  }

  /**
   * Parse the LLM JSON response and validate its structure.
   * Throws ExtractionError on malformed output.
   */
  private parseAndValidateResponse(content: string): LLMExtractionResponse {
    let parsed: unknown;

    try {
      parsed = JSON.parse(content);
    } catch {
      throw new ExtractionError(`LLM returned invalid JSON: ${content.substring(0, 200)}`, null, true);
    }

    const obj = parsed as Record<string, unknown>;

    if (!obj.action_items || !Array.isArray(obj.action_items)) {
      throw new ExtractionError(
        `LLM response missing 'action_items' array. Got: ${JSON.stringify(obj).substring(0, 200)}`,
        null,
        true,
      );
    }

    // Validate each item has minimum required fields
    for (const item of obj.action_items as unknown[]) {
      const i = item as Record<string, unknown>;
      if (typeof i.title !== 'string' || !i.title.trim()) {
        throw new ExtractionError('Action item missing required "title" field', null, true);
      }
      if (typeof i.confidence !== 'number' || i.confidence < 0 || i.confidence > 1) {
        throw new ExtractionError('Action item has invalid "confidence" field', null, true);
      }
    }

    return parsed as LLMExtractionResponse;
  }

  /**
   * Transform raw LLM output to internal format.
   * Applies confidence filtering and deadline resolution.
   */
  private transformActionItems(
    raw: LLMExtractionResponse,
    meetingDate: string,
  ): ExtractedActionItem[] {
    return raw.action_items
      .filter((item) => {
        if (item.confidence < MIN_CONFIDENCE) {
          this.logger.debug(`Filtered low-confidence item: "${item.title}" (${item.confidence})`);
          return false;
        }
        return true;
      })
      .map((item) => ({
        title: item.title.trim(),
        description: item.description ?? null,
        assigneeName: item.assignee_name ?? null,
        assigneeEmail: item.assignee_email ?? null,
        deadline: resolveRelativeDeadline(item.deadline, meetingDate),
        confidence: Math.round(item.confidence * 100) / 100,
        transcriptReference: item.transcript_reference,
      }));
  }

  /**
   * Truncate transcript segments if total character count exceeds the limit.
   * Preserves beginning and end of meeting (where commitments often appear).
   */
  private truncateTranscriptIfNeeded(input: ExtractionInput): ExtractionInput {
    const totalChars = input.segments.reduce((sum, s) => sum + s.text.length, 0);

    if (totalChars <= MAX_TRANSCRIPT_CHARS) return input;

    // Take first 60% and last 40% of segments
    const targetSegments = Math.floor((input.segments.length * MAX_TRANSCRIPT_CHARS) / totalChars);
    const firstHalf = Math.floor(targetSegments * 0.6);
    const secondHalf = targetSegments - firstHalf;

    return {
      ...input,
      segments: [
        ...input.segments.slice(0, firstHalf),
        ...input.segments.slice(-secondHalf),
      ],
    };
  }

  /**
   * Classify an error as retryable or not.
   * Rate limit errors and network errors are retryable.
   * Invalid request errors are not.
   */
  private classifyError(err: unknown): ExtractionError {
    if (err instanceof ExtractionError) return err;

    const error = err as { status?: number; message?: string; code?: string };

    // Rate limit — retryable
    if (error.status === 429) {
      return new ExtractionError('OpenAI rate limit exceeded', err, true);
    }

    // Server errors — retryable
    if (error.status && error.status >= 500) {
      return new ExtractionError(`OpenAI server error (${error.status})`, err, true);
    }

    // Network/timeout — retryable
    if (error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT') {
      return new ExtractionError('Network error calling OpenAI', err, true);
    }

    // Auth/validation errors — not retryable
    return new ExtractionError(
      `OpenAI extraction failed: ${error.message ?? 'Unknown error'}`,
      err,
      false,
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
