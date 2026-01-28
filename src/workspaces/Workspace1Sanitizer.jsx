// src/workspaces/Workspace1Sanitizer.jsx

import React, { useState, useMemo, useRef, useEffect } from "react";


import mammoth from "mammoth";
import * as pdfjsLib from "pdfjs-dist";
import { sanitizeText } from "../shared/sanitizeText";
import { buildSanitizationLockedArtifact } from "../shared/artifacts";

import { buildSanitizedContext } from "../shared/sanitizedContext";

// ======================================================
// DEMO MODE FLAG (BUILD-TIME)
// ======================================================
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

// ======================================================
// DEMO PACKET (STATIC, FICTIONAL)
// ======================================================
import { DEMO_ATTACHMENTS } from "../demo/demoPacket";



pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";




/* ======================================================
   TEXT NORMALIZATION (INGESTION INVARIANT)
   - Deterministic
   - No AI
   - No inference
   - Repairs PDF/DOCX glyph spacing artifacts
====================================================== */


// NOTE:
// Normalization rules are purely mechanical and entity-agnostic.
// No real names, entities, or cases are encoded or recognized here.




function normalizeExtractedText(text = "") {
  return text
    // Normalize NBSP and similar spaces
    .replace(/\u00A0/g, " ")

    // Type A: Split-cap glyph repair (e.g., A C M E → ACME)
    .replace(/\b([A-Z])(?:\s+[A-Z])+\b/g, match =>
      match.replace(/\s+/g, "")
    )

    // Type B: C orporation → Corporation
    .replace(/\b([A-Z])\s+([A-Z][a-z]{2,})\b/g, "$1$2")

    // Type C: Uppercase word repair (e.g., C ORPORATION → CORPORATION)
    .replace(/\b([A-Z])\s+([A-Z]{2,})\b/g, "$1$2")

    // Normalize all remaining whitespace
    .replace(/\s+/g, " ")
    .trim();
}












/* ======================================================
   Token visual styles
====================================================== */
const TOKEN_COLORS = {
  PERSON: "#bae6fd",      // light blue
  ORG: "#bbf7d0",         // light green
  DATE: "#e0e7ff",        // light indigo (was yellow)
  LOCATION: "#F7C8F6",    // lavender pink
  COURT: "#fecaca",       // soft red
  CASE: "#ddd6fe",        // purple
  EMAIL: "#cffafe",       // cyan
  PHONE: "#e0f2fe",       // pale blue
  ID: "#e5e7eb",          // neutral gray (was yellow-ish)
  ADDRESS: "#fdd5ef",     // pink
  OTHER: "#e5e7eb",       // neutral gray
};



const PAGE_SIZE = 12;

// vW1S3 — attachment preview pagination
const ATTACHMENT_PAGE_CHARS = 2200;



