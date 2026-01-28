// src/workspaces/Workspace2Drafting.jsx

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

import { Node, Extension } from "@tiptap/core";

import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";




import { runGPT } from "../gpt/gptClient";

import {
  SYSTEM_PROMPT_DISCUSS,
  SYSTEM_PROMPT_DRAFT,
  SYSTEM_PROMPT_EDIT,
} from "../gpt/systemPrompts";







import {
  createAIInteractionLog,
  logAIInteraction,
} from "../shared/aiInteractionLog";





import { resolveTokens } from "../shared/resolveTokens";


import { resolveIntent } from "../auth/resolveIntentClient";



/* ======================================================
   Locked header (SAFE TEMPLATE)
====================================================== */
const LockedHeader = Node.create({
  name: "lockedHeader",
  group: "block",
  content: "block+",
  isolating: true,
  renderHTML() {
    return [
      "section",
      {
        contenteditable: "false",
        style: "background:#f6f6f6;padding:12px;border-bottom:1px solid #ddd;",
      },
      0,
    ];
  },
});

const DEFAULT_DRAFT_TEXT = "\n[SECTION: draft]\n\nYou can type freely here.\n";



function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getAdaptiveSystemPrompt(intentMode) {
  if (intentMode === "draft") return SYSTEM_PROMPT_DRAFT;
  if (intentMode === "edit") return SYSTEM_PROMPT_EDIT;
  return SYSTEM_PROMPT_DISCUSS;
}





/**
 * Replace any exact tokenMap.original occurrences with [[TOKEN]]
 * Returns:
 *  - tokenizedText
 *  - usedTokens
 *  - unmatchedSensitiveTypes (if sensitive patterns exist but no token match)
 * 
 */


