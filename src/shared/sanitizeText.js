// src/shared/sanitizeText.js
//
// Governance-grade deterministic sanitizer (v147.0)
// - Attachment-aware
// - Manual tokenize / detokenize support
// - ALL CAPS legal documents
// - Deterministic precedence & span guards
// - Canonical reuse across sources
// - PERSON auto-tokenization OFF by default (manual-first)

export function sanitizeText(
  rawText = "",
  existingTokenMap = {},
  source = "body",
  options = {}
) {
  const {
    manualAdd,
    manualRemove,
    enableAutoPerson = false, // default OFF
  } = options;

  let sanitized = rawText;

  /* ======================================================
     Clone token map (NEVER mutate input)
  ====================================================== */
  const tokenMap = { ...existingTokenMap };

  /* ======================================================
     Reverse index (CANONICAL): source::canonical → tokenId
  ====================================================== */
  const valueToToken = {};
  Object.entries(tokenMap).forEach(([tokenId, info]) => {
    if (!info?.original) return;
    const src = info.source || "body";
    const canonical = String(info.original)
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    valueToToken[`${src}::${canonical}`] = tokenId;
  });

  /* ======================================================
     Token counters (resume safely)
  ====================================================== */
  const counters = {
    PERSON: 1,
    ORG: 1,
    COURT: 1,
    CASE: 1,
    ADDRESS: 1,
    LOCATION: 1,
    DATE: 1,
    EMAIL: 1,
    PHONE: 1,
    ID: 1,
    OTHER: 1,
  };

  Object.keys(tokenMap).forEach((tokenId) => {
    const [type, num] = tokenId.split("_");
    const n = parseInt(num, 10);
    if (!isNaN(n) && counters[type] != null) {
      counters[type] = Math.max(counters[type], n + 1);
    }
  });

  const now = new Date().toISOString();

  /* ======================================================
     Span registry (precedence enforcement)
  ====================================================== */
  const claimedSpans = [];

  function overlaps(start, end) {
    return claimedSpans.some((s) => start < s.end && end > s.start);
  }

  /* ======================================================
     Token creator / reuser (canonical)
  ====================================================== */
  function makeOrReuseToken(type, value) {
    const original = String(value);
    const canonical = original.toLowerCase().replace(/\s+/g, " ").trim();
    const key = `${source}::${canonical}`;

    if (valueToToken[key]) {
      return `[[${valueToToken[key]}]]`;
    }

    const tokenId = `${type}_${counters[type]++}`;

    tokenMap[tokenId] = {
      original,
      canonical,
      type,
      source,
      confidence: manualAdd ? "manual" : "regex",
      createdAt: now,
      locked: false,
    };

    valueToToken[key] = tokenId;
    return `[[${tokenId}]]`;
  }

  /* ======================================================
     MANUAL DETOKENIZE
  ====================================================== */
  if (manualRemove && tokenMap[manualRemove]) {
    const removed = tokenMap[manualRemove];
    delete tokenMap[manualRemove];

    const tokenPattern = new RegExp(`\\[\\[${manualRemove}\\]\\]`, "g");
    sanitized = sanitized.replace(tokenPattern, removed.original);
    return { sanitizedText: sanitized, tokenMap };
  }

  /* ======================================================
     MANUAL TOKENIZE
  ====================================================== */
  if (manualAdd && manualAdd.text && manualAdd.type) {
    const token = makeOrReuseToken(manualAdd.type, manualAdd.text);
    sanitized = sanitized.split(manualAdd.text).join(token);
    return { sanitizedText: sanitized, tokenMap };
  }

  /* ======================================================
     REGEXES (CONSERVATIVE)
  ====================================================== */

  // EMAIL
  const emailRegex =
    /\b[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}\b/gi;

  // PHONE (US-centric)
  const phoneRegex =
    /\b(?:\+?1[\s.\-]?)?(?:\(\d{3}\)|\d{3})[\s.\-]?\d{3}[\s.\-]?\d{4}\b/g;

  // ID
  const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g;
  const einRegex = /\b\d{2}-\d{7}\b/g;
  const longDigitIdRegex = /\b\d{8,12}\b/g;

  // CASE NUMBER (strict — avoids "No. 2", "ECF No. 7")
  const caseNumberRegex =
    /\bCase\s+(?:No\.?|Number)\s*[A-Z0-9:\-]+/gi;

  // CASE CAPTION — In re …
  const inReCaseRegex =
    /\b(?:IN\s+RE|In\s+re)\s+[A-Z][A-Za-z0-9&.,'’\-\s]+?(?=(?:,|\(|\n|$))/g;

  // CASE CAPTION — X v. Y
  const versusCaseRegex =
    /\b[A-Z][A-Za-z0-9&.,'’\-\s]+?\s+v\.?\s+[A-Z][A-Za-z0-9&.,'’\-\s]+?(?=(?:,|\(|\n|$))/g;

  // COURT
  const courtRegex =
    /\b(?:UNITED\s+STATES\s+)?(?:SUPERIOR|DISTRICT|BANKRUPTCY|SUPREME)\s+COURT(?:\s+OF\s+[A-Z\s]+)?\b/gi;

  // ORG (suffix required)
  const orgRegex =
    /\b(?:[A-Z][A-Za-z&]*(?:\s*&\s*[A-Z][A-Za-z&]*)*)(?:\s+(?:LLP|LLC|INC|CORP|CORPORATION|LTD))\b/gi;

  // ADDRESS (street OR PO Box; conservative)
  const addressRegex =
    /\b(?:\d{1,6}\s+(?:[A-Z][a-zA-Z]*\s+){0,4}(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Court|Ct|Way|Parkway|Pkwy)|P\.?\s*O\.?\s*Box\s+\d{1,6})(?:,\s*(?:Suite|Ste|Unit|#)\s*\w+)?(?:,\s*[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*,\s*(?:CA|NY|TX|FL)\s*\d{5})?\b/g;

  // LOCATION (city/state/ZIP or ZIP alone)
  const locationRegex =
    /\b(?:CALIFORNIA|NEW\s+YORK|TEXAS|FLORIDA|LOS\s+ANGELES|SAN\s+FRANCISCO|\b\d{5}\b)\b/gi;

  // PERSON (optional)
  const personTitleCase = /\b[A-Z][a-z]+ [A-Z][a-z]+\b/g;
  const personAllCaps = /\b[A-Z]{2,}(?:\s+[A-Z]{2,})+\b/g;

  /* ======================================================
     PASS HELPER (overlap-guarded)
  ====================================================== */
  function replaceWithGuard(regex, type, filterFn = null) {
    sanitized = sanitized.replace(regex, (match, offset) => {
      const start = offset;
      const end = offset + match.length;
      if (overlaps(start, end)) return match;

      const value = String(match).trim();
      if (!value) return match;
      if (filterFn && !filterFn(value)) return match;

      claimedSpans.push({ start, end });
      return makeOrReuseToken(type, value);
    });
  }

  /* ======================================================
     ORDERED PASSES (STRICT PRECEDENCE)
  ====================================================== */

  // PASS 0 — EMAIL / PHONE / ID
  replaceWithGuard(emailRegex, "EMAIL");
  replaceWithGuard(phoneRegex, "PHONE");
  replaceWithGuard(ssnRegex, "ID");
  replaceWithGuard(einRegex, "ID");
  replaceWithGuard(longDigitIdRegex, "ID");

  // PASS 1 — CASE
  replaceWithGuard(caseNumberRegex, "CASE");
  replaceWithGuard(inReCaseRegex, "CASE");
  replaceWithGuard(versusCaseRegex, "CASE");

  // PASS 2 — COURT
  replaceWithGuard(courtRegex, "COURT");

  // PASS 3 — ORG
  replaceWithGuard(
    orgRegex,
    "ORG",
    (m) =>
      !/@/.test(m) &&
      !/\b(?:ATTORNEYS?|MOTION|NOTICE|DECLARATION|EXHIBIT|PAGE|DOCUMENT)\b/i.test(
        m
      )
  );

  // PASS 4 — ADDRESS
  replaceWithGuard(
    addressRegex,
    "ADDRESS",
    (m) =>
      m.length <= 120 &&
      !/\b(?:NOTICE|MOTION|DECLARATION|EXHIBIT|ORDER|COURT)\b/i.test(m)
  );

  // PASS 5 — DATE
  const dateRegex =
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,\s*|\s+)\d{4}\b|\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g;
  replaceWithGuard(dateRegex, "DATE");

  // PASS 6 — LOCATION
  replaceWithGuard(
    locationRegex,
    "LOCATION",
    (m) => !/\bCOURT|DIVISION|DISTRICT\b/i.test(m)
  );

  // PASS 7 — PERSON (optional)
  if (enableAutoPerson === true) {
    replaceWithGuard(
      personTitleCase,
      "PERSON",
      (m) =>
        !/\b(?:Court|Division|District|Street|St|Blvd|Avenue|Ave|Road|Rd|Drive|Dr)\b/i.test(
          m
        )
    );

    replaceWithGuard(
      personAllCaps,
      "PERSON",
      (m) =>
        !/\b(?:NOTICE|MOTION|ORDER|DECLARATION|EXHIBIT|PERSONAL\s+DELIVERY)\b/i.test(
          m
        )
    );
  }

  return { sanitizedText: sanitized, tokenMap };
}
