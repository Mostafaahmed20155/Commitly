import { ExtractionInput } from '../types/extraction.types';
import { format, parseISO, addDays, nextFriday, nextMonday, isValid } from 'date-fns';

/**
 * Prompt versioning: increment PROMPT_VERSION when changing extraction logic.
 * This allows analytics to track which prompt version produced each action item,
 * enabling A/B comparison of prompt quality.
 */
export const PROMPT_VERSION = 'v2.1.0';

/**
 * Resolve relative deadline expressions to absolute ISO dates.
 * The LLM is instructed to use these keywords so they can be resolved here,
 * giving us deterministic date math instead of trusting LLM date arithmetic.
 */
export function resolveRelativeDeadline(
  expression: string | null | undefined,
  meetingDate: string,
): string | null {
  if (!expression) return null;

  const base = parseISO(meetingDate);
  if (!isValid(base)) return null;

  const lower = expression.toLowerCase().trim();

  // Already an ISO date? Return as-is.
  if (/^\d{4}-\d{2}-\d{2}/.test(lower)) {
    return expression.substring(0, 10);
  }

  if (lower === 'eod' || lower === 'end of day' || lower === 'today') {
    return format(base, 'yyyy-MM-dd');
  }
  if (lower === 'tomorrow') {
    return format(addDays(base, 1), 'yyyy-MM-dd');
  }
  if (lower === 'end of week' || lower === 'eow' || lower === 'this friday' || lower === 'next friday') {
    return format(nextFriday(base), 'yyyy-MM-dd');
  }
  if (lower === 'next week' || lower === 'next monday') {
    return format(nextMonday(base), 'yyyy-MM-dd');
  }
  if (lower.includes('days')) {
    const match = lower.match(/(\d+)\s*days?/);
    if (match) return format(addDays(base, parseInt(match[1], 10)), 'yyyy-MM-dd');
  }
  if (lower.includes('week')) {
    const match = lower.match(/(\d+)\s*weeks?/);
    if (match) return format(addDays(base, parseInt(match[1], 10) * 7), 'yyyy-MM-dd');
  }

  return null;
}

/**
 * Build the system prompt for action item extraction.
 */
export function buildSystemPrompt(): string {
  return `You are an AI assistant specialized in extracting explicit action items and commitments from meeting transcripts.

Your task is to identify ONLY explicit commitments — statements where someone has clearly agreed to do something.

STRICT RULES:
1. Extract ONLY items with clear ownership ("I will...", "John will...", "We need to...").
2. Do NOT hallucinate tasks — every item must be directly supported by a transcript quote.
3. For deadlines, use ONLY these exact keywords if the exact date is unclear:
   - "today", "tomorrow", "end of week", "next week", "next friday", "next monday", or "N days", "N weeks"
   - If a specific date is mentioned (e.g., "by March 15"), use ISO format: "2024-03-15"
   - If no deadline is mentioned, use null.
4. Assign confidence scores:
   - 0.9–1.0: Crystal clear commitment with named owner and deadline
   - 0.7–0.89: Clear commitment, owner or deadline is implicit but inferable
   - 0.5–0.69: Possible commitment, owner or deadline is uncertain
   - Below 0.5: Do NOT include — too ambiguous
5. transcript_reference MUST be a direct quote of 1–3 sentences from the transcript.
6. assignee_name MUST come from the attendee list provided — don't invent names.
7. Distinguish between:
   - "We should look at pricing" → NOT an action item (vague)
   - "Sarah will update the pricing deck by Friday" → IS an action item

Return ONLY valid JSON matching the schema. No markdown, no prose.`;
}

/**
 * Build the user message with transcript content.
 * The transcript is formatted to preserve speaker attribution.
 */
export function buildUserMessage(input: ExtractionInput): string {
  const attendeeList = input.attendees
    .map((a) => `  - ${a.name}${a.email ? ` (${a.email})` : ''}`)
    .join('\n');

  const transcript = input.segments
    .map((s) => `[${s.speaker}]: ${s.text}`)
    .join('\n');

  const jsonSchema = JSON.stringify(
    {
      action_items: [
        {
          title: 'Short imperative sentence describing the task',
          description: 'Optional additional context',
          assignee_name: 'Full name from attendee list, or null',
          assignee_email: 'Email if available, or null',
          deadline: 'ISO date, relative keyword, or null',
          confidence: 0.95,
          transcript_reference: 'Direct quote from transcript',
        },
      ],
    },
    null,
    2,
  );

  return `MEETING: ${input.meetingTitle}
DATE: ${input.meetingDate}

ATTENDEES:
${attendeeList}

TRANSCRIPT:
${transcript}

Extract all action items from the transcript above.
Return ONLY JSON matching this schema:
${jsonSchema}`;
}

/**
 * Format the complete prompt for logging/debugging.
 */
export function formatPromptForLogging(input: ExtractionInput): string {
  return `[PROMPT_VERSION=${PROMPT_VERSION}] Meeting: "${input.meetingTitle}" | Segments: ${input.segments.length} | Attendees: ${input.attendees.length}`;
}