// Minimal local detector — tokenizer-only
// NOT a governance gate
function detectSensitiveTypesForTokenizer(text = "") {
  const hits = new Set();
  const t = text || "";

  if (/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(t)) hits.add("EMAIL");
  if (/\b(\+?\d{1,2}\s*)?(\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/.test(t))
    hits.add("PHONE");
  if (/\b[A-Z][a-z]+ [A-Z][a-z]+\b/.test(t)) hits.add("PERSON");
  if (/\b[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*\s+(?:LLC|INC|CORP|LTD|LLP)\b/.test(t))
    hits.add("ORG");

  return Array.from(hits);
}




function tokenizeInstructionFromExistingTokens({ instruction, tokenMap }) {
  let tokenized = (instruction || "")
  .replace(/\s+/g, " ")
  .trim();

  const usedTokens = [];

  // Replace longer originals first to avoid partial replacements.
  const entries = Object.entries(tokenMap || {})
    .map(([token, info]) => ({
      token,
      original: (info?.original || "").toString(),
      type: info?.type || "OTHER",
    }))
    .filter((x) => x.original.trim().length > 0)
    .sort((a, b) => b.original.length - a.original.length);

  for (const e of entries) {
    const re = new RegExp(escapeRegExp(e.original), "g");
    if (re.test(tokenized)) {
      tokenized = tokenized.replace(re, `[[${e.token}]]`);
      usedTokens.push(e.token);
    }
  }

  const detected = new Set(detectSensitiveTypesForTokenizer(instruction));


// 🔑 If we successfully replaced a token, treat its type as detected
for (const tok of usedTokens) {
  const type = tokenMap?.[tok]?.type;
  if (type) detected.add(type);
}

const unmatchedSensitiveTypes = [];


  // If we detected sensitive patterns but replaced nothing for that category,
  // we require sanitizer / fork (new entity outside boundary).
  // NOTE: We do not store or repeat sensitive content; only type.
  for (const dt of detected) {
    if (dt === "EMAIL" || dt === "PHONE") {
      // We don't tokenize these currently; always require sanitizer.
      unmatchedSensitiveTypes.push(dt);
      continue;
    }

    // If tokenMap contains this type but we didn't use any token of that type,
    // treat as "unmatched sensitive"
    const hasTypeInMap = entries.some((x) => x.type === dt);
    const usedType = usedTokens.some((tok) => (tokenMap[tok]?.type || "OTHER") === dt);

    if (hasTypeInMap && !usedType) unmatchedSensitiveTypes.push(dt);
    if (!hasTypeInMap) unmatchedSensitiveTypes.push(dt);
  }

  return {
    tokenizedText: tokenized,
    usedTokens: Array.from(new Set(usedTokens)),
    detectedTypes: detected,
    unmatchedSensitiveTypes: Array.from(new Set(unmatchedSensitiveTypes)),
  };
}




/* ======================================================
   Draft Token Hover (READ-ONLY, UI ONLY)
   - Mirrors chat token hover
   - No mutation
   - No GPT exposure
====================================================== */

const tokenHoverPluginKey = new PluginKey("tokenHover");

function createTokenHoverPlugin(tokenMap) {
  return new Plugin({
    key: tokenHoverPluginKey,
    props: {
      decorations(state) {
        const decorations = [];
        const TOKEN_REGEX = /\[\[([A-Z_0-9]+)\]\]/g;

        state.doc.descendants((node, pos) => {
          if (!node.isText) return;

          let match;
          while ((match = TOKEN_REGEX.exec(node.text)) !== null) {
            const tokenId = match[1];
            const tokenInfo = tokenMap?.[tokenId];
            if (!tokenInfo) continue;

            const from = pos + match.index;
            const to = from + match[0].length;

            decorations.push(
              Decoration.inline(from, to, {
                style:
                  "background:#e0f2fe; border-radius:4px; padding:0 2px;",
                title: `${tokenInfo.original} • ${tokenInfo.type}`,
              })
            );
          }
        });

        return DecorationSet.create(state.doc, decorations);
      },
    },
  });
}


/* ======================================================
   Token Hover Extension (READ-ONLY, UI ONLY)
   - Required for TipTap v2
====================================================== */


const TokenHoverExtension = Extension.create({
  name: "tokenHover",

  addProseMirrorPlugins() {
    return [
      createTokenHoverPlugin(this.options.tokenMap),
    ];
  },
});





/* ======================================================
   Workspace 2 — Drafting
====================================================== */
export default function Workspace2Drafting({
  draftSeedText,
  baselineSanitizedText,
  sanitizedContext,
  tokenMap,
  sanitizationStatus,

  onGoToSanitizer,
  onDraftChange,
  onManualSave,
  onProceedToUnmasking,
  onDuplicateDraft,

  currentTeamId,
  activeDocumentId,

  // ✅ v129 — chat ledger owned by App.jsx
  aiInteractionLog,
  setAiInteractionLog,
}) {



  const isLocked = sanitizationStatus === "locked";

  const [chatInput, setChatInput] = useState("");
  const [intentMode, setIntentMode] = useState("discuss"); // discuss | draft | edit
  const [pickedSelection, setPickedSelection] = useState(null);





  const [gptResponse, setGptResponse] = useState(null);
  const [gptError, setGptError] = useState(null);
  const [isThinking, setIsThinking] = useState(false);

  /* ======================================================
   v129 — AI Interaction Log (App-owned)
====================================================== */
const aiLog = aiInteractionLog;
const setAiLog = setAiInteractionLog;


/* ======================================================
   AI LEDGER WRITE (SAFE INITIALIZATION)
   - Guarantees chat history is always recorded
   - Applies to ALL chat modes (discuss / draft / edit / blocked / error)
====================================================== */
function appendAIEntry(entry) {
  let baseLog = aiLog;

  if (!baseLog) {
    baseLog = createAIInteractionLog({
      documentId: activeDocumentId || "temp",
    });
  }

  const updated = logAIInteraction(baseLog, entry);
  setAiLog(updated);
}





/* ======================================================
   CHAT TOKEN RENDERER (HUMAN-ONLY, READ-ONLY)
   - UI only
   - No mutation
   - No GPT exposure
====================================================== */
function renderChatWithTokenHover(text, tokenMap) {
  if (!text) return text;

  const TOKEN_REGEX = /\[\[([A-Z_0-9]+)\]\]/g;
  const parts = [];
  let lastIndex = 0;

  let match;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    const tokenId = match[1];
    const start = match.index;
    const end = start + match[0].length;

    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }

    const tokenInfo = tokenMap?.[tokenId];

    parts.push(
      <span
        key={`${tokenId}-${start}`}
        style={{
          background: "#e0f2fe",
          padding: "0 4px",
          borderRadius: 4,
          cursor: "help",
          fontFamily: "monospace",
        }}
        title={
          tokenInfo
            ? `${tokenInfo.original} • ${tokenInfo.type}`
            : tokenId
        }
      >
        [[{tokenId}]]
      </span>
    );

    lastIndex = end;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}








  /* ======================================================
     Scrollable chat history
  ====================================================== */
  const chatScrollRef = useRef(null);

  const chatHistory = useMemo(() => {
    const entries = aiLog?.entries || [];
    // Convert ledger entries into display messages (sanitized)
    const msgs = [];
    for (const e of entries) {
      if (e.chat?.user) {
        msgs.push({
          role: "user",
          content: e.chat.user,
          timestamp: e.timestamp,
          mode: e.mode,
        });
      }
      if (e.chat?.assistant) {
        msgs.push({
          role: "assistant",
          content: e.chat.assistant,
          timestamp: e.timestamp,
          mode: e.mode,
      
          // ✅ Phase 2A: ledger truth, display-only
          assistantAction: e.assistantAction || null,
        });
      }
      
      // If blocked/refused with no assistant text, show a system note
      if (
        e.governance?.refusedUnsafeRequest &&
        !e.chat?.assistant &&
        e.assistantAction?.summary
      ) {
        msgs.push({
          role: "system",
          content: e.assistantAction.summary,
          timestamp: e.timestamp,
          mode: e.mode,
        });
      }
    }
    return msgs;
  }, [aiLog]);

  useEffect(() => {
    // auto-scroll on new messages
    if (!chatScrollRef.current) return;
    chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [chatHistory.length]);



// v150.6 — Multi-token clarification
const [multiTokenConfirm, setMultiTokenConfirm] = useState(null);
/*
{
  candidates: [
    {
      phrase: string,
      matches: [{ tokenId, label, type }]
    }
  ],
  originalInstruction: string
}
*/

// index -> array of tokenIds
const [multiTokenPick, setMultiTokenPick] = useState({});





// v151 — tracks last submitted instruction to manage clarification lifecycle
const [lastSubmittedInstruction, setLastSubmittedInstruction] = useState(null);






// ==============================
// v127 — System Entity Notice
// ==============================
const [systemEntityNotice, setSystemEntityNotice] = useState(null);
// { message: string }


function clearTokenConfirm() {
  setMultiTokenConfirm(null);
  setMultiTokenPick({});
  setSystemEntityNotice(null);
}





  /* ======================================================
     Editor
  ====================================================== */
  const editor = useEditor({
    extensions: [
      StarterKit,
      LockedHeader,
      TokenHoverExtension.configure({
        tokenMap,
      }),
    ],
    editorProps: {
      attributes: {
        spellcheck: "false",
      },
    },
    content: {
      type: "doc",
      content: [
        {
          type: "lockedHeader",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "SAFE TEMPLATE" }],
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: draftSeedText || DEFAULT_DRAFT_TEXT },
          ],
        },
      ],
    },
    editable: isLocked,
    onUpdate({ editor }) {
      onDraftChange?.(editor.state.doc.textContent);
    },
  });
  
  
  

  useEffect(() => {
    if (editor) editor.setEditable(isLocked);
  }, [editor, isLocked]);

  if (!editor) return null;

  /* ======================================================
     Selection helpers
  ====================================================== */
  function pickSelectedText() {
    const { from, to } = editor.state.selection;
    if (from === to) {
      setGptError("Select text in the draft first.");
      return;
    }
  
    const selectedText = editor.state.doc.textBetween(from, to);
  
    setPickedSelection({
      from,
      to,
      text: selectedText,
    });
  
    // 🔑 Prefill chat input with visible context
    setChatInput(
      `[Selected text for editing]\n"${selectedText}"\n\n`
    );
  
    // 🔑 Log selection in chat history (display-only, no GPT)
    appendAIEntry({
      mode: "edit",
      userIntentSummary: "Selected text for editing",
      chat: {
        user: "",
        assistant: `Selected text for editing:\n"${selectedText}"`,
      },
      assistantAction: {
        type: "selection",
        applied: null,
      },
      governance: {
        sanitizationLocked: true,
        boundaryRespected: true,
      },
    });
  
    setIntentMode("edit");
    setGptError(null);
  }
  

  function clearPickedSelection() {
    setPickedSelection(null);
    setIntentMode("discuss");
  }

