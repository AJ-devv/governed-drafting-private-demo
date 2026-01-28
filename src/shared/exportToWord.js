import { Document, Packer, Paragraph, TextRun } from "docx";
import { saveAs } from "file-saver";

/**
 * Export a draft to Word with provenance metadata
 */
export async function exportDraftToWord({
  title = "Draft Document",
  bodyText = "",
  fileName = "Draft.docx",
  exportedByRole = "unknown",
  exportedAt = new Date(),
}) {
  const header = new Paragraph({
    children: [
      new TextRun({
        text: title,
        bold: true,
        size: 32,
      }),
    ],
    spacing: { after: 300 },
  });

  const meta = new Paragraph({
    children: [
      new TextRun({
        text: `Exported on ${exportedAt.toLocaleString()}`,
        italics: true,
        size: 20,
      }),
      new TextRun({
        text: `\nExported by role: ${exportedByRole}`,
        italics: true,
        size: 20,
      }),
      new TextRun({
        text: `\nContains AI-assisted edits`,
        italics: true,
        size: 20,
      }),
    ],
    spacing: { after: 400 },
  });

  const bodyParagraphs = bodyText.split("\n").map(
    (line) =>
      new Paragraph({
        children: [new TextRun({ text: line })],
      })
  );

  const doc = new Document({
    sections: [
      {
        children: [header, meta, ...bodyParagraphs],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, fileName);
}