/* ======================================================
   Workspace 1 — Sanitizer (Governance Boundary)
====================================================== */
export default function Workspace1Sanitizer({
  originalText,
  setOriginalText,
  sanitizedText,
  setSanitizedText,
  tokenMap,
  setTokenMap,
  attachments,
  setAttachments,
  sanitizationStatus,
  setSanitizationStatus,
  activeDocumentId,
  onSendToDrafting,
  persistSanitizationArtifact,
  navigationContext,
}) {
  const isLocked = sanitizationStatus === "locked";

  // 🔍 DEMO MODE VERIFICATION (REMOVE AFTER CONFIRMATION)
  useEffect(() => {
    console.log("DEMO_MODE =", DEMO_MODE);
    console.log("DEMO_ATTACHMENTS =", DEMO_ATTACHMENTS.length);
  }, []);
  
  const [uploadError, setUploadError] = useState("");
  




  const [isLoadingFile, setIsLoadingFile] = useState(false);

  /* ------------------------------
     Selection tracking (critical)
  ------------------------------ */
  const [activeSelection, setActiveSelection] = useState(null);
  // { source: "body" | "attachment", attachmentId?, text }

  const [selectedType, setSelectedType] = useState("PERSON");
const [tokenSearch, setTokenSearch] = useState("");

// v139.1 — Token Browser UI state (always available)
const [expandedSources, setExpandedSources] = useState({});
const [pageBySource, setPageBySource] = useState({});


  /* ======================================================
   Incoming Resolver Context (Workspace 2 → 1)
====================================================== */
const unresolvedFromDraft =
navigationContext?.from === "workspace2"
  ? navigationContext?.unresolvedReferences || []
  : [];



  /* ======================================================
   Token Linking (explicit, user-controlled)
====================================================== */
const [tokenLinks, setTokenLinks] = useState({});
// tokenId -> entityId (e.g., PERSON_1 -> ENTITY_1)

const [linkSelection, setLinkSelection] = useState([]);
// array of tokenIds selected for linking

// v143.1 — UI-only entity highlight (no data mutation)
const [highlightedEntityId, setHighlightedEntityId] = useState(null);



// vW1S1 — GLOBAL attachment search (UI-only)
const [globalAttachmentSearch, setGlobalAttachmentSearch] = useState("");

// vW1S2 — attachment search mode (UI-only)
const [attachmentSearchMode, setAttachmentSearchMode] = useState("text");
// "text" | "tokens" | "entities"


// vW1S1 — refs for scrolling to attachments
const attachmentRefs = useRef({});

// vW1S6 — guard to prevent repeated auto-scroll on re-render
const lastScrolledMatchRef = useRef({});



// vW1S3 — attachment preview pagination state
// { [attachmentId]: pageIndex }
const [attachmentPage, setAttachmentPage] = useState({});



// vW1S5 — active match index per attachment
// { [attachmentId]: matchIndex }
const [attachmentMatchIndex, setAttachmentMatchIndex] = useState({});



// vW1S3 — reset pagination, match cursor, AND scroll guard
useEffect(() => {
  setAttachmentPage({});
  setAttachmentMatchIndex({});
  lastScrolledMatchRef.current = {};
}, [globalAttachmentSearch, attachmentSearchMode]);





// vW1S4 — auto-jump attachment previews to first matching page
useEffect(() => {
  if (!globalAttachmentSearch) return;

  const nextPages = {};

  attachments.forEach((a) => {
    const fullText = getTokenizedAttachmentText(a.filename, sanitizedText);
    const pages = paginateAttachmentText(fullText);
    const matchPage = findFirstMatchPage(pages, globalAttachmentSearch);
    nextPages[a.id] = matchPage;
  });

  setAttachmentPage((prev) => ({
    ...prev,
    ...nextPages,
  }));
}, [globalAttachmentSearch, attachments, sanitizedText]);





// v146.0 — ORG span expansion (UI-only state)
const [spanEditState, setSpanEditState] = useState(null);
// null | { tokenId: string, attachmentId: string }



/* ======================================================
   v146.0 — Token-aware attachment renderer (READ ONLY)
   - No mutation
   - No auto-tokenization
   - ORG span expansion UX (attachment preview)
====================================================== */
function renderTokenizedText(
  text = "",
  tokenMapArg = {},
  searchTerm = "",
  spanEdit = null,
  attachmentId
) {
  if (!text) return text;

  const normalizedSearch = (searchTerm || "").toLowerCase();

  // split on tokens
  const parts = text.split(/(\[\[[A-Z_0-9]+\]\])/g);

  // 🔑 FIX: global counter across entire rendered page
  let runningMatchCounter = -1;

  return parts.map((part, idx) => {
    const tokenMatch = part.match(/^\[\[([A-Z_0-9]+)\]\]$/);

    // TOKEN PART
    if (tokenMatch) {
      const tokenId = tokenMatch[1];
      const token = tokenMapArg[tokenId];
      const visibleText = token?.original || part;

      if (spanEdit && spanEdit.tokenId) {
        return (
          <React.Fragment key={idx}>
            {visibleText}
          </React.Fragment>
        );
      }

      const isMatch =
        normalizedSearch &&
        visibleText.toLowerCase().includes(normalizedSearch);

      return (
        <span
          key={idx}
          title={
            tokenLinks[tokenId]
              ? `${token.type} • ${tokenId} • ${
                  entityLabels[tokenLinks[tokenId]] || "Linked entity"
                }`
              : `${token.type} • ${tokenId}`
          }
          onClick={(e) => {
            e.stopPropagation();
            if (!isLocked && token?.type === "ORG") {
              setSpanEditState({
                tokenId,
                attachmentId: spanEdit?.attachmentId || null,
              });
            }
          }}
          onMouseEnter={() => {
            if (tokenLinks[tokenId]) {
              highlightEntity(tokenLinks[tokenId]);
            }
          }}
          onMouseLeave={clearHighlight}
          style={{
            background: TOKEN_COLORS[token?.type] || "#e5e7eb",
            outline: isMatch ? "2px solid #facc15" : "none",
            padding: "2px 4px",
            borderRadius: 4,
            margin: "0 1px",
            fontWeight: 500,
            cursor: token?.type === "ORG" && !isLocked ? "pointer" : "default",
            transition: "background 0.15s ease",
            userSelect: "none",
          }}
        >
          {visibleText}
        </span>
      );
    }

    // NON-TOKEN TEXT
    if (spanEdit && spanEdit.tokenId) {
      return (
        <React.Fragment key={idx}>
          {part}
        </React.Fragment>
      );
    }

    // Search highlight
    if (normalizedSearch && part.toLowerCase().includes(normalizedSearch)) {
      const regex = new RegExp(`(${searchTerm})`, "ig");
      const split = part.split(regex);

      return split.map((chunk, i) => {
        const isMatch =
          normalizedSearch &&
          chunk.toLowerCase() === normalizedSearch;

        if (isMatch) {
          runningMatchCounter += 1;
        }

        return (
          <span
          key={`${idx}-${i}`}
          ref={(el) => {
            if (
              el &&
              isMatch &&
              runningMatchCounter ===
                (attachmentMatchIndex[attachmentId] || 0) &&
              lastScrolledMatchRef.current[attachmentId] !== runningMatchCounter
            ) {
              lastScrolledMatchRef.current[attachmentId] = runningMatchCounter;
              el.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
            }
          }}
          style={{
            background: isMatch ? "#fde68a" : "transparent",
          }}
        >
          {chunk}
        </span>
        
        );
      });
    }

    return <span key={idx}>{part}</span>;
  });
}





// v144.3 — derive tokenized attachment text from sanitizedText
function getTokenizedAttachmentText(filename, sanitizedText) {
  if (!sanitizedText || !filename) return "";

  const marker = `[ATTACHMENT: ${filename}]`;
  const idx = sanitizedText.indexOf(marker);

  if (idx === -1) return "";

  const after = sanitizedText.slice(idx + marker.length);

  const nextIdx = after.indexOf("[ATTACHMENT:");
  return nextIdx === -1
    ? after.trim()
    : after.slice(0, nextIdx).trim();
}

// vW1S3 — split attachment preview into fixed-size pages
function paginateAttachmentText(text = "") {
  const pages = [];
  let i = 0;

  while (i < text.length) {
    pages.push(text.slice(i, i + ATTACHMENT_PAGE_CHARS));
    i += ATTACHMENT_PAGE_CHARS;
  }

  return pages.length > 0 ? pages : [""];
}



// vW1S4 — find first page containing search term
function findFirstMatchPage(pages = [], query = "") {
  if (!query) return 0;

  const q = query.toLowerCase();
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].toLowerCase().includes(q)) {
      return i;
    }
  }
  return 0;
}

// vW1S5 — count matches per page
function countMatchesInPage(text = "", query = "") {
  if (!query) return 0;
  const re = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "gi"
  );
  const matches = text.match(re);
  return matches ? matches.length : 0;
}

// vW1S5 — find all match offsets in a page
function findMatchOffsets(text = "", query = "") {
  if (!query) return [];
  const re = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "gi"
  );
  const offsets = [];
  let match;
  while ((match = re.exec(text)) !== null) {
    offsets.push(match.index);
  }
  return offsets;
}

// vW1S5 — navigate to next match (cross-page safe)
function goToNextMatch(attachmentId, pages, currentPage, currentMatch, query) {
  const pageMatches = findMatchOffsets(pages[currentPage], query);

  // next match on same page
  if (currentMatch + 1 < pageMatches.length) {
    setAttachmentMatchIndex((p) => ({
      ...p,
      [attachmentId]: currentMatch + 1,
    }));
    return;
  }

  // move to next page with matches
  for (let i = currentPage + 1; i < pages.length; i++) {
    if (findMatchOffsets(pages[i], query).length > 0) {
      setAttachmentPage((p) => ({ ...p, [attachmentId]: i }));
      setAttachmentMatchIndex((p) => ({ ...p, [attachmentId]: 0 }));
      return;
    }
  }
}

// vW1S5 — navigate to previous match (cross-page safe)
function goToPrevMatch(attachmentId, pages, currentPage, currentMatch, query) {
  const pageMatches = findMatchOffsets(pages[currentPage], query);

  // previous match on same page
  if (currentMatch > 0) {
    setAttachmentMatchIndex((p) => ({
      ...p,
      [attachmentId]: currentMatch - 1,
    }));
    return;
  }

  // move to previous page with matches
  for (let i = currentPage - 1; i >= 0; i--) {
    const matches = findMatchOffsets(pages[i], query);
    if (matches.length > 0) {
      setAttachmentPage((p) => ({ ...p, [attachmentId]: i }));
      setAttachmentMatchIndex((p) => ({
        ...p,
        [attachmentId]: matches.length - 1,
      }));
      return;
    }
  }
}







