/// src/App.jsx
import React, { useEffect, useState, useCallback, useRef } from "react";
import AuthGate from "./auth/AuthGate";

import Workspace1Sanitizer from "./workspaces/Workspace1Sanitizer";
import Workspace2Drafting from "./workspaces/Workspace2Drafting";
import Workspace3Unmasking from "./workspaces/Workspace3Unmasking";

import {
  loadDocIndex,
  upsertDocInIndex,
  renameDocInIndex,
  deleteDoc,
  loadDocSession,
  saveDocSession,
} from "./shared/teamPersistence";

import { sha256 } from "./shared/hash";


/* ======================================================
   GOVERNED DRAFTING APP
====================================================== */

function GovernedDraftingApp({ currentUser, currentTeamId }) {
  const [activeWorkspace, setActiveWorkspace] = useState("sanitizer");

  const [docIndex, setDocIndex] = useState([]);
  const [activeDocumentId, setActiveDocumentId] = useState(null);

  const [isDirty, setIsDirty] = useState(false);
  const dirtyTimerRef = useRef(null);

  // document-scoped state
  const [originalText, setOriginalText] = useState("");
  const [sanitizedText, setSanitizedText] = useState("");

  const [sanitizedProvenanceHash, setSanitizedProvenanceHash] = useState(null);


  const [baselineSanitizedText, setBaselineSanitizedText] = useState("");
  const [tokenMap, setTokenMap] = useState({});
  const [attachments, setAttachments] = useState([]);

  const [draftSeedText, setDraftSeedText] = useState("");
  const [lastSanitizedWorkingDraft, setLastSanitizedWorkingDraft] =
    useState("");
  const [finalDraftText, setFinalDraftText] = useState("");

  const [sanitizationStatus, setSanitizationStatus] = useState("draft");

  // ==============================
  // v129 — AI Interaction Ledger
  // ==============================
  const [aiInteractionLog, setAiInteractionLog] = useState(null);


  /* ======================================================
     FIX 2 — Sanitized Provenance Hash (ONE-TIME)
     - Computed only when sanitization locks
     - Cryptographically binds all drafts to this corpus
====================================================== */
  useEffect(() => {
    if (sanitizationStatus !== "locked") return;
    if (!sanitizedText) return;

    setSanitizedProvenanceHash((prev) => {
      if (prev) return prev;
      return sha256(sanitizedText);
    });
  }, [sanitizationStatus, sanitizedText]);


  /* ======================================================
     Persistence helpers
====================================================== */

  function clearDirtyWithDelay() {
    if (dirtyTimerRef.current) clearTimeout(dirtyTimerRef.current);
    dirtyTimerRef.current = setTimeout(() => setIsDirty(false), 500);
  }


  function persistActiveDocNow(docId) {
    if (!currentTeamId || !docId) return;

    saveDocSession(currentTeamId, docId, {
      activeWorkspace,
      originalText,
      sanitizedText,
      baselineSanitizedText,
      sanitizedProvenanceHash,
      tokenMap,
      attachments,
      draftSeedText,
      lastSanitizedWorkingDraft,
      finalDraftText,
      sanitizationStatus,
      aiInteractionLog,
    });
    

    clearDirtyWithDelay();

    const meta = docIndex.find((d) => d.id === docId);
    if (meta) {
      setDocIndex(
        upsertDocInIndex(currentTeamId, {
          ...meta,
          updatedAt: Date.now(),
        })
      );
    }
  }

  /* ======================================================
     Document lifecycle
====================================================== */

  function makeNewDoc(name = "Untitled") {
    const id = `local-doc-${Date.now()}`;

    setDocIndex(upsertDocInIndex(currentTeamId, { id, name }));
    loadDocIntoState(id);

    saveDocSession(currentTeamId, id, {
      activeWorkspace: "sanitizer",
      originalText: "",
      sanitizedText: "",
      sanitizedProvenanceHash: null,
      baselineSanitizedText: "",
      tokenMap: {},
      attachments: [],
      draftSeedText: "",
      lastSanitizedWorkingDraft: "",
      finalDraftText: "",
      sanitizationStatus: "draft",
    });
    
  }

  // =========================
  // STEP A — FIX DOC LOADING
  // =========================
  function loadDocIntoState(docId) {
    const saved = loadDocSession(currentTeamId, docId);

    // HARD RESET FIRST
    setActiveDocumentId(docId);
    setIsDirty(false);

    setActiveWorkspace("sanitizer");
    setOriginalText("");
setSanitizedText("");
setSanitizedProvenanceHash(null);
setBaselineSanitizedText("");
setTokenMap({});
setAttachments([]);
setDraftSeedText("");
setLastSanitizedWorkingDraft("");
setFinalDraftText("");
setSanitizationStatus("draft");


    if (!saved) return;

    setActiveWorkspace(saved.activeWorkspace || "sanitizer");
    setOriginalText(saved.originalText || "");
setSanitizedText(saved.sanitizedText || "");
if (saved.baselineSanitizedText) {
  setBaselineSanitizedText(saved.baselineSanitizedText);
}
if (saved.sanitizedProvenanceHash) {
  setSanitizedProvenanceHash(saved.sanitizedProvenanceHash);
}
setTokenMap(saved.tokenMap || {});

    setAttachments(
      Array.isArray(saved.attachments) ? saved.attachments : []
    );
    setSanitizationStatus(saved.sanitizationStatus || "draft");

    // ==============================
    // v129 — restore chat ledger
    // ==============================
    setAiInteractionLog(saved.aiInteractionLog || null);

    const seededDraft =
      saved.lastSanitizedWorkingDraft || saved.draftSeedText || "";

    setDraftSeedText(seededDraft);
    setLastSanitizedWorkingDraft(seededDraft);
    setFinalDraftText(saved.finalDraftText || "");

  }

  function renameDoc(id) {
    const name = prompt("Rename document:");
    if (!name) return;
    setDocIndex(renameDocInIndex(currentTeamId, id, name));
  }

  function deleteDocAndSelectNext(id) {
    const idx = docIndex.findIndex((d) => d.id === id);
    const remaining = deleteDoc(currentTeamId, id);
    setDocIndex(remaining);

    if (remaining.length === 0) {
      makeNewDoc();
      return;
    }

    const next =
      remaining[idx] || remaining[idx - 1] || remaining[0];
    loadDocIntoState(next.id);
  }

  /* ======================================================
     Init + autosave
====================================================== */

useEffect(() => {
  if (!activeDocumentId) return;

  if (dirtyTimerRef.current) {
    clearTimeout(dirtyTimerRef.current);
  }

  dirtyTimerRef.current = setTimeout(() => {
    persistActiveDocNow(activeDocumentId);
  }, 500); // ~Word autosave cadence

  return () => {
    if (dirtyTimerRef.current) {
      clearTimeout(dirtyTimerRef.current);
    }
  };
}, [
  activeWorkspace,
  originalText,
  sanitizedText,
  baselineSanitizedText,
  tokenMap,
  attachments,
  draftSeedText,
  lastSanitizedWorkingDraft,
  finalDraftText,
  sanitizationStatus,
  aiInteractionLog,
]);


  if (!currentUser || !currentTeamId) {
    return <div style={{ padding: 16 }}>Initializing…</div>;
  }
  return (
    <div
      style={{
        width: "100vw",
        minHeight: "100vh",
        background: "#f8fafc",
        display: "flex",
        flexDirection: "column"
      }}
    >
      <div
        style={{
          flex: 1,
          padding: 24,
          background: "#ffffff"
        }}
      >
  



 {/* 🔒 CONFIDENTIAL DEMO BANNER — ADDED */}
 <div
  style={{
    marginBottom: 16,
    padding: "10px 14px",
    background: "#0f172a",
    color: "#e5e7eb",
    fontSize: 12,
    lineHeight: 1.4,
    borderRadius: 6,
    textAlign: "center",
    maxWidth: 720,
    marginLeft: "auto",
    marginRight: "auto",
  }}
>

        <strong>Confidential Demo — Proprietary Technology</strong>
        <br />
        Not for Distribution or Reproduction
        <br />
        © 2026 Standard Clean Energy Group, LLC. All rights reserved.
      </div>







      <h1 style={{ textAlign: "center" }}>
  Drafting Prototype
</h1>


      {/* Document controls */}
      <div
  style={{
    marginBottom: 12,
    display: "flex",
    justifyContent: "center",
  }}
>
  <button onClick={() => makeNewDoc("Untitled")}>
    New Document
  </button>
</div>


      {/* Document list */}
      <div style={{ marginBottom: 12 }}>
        {docIndex.map((d) => (
          <span key={d.id} style={{ marginRight: 8 }}>
            <button
              onClick={() => loadDocIntoState(d.id)}
              style={{
                fontWeight:
                  d.id === activeDocumentId ? "bold" : "normal",
              }}
            >
              {d.name}
            </button>
            <button onClick={() => renameDoc(d.id)}>✏️</button>
            <button onClick={() => deleteDocAndSelectNext(d.id)}>
              🗑
            </button>
          </span>
        ))}
      </div>

      {/* Workspace tabs */}
      <div
  style={{
    marginBottom: 16,
    display: "flex",
    justifyContent: "center",
    gap: 6,
  }}
>
  {["sanitizer", "drafting", "unmasking"].map((w) => (
    <button
      key={w}
      onClick={() => setActiveWorkspace(w)}
      style={{
        borderBottom:
          activeWorkspace === w
            ? "2px solid black"
            : "none",
      }}
    >
      {w}
    </button>
  ))}
</div>


      {/* =========================
          STEP B — FORCE RESET
          ========================= */}
      {activeWorkspace === "sanitizer" && (
        <Workspace1Sanitizer
          key={activeDocumentId} // ✅ critical
          originalText={originalText}
          setOriginalText={setOriginalText}
          sanitizedText={sanitizedText}
          setSanitizedText={setSanitizedText}
          tokenMap={tokenMap}
          setTokenMap={setTokenMap}
          attachments={attachments}
          setAttachments={setAttachments}
          sanitizationStatus={sanitizationStatus}
          setSanitizationStatus={setSanitizationStatus}
          activeDocumentId={activeDocumentId}
          onSendToDrafting={() => setActiveWorkspace("drafting")}
        />
      )}






{activeWorkspace === "drafting" && (
  <Workspace2Drafting
    draftSeedText={draftSeedText}
    baselineSanitizedText={baselineSanitizedText}

    sanitizedContext={{
      sanitizedText: sanitizedText,
    }}

    tokenMap={tokenMap}
    sanitizationStatus={sanitizationStatus}

    // ✅ v129 — PASS CHAT LEDGER INTO W2
    aiInteractionLog={aiInteractionLog}
    setAiInteractionLog={setAiInteractionLog}

    onDraftChange={(t) => {
      setDraftSeedText(t);
      setLastSanitizedWorkingDraft(t);
    }}

    onManualSave={({ content }) => {
      setDraftSeedText(content);
      setLastSanitizedWorkingDraft(content);
    }}

    onDuplicateDraft={() => {
      setDraftSeedText(draftSeedText);
      setLastSanitizedWorkingDraft(draftSeedText);
    }}

    currentTeamId={currentTeamId}
    activeDocumentId={activeDocumentId}

    onGoToSanitizer={({ from }) => {
      setActiveWorkspace("sanitizer");
    }}

    onProceedToUnmasking={(t) => {
      setFinalDraftText(t);
      setActiveWorkspace("unmasking");
    }}
  />
)}








{activeWorkspace === "unmasking" && (
        <Workspace3Unmasking
          tokenizedDraftText={finalDraftText}
          tokenMap={tokenMap}
          sanitizedProvenanceHash={sanitizedProvenanceHash}
        />
      )}

    </div>
  </div>
);

}

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [currentTeamId, setCurrentTeamId] = useState(null);

  const [demoAccepted, setDemoAccepted] = useState(false);

  useEffect(() => {
    const accepted = sessionStorage.getItem("demoAccepted");
    if (accepted === "true") {
      setDemoAccepted(true);
    }
  }, []);

  const acceptDemo = () => {
    sessionStorage.setItem("demoAccepted", "true");
    setDemoAccepted(true);
  };

  const handleReady = useCallback(({ currentUser, currentTeamId }) => {
    setCurrentUser(currentUser);
    setCurrentTeamId(currentTeamId);
  }, []);

  return (
    <>
      {!demoAccepted && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.55)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              maxWidth: 520,
              background: "#ffffff",
              padding: "28px",
              borderRadius: 8,
              boxShadow: "0 10px 30px rgba(0,0,0,0.25)",
            }}
          >
            <h2 style={{ marginTop: 0 }}>
              Confidential Demo — Evaluation Only
            </h2>

            <p>
              This application contains confidential, proprietary technology and
              materials and is provided solely for private evaluation purposes.
            </p>

            <ul>
              <li>No license or rights are granted</li>
              <li>Content may not be copied, reproduced, or disclosed</li>
              <li>Use is limited to viewing and evaluation only</li>
            </ul>

            <p style={{ fontSize: 14, color: "#555" }}>
              Proceeding indicates your acceptance of these terms.
            </p>

            <button
              onClick={acceptDemo}
              style={{
                marginTop: 16,
                padding: "10px 16px",
                fontSize: 15,
                cursor: "pointer",
              }}
            >
              I Understand & Continue
            </button>
          </div>
        </div>
      )}

      <AuthGate onReady={handleReady}>
        <GovernedDraftingApp
          currentUser={currentUser}
          currentTeamId={currentTeamId}
        />
      </AuthGate>
    </>
  );
}