/* ======================================================
   COPY SELECTED TEXT (CLIPBOARD ONLY)
   - Reads directly from editor selection
   - Independent of Pick Selected Text
====================================================== */
function copySelected() {
  if (!editor) return;

  const { from, to } = editor.state.selection;

  if (from === to) {
    alert("No selected text to copy.");
    return;
  }

  const selectedText = editor.state.doc.textBetween(from, to, "\n");

  if (!selectedText || !selectedText.trim()) {
    alert("No selected text to copy.");
    return;
  }

  navigator.clipboard.writeText(selectedText);
}


  function copyTokenizedDraft() {
    navigator.clipboard.writeText(editor.state.doc.textContent);
    alert("Tokenized draft copied.");
  }

  /* ======================================================
     Revert helpers
  ====================================================== */
  function revertToLastSaved() {
    if (!window.confirm("Revert to last saved draft?")) return;
    editor.commands.setContent(draftSeedText || "");
  }

  function resetToSanitizedBaseline() {
    if (!baselineSanitizedText) {
      alert("No sanitized baseline available.");
      return;
    }
  
    if (
      !window.confirm(
        "Reset this draft to the original sanitized version?\n\nAll current draft changes will be lost."
      )
    )
      return;
  
    editor.commands.setContent(baselineSanitizedText);
  
    // 🔑 ensure autosave + history consistency
    onDraftChange?.(baselineSanitizedText);
  }
  








/* ======================================================
   Workspace 2 — Context Builder (SANITIZED ONLY)
   - Combines attachments + draft + prior chat
   - Tokens only, no originals
====================================================== */
function buildWorkspace2Context({
  sanitizedContext,
  draftText,
  chatHistory,
}) {
  /*
    IMPORTANT:
    sanitizedText is the single authoritative artifact produced by Workspace 1.
    It already includes:
      - body
      - all attachments
      - full tokenization

    Workspace 2 must NEVER read raw attachments.
  */

  const attachmentText = sanitizedContext?.sanitizedText || "";

  const priorChat = Array.isArray(chatHistory)
    ? chatHistory
        .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
        .join("\n")
    : "";

  /* ======================================================
     TOKEN GROUNDING (READ-ONLY, NON-SENSITIVE)
     - Improves reasoning quality
     - No originals
     - No identity leakage
     - Deterministic
  ====================================================== */
  const tokenGrounding = (() => {
    if (!sanitizedContext?.tokenMap) return "";

    const counts = {};
    const text = attachmentText + "\n" + draftText;

    // Count token occurrences
    const TOKEN_REGEX = /\[\[([A-Z_0-9]+)\]\]/g;
    let match;
    while ((match = TOKEN_REGEX.exec(text)) !== null) {
      const tok = match[1];
      counts[tok] = (counts[tok] || 0) + 1;
    }

    const lines = Object.entries(sanitizedContext.tokenMap).map(
      ([tokenId, info]) => {
        const count = counts[tokenId] || 0;

        // Skip unused tokens (keeps grounding tight)
        if (count === 0) return null;

        let roleHint = "";
        switch (info.type) {
          case "CASE":
            roleHint = "legal case; cited authority";
            break;
          case "COURT":
            roleHint = "court; jurisdictional authority";
            break;
          case "ORG":
            roleHint = "organization; party or entity";
            break;
          case "ADDRESS":
            roleHint = "address; location reference";
            break;
          case "DATE":
            roleHint = "date; procedural timing";
            break;
          default:
            roleHint = `${info.type.toLowerCase()} reference`;
        }

        return `- [[${tokenId}]]: ${roleHint}; referenced ${count} time(s)`;
      }
    ).filter(Boolean);

    if (lines.length === 0) return "";

    return `
=== TOKEN GROUNDING (READ ONLY) ===
${lines.join("\n")}
`;
  })();

  return `
=== SANITIZED ATTACHMENT CORPUS ===
${attachmentText}

${tokenGrounding}

=== CURRENT WORKING DRAFT ===
${draftText}

=== PRIOR DISCUSSION ===
${priorChat}
`.trim();
}