// vW1S2 — derive searchable attachment text by mode (UI-only)
function getSearchableAttachmentText({
  filename,
  sanitizedText,
  mode,
  tokenMap,
  tokenLinks,
}) {
  const tokenized = getTokenizedAttachmentText(filename, sanitizedText) || "";

  // MODE 1 — plain text search (default)
  if (mode === "text") {
    return tokenized;
  }

  // MODE 2 — token search (IDs + originals)
  if (mode === "tokens") {
    return Object.entries(tokenMap || {})
      .map(([id, info]) => `${id} ${info.original}`)
      .join(" ");
  }

  // MODE 3 — entity search (linked entities only)
  if (mode === "entities") {
    return Object.entries(tokenLinks || {})
      .map(([tokenId]) => tokenMap?.[tokenId]?.original || "")
      .join(" ");
  }

  // fallback
  return tokenized;
}













// vW1S1 — count occurrences (case-insensitive)
function countOccurrences(haystack = "", needle = "") {
  const h = String(haystack || "");
  const n = String(needle || "").trim();
  if (!n) return 0;

  const re = new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const matches = h.match(re);
  return matches ? matches.length : 0;
}

// vW1S1 — scroll to a specific attachment preview
function scrollToAttachment(attachmentId) {
  const el = attachmentRefs.current?.[attachmentId];
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

// vW1S1 — global attachment search results (UI-only)
const globalAttachmentResults = useMemo(() => {
  const q = (globalAttachmentSearch || "").trim();
  if (!q) return [];

  return attachments
    .map((a) => {
      const searchableText = getSearchableAttachmentText({
        filename: a.filename,
        sanitizedText,
        mode: attachmentSearchMode,
        tokenMap,
        tokenLinks,
      });

      const count = countOccurrences(searchableText, q);

      return {
        id: a.id,
        filename: a.filename,
        count,
      };
    })
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
}, [
  globalAttachmentSearch,
  attachmentSearchMode,
  attachments,
  sanitizedText,
  tokenMap,
  tokenLinks,
]);





// ======================= INGESTION INVARIANT =======================
// All attachment text MUST be normalized immediately after extraction.
// No malformed spacing, PDF glyph artifacts, NBSPs, or broken words
// are allowed to reach sanitization or tokenization logic.
//
// This guarantees:
// - Deterministic token replacement
// - Consistent highlighting across all occurrences
// - No garbage tokens (e.g., "OVIAN")
// - No downstream compensation in W2 or GPT
// =================================================================





/* ======================================================
   FILE UPLOAD
====================================================== */

async function handleFileUpload(file) {
  if (DEMO_MODE) {
    alert("Demo mode does not allow file uploads.");
    return;
  }

  if (!file || isLocked) return;

  setUploadError("");
  setIsLoadingFile(true);

  try {
    const ext = file.name.split(".").pop().toLowerCase();
    let extractedText = "";

    if (ext === "txt") {
      const raw = await file.text();
      extractedText = normalizeExtractedText(raw);

    } else if (ext === "docx") {
      const buf = await file.arrayBuffer();
      const res = await mammoth.extractRawText({ arrayBuffer: buf });
      extractedText = normalizeExtractedText(res.value || "");

    } else if (ext === "pdf") {
      const buf = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();

        // 🔑 CRITICAL FIX:
        // Join with spaces so glyph boundaries are preserved,
        // then normalize deterministically.
        const pageText = content.items
          .map((item) => item.str)
          .join(" ");

        extractedText += normalizeExtractedText(pageText) + "\n\n";
      }

    } else {
      setUploadError("Unsupported file type.");
      return;
    }

    setAttachments((prev) => [
      ...prev,
      {
        id: `att-${Date.now()}`,
        filename: file.name,
        extractedText,
        readable: extractedText.trim().length > 50,
      },
    ]);

    invalidateSanitization();
  } catch (err) {
    console.error(err);
    setUploadError("Failed to extract file text.");
  } finally {
    setIsLoadingFile(false);
  }
}

function removeAttachment(id) {
  if (isLocked) return;
  setAttachments((prev) => prev.filter((a) => a.id !== id));
  invalidateSanitization();
}

function invalidateSanitization() {
  setSanitizedText("");
  setTokenMap({});
}



// ======================================================
// DEMO MODE — PRELOAD STATIC ATTACHMENTS (ONE-TIME)
// ======================================================
useEffect(() => {
  // 🔒 DEMO MODE IS DATA-DRIVEN, NOT ENV-TRUSTED
  if (!DEMO_MODE && DEMO_ATTACHMENTS.length === 0) return;

  setAttachments(
    DEMO_ATTACHMENTS.map((a) => ({
      id: a.id,
      filename: a.filename,
      extractedText: a.extractedText,
      readable: a.readable,
    }))
  );

  // Hard reset derived state
  setSanitizedText("");
  setTokenMap({});
}, []);




  /* ======================================================
     SANITIZATION (DETERMINISTIC REBUILD)
  ====================================================== */
  function rebuildSanitized(mapOverride = {}) {
    let text = "";
    let map = mapOverride;

    const body = sanitizeText(originalText || "", map, "body");
    text += body.sanitizedText;
    map = body.tokenMap;

    for (const a of attachments) {
      if (!a.readable) continue;
      const res = sanitizeText(
        a.extractedText,
        map,
        `attachment:${a.filename}`
      );
      text += `\n\n[ATTACHMENT: ${a.filename}]\n${res.sanitizedText}`;
      map = res.tokenMap;
    }

    setSanitizedText(text);
    setTokenMap(map);
  }

  function sanitizeAll() {
    if (isLocked) return;
    rebuildSanitized({});
  }

  // ----------------------------------
// v137 — Initial Auto-Sanitize
// ----------------------------------
function runInitialAutoSanitize() {
  if (isLocked) return;

  /*
    IMPORTANT:
    - Starts from existing tokenMap
    - Adds new tokens only
    - Never clears or renumbers tokens
    - Safe to run multiple times
  */
  rebuildSanitized(tokenMap);
}





  /* ======================================================
     MANUAL TOKENIZE / DETOKENIZE (SOURCE-AWARE)
  ====================================================== */

