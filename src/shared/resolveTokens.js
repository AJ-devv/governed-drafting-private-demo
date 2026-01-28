// src/shared/resolveTokens.js
//
// Deterministic token resolver (READ-ONLY)
// - Does NOT create tokens
// - Does NOT mutate tokenMap
// - Used only to preview how user input maps to existing tokens

export function resolveTokens(instruction, tokenMap) {
  const text = instruction || "";
  const lower = text.toLowerCase();

  const resolved = [];
  const unresolved = [];

  // Track which originals matched
  const matched = new Set();

  Object.entries(tokenMap || {}).forEach(([tokenId, info]) => {
    if (!info?.original) return;

    const original = info.original.toLowerCase();

    if (lower.includes(original)) {
      matched.add(original);

      resolved.push({
        text: info.original,
        entities: {
          [info.type]: [tokenId],
        },
      });
    }
  });

  // VERY conservative unresolved detection
  // (only flag if something looks like a name
  // AND nothing matched)
  if (resolved.length === 0) {
    if (/\b[A-Z][a-z]+ [A-Z][a-z]+\b/.test(text)) {
      unresolved.push({
        text,
        type: "PERSON",
      });
    }
  }

  return {
    resolved,
    unresolved,
  };
}