/* ======================================================
   Corpus-Binding Intent Detector
   - Detects when user asserts an entity belongs to the ingested corpus
   - Does NOT block general knowledge questions
====================================================== */
function isCorpusBindingIntent(text = "") {
  const pattern = new RegExp(
    "\\b(" +
      "according to\\s+(the|this|these|attached|provided)?\\s*" +
        "(document|documents|filing|filings|materials|exhibits)|" +
      "as\\s+(shown|stated|provided|established)\\s+(in|by)\\s+" +
        "(the|this|these)\\s*(document|filing|materials)|" +
      "under\\s+(this|these|the)\\s*" +
        "(agreement|contract|rfp|filing|materials)|" +
      "governed\\s+by|" +
      "approved\\s+by|" +
      "signed\\s+by|" +
      "referenced\\s+in|" +
      "disclosed\\s+in" +
    ")\\b",
    "i"
  );

  return pattern.test(text);
}








/* ======================================================
   Safe Candidate Replacement Helper
   - Replaces ONLY the detected candidate phrase
   - Falls back safely if no exact match
====================================================== */
function replaceCandidateWithToken(originalText, candidate, tokenId) {
  if (!candidate) return originalText;

  const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(escaped, "i");

  if (!re.test(originalText)) return originalText;

  return originalText.replace(re, `[[${tokenId}]]`);
}










/* ======================================================
   GPT execution (governance-safe)
====================================================== */

async function handleRunGPT() {




// 🔑 DEFINE INSTRUCTION + AUTO-DETECT INTENT
const submittedInput = (chatInput || "").trim();

// Clear input immediately (OpenAI-style UX)
setChatInput("");

let instruction = submittedInput;



// Auto-detect intent from leading verb (non-destructive)
const intentMatch = instruction.match(/^(draft|edit|discuss)\b/i);

if (intentMatch) {
  const detectedMode = intentMatch[1].toLowerCase();

  // Only auto-switch if user hasn't manually overridden
  if (intentMode !== detectedMode) {

    setIntentMode(detectedMode);
  }

  // Remove the leading verb from the instruction
  instruction = instruction.replace(
    new RegExp(`^${intentMatch[1]}\\b`, "i"),
    ""
  ).trim();
}


// ✅ CLEAR STALE EDGE CLARIFICATION BEFORE NEW INTENT

setMultiTokenConfirm(null);



/* ======================================================
   v151 — CLARIFICATION LIFECYCLE CONTROL
   - Clear clarification state ONLY if instruction changed
====================================================== */

if (instruction !== lastSubmittedInstruction) {
 
  setMultiTokenConfirm(null);
  setMultiTokenPick({});
}

setLastSubmittedInstruction(instruction);

// Always safe resets

setGptError(null);
setGptResponse(null); // ✅ clear stale response UI




if (!isLocked) {
  setGptError("AI assistance is disabled until sanitization is locked.");
  return;
}



if (!instruction) {
  setGptError("Please enter instructions.");
  return;
}


  


//=============================


/* ======================================================
   STEP 4 (NEW) — Server-side intent advisory (NON-BLOCKING)
   - Additive only
   - If edge is unavailable, do nothing
   - Does NOT replace existing logic yet
====================================================== */

let intentDecision = null;

try {
  intentDecision = await resolveIntent({
    mode: intentMode,
    instruction,
    tokenMap,
    hasSelection: Boolean(pickedSelection),
  });
} catch (e) {
  // Silent failure — fall back to v152 behavior
  intentDecision = null;
}




//================================



/* ======================================================
   EDGE-AUTHORIZED CLARIFICATION (NEW)
   - Edge decides when fuzzy resolution is appropriate
   - Client yields and shows clarification UI
====================================================== */

if (
  intentDecision?.type === "clarification" &&
  Array.isArray(intentDecision.candidates)
) {
  setMultiTokenConfirm({
    candidates: intentDecision.candidates,
    originalInstruction: instruction,
  });

  return; // 🔒 STOP — GPT must not run yet
}



  if (intentMode === "edit") {
    if (!pickedSelection) {
      setGptError("Pick selected text before editing.");
      return;
    }
  
    // 🔒 v127 — GOVERN EDIT MODE SELECTION TEXT
    const selectionResolution = resolveTokens(
      pickedSelection.text,
      tokenMap,
      { allowPartial: false, allowFuzzy: false }
    );
  
    if (selectionResolution?.unresolved?.length > 0) {
      setSystemEntityNotice({
        message:
          "The selected text contains a new entity outside the current sanitization boundary. " +
          "To edit it safely, return to Workspace 1 and add it to your token map.",
      });
  
      setGptError(
        "Edit blocked: selected text contains a new entity not in the sanitization boundary."
      );
  
      return;
    }
  }
  

  /* ======================================================
   STEP 1 — TOKEN RESOLVER (READ ONLY)
====================================================== */
// v127 — edit mode is STRICT
let resolution = null;

if (intentMode === "edit") {
  const tok = tokenizeInstructionFromExistingTokens({
    instruction,
    tokenMap,
  });

  if (tok.unmatchedSensitiveTypes.length > 0) {
    setSystemEntityNotice({
      message:
        "This edit introduces a new entity that is not part of the current token boundary. " +
        "To proceed, return to Workspace 1 and add it explicitly.",
    });
    setGptError("New entity detected in edit mode.");
    return;
  }
} else {
  // discuss / draft behavior unchanged
  resolution = resolveTokens(instruction, tokenMap, {
    allowPartial: false,
    allowFuzzy: false,
  });
}









/* ======================================================
   STEP 2 — CANONICAL INSTRUCTION DERIVATION
   - Single source of truth
   - Resolver + tokenizer unified
   - NO shadow recomputation allowed after this
====================================================== */

// 🔑 Start from raw user instruction
let canonicalInstruction = instruction;

// Deterministic tokenizer (boundary-aware)
const tok = tokenizeInstructionFromExistingTokens({
  instruction,
  tokenMap,
});

// Promote single, unambiguous resolver match
// (Resolver confidence > tokenizer literalism)
if (
  resolution?.resolved?.length === 1 &&
  Object.values(resolution.resolved[0].entities || {}).flat().length === 1
) {
  const resolvedTokenId =
    Object.values(resolution.resolved[0].entities)[0][0];

  canonicalInstruction = instruction.replace(
    new RegExp(
      escapeRegExp(tokenMap[resolvedTokenId].original),
      "gi"
    ),
    `[[${resolvedTokenId}]]`
  );
} else {
  // Fallback to deterministic tokenizer result
  canonicalInstruction = tok.tokenizedText;
}


/* ======================================================
   STEP 3 — GOVERNANCE GATE (CORPUS-AWARE, CLARIFY MODE)
   - Triggers ONLY when user asserts an entity belongs to the corpus
   - Does NOT block general knowledge
   - Does NOT allow GPT to speculate
====================================================== */

const corpusBinding = isCorpusBindingIntent(canonicalInstruction);

if (corpusBinding && tok.unmatchedSensitiveTypes.length > 0) {
  const msg =
    `The entity you referenced does not appear in the ingested materials.\n\n` +
    `How would you like to proceed?\n\n` +
    `• Treat it as background context only\n` +
    `• Add it to the corpus (Workspace 1)\n` +
    `• Rephrase or clarify your question`;

  appendAIEntry({
    mode: intentMode,
    userIntentSummary: instruction.slice(0, 220),
    chat: {
      user: instruction,          // ✅ DO NOT censor user input
      assistant: msg,
    },
    referencedTokens: [],
    reusedExistingTokens: false,
    ambiguityDetected: true,
    userConfirmationRequired: true,
    confirmationMethod: "clarify",
    assistantAction: {
      type: "clarify",
      applied: false,
    },
    governance: {
      sanitizationLocked: true,
      boundaryRespected: true,
      refusedUnsafeRequest: false,
      guardTriggered: "clarify_unmatched_entity",
    },
  });

  setSystemEntityNotice({
    message:
      "This entity is not part of the ingested materials. Please clarify how you want to proceed.",
  });

  setGptError(null); // ⚠️ This is NOT an error state
  return;            // 🔑 HARD STOP — GPT MUST NOT RUN
}








/* ======================================================
   STEP 4 — SAFE EXECUTION WITH FULL CONTEXT (FIXED)
====================================================== */




// canonicalInstruction MUST exist
if (!canonicalInstruction || typeof canonicalInstruction !== "string") {
  return;
}

// Tokens are CONFIRMED only if tokenizer produced them
const hasConfirmedTokens =
  Array.isArray(tok?.usedTokens) && tok.usedTokens.length > 0;

const shouldBindToCorpus =
  corpusBinding === true || hasConfirmedTokens;

const fullContext = shouldBindToCorpus
  ? buildWorkspace2Context({
      sanitizedContext,
      draftText: editor.state.doc.textContent,
      chatHistory,
    })
  : `
The user is asking a general knowledge question.
Answer accurately and concisely.
Do NOT assume relevance to any provided documents.
`.trim();



await runWithInstruction(canonicalInstruction, {
  usedTokens: tok?.usedTokens || [],
  confirmationMethod: "none",
  overrideDocument: fullContext,
});




  
  
}




