// src/shared/artifacts.js

/* ======================================================
   Tier 1 Artifacts (Session Governance) — Derived Only
   - No identity
   - No unmasked persistence
   - Safe to export later
====================================================== */

function nowIso() {
  return new Date().toISOString();
}

function countTokens(tokenMap) {
  return tokenMap ? Object.keys(tokenMap).length : 0;
}

function tokenKeys(tokenMap) {
  return tokenMap ? Object.keys(tokenMap) : [];
}

function findUsedTokensInText(tokenMap, tokenizedDraftText) {
  const keys = tokenKeys(tokenMap);
  const used = [];
  const missing = [];

  for (const k of keys) {
    const needle = `[[${k}]]`;
    if ((tokenizedDraftText || "").includes(needle)) used.push(k);
    else missing.push(k);
  }

  return { used, missing };
}

/* ======================================================
   Artifact 0 — SanitizationLocked (v1)
   Explicit boundary marker for AI eligibility
====================================================== */
export function buildSanitizationLockedArtifact({
  docId,
  tokenMap,
  sanitizedText,
  attachments = [],
}) {
  return {
    artifactType: "SanitizationLocked",
    version: "v1",
    lockedAt: nowIso(),
    scope: {
      docId: docId || null,
    },
    stats: {
      tokenCount: countTokens(tokenMap),
      attachmentCount: attachments.length,
      sanitizedCharCount: (sanitizedText || "").length,
    },
    guarantees: [
      "Sanitization boundary explicitly locked by user action.",
      "All tokens were generated prior to any AI interaction.",
      "Attachments were sanitized within the same boundary.",
      "No unmasked values are persisted or exposed.",
      "Any changes require fork & re-sanitize.",
    ],
  };
}

/* ======================================================
   Artifact 1 — Draft Process Summary (v1)
====================================================== */
export function buildDraftProcessSummary({
  teamId,
  docId,
  activeWorkspace,
  baselineSanitizedText,
  tokenizedDraftText,
  tokenMap,
}) {
  const baselineChars = (baselineSanitizedText || "").length;
  const draftChars = (tokenizedDraftText || "").length;

  const { used, missing } = findUsedTokensInText(
    tokenMap,
    tokenizedDraftText
  );

  return {
    artifactType: "DraftProcessSummary",
    version: "v1",
    generatedAt: nowIso(),
    scope: {
      teamId: teamId || null,
      docId: docId || null,
      activeWorkspace: activeWorkspace || null,
    },
    stats: {
      baselineChars,
      draftChars,
      tokenCount: countTokens(tokenMap),
      tokensUsedCount: used.length,
      tokensUnusedCount: missing.length,
    },
    notes: [
      "Draft is tokenized only.",
      "Unmasked output is preview-only and never persisted.",
      "AI suggestions are not silently applied.",
    ],
    tokens: {
      used,
      unused: missing,
    },
  };
}

/* ======================================================
   Artifact 2 — AI Interaction Log (placeholder)
====================================================== */
export function buildAiInteractionLog({ aiLog }) {
  return {
    artifactType: "AIInteractionLog",
    version: "v1",
    generatedAt: nowIso(),
    entries: Array.isArray(aiLog?.entries) ? aiLog.entries : [],
  };
}

/* ======================================================
   Artifact 3 — Token Lineage Map (v1)
====================================================== */
export function buildTokenLineageMap({
  tokenMap,
  tokenizedDraftText,
}) {
  const keys = tokenKeys(tokenMap);
  const { used, missing } = findUsedTokensInText(
    tokenMap,
    tokenizedDraftText
  );

  return {
    artifactType: "TokenLineageMap",
    version: "v1",
    generatedAt: nowIso(),
    tokenCount: keys.length,
    tokens: keys.map((k) => ({
      token: k,
      appearsInDraft: used.includes(k),
      valueStored: true, // never expose original
    })),
    summary: {
      used,
      unused: missing,
    },
  };
}
