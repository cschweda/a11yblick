import type { auth } from "@a11yblick/db";

/** The same words as in the CSV (`NOTE_OUTCOME_WORDS` in packages/db/src/notes.ts; a test compares them). */
export const NOTE_OUTCOMES: Record<auth.NoteOutcome, string> = {
  told: "They were told about it",
  "will-fix": "They say they will fix it",
  "cannot-fix": "They say they cannot fix it",
  "will-not-fix": "They say they will not fix it",
  other: "Something else",
};