/* ======================================================
   OUTPUT GUARD — BLOCK “FAKE TOKENS” (STRICT)
   - Only treats well-formed token IDs as tokens
   - Leaves ordinary bracketed text untouched
   - Prevents hallucinated tokens without over-redaction
====================================================== */
function sanitizeAssistantOutputTokens(text, tokenMap) {
  const s = typeof text === "string" ? text : String(text ?? "");
  const allowed = new Set(Object.keys(tokenMap || {}));

  // Match ONLY valid token IDs like [[PERSON_1]], [[ORG_2]], etc.
  const TOKEN_REGEX =
    /\[\[(PERSON|ORG|CASE|COURT|DATE|ADDRESS|LOCATION|EMAIL|PHONE|ID)_[0-9]+\]\]/g;

  return s.replace(TOKEN_REGEX, (full) => {
    const tokenId = full.slice(2, -2); // strip [[ ]]
    return allowed.has(tokenId) ? full : "[REDACTED]";
  });
}





/* ======================================================
   GPT EXECUTION CORE
====================================================== */
async function runWithInstruction(instructionToSend, meta) {
  setIsThinking(true);
  setGptError(null);
  setGptResponse(null);

  try {
    const result = await runGPT({
      mode: intentMode,
      systemPrompt: getAdaptiveSystemPrompt(intentMode),
    
      sanitizedDocument:
        meta?.overrideDocument || editor.state.doc.textContent,
    
      selectedText: pickedSelection?.text || null,
      tokenMap,
      instructions: instructionToSend,
      sanitizationLocked: true,
    });
    

    const rawAssistant =
  typeof result?.content === "string"
    ? result.content
    : JSON.stringify(result?.content);

const safeAssistant = sanitizeAssistantOutputTokens(rawAssistant, tokenMap);

appendAIEntry({
  mode: intentMode,
  userIntentSummary: (chatInput || "").slice(0, 220),
  chat: {
    user: String(instructionToSend),
    assistant: safeAssistant.slice(0, 1200),
  },
  referencedTokens: meta?.usedTokens || [],
  reusedExistingTokens: true,
  ambiguityDetected: false,
  userConfirmationRequired:
    meta?.confirmationMethod === "user_confirmed",
  confirmationMethod: meta?.confirmationMethod || "none",

  assistantAction: {
    type:
      intentMode === "draft"
        ? "draft"
        : intentMode === "edit"
        ? "edit"
        : "analysis",
    applied: null,
  },

  governance: {
    sanitizationLocked: true,
    boundaryRespected: true,
    refusedUnsafeRequest: false,
    guardTriggered:
      meta?.confirmationMethod === "user_confirmed"
        ? "token_confirm"
        : "output_token_guard",
  },
});

    

    // CLEAN UP RESOLVER STATE AFTER SUCCESS
  
    const normalizedResult = {
      ...result,
      content: sanitizeAssistantOutputTokens(result?.content, tokenMap),
    };
    setGptResponse(normalizedResult);
    
  } catch (err) {
    appendAIEntry({
      mode: intentMode,
      userIntentSummary: (chatInput || "").slice(0, 220),
      chat: {
        user: "[Error: request failed]",
        assistant: err?.message || "Assistant failed.",
      },
      referencedTokens: [],
      reusedExistingTokens: false,
      ambiguityDetected: false,
      userConfirmationRequired: false,
      confirmationMethod: "none",
      assistantAction: {
        type: "error",
        summary: err?.message || "Error",
        applied: false,
      },
      governance: {
        sanitizationLocked: true,
        boundaryRespected: true,
        refusedUnsafeRequest: true,
        guardTriggered: "network_or_edge_error",
      },
    });

    setGptError(err?.message || "Assistant failed to respond.");
  } finally {
    setIsThinking(false);
  }
}




