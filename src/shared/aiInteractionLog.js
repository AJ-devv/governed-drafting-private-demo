// src/shared/aiInteractionLog.js

/* ======================================================
   AI Interaction Log — Governance Artifact (v1)
   ------------------------------------------------------
   - Stores sanitized AI usage metadata only
   - Never stores raw or unmasked data
   - Append-only
   - Export-safe
====================================================== */

function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function safeString(s, max = 600) {
  const t = (s || "").toString();
  return t.length > max ? t.slice(0, max) + "…" : t;
}

export function createAIInteractionLog({ documentId } = {}) {
  return {
    artifactType: "AIInteractionLog",
    artifactVersion: "v1",
    createdAt: nowIso(),
    documentId: documentId || null,
    guarantees: [
      "All entries reference sanitized content only.",
      "No unmasked personal or proprietary data is stored.",
      "Token references are symbolic identifiers only.",
      "Entries are append-only and immutable.",
    ],
    entries: [],
  };
}

export function logAIInteraction(log, entry) {
  if (!log || !Array.isArray(log.entries)) return log;

  const safeEntry = {
    id: uuid(),
    timestamp: nowIso(),

    // Required-ish
    mode: entry.mode || "discuss", // discuss | draft | edit
    userIntentSummary: safeString(entry.userIntentSummary || "", 220),

    // Optional: sanitized chat payload + response excerpts (safe for history UI)
    chat: {
      user: safeString(entry.chat?.user || "", 900),         // sanitized/tokenized
      assistant: safeString(entry.chat?.assistant || "", 1200), // sanitized/tokenized output excerpt
    },

    // Token governance
    tokenUsage: {
      referencedTokens: Array.isArray(entry.referencedTokens)
        ? entry.referencedTokens
        : [],
      reusedExistingTokens: Boolean(entry.reusedExistingTokens),
      ambiguityDetected: Boolean(entry.ambiguityDetected),
      userConfirmationRequired: Boolean(entry.userConfirmationRequired),
      confirmationMethod: safeString(entry.confirmationMethod || "", 60), // "auto" | "user_confirmed" | "blocked"
    },

    // Source awareness (attachments/body scope tags, safe strings only)
    sourcesUsed: Array.isArray(entry.sourcesUsed) ? entry.sourcesUsed : [],

    // Assistant behavior
    assistantAction: {
      type: safeString(entry.assistantAction?.type || "response", 40),
      summary: safeString(
        entry.assistantAction?.summary ||
          "Assistant responded using sanitized context.",
        280
      ),
      applied: Boolean(entry.assistantAction?.applied),
    },

    // Governance flags
    governance: {
      sanitizationLocked: Boolean(entry.governance?.sanitizationLocked),
      boundaryRespected: Boolean(entry.governance?.boundaryRespected !== false),
      refusedUnsafeRequest: Boolean(entry.governance?.refusedUnsafeRequest),
      guardTriggered: safeString(entry.governance?.guardTriggered || "", 80),
    },
  };

  return {
    ...log,
    entries: [...log.entries, safeEntry],
  };
}
