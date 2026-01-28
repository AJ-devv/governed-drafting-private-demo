import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Comment,
} from "docx";
import { saveAs } from "file-saver";

/**
 * Export reviewed draft as Word document
 * with reviewer comments & change requests
 */
export async function exportToWordWithComments({
  title = "Reviewed Draft",
  bodyText = "",
  reviewNotes = [],
  changeRequests = [],
  exportedByRole = "reviewer",
  statusLabel = "DRAFT", // "DRAFT" | "APPROVED"
}) {
  const comments = [];
  let commentId = 1;

  function createComment(content, author) {
    const id = commentId++;
    comments.push(
      new Comment({
        id,
        author,
        children: [
          new Paragraph({
            children: [new TextRun(content)],
          }),
        ],
      })
    );
    return id;
  }

  /* ======================================================
     Build document body paragraphs
  ====================================================== */
  const bodyLines = bodyText.split("\n");

  const bodyParagraphs = bodyLines.map((line) => {
    return new Paragraph({
      children: [
        new TextRun({
          text: line || " ",
        }),
      ],
    });
  });

  /* ======================================================
     Attach comments (anchored, not floating)
  ====================================================== */
  reviewNotes.forEach((note, idx) => {
    const targetIndex = Math.min(idx, bodyParagraphs.length - 1);
    const id = createComment(
      `Review Note:\n${note.artifact?.content}`,
      note.artifact?.created_by_role || "Reviewer"
    );

    bodyParagraphs[targetIndex].addChildElement(
      new TextRun({
        text: "",
        commentReference: id,
      })
    );
  });

  changeRequests.forEach((cr, idx) => {
    const targetIndex = Math.min(idx, bodyParagraphs.length - 1);
    const id = createComment(
      `Change Request (${cr.artifact?.severity}):\n${cr.artifact?.content}`,
      cr.artifact?.created_by_role || "Reviewer"
    );

    bodyParagraphs[targetIndex].addChildElement(
      new TextRun({
        text: "",
        commentReference: id,
      })
    );
  });

  /* ======================================================
     Build Word document
  ====================================================== */
  const doc = new Document({
    comments,
    sections: [
      {
        children: [
          // STATUS HEADER
          new Paragraph({
            children: [
              new TextRun({
                text: statusLabel,
                bold: true,
                size: 48,
                color: statusLabel === "APPROVED" ? "008000" : "B91C1C",
              }),
            ],
            spacing: { after: 300 },
          }),

          // TITLE
          new Paragraph({
            children: [
              new TextRun({
                text: title,
                bold: true,
                size: 32,
              }),
            ],
            spacing: { after: 200 },
          }),

          // METADATA
          new Paragraph({
            children: [
              new TextRun({
                text: `Exported on ${new Date().toLocaleString()}`,
                italics: true,
                size: 20,
              }),
              new TextRun({
                text: `\nExported by role: ${exportedByRole}`,
                italics: true,
                size: 20,
              }),
              new TextRun({
                text: `\nStatus: ${statusLabel}`,
                italics: true,
                size: 20,
              }),
            ],
            spacing: { after: 400 },
          }),

          // BODY
          ...bodyParagraphs,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${title.replace(/\s+/g, "_")}.docx`);
}