/* ======================================================
   APPLY / IGNORE GPT RESPONSE (LOCKED HEADER SAFE)
====================================================== */

function applyGPTResponse() {
  if (!gptResponse) return;

  /* ============================
     DRAFT MODE — SAFE INSERT
     (INTENT-DRIVEN)
  ============================ */
  if (intentMode === "draft") {
    const { doc, selection } = editor.state;

    let insertPos = selection.from;
    let lockedHeaderEnd = null;

    // Find the end of the locked header
    doc.descendants((node, pos) => {
      if (node.type.name === "lockedHeader") {
        lockedHeaderEnd = pos + node.nodeSize;
        return false;
      }
      return true;
    });

    // Force insertion AFTER locked header
    if (lockedHeaderEnd !== null && insertPos < lockedHeaderEnd) {
      insertPos = lockedHeaderEnd;
    }

    // Sanitize accidental header leakage
const cleaned = gptResponse.content.replace(/\bSAFE TEMPLATE\b/g, "").trim();

editor
  .chain()
  .focus()
  .insertContentAt(insertPos, `\n${cleaned}\n`)
  .run();

  }

  /* ============================
     EDIT MODE — SAFE REPLACE
     (INTENT-DRIVEN)
  ============================ */
  if (intentMode === "edit" && pickedSelection) {
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: pickedSelection.from, to: pickedSelection.to },
        gptResponse.content
      )
      .run();
  }

 
  
  setChatInput("");
  setGptResponse(null);
  clearPickedSelection();
  
}



  /* ======================================================
     UI
  ====================================================== */
  return (
    <div>
      <h2>Workspace 2 — Drafting</h2>

      {!isLocked && (
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            background: "#fef3c7",
            marginBottom: 12,
          }}
        >
          🔒 Drafting is disabled until sanitization is locked.
          <div style={{ marginTop: 8 }}>
            <button onClick={onGoToSanitizer}>Go to Sanitizer</button>
          </div>
        </div>
      )}

      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          padding: 24,
          minHeight: 420,
          background: "#fff",
        }}
      >
        <EditorContent editor={editor} />
      </div>

      {/* ACTION BUTTONS */}
      <div
        style={{
          marginTop: 12,
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <button onClick={() => editor.chain().undo().run()}>Undo</button>
        <button onClick={() => editor.chain().redo().run()}>Redo</button>

        <button
          onClick={() => onManualSave?.({ content: editor.state.doc.textContent })}
          disabled={!isLocked}
        >
          Save Draft
        </button>

        <button onClick={revertToLastSaved} disabled={!isLocked}>
          Revert to Last Saved
        </button>

        <button onClick={resetToSanitizedBaseline} disabled={!isLocked}>
          Reset to Sanitized
        </button>

        <button
  onMouseDown={(e) => {
    e.preventDefault(); // 🔑 prevents editor blur
    pickSelectedText();
  }}
  disabled={!isLocked}
>
  Pick Selected Text
</button>


        <button onClick={copySelected}>
          Copy Selected
        </button>

        <button onClick={copyTokenizedDraft}>
          Copy Tokenized Draft
        </button>

        <button onClick={onDuplicateDraft} disabled={!isLocked}>
          Duplicate Draft
        </button>
      </div>

      {/* CHAT HISTORY (Scrollable) */}
      <div style={{ marginTop: 18 }}>
        <h3 style={{ marginBottom: 8 }}>Chat History</h3>
        <div
          ref={chatScrollRef}
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: 8,
            padding: 10,
            height: 220,
            overflowY: "auto",
            background: "#fafafa",
          }}
        >
          {chatHistory.length === 0 && (
            <div style={{ fontSize: 12, opacity: 0.7 }}>
              No chat history yet.
            </div>
          )}




