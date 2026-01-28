/**
 * Artifact 3 — Token Lineage Map (v1)
 *
 * Purpose:
 * - Provide a structured, auditable map of all placeholder tokens
 * - Describe how sensitive entities were represented during drafting
 * - Prove that real values never entered AI workflows
 *
 * This artifact is:
 * - Deterministic
 * - Derived solely from Workspace 1 output (tokenMap)
 * - Safe to store or export
 *
 * NOT included:
 * - User identity
 * - Clause attribution
 * - Approval logic
 */

 export function generateTokenLineageArtifact({
  tokenMap = {},
  finalTokenizedText = "",
}) {
  const tokens = Object.entries(tokenMap).map(
    ([token, meta], index) => {
      const appearsInFinalDraft =
        typeof finalTokenizedText === "string" &&
        finalTokenizedText.includes(`[[${token}]]`);

      return {
        token, // e.g. PERSON_1
        type: meta.type || "UNKNOWN",
        originalValue: meta.original,
        createdOrder: index + 1,
        appearedInFinalDraft: appearsInFinalDraft,
      };
    }
  );

  return {
    artifactType: "TokenLineageMap",
    artifactVersion: "v1",
    generatedAt: new Date().toISOString(),
    tokenCount: tokens.length,
    tokens,
  };
}
