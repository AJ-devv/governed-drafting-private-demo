// src/demo/demoPacket.ts

// ======================================================
// DEMO ATTACHMENT PACKET
// - 100% fictional
// - Static
// - No file uploads required
// - Safe for public demos
// ======================================================

export const DEMO_ATTACHMENTS = [
  {
    id: "demo-att-01",
    filename: "01_Master_Services_Agreement.pdf",
    extractedText: `
MASTER SERVICES AGREEMENT

This Master Services Agreement (“Agreement”) is entered into as of March 3, 2024 (“Effective Date”), by and between Aurelius Data Systems LLC (“Aurelius”) and Northshore Analytics Group (“Northshore”).

1. Purpose and Relationship

This Agreement establishes the general terms under which Northshore Analytics Group may perform services for Aurelius Data Systems LLC from time to time.

2. Services

Services may include analysis, reporting, data modeling, advisory support, and related professional activities.

3. Confidentiality

Each Party agrees to protect Confidential Information disclosed under this Agreement.

4. Intellectual Property

All Work Product created under this Agreement shall be owned by Aurelius Data Systems LLC unless otherwise specified.

5. Term and Termination

This Agreement may be terminated by either Party upon thirty (30) days’ written notice.

6. Governing Law

This Agreement shall be governed by the laws of the State of Pacifica.
`,
    readable: true,
  },

  {
    id: "demo-att-02",
    filename: "02_Statement_of_Work_v1.docx",
    extractedText: `
STATEMENT OF WORK – VERSION 1

Project Name: Project Atlas

Scope of Services:
Northshore Analytics Group shall provide structured analysis, reporting, and advisory services.

Milestones:
- Project kickoff: March 10, 2024
- Interim analysis: April 5, 2024
- Final deliverables: May 1, 2024

Payment Schedule:
- 30% upon execution
- 40% upon interim delivery
- 30% upon final delivery
`,
    readable: true,
  },

  {
    id: "demo-att-03",
    filename: "03_NDA_Consultant_Addendum.pdf",
    extractedText: `
CONFIDENTIALITY ADDENDUM – CONSULTANT

Consultant Name: Jordan Vale
Project: Project Atlas

The Consultant agrees to maintain confidentiality of all non-public information and to use such information solely for authorized project purposes.

Confidentiality obligations shall survive termination for five (5) years.
`,
    readable: true,
  },

  {
    id: "demo-att-04",
    filename: "04_Email_Thread_Project_Atlas.txt",
    extractedText: `
From: project.lead@aurelius.example
To: operations@northshore-analytics.example
Date: March 6, 2024

Confirming kickoff for Project Atlas this Friday.

From: operations@northshore-analytics.example
To: project.lead@aurelius.example
Date: April 3, 2024

Checking in ahead of the April 5 interim milestone.
`,
    readable: true,
  },

  {
    id: "demo-att-05",
    filename: "05_Pricing_Schedule.txt",
    extractedText: `
Pricing Schedule – Project Atlas

Tier A – Advisory Support: $8,000/month
Tier B – Full Engagement: $14,500/month

All services governed by the Master Services Agreement dated March 3, 2024.
`,
    readable: true,
  },

  {
    id: "demo-att-06",
    filename: "06_Internal_Memo_Risk_Notes.docx",
    extractedText: `
INTERNAL MEMORANDUM

Project Atlas involves sensitive materials requiring heightened confidentiality.

All documents must be sanitized prior to external distribution.
`,
    readable: true,
  },

  {
    id: "demo-att-07",
    filename: "07_Complaint_for_Breach_of_Contract.pdf",
    extractedText: `
IN THE SUPERIOR TRIBUNAL OF THE STATE OF PACIFICA

AURELIUS DATA SYSTEMS LLC,
Plaintiff,

v.

NORTHSHORE ANALYTICS GROUP,
Defendant.

COMPLAINT FOR BREACH OF CONTRACT

Plaintiff alleges failure to meet contractual milestones under the Master Services Agreement and Statement of Work related to Project Atlas.

Damages include costs incurred due to project delays and non-performance.
`,
    readable: true,
  },
];