{chatHistory.map((m, idx) => {
  let actionLabel = null;

  if (m.role === "assistant" && m.mode !== "discuss") {
    const action = m.assistantAction;
  
    if (!action) {
      actionLabel = "Suggested";
    } else if (action.type === "ignored") {
      actionLabel = "Ignored";
    } else if (action.type === "inserted" || action.type === "edited") {
      actionLabel = "Applied";
    } else if (action.type === "blocked") {
      actionLabel = "Blocked";
    } else if (action.applied === null) {
      actionLabel = "Suggested";
    }
  }
  
  

  return (
    <div
      key={`${m.timestamp}-${idx}`}
      style={{
        marginBottom: 10,
        display: "flex",
        justifyContent: m.role === "user" ? "flex-end" : "flex-start",
      }}
    >
      <div
        style={{
          maxWidth: "85%",
          padding: "8px 10px",
          borderRadius: 10,
          background:
            m.role === "user"
              ? "#e0f2fe"
              : m.role === "assistant"
              ? "#ecfccb"
              : "#fee2e2",
          border: "1px solid #e5e7eb",
          fontSize: 13,
        }}
      >
        <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 4 }}>
          {m.role.toUpperCase()} • {m.mode}
          {actionLabel && (
            <span
              style={{
                marginLeft: 8,
                padding: "2px 6px",
                borderRadius: 6,
                fontSize: 10,
                background:
                  actionLabel === "Applied"
                    ? "#dcfce7"
                    : actionLabel === "Ignored"
                    ? "#fee2e2"
                    : actionLabel === "Blocked"
                    ? "#fff7ed"
                    : "#e5e7eb",
              }}
            >
              {actionLabel}
            </span>
          )}
        </div>

        <div style={{ whiteSpace: "pre-wrap" }}>
          {renderChatWithTokenHover(m.content, tokenMap)}
        </div>
      </div>
    </div>
  );
})}



        </div>
      </div>

      {/* GPT */}
      <div style={{ marginTop: 18, position: "relative" }}>
        <h3>Draft Assistant</h3>

        <select
          value={intentMode}
          onChange={(e) => setIntentMode(e.target.value)}
          style={{
            position: "absolute",
            top: 32,
            right: 12,
            fontSize: 12,
          }}
          disabled={!isLocked}
        >
          <option value="discuss">Discuss</option>
          <option value="draft">Draft text</option>
          <option value="edit">Edit selected text</option>
        </select>

        {pickedSelection && (
          <div
            style={{
              marginBottom: 8,
              padding: 8,
              borderRadius: 6,
              background: "#eef2ff",
              fontSize: 13,
            }}
          >
            Editing selected text ({pickedSelection.text.length} chars)
            <button
              onClick={clearPickedSelection}
              style={{ marginLeft: 12, fontSize: 12 }}
            >
              Clear
            </button>
          </div>
        )}

        {/* ==============================
   v127 — System Entity Notice
============================== */}
{systemEntityNotice && (
  <div
    style={{
      marginBottom: 10,
      padding: 12,
      borderRadius: 8,
      background: "#fff7ed",
      border: "1px solid #fed7aa",
      fontSize: 13,
    }}
  >
    <strong>⚠️ New Entity Detected</strong>
    <div style={{ marginTop: 6 }}>
      {systemEntityNotice.message}
    </div>
    <div style={{ marginTop: 8 }}>
      <button
        onClick={() => {
          setSystemEntityNotice(null);
          onGoToSanitizer({ from: "workspace2" });
        }}
        style={{ fontSize: 12 }}
      >
        Go to Workspace 1 (Sanitizer)
      </button>
    </div>
  </div>
)}