// INVARIANT:
// Any text used for manual tokenization MUST be normalized
// using normalizeExtractedText() so it byte-for-byte matches
// the normalized source text. Otherwise replacement will fail.


  function tokenizeSelection() {
    if (isLocked) return;

    if (!activeSelection || activeSelection.text.length < 2) {
      alert("Select text inside body or attachment to tokenize.");
      return;
    }

    let newMap = { ...tokenMap };

    if (activeSelection.source === "body") {
      const res = sanitizeText(originalText, newMap, "body", {
        manualAdd: {
          text: normalizeExtractedText(activeSelection.text),
          type: selectedType,
        },
      });
      
      newMap = res.tokenMap;
    }

    if (activeSelection.source === "attachment") {
      const normalizedSelectionText = normalizeExtractedText(activeSelection.text);
    
      // 🔑 MANUAL TOKENIZATION MUST RUN AGAINST sanitizedText
      const res = sanitizeText(
        sanitizedText,
        newMap,
        "sanitized",
        {
          manualAdd: {
            text: normalizedSelectionText,
            type: selectedType,
          },
        }
      );
    
      setSanitizedText(res.sanitizedText);
      setTokenMap(res.tokenMap);
    }
    
    
    setActiveSelection(null);
    
  }

  // v139.3 — Retokenize (change token type, keep token ID + original)
function retokenizeToken(tokenId, newType) {
  if (isLocked) return;
  if (!tokenId || !newType) return;

  const nextMap = {
    ...tokenMap,
    [tokenId]: {
      ...(tokenMap[tokenId] || {}),
      type: newType,
    },
  };

  // Rebuild so any derived UI / grouping stays consistent
  rebuildSanitized(nextMap);
}

// v145.9 — Detokenize (authoritative sanitized artifact mutation)
function detokenize(tokenId) {
  if (isLocked) return;

  const token = tokenMap[tokenId];
  if (!token) return;

  if (
    !window.confirm(
      `Detokenize ${tokenId}?\n\n` +
      `This will restore the original text:\n"${token.original}"`
    )
  ) {
    return;
  }

  const placeholder = `[[${tokenId}]]`;

  // 1️⃣ Update sanitizedText DIRECTLY (this fixes preview)
  const nextSanitizedText = sanitizedText.replaceAll(
    placeholder,
    token.original
  );

  // 2️⃣ Restore raw sources (future rebuilds remain correct)
  const restoredBody = originalText.replaceAll(
    placeholder,
    token.original
  );

  const restoredAttachments = attachments.map((a) => ({
    ...a,
    extractedText: a.extractedText.replaceAll(
      placeholder,
      token.original
    ),
  }));

  // 3️⃣ Remove token from tokenMap
  const nextTokenMap = { ...tokenMap };
  delete nextTokenMap[tokenId];

  // 4️⃣ Remove token links
  const nextTokenLinks = { ...tokenLinks };
  delete nextTokenLinks[tokenId];

  // 5️⃣ Commit all state
  setSanitizedText(nextSanitizedText);
  setOriginalText(restoredBody);
  setAttachments(restoredAttachments);
  setTokenMap(nextTokenMap);
  setTokenLinks(nextTokenLinks);

  setActiveSelection(null);
}





/* ======================================================
   Token Linking Actions (UX-safe)
====================================================== */
function toggleLinkSelection(tokenId) {
  if (isLocked) return;

  setLinkSelection((prev) =>
    prev.includes(tokenId)
      ? prev.filter((id) => id !== tokenId)
      : [...prev, tokenId]
  );
}

function commitLinking() {
  if (isLocked || linkSelection.length < 2) return;

  const entityId = `ENTITY_${Date.now()}`;

  setTokenLinks((prev) => {
    const next = { ...prev };
    linkSelection.forEach((id) => {
      next[id] = entityId;
    });
    return next;
  });

  setLinkSelection([]);
}

function unlinkToken(tokenId) {
  if (isLocked) return;

  setTokenLinks((prev) => {
    const next = { ...prev };
    delete next[tokenId];
    return next;
  });

  setLinkSelection((prev) => prev.filter((id) => id !== tokenId));
}




// v146.0 — Confirm ORG span expansion (same tokenId, deterministic rebuild)
function confirmOrgSpanExpansion() {
  if (!activeSelection || activeSelection.mode !== "expand-org") return;

  const tokenId = activeSelection.tokenId;
  const token = tokenMap[tokenId];
  if (!token || token.type !== "ORG") return;

  const correctedOriginal = normalizeExtractedText(activeSelection.text);
  const oldOriginal = token.original;

  // Guard: selection must include the current ORG span
  const correctedLower = correctedOriginal.toLowerCase();
  const oldLower = String(oldOriginal).toLowerCase();

  if (!correctedLower.includes(oldLower)) {
    alert(
      "Span expansion must include the existing organization text.\n\n" +
      `Current token:\n"${oldOriginal}"\n\n` +
      `Your selection:\n"${correctedOriginal}"`
    );
    return;
  }

  const nextTokenMap = {
    ...tokenMap,
    [tokenId]: {
      ...tokenMap[tokenId],
      original: correctedOriginal,
      canonical: correctedOriginal.toLowerCase().replace(/\s+/g, " ").trim(),
      confidence: "manual",
    },
  };

  // Deterministic rebuild updates all occurrences safely
  rebuildSanitized(nextTokenMap);

  // Exit span-edit mode
  setSpanEditState(null);
  setActiveSelection(null);
}





/* ======================================================
   v143.1 — Hover highlight helpers (UI only)
====================================================== */
function highlightEntity(entityId) {
  if (!entityId) return;
  setHighlightedEntityId(entityId);

  setTimeout(() => {
    setHighlightedEntityId((current) =>
      current === entityId ? null : current
    );
  }, 800);
}

function clearHighlight() {
  setHighlightedEntityId(null);
}




/* ======================================================
   Auto-derived entity display names (HUMAN-ONLY)
   - Deterministic
   - No AI
   - Never sent to GPT
====================================================== */
function buildEntityDisplayNames(tokenMap = {}, tokenLinks = {}) {
  const entityBuckets = {};

  Object.entries(tokenLinks).forEach(([tokenId, entityId]) => {
    const original = tokenMap[tokenId]?.original;
    if (!original) return;

    if (!entityBuckets[entityId]) {
      entityBuckets[entityId] = [];
    }
    entityBuckets[entityId].push(original);
  });

  const entityLabels = {};

  Object.entries(entityBuckets).forEach(([entityId, originals]) => {
    // Use first occurrence (stable + predictable)
    entityLabels[entityId] = originals[0];
  });

  return entityLabels;
}

  

  /* ======================================================
     TOKEN GROUPING
  ====================================================== */
  const groupedTokens = useMemo(() => {
    const out = {};
    Object.entries(tokenMap).forEach(([id, info]) => {
      const src = info.source || "body";
      if (!out[src]) out[src] = [];
      out[src].push({ id, info });
    });
    return out;
  }, [tokenMap]);

  const entityLabels = useMemo(
    () => buildEntityDisplayNames(tokenMap, tokenLinks),
    [tokenMap, tokenLinks]
  );


 /* ======================================================
   ENTITY INDEX (READ-ONLY, HUMAN ONLY)
====================================================== */
const entityIndex = useMemo(() => {
  const out = {};

  Object.entries(tokenLinks).forEach(([tokenId, entityId]) => {
    if (!out[entityId]) {
      out[entityId] = [];
    }
    out[entityId].push(tokenId);
  });

  return out;
}, [tokenLinks]);


  // v144.5 — sanitization freshness indicator (derived, UI-only)
