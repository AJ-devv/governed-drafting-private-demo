// src/shared/sanitizedContext.js

/* ======================================================
   Sanitized Context Bundle (GPT-visible, token-only)
   - No originals
   - No filenames
   - No naked data
====================================================== */

export function buildSanitizedContext({
  sanitizedText,
}) {
  return {
    version: "v1",
    corpus: sanitizedText, // already tokenized body + attachments
  };
}
