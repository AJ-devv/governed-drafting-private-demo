import React, { useState } from "react";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import { Document, Packer, Paragraph, TextRun } from "docx";

/**
 * Workspace 3 — Review, Finalization & Artifact Export
 */

 export default function Workspace3Unmasking({
  tokenizedDraftText = "",
  tokenMap = {},

  sanitizedProvenanceHash,

  sanitizationLockedArtifact,
  draftProcessSummary,
  tokenLineageMap,
  aiInteractionLog,

  onBackToDrafting,
  onStartNewSession,
  onForkResanitize,
}) {

  const [hasUnmasked, setHasUnmasked] = useState(false);
  const [unmaskedText, setUnmaskedText] = useState("");
  const [showArtifacts, setShowArtifacts] = useState(false);
  const [exporting, setExporting] = useState(false);

  /* ======================================================
     Deterministic unmask (preview only)
  ====================================================== */
  function unmaskText() {
    let text = tokenizedDraftText;
    for (const [token, info] of Object.entries(tokenMap)) {
      text = text.replaceAll(`[[${token}]]`, info.original);
    }
    setUnmaskedText(text);
    setHasUnmasked(true);
  }

  /* ======================================================
     Clipboard helpers
  ====================================================== */
  function copy(text, label) {
    navigator.clipboard.writeText(text);
    alert(`${label} copied.`);
  }

  /* ======================================================
     Word export (unchanged)
  ====================================================== */
  async function exportWord({ content, title }) {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new TextRun({ text: title, bold: true, size: 36 }),
              ],
              spacing: { after: 400 },
            }),
            ...content.split("\n").map(
              (line) =>
                new Paragraph({
                  children: [new TextRun(line)],
                })
            ),
          ],
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, `${title.replace(/\s+/g, "_")}.docx`);
  }

  /* ======================================================
     Artifact Export Bundle (ZIP)
  ====================================================== */
  async function exportArtifactBundle() {
    setExporting(true);

    try {
      const zip = new JSZip();
      const root = zip.folder("governed-draft-artifacts");

      root.file(
        "README.txt",
        `Governed Draft Artifact Bundle

This bundle contains governance artifacts generated during a
sanitized AI drafting session.

No raw inputs or unprotected data are included.
`
      );

      if (sanitizationLockedArtifact) {
        root.file(
          "sanitization_locked.json",
          JSON.stringify(sanitizationLockedArtifact, null, 2)
        );
      }

      if (draftProcessSummary) {
        root.file(
          "draft_process_summary.json",
          JSON.stringify(draftProcessSummary, null, 2)
        );
      }

      if (tokenLineageMap) {
        root.file(
          "token_lineage_map.json",
          JSON.stringify(tokenLineageMap, null, 2)
        );
      }

      if (aiInteractionLog) {
        root.file(
          "ai_interaction_log.json",
          JSON.stringify(aiInteractionLog, null, 2)
        );
      }

      root.file("draft_tokenized.txt", tokenizedDraftText);

      if (hasUnmasked) {
        root.file("draft_unmasked.txt", unmaskedText);
      }

      const blob = await zip.generateAsync({ type: "blob" });
      saveAs(blob, "governed_draft_artifacts.zip");
    } finally {
      setExporting(false);
    }
  }

  /* ======================================================
     Artifact renderer
  ====================================================== */
  function ArtifactBlock({ title, artifact }) {
    if (!artifact) return null;

    return (
      <div
        style={{
          border: "1px solid #ddd",
          borderRadius: 8,
          padding: 12,
          marginBottom: 12,
          background: "#f9fafb",
        }}
      >
        <h4 style={{ marginBottom: 6 }}>{title}</h4>
        <pre
          style={{
            fontSize: 12,
            whiteSpace: "pre-wrap",
            maxHeight: 240,
            overflow: "auto",
            background: "#fff",
            padding: 8,
            borderRadius: 6,
          }}
        >
          {JSON.stringify(artifact, null, 2)}
        </pre>
      </div>
    );
  }

  /* ======================================================
     UI
  ====================================================== */
  return (
    <div style={{ maxWidth: 950, margin: "0 auto", padding: 16 }}>
      <h2>Workspace 3 — Review & Finalization</h2>

      {/* TOKENIZED DRAFT */}
      <h3>Tokenized Draft (Safe)</h3>

{sanitizedProvenanceHash && (
  <div
    style={{
      marginBottom: 8,
      padding: "6px 10px",
      fontSize: 12,
      background: "#f1f5f9",
      borderRadius: 6,
      fontFamily: "monospace",
      color: "#334155",
    }}
  >
    Derived from sanitized corpus hash:
    <br />
    <strong>{sanitizedProvenanceHash}</strong>
  </div>
)}

<textarea
  readOnly
  value={tokenizedDraftText}
  style={{ width: "100%", minHeight: 220 }}
/>


      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button onClick={() => copy(tokenizedDraftText, "Tokenized draft")}>
          Copy Tokenized Draft
        </button>

        <button
          onClick={() =>
            exportWord({
              content: tokenizedDraftText,
              title: "DRAFT (TOKENIZED)",
            })
          }
        >
          Export Tokenized Draft (Word)
        </button>
      </div>

      {/* UNMASK */}
      <div style={{ marginTop: 24 }}>
        {!hasUnmasked && (
          <button onClick={unmaskText}>
            Unmask for Final Review (Preview Only)
          </button>
        )}

        {hasUnmasked && (
          <>
            <h3 style={{ marginTop: 16 }}>Unmasked Preview</h3>

            <textarea
              readOnly
              value={unmaskedText}
              style={{
                width: "100%",
                minHeight: 260,
                background: "#fffbea",
              }}
            />

            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button onClick={() => copy(unmaskedText, "Unmasked draft")}>
                Copy Unmasked Draft
              </button>

              <button
                onClick={() =>
                  exportWord({
                    content: unmaskedText,
                    title: "FINAL (UNMASKED)",
                  })
                }
              >
                Export Final (Word)
              </button>
            </div>
          </>
        )}
      </div>

      {/* ARTIFACTS */}
      <div style={{ marginTop: 36 }}>
        <button onClick={() => setShowArtifacts(!showArtifacts)}>
          {showArtifacts
            ? "Hide Governance Artifacts"
            : "View Governance Artifacts"}
        </button>

        {showArtifacts && (
          <div style={{ marginTop: 16 }}>
            <ArtifactBlock
              title="Sanitization Locked"
              artifact={sanitizationLockedArtifact}
            />
            <ArtifactBlock
              title="Draft Process Summary"
              artifact={draftProcessSummary}
            />
            <ArtifactBlock
              title="Token Lineage Map"
              artifact={tokenLineageMap}
            />
            <ArtifactBlock
              title="AI Interaction Log"
              artifact={aiInteractionLog}
            />
          </div>
        )}
      </div>

      {/* EXPORT BUNDLE */}
      <div style={{ marginTop: 24 }}>
        <button onClick={exportArtifactBundle} disabled={exporting}>
          {exporting
            ? "Exporting Artifact Bundle…"
            : "Export Governance Artifact Bundle (ZIP)"}
        </button>
      </div>

      {/* NAV */}
      <div style={{ marginTop: 32, display: "flex", gap: 8 }}>
        <button onClick={onBackToDrafting}>← Return to Drafting</button>
        <button onClick={onForkResanitize}>Fork & Re-Sanitize</button>
        <button onClick={onStartNewSession}>Start New Session</button>
      </div>
    </div>
  );
}