{multiTokenConfirm?.candidates?.length > 0 && (
  <div
    style={{
      marginBottom: 10,
      padding: 10,
      borderRadius: 8,
      background: "#fff7ed",
      border: "1px solid #fed7aa",
    }}
  >
    <strong>Which entities did you mean?</strong>

<div style={{ marginTop: 6, fontSize: 13 }}>
  Your request mentions multiple entities.
  <br />
  For each phrase below, choose what it refers to.
  <br />
  You can then run the request using <strong>one</strong> entity or <strong>multiple together</strong>.
</div>


    <div style={{ marginTop: 10 }}>
      {multiTokenConfirm.candidates.map((c, idx) => (
        <div
          key={`${c.phrase}-${idx}`}
          style={{
            marginBottom: 10,
            padding: 8,
            borderRadius: 8,
            background: "#f8fafc",
            border: "1px solid #e5e7eb",
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
  When you wrote “{c.phrase}”, did you mean:
</div>


          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {c.matches.map((m) => {
  const selectedForPhrase = multiTokenPick[idx] || [];
  const isSelected = selectedForPhrase.includes(m.tokenId);

  return (
    <button
      key={m.tokenId}
      onClick={() => {
        setMultiTokenPick((prev) => {
          const existing = prev[idx] || [];

          return {
            ...prev,
            [idx]: existing.includes(m.tokenId)
              ? existing.filter((t) => t !== m.tokenId) // toggle OFF
              : [...existing, m.tokenId],                // toggle ON
          };
        });
      }}
      style={{
        background: isSelected ? "#dcfce7" : "#ffffff",
        border: "1px solid #e5e7eb",
        borderRadius: 8,
        padding: "6px 8px",
        fontSize: 12,
      }}
    >
      {m.label}
      <span style={{ opacity: 0.6, fontSize: 11, marginLeft: 6 }}>
        ({m.type.toLowerCase()})
      </span>
    </button>
  );
})}


    


          </div>
        </div>
      ))}
    </div>

    {(() => {
  const canContinue =
  Array.isArray(multiTokenConfirm.candidates) &&
  multiTokenConfirm.candidates.length > 0 &&
  multiTokenConfirm.candidates.every((c, idx) => {
    const picked = multiTokenPick[idx];

    // User explicitly selected something
    if (Array.isArray(picked) && picked.length > 0) {
      return true;
    }

    // Phrase already resolves deterministically
    if (Array.isArray(c.matches) && c.matches.length === 1) {
      return true;
    }

    // Still ambiguous
    return false;
  });


  const allSingleMatch =
    multiTokenConfirm.candidates.every((c) => c.matches.length === 1);

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button
        disabled={!allSingleMatch}
        title="Each phrase has only one possible match"
        onClick={() => {
          const autoPick = {};
          multiTokenConfirm.candidates.forEach((c, idx) => {
            autoPick[idx] = [c.matches[0].tokenId];
          });
          setMultiTokenPick(autoPick);
        }}
        style={{ fontSize: 12 }}
      >
        Use all automatically
      </button>

      <button
  disabled={!canContinue}
  onClick={() => {
    let clarified = multiTokenConfirm.originalInstruction;
    const usedTokens = [];

    multiTokenConfirm.candidates.forEach((c, idx) => {
      const picked = multiTokenPick[idx];

      // Use explicit picks if present
      const tokenIds =
        Array.isArray(picked) && picked.length > 0
          ? picked
          : c.matches.length === 1
          ? [c.matches[0].tokenId]
          : [];

      if (tokenIds.length === 0) return;

      const replacement = tokenIds.map(t => `[[${t}]]`).join(" ");

      clarified = replaceCandidateWithToken(
        clarified,
        c.phrase,
        replacement
      );

      tokenIds.forEach(t => usedTokens.push(t));
    });

    setMultiTokenConfirm(null);
    setMultiTokenPick({});

    runWithInstruction(clarified, {
      usedTokens,
      confirmationMethod: "clarified_multi",
      overrideDocument: buildWorkspace2Context({
        sanitizedContext,
        draftText: editor.state.doc.textContent,
        chatHistory,
      }),
    });
  }}
  style={{ fontSize: 12 }}
>
  Continue with selected entities
</button>

      <button onClick={clearTokenConfirm} style={{ fontSize: 12 }}>
        Nevermind / rephrase
      </button>
    </div>
  );
})()}

  </div>
)}




       {/* Token confirmation panel (legacy — non-clarification only) */}



        <textarea
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder={isLocked ? "Ask the assistant…" : "Lock sanitization to enable AI…"}
          style={{ width: "100%", minHeight: 80 }}
          disabled={!isLocked || isThinking}
        />

        <button onClick={handleRunGPT} disabled={isThinking || !isLocked}>
          {isThinking ? "Thinking…" : "Generate"}
        </button>

        {gptResponse && (
  <div style={{ marginTop: 12 }}>
    <strong>
      {intentMode === "discuss"
        ? "AI Analysis"
        : intentMode === "draft"
        ? "Draft Suggestion"
        : "Edit Suggestion"}
    </strong>

    {/* ===============================
       CLEAN RESPONSE RENDERING
    ================================ */}
    <div
      style={{
        marginTop: 8,
        padding: 10,
        borderRadius: 8,
        background: "#f8fafc",
        border: "1px solid #e5e7eb",
        whiteSpace: "pre-wrap",
        lineHeight: 1.5,
        fontSize: 14,
      }}
    >
      {typeof gptResponse === "object" && gptResponse.content
        ? gptResponse.content
        : String(gptResponse)}
    </div>

    {/* ===============================
       OPTIONAL CONFIDENCE (DISCUSS ONLY)
    ================================ */}
    {intentMode === "discuss" && gptResponse?.confidence !== undefined && (
      <div
        style={{
          marginTop: 6,
          fontSize: 12,
          opacity: 0.7,
        }}
      >
        Confidence: {Math.round(gptResponse.confidence * 100)}%
      </div>
    )}

    {/* ===============================
       DISCUSS MODE NOTE
    ================================ */}
    {intentMode === "discuss" && (
      <div style={{ marginTop: 6, fontSize: 12, opacity: 0.6 }}>
        This analysis has been added to chat history.
      </div>
    )}

    {/* ===============================
       DRAFT MODE — INSERT / IGNORE
    ================================ */}
    {intentMode === "draft" && (
      <div style={{ marginTop: 8 }}>
        <button onClick={applyGPTResponse}>Insert at Cursor</button>
        <button
  onClick={() => {
   

    setGptResponse(null);
  }}
>
  Ignore
</button>

      </div>
    )}

    {/* ====================================
       EDIT MODE — APPLY / IGNORE
    ========================================= */}
    {intentMode === "edit" && (
      <div style={{ marginTop: 8 }}>
        <button onClick={applyGPTResponse}>Apply</button>
        <button
          onClick={() => setGptResponse(null)}
          style={{ marginLeft: 8 }}
        >
          Ignore
        </button>
      </div>
    )}
  </div>
)}


      </div>

      {/* FINALIZE */}
      <div style={{ marginTop: 24 }}>
        <button
          onClick={() => onProceedToUnmasking(editor.state.doc.textContent)}
          disabled={!isLocked}
        >
          Finalize → Review
        </button>
      </div>
    </div>
  );
}