const isSanitizationStale = useMemo(() => {
  return !sanitizedText || sanitizedText.length === 0;
}, [sanitizedText]);



/* ======================================================
   GPT-visible token projection (READ ONLY)
====================================================== */

function buildAiVisibleTokenMap(tokenMap = {}, tokenLinks = {}) {
  return Object.entries(tokenMap).map(([tokenId, info]) => {
    const safeType = info.type || "OTHER";

    return {
      token: tokenId,
      type: safeType,
      source: info.source || "body",
      entity: tokenLinks[tokenId] || null,
    };
  });
}


  /* ======================================================
     UI
  ====================================================== */
  return (
    
    <div>
 {DEMO_MODE && (
  <div
    style={{
      marginBottom: 12,
      padding: "10px 12px",
      borderRadius: 6,
      background: "#f1f5f9",
      border: "1px solid #e5e7eb",
      fontSize: 12,
      color: "#475569",
    }}
  >
    <div style={{ fontWeight: 600, marginBottom: 6 }}>
      Demo mode — fictional attachments
    </div>

    <div style={{ marginBottom: 8 }}>
      You can remove attachments and re-add them from the demo packet below.
    </div>

    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {DEMO_ATTACHMENTS.map((demo) => {
        const alreadyAdded = attachments.some(
          (a) => a.filename === demo.filename
        );

        return (
          <button
            key={demo.id}
            disabled={alreadyAdded}
            onClick={() => {
              setAttachments((prev) => [
                ...prev,
                {
                  id: demo.id,
                  filename: demo.filename,
                  extractedText: demo.extractedText,
                  readable: demo.readable,
                },
              ]);

              setSanitizedText("");
              setTokenMap({});
            }}
            style={{
              padding: "6px 10px",
              fontSize: 12,
              borderRadius: 6,
              border: "1px solid #e5e7eb",
              background: alreadyAdded ? "#e5e7eb" : "#ffffff",
              cursor: alreadyAdded ? "default" : "pointer",
              opacity: alreadyAdded ? 0.6 : 1,
            }}
          >
            {alreadyAdded ? "✓ " : "+ "}
            {demo.filename}
          </button>
        );
      })}
    </div>
  </div>
)}


  <h2>Workspace 1 — Sanitizer</h2>

{!isLocked && (
  <div
    style={{
      marginTop: 12,
      marginBottom: 16,
      padding: 12,
      borderRadius: 8,
      background: "#fef3c7",
      border: "1px solid #f59e0b",
      fontSize: 13,
    }}
  >
    <strong>⚠️ Sanitization Required Before Drafting</strong>
    <div style={{ marginTop: 6 }}>
      You must complete and <strong>lock the sanitization boundary</strong>
        before proceeding to drafting or review.
      <br />
      This prevents new entities or raw data from being introduced downstream.
    </div>
  </div>
)}

{isLocked && (
  <div
    style={{
      marginTop: 12,
      marginBottom: 16,
      padding: 12,
      borderRadius: 8,
      background: "#ecfeff",
      border: "1px solid #67e8f9",
      fontSize: 13,
    }}
  >
    <strong>🔒 Sanitization Boundary Locked</strong>
    <div style={{ marginTop: 6 }}>
      This document is now safe for drafting and review.
      <br />
      You may proceed to Workspace 2.
    </div>
  </div>
)}


{!isLocked && isSanitizationStale && (
  <div
    style={{
      marginTop: 12,
      marginBottom: 8,
      padding: 10,
      borderRadius: 8,
      background: "#fff7ed",
      border: "1px solid #fed7aa",
      fontSize: 13,
    }}
  >
    ⚠️ <strong>Sanitization out of date.</strong>{" "}
    Token or attachment changes require re-sanitization before locking.
  </div>
)}



      {/* ======================================================
   RETURN FROM DRAFT — ADD TO BOUNDARY
====================================================== */}
{unresolvedFromDraft.length > 0 && !isLocked && (
  <div
    style={{
      marginTop: 12,
      marginBottom: 16,
      padding: 12,
      borderRadius: 8,
      background: "#fff7ed",
      border: "1px solid #fed7aa",
      fontSize: 13,
    }}
  >
    <strong>⚠️ Add these references to the sanitization boundary</strong>

    <div style={{ marginTop: 6 }}>
      The draft assistant detected references that are not yet part of this
      document’s sanitization boundary.
    </div>

    <ul style={{ marginTop: 8, paddingLeft: 18 }}>
      {unresolvedFromDraft.map((u, i) => (
        <li key={i}>
          <code>{u.text}</code>
        </li>
      ))}
    </ul>

    <div style={{ marginTop: 8, fontSize: 12 }}>
      Select each reference in the document or attachments and use
      <strong> “Tokenize Selection”</strong> or link it to an existing entity.
    </div>
  </div>
)}

{/* FILE UPLOAD — COMPLETELY DISABLED IN DEMO BUILDS */}
{!isLocked && !DEMO_MODE && false && (
  <div style={{ marginBottom: 12 }}>
    <input
      type="file"
      accept=".txt,.docx,.pdf"
      disabled={true}
      onChange={() => {}}
    />
  </div>
)}



{DEMO_MODE && (
  <div
    style={{
      marginBottom: 12,
      padding: "8px 10px",
      borderRadius: 6,
      background: "#f1f5f9",
      border: "1px solid #e5e7eb",
      fontSize: 12,
      color: "#475569",
    }}
  >
    Demo mode: attachments are preloaded and cannot be changed.
  </div>
)}

      {/* ======================================================
          vW1S1 — GLOBAL ATTACHMENT SEARCH (UI-only)
         ====================================================== */}
      {attachments.length > 0 && (
        <div
          style={{
            marginTop: 12,
            marginBottom: 12,
            padding: 12,
            borderRadius: 8,
            border: "1px solid #e5e7eb",
            background: "#f8fafc",
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            Search all attachments
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
  <select
    value={attachmentSearchMode}
    onChange={(e) => setAttachmentSearchMode(e.target.value)}
    style={{
      fontSize: 12,
      padding: "6px 8px",
      borderRadius: 6,
      border: "1px solid #e5e7eb",
      background: "#ffffff",
    }}
  >
    <option value="text">Text</option>
    <option value="tokens">Tokens</option>
    <option value="entities">Entities</option>
  </select>

  <input
    placeholder={`Search ${attachmentSearchMode} across attachments…`}
    value={globalAttachmentSearch}
    onChange={(e) => setGlobalAttachmentSearch(e.target.value)}
    style={{
      flex: 1,
      padding: "8px 10px",
      fontSize: 13,
      borderRadius: 6,
      border: "1px solid #e5e7eb",
      background: "#ffffff",
    }}
  />
</div>


          {globalAttachmentSearch.trim().length > 0 && (
            <div style={{ marginTop: 10, fontSize: 12 }}>
              {globalAttachmentResults.length === 0 ? (
                <div style={{ opacity: 0.75 }}>
                  No matches found in attachments.
                </div>
              ) : (
                <div>
                  <div style={{ marginBottom: 6, opacity: 0.8 }}>
                    Results (click to jump):
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {globalAttachmentResults.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          scrollToAttachment(r.id);
                        }}
                        
                        style={{
                          textAlign: "left",
                          padding: "8px 10px",
                          borderRadius: 6,
                          border: "1px solid #e5e7eb",
                          background: "#ffffff",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>
                          {r.filename}
                        </div>
                        <div style={{ fontSize: 12, opacity: 0.75 }}>
                          {r.count} match{r.count === 1 ? "" : "es"}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ATTACHMENTS (editable previews) */}
      {attachments.map((a) => (
        <div
          key={a.id}
          ref={(el) => {
            if (el) {
              attachmentRefs.current[a.id] = el;
            }
          }}
          style={{ marginBottom: 12 }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <strong>{a.filename}</strong>

            {!isLocked && (
              <button
                onClick={() => removeAttachment(a.id)}
                style={{ fontSize: 12 }}
              >
                Remove
              </button>
            )}
          </div>


<div style={{ marginTop: 6 }}>
<input
  placeholder="Search within attachment…"
  value={globalAttachmentSearch}
  onChange={(e) => setGlobalAttachmentSearch(e.target.value)}
  style={{
    width: "100%",
    padding: "6px 8px",
    fontSize: 12,
    borderRadius: 6,
    border: "1px solid #e5e7eb",
    marginBottom: 6,
  }}
/>

</div>

          {/* v144.1 — Token-aware attachment preview */}
<div
  style={{
    width: "100%",
    minHeight: 120,
    padding: 8,
    whiteSpace: "pre-wrap",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
    background: "#ffffff",
    fontFamily: "inherit",
    fontSize: 14,
    cursor: isLocked ? "default" : "text",
  }}


  onMouseUp={() => {
  if (isLocked) return;

  const selection = window.getSelection();
  const text = selection?.toString();

  if (!text || text.length < 2) return;

  // If we are in ORG span-edit mode, capture as expand-org selection
  if (spanEditState && spanEditState.attachmentId === a.id) {
    setActiveSelection({
      source: "attachment",
      attachmentId: a.id,
      text,
      mode: "expand-org",
      tokenId: spanEditState.tokenId,
    });
    return;
  }

  // Normal manual tokenization selection
  setActiveSelection({
    source: "attachment",
    attachmentId: a.id,
    text,
  });
}}

>
{(() => {
  const fullText = getTokenizedAttachmentText(a.filename, sanitizedText);
  const pages = paginateAttachmentText(fullText);
  const pageIndex = attachmentPage[a.id] || 0;
  
  const pageMatchCounts = pages.map((p) =>
    countMatchesInPage(p, globalAttachmentSearch)
  );
  
  const totalMatches = pageMatchCounts.reduce(
    (sum, n) => sum + n,
    0
  );
  

  return (
    <>
      <div
  style={{
    marginBottom: 6,
    fontSize: 12,
    display: "flex",
    justifyContent: "space-between",
    opacity: 0.8,
  }}
>
  <span>
    Page {pageIndex + 1} of {pages.length}
  </span>

  {globalAttachmentSearch && (
    <span>
      {totalMatches} match{totalMatches === 1 ? "" : "es"}
    </span>
  )}
</div>


      <div
        style={{
          maxHeight: 520,
          overflowY: "auto",
          border: "1px solid #e5e7eb",
          borderRadius: 6,
          padding: 8,
          background: "#ffffff",
        }}
      >
  {renderTokenizedText(
  pages[pageIndex],
  tokenMap,
  globalAttachmentSearch,
  spanEditState && spanEditState.attachmentId === a.id
    ? spanEditState
    : null,
  a.id
)}


      </div>

      <div
  style={{
    marginTop: 6,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  }}
>
  {/* Match navigation + indicator */}
  {globalAttachmentSearch && totalMatches > 0 && (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        fontSize: 12,
      }}
    >
      <button
        onClick={() =>
          goToPrevMatch(
            a.id,
            pages,
            pageIndex,
            attachmentMatchIndex[a.id] || 0,
            globalAttachmentSearch
          )
        }
      >
        ◀ Prev
      </button>

      <div style={{ opacity: 0.75 }}>
        Match {(attachmentMatchIndex[a.id] || 0) + 1} of {totalMatches}
      </div>

      <button
        onClick={() =>
          goToNextMatch(
            a.id,
            pages,
            pageIndex,
            attachmentMatchIndex[a.id] || 0,
            globalAttachmentSearch
          )
        }
      >
        Next ▶
      </button>
    </div>
  )}

  {/* Page buttons */}
  {pages.length > 1 && (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
      }}
    >
      {pages.map((_, i) => {
        const count = pageMatchCounts[i];
        const isActive = i === pageIndex;

        return (
          <button
            key={i}
            onClick={() => {
              setAttachmentPage((p) => ({
                ...p,
                [a.id]: i,
              }));

              setAttachmentMatchIndex((m) => ({
                ...m,
                [a.id]: 0,
              }));
            }}
            style={{
              padding: "4px 8px",
              fontSize: 11,
              borderRadius: 4,
              border: isActive
                ? "2px solid #6366f1"
                : "1px solid #e5e7eb",
              background: count > 0 ? "#eef2ff" : "#ffffff",
              fontWeight: count > 0 ? 600 : 400,
              cursor: "pointer",
            }}
            title={
              globalAttachmentSearch
                ? count > 0
                  ? `${count} match${count === 1 ? "" : "es"}`
                  : "No matches"
                : "Go to page"
            }
          >
            {i + 1}
            {globalAttachmentSearch && count > 0 ? ` (${count})` : ""}
          </button>
        );
      })}
    </div>
  )}
</div>



    </>
  );
})()}



</div>

        </div>
      ))}

      {/* BODY */}
      <textarea
        value={originalText}
        readOnly={isLocked}
        onSelect={(e) => {
          const t = e.target.value.substring(
            e.target.selectionStart,
            e.target.selectionEnd
          );
          setActiveSelection({ source: "body", text: t });
        }}
        onChange={(e) => !isLocked && setOriginalText(e.target.value)}
        style={{ width: "100%", height: 200 }}
      />

      {/* ===============================
   ACTIVE SELECTION (Governance Gate)
================================ */}
{!isLocked && activeSelection && (
  <div
    style={{
      marginTop: 12,
      padding: 12,
      borderRadius: 8,
      border: "1px solid #c7d2fe",
      background: "#eef2ff",
      fontSize: 13,
    }}
  >
    <strong>Active Selection</strong>

    {/* v146.0 — ORG span expansion guidance */}
    {spanEditState && (
      <div
        style={{
          marginTop: 8,
          marginBottom: 8,
          padding: "6px 8px",
          borderRadius: 6,
          background: "#fffbeb",
          border: "1px solid #fde68a",
          fontSize: 12,
          color: "#7c2d12",
        }}
      >
        <strong>Adjusting organization span</strong>
        <div style={{ marginTop: 2 }}>
          Drag to include surrounding text, then click{" "}
          <strong>Confirm ORG Span</strong>.
        </div>
      </div>
    )}

    <div style={{ marginTop: 6 }}>
      <div>
        <strong>Source:</strong>{" "}
        {activeSelection.source === "body"
          ? "Document Body"
          : `Attachment — ${
              attachments.find(
                (a) => a.id === activeSelection.attachmentId
              )?.filename || "Unknown"
            }`}
      </div>

      <div style={{ marginTop: 4 }}>
        <strong>Text:</strong>{" "}
        <span
          style={{
            fontStyle: "italic",
            background: "#fff",
            padding: "2px 6px",
            borderRadius: 4,
          }}
        >
          “{activeSelection.text}”
        </span>
      </div>
    </div>


          <div
            style={{
              marginTop: 8,
              display: "flex",
              gap: 8,
              alignItems: "center",
            }}
          >
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
            >
              {Object.keys(TOKEN_COLORS).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>

            {activeSelection?.mode === "expand-org" ? (
  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
    <button onClick={confirmOrgSpanExpansion}>
      Confirm ORG Span
    </button>

    <button
      onClick={() => {
        setSpanEditState(null);
        setActiveSelection(null);
      }}
      style={{
        fontSize: 12,
        background: "#fee2e2",
        border: "1px solid #dc2626",
        borderRadius: 4,
      }}
    >
      Cancel Span Edit
    </button>
  </div>
) : (
  <button onClick={tokenizeSelection}>Tokenize Selection</button>
)}


<button
  onClick={() => {
    setSpanEditState(null);
    setActiveSelection(null);
  }}
>
  Clear Selection
</button>

          </div>
        </div>
      )}


{/* ======================================================
   ENTITY INDEX (READ-ONLY)
====================================================== */}
{Object.keys(entityIndex).length > 0 && (
  <div
    style={{
      marginTop: 20,
      padding: 12,
      borderRadius: 8,
      border: "1px solid #e5e7eb",
      background: "#f8fafc",
      fontSize: 13,
    }}
  >
    <h4 style={{ marginBottom: 8 }}>Entities in Boundary</h4>

    {Object.entries(entityIndex).map(([entityId, tokenIds]) => (
  <div
    key={entityId}
    style={{
      marginBottom: 10,
      padding: 8,
      borderRadius: 6,
      background:
        highlightedEntityId === entityId
          ? "#eef2ff"
          : "#ffffff",
      border:
        highlightedEntityId === entityId
          ? "2px solid #6366f1"
          : "1px solid #e5e7eb",
      transition: "all 0.2s ease",
    }}
  >
    <div style={{ fontWeight: 600 }}>
      {entityLabels[entityId] || entityId}
    </div>

    <div
      style={{
        marginTop: 4,
        paddingLeft: 12,
        fontFamily: "monospace",
        fontSize: 12,
        color: "#475569",
      }}
    >
      {tokenIds.map((t) => (
        <div key={t}>├─ {t}</div>
      ))}
    </div>
  </div>
))}

  </div>
)}





{/* ======================================================
   v139.1–v139.3 — TOKEN BROWSER (ALWAYS VISIBLE)
====================================================== */}
<div
  style={{
    marginTop: 16,
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 12,
    background: "#ffffff",
  }}
>
  <h4 style={{ marginBottom: 8 }}>Token Browser (Always Available)</h4>


  <div
  style={{
    marginBottom: 8,
    fontSize: 12,
    color: "#475569",
  }}
>
  Token types reflect sanitizer output exactly (EMAIL, PHONE, ID, ORG, etc.).
</div>






  <input
    placeholder="Search tokens or originals…"
    value={tokenSearch}
    onChange={(e) => {
      setTokenSearch(e.target.value);
      setPageBySource({});
    }}
    style={{
      width: "100%",
      marginBottom: 10,
      padding: 8,
      borderRadius: 6,
      border: "1px solid #e5e7eb",
    }}
  />

  {Object.keys(tokenMap || {}).length === 0 && (
    <div style={{ fontSize: 12, opacity: 0.7 }}>
      No tokens yet. Run <strong>Initial Auto-Sanitize</strong> or tokenize manually.
    </div>
  )}

  {Object.entries(groupedTokens).map(([source, tokens]) => {
    const expanded = expandedSources[source] !== false;
    const page = pageBySource[source] || 0;

    const filtered = tokens.filter(({ id, info }) => {
      const q = (tokenSearch || "").toLowerCase().trim();
      if (!q) return true;
      return (
        id.toLowerCase().includes(q) ||
        (info.original || "").toLowerCase().includes(q)
      );
    });

    const start = page * PAGE_SIZE;
    const end = start + PAGE_SIZE;
    const paged = filtered.slice(start, end);

    return (
      <div
        key={source}
        style={{
          marginTop: 12,
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          padding: 10,
          background: "#f8fafc",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            cursor: "pointer",
            fontWeight: 600,
          }}
          onClick={() =>
            setExpandedSources((p) => ({
              ...p,
              [source]: !expanded,
            }))
          }
        >
          <span>
            {expanded ? "▼" : "▶"} {source} ({filtered.length})
          </span>

          <span style={{ fontSize: 12, opacity: 0.7 }}>
            Page {filtered.length === 0 ? 0 : page + 1} /{" "}
            {Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))}
          </span>
        </div>

        {expanded && (
          <>
            <div
              style={{
                marginTop: 10,
                display: "grid",
                gridTemplateColumns: isLocked
                  ? "140px 1fr 90px"
                  : "140px 1fr 90px 140px 120px",
                gap: 8,
                fontSize: 12,
                fontWeight: 600,
                color: "#374151",
              }}
            >
              <div>Token</div>
              <div>Original (human-only)</div>
              <div>Type</div>
              {!isLocked && <div>Retokenize</div>}
              {!isLocked && <div>Actions</div>}
            </div>

            {paged.map(({ id, info }) => (
              <div
                key={id}
                style={{
                  marginTop: 6,
                  display: "grid",
                  gridTemplateColumns: isLocked
                    ? "140px 1fr 90px"
                    : "140px 1fr 90px 140px 120px",
                  gap: 8,
                  alignItems: "center",
                  background: "#ffffff",
                  border: "1px solid #e5e7eb",
                  borderRadius: 6,
                  padding: "6px 8px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
  {!isLocked && (
    <input
      type="checkbox"
      checked={linkSelection.includes(id)}
      onChange={() => toggleLinkSelection(id)}
    />
  )}

  <code>[[{id}]]</code>

  {tokenLinks[id] && (
    <span
      title="Linked — see entity in boundary"
      onMouseEnter={() => highlightEntity(tokenLinks[id])}
      onMouseLeave={clearHighlight}
      style={{
        cursor: "default",
        fontSize: 12,
        opacity: 0.7,
      }}
    >
      🔗
    </span>
  )}
</div>

<span title={info.original}>“{info.original}”</span>
<span>{info.type || "OTHER"}</span>



                {!isLocked && (
                  <select
                    value={info.type}
                    onChange={(e) => retokenizeToken(id, e.target.value)}
                    style={{
                      padding: "4px 6px",
                      borderRadius: 6,
                      border: "1px solid #e5e7eb",
                      fontSize: 12,
                    }}
                  >
                    {Object.keys(TOKEN_COLORS).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}

                {!isLocked && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      onClick={() => detokenize(id)}
                      style={{
                        fontSize: 12,
                        background: "#fee2e2",
                        border: "1px solid #dc2626",
                        borderRadius: 6,
                        padding: "4px 8px",
                        cursor: "pointer",
                      }}
                    >
                      Detokenize
                    </button>
                  </div>
                )}
              </div>
            ))}

            {filtered.length > PAGE_SIZE && (
              <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
                <button
                  onClick={() =>
                    setPageBySource((p) => ({
                      ...p,
                      [source]: Math.max(0, page - 1),
                    }))
                  }
                  disabled={page === 0}
                >
                  Prev
                </button>

                <button
                  onClick={() =>
                    setPageBySource((p) => ({
                      ...p,
                      [source]: page + 1,
                    }))
                  }
                  disabled={end >= filtered.length}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  })}
</div>

{/* ======================================================
   v142 — Entity Linking Actions
====================================================== */}
{!isLocked && linkSelection.length >= 2 && (
  <div
    style={{
      marginTop: 12,
      padding: 10,
      borderRadius: 6,
      background: "#e0e7ff",
      fontSize: 12,
    }}
  >
    <strong>{linkSelection.length}</strong> tokens selected

    <div style={{ marginTop: 6 }}>
      <button onClick={commitLinking}>
        Link Selected Tokens
      </button>

      <button
        onClick={() => setLinkSelection([])}
        style={{ marginLeft: 8 }}
      >
        Clear Selection
      </button>
    </div>
  </div>
)}


{/* ======================================================
   What the AI Will See (unchanged)
====================================================== */}
{Object.keys(tokenMap).length > 0 && (
  <div
    style={{
      marginTop: 16,
      border: "1px solid #cbd5e1",
      borderRadius: 8,
      padding: 12,
      background: "#f8fafc",
    }}
  >
    <h4>What the AI Will See</h4>

    <div
      style={{
        fontSize: 12,
        marginBottom: 8,
        color: "#475569",
      }}
    >
      The AI receives only token identifiers and metadata.
      <br />
      No names, documents, or raw text are visible.
    </div>

    <pre
      style={{
        fontSize: 11,
        background: "#ffffff",
        padding: 8,
        borderRadius: 6,
        maxHeight: 240,
        overflow: "auto",
      }}
    >
      {JSON.stringify(buildAiVisibleTokenMap(tokenMap, tokenLinks), null, 2)}
    </pre>
  </div>
)}




<div style={{ marginTop: 12 }}>
  {!isLocked && (
    <>
      {/* v136 — UX clarification */}
      <div
        style={{
          marginTop: 12,
          marginBottom: 8,
          padding: 10,
          borderRadius: 8,
          background: "#f8fafc",
          border: "1px solid #e5e7eb",
          fontSize: 13,
          color: "#374151",
        }}
      >
        <strong>Initial Auto-Sanitize</strong>
        <div style={{ marginTop: 6 }}>
          This step automatically detects and tokenizes common entities
          (e.g., names, organizations, dates).
          <br />
          You can then review, add, remove, or relink tokens before locking
          the sanitization boundary.
        </div>
      </div>

      <button onClick={runInitialAutoSanitize}>
  Initial Auto-Sanitize
</button>


      <button onClick={lockSanitization}>
        Lock Sanitization
      </button>
    </>
  )}

  {isLocked && (
    <>
      <div
        style={{
          marginBottom: 8,
          padding: 10,
          borderRadius: 8,
          background: "#ecfeff",
          border: "1px solid #67e8f9",
          fontSize: 13,
        }}
      >
        🔒 Sanitization is locked. Tokens and entities are now enforced.
      </div>

      <button
        onClick={unlockSanitization}
        style={{
          background: "#fee2e2",
          border: "1px solid #dc2626",
          borderRadius: 4,
          marginRight: 8,
        }}
      >
        Unlock Sanitization
      </button>

      <button
        onClick={() =>
          onSendToDrafting?.(
            sanitizedText,
            buildSanitizedContext({ sanitizedText })
          )
        }
      >
        Send to Drafting
      </button>
    </>
  )}
</div>
</div>
);

function lockSanitization() {
  const artifact = buildSanitizationLockedArtifact({
    docId: activeDocumentId,
    tokenMap,
    tokenLinks,
    entityLabels,
    sanitizedText,
    attachments: attachments.map((a) => ({
      filename: a.filename,
      readable: a.readable,
    })),
  });

  persistSanitizationArtifact?.(artifact);
  setSanitizationStatus("locked");
}

function unlockSanitization() {
  if (DEMO_MODE) {
    alert("Demo mode is read-only.");
    return;
  }

  if (
    !window.confirm(
      "Unlocking sanitization will reopen the governance boundary.\n\n" +
      "Existing tokens and entities will be preserved, but you must re-sanitize\n" +
      "before drafting or AI use.\n\n" +
      "Do you want to continue?"
    )
  ) {
    return;
  }

  setSanitizationStatus("draft");
  setSanitizedText("");
  setActiveSelection(null);
}

}