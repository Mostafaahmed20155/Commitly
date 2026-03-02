/**
 * Structured output from the AI extraction pipeline.
 * Each field has a rationale based on transcript evidence.
 */
export interface ExtractedActionItem {
  title: string;
  description: string | null;
  assigneeName: string | null;
  assigneeEmail: string | null;
  deadline: string | null; // ISO 8601 date string
  confidence: number;      // 0.0 — 1.0
  transcriptReference: string; // Direct quote supporting the extraction
}

export interface ExtractionResult {
  actionItems: ExtractedActionItem[];
  promptVersion: string;
  modelUsed: string;
  extractedAt: Date;
  inputTokens: number;
  outputTokens: number;
}

export interface TranscriptSegment {
  speaker: string;
  startMs: number;
  endMs: number;
  text: string;
}

export interface ExtractionInput {
  meetingTitle: string;
  meetingDate: string; // ISO 8601
  attendees: Array<{ name: string; email?: string }>;
  segments: TranscriptSegment[];
}

/**
 * Raw JSON structure returned by the LLM.
 * Validated before use.
 */
export interface LLMExtractionResponse {
  action_items: Array<{
    title: string;
    description?: string | null;
    assignee_name?: string | null;
    assignee_email?: string | null;
    deadline?: string | null;
    confidence: number;
    transcript_reference: string;
  }>;
}
