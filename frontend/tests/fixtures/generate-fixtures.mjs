/**
 * Generate minimal valid PDF and DOCX fixture files for E2E tests.
 * Run: node tests/fixtures/generate-fixtures.mjs
 */
import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))

// --- Minimal valid PDF with legal-looking text ---
function generatePdf() {
  const text = [
    "NON-DISCLOSURE AGREEMENT",
    "",
    "Section 1(a) Confidential Information Definition",
    "Confidential Information means any and all information disclosed by either party,",
    "including but not limited to trade secrets, business plans, financial data, customer",
    "lists, technical specifications, and proprietary algorithms.",
    "",
    "Section 2(a) Non-Compete Obligation",
    "The Receiving Party agrees not to directly or indirectly compete with the Disclosing",
    "Party for a period of five (5) years following termination of this Agreement, in any",
    "geographic region where the Disclosing Party conducts business.",
    "",
    "Section 3(a) Indemnification",
    "The Receiving Party shall indemnify, defend, and hold harmless the Disclosing Party",
    "from any and all claims, damages, losses, and expenses arising from any breach of",
    "this Agreement, including unlimited consequential damages.",
    "",
    "Section 4(a) Term and Termination",
    "This Agreement shall remain in effect for a period of two (2) years from the date of",
    "execution and shall automatically renew for successive one-year periods unless",
    "terminated by either party with thirty (30) days written notice.",
  ].join("\n")

  // Build a minimal valid PDF 1.4 document
  const objects = []
  let offset = 0
  const xrefOffsets = []

  // Header
  const header = "%PDF-1.4\n%\xFF\xFF\xFF\xFF\n"

  // Object 1: Catalog
  const obj1 = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"

  // Object 2: Pages
  const obj2 = "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"

  // Object 4: Font
  const obj4 = "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"

  // Build text stream content
  const lines = text.split("\n")
  let streamContent = "BT\n/F1 10 Tf\n"
  let y = 750
  for (const line of lines) {
    const escaped = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
    streamContent += `1 0 0 1 50 ${y} Tm\n(${escaped}) Tj\n`
    y -= 14
  }
  streamContent += "ET\n"

  // Object 5: Stream
  const streamBytes = new TextEncoder().encode(streamContent)
  const obj5 = `5 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}endstream\nendobj\n`

  // Object 3: Page
  const obj3 =
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>\nendobj\n"

  // Calculate offsets
  offset = header.length
  xrefOffsets.push(offset)
  offset += obj1.length
  xrefOffsets.push(offset)
  offset += obj2.length
  xrefOffsets.push(offset)
  offset += obj3.length
  xrefOffsets.push(offset)
  offset += obj4.length
  xrefOffsets.push(offset)
  offset += obj5.length

  const xrefStart = offset

  // xref table
  let xref = "xref\n0 6\n"
  xref += "0000000000 65535 f \n"
  for (const off of xrefOffsets) {
    xref += `${String(off).padStart(10, "0")} 00000 n \n`
  }

  // Trailer
  const trailer = `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`

  const pdf = header + obj1 + obj2 + obj3 + obj4 + obj5 + xref + trailer
  writeFileSync(join(__dirname, "sample-nda.pdf"), pdf)
  console.log("Created sample-nda.pdf")
}

// --- Minimal valid DOCX ---
function generateDocx() {
  // A DOCX is a ZIP containing XML files. We'll use the docx library.
  // Since this is a simple script, we'll create a minimal DOCX manually as a ZIP.
  // Actually, let's use a simpler approach: create it with the docx npm package.

  // The docx package is already in project dependencies.
  // But since this is an ES module script, let's build a minimal valid DOCX by hand.
  // A DOCX is a ZIP with specific structure.

  // For simplicity, let's create the DOCX using the built-in JSZip-like approach.
  // Actually, the simplest way is to use the project's docx dependency.

  // Import docx
  import("docx").then(async (docxLib) => {
    const { Document, Packer, Paragraph, TextRun, HeadingLevel } = docxLib

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: [
            new Paragraph({
              children: [new TextRun({ text: "COMMERCIAL LEASE AGREEMENT", bold: true })],
              heading: HeadingLevel.HEADING_1,
            }),
            new Paragraph({
              children: [
                new TextRun(
                  "This Commercial Lease Agreement is entered into as of January 1, 2025, by and between Landlord Corp and Tenant LLC."
                ),
              ],
            }),
            new Paragraph({
              children: [new TextRun({ text: "Section 1: Premises", bold: true })],
              heading: HeadingLevel.HEADING_2,
            }),
            new Paragraph({
              children: [
                new TextRun(
                  "Landlord hereby leases to Tenant the premises located at 123 Main Street, Suite 400, for a term of five (5) years commencing on February 1, 2025."
                ),
              ],
            }),
            new Paragraph({
              children: [new TextRun({ text: "Section 2: Rent", bold: true })],
              heading: HeadingLevel.HEADING_2,
            }),
            new Paragraph({
              children: [
                new TextRun(
                  "Tenant shall pay base rent of $5,000 per month, with annual escalations of 5% per year. Late payments shall incur a penalty of 15% of the monthly rent."
                ),
              ],
            }),
            new Paragraph({
              children: [new TextRun({ text: "Section 3: Maintenance", bold: true })],
              heading: HeadingLevel.HEADING_2,
            }),
            new Paragraph({
              children: [
                new TextRun(
                  "Tenant shall be responsible for all maintenance, repairs, and improvements to the premises, including structural repairs and HVAC system replacement."
                ),
              ],
            }),
          ],
        },
      ],
    })

    const buffer = await Packer.toBuffer(doc)
    writeFileSync(join(__dirname, "sample-lease.docx"), buffer)
    console.log("Created sample-lease.docx")
  })
}

generatePdf()
generateDocx()
generateServiceAgreementPdf()

// --- Minimal valid PDF with service agreement text (second PDF fixture) ---
function generateServiceAgreementPdf() {
  const text = [
    "SERVICE AGREEMENT",
    "",
    "Section 1: Scope of Services",
    "Provider shall deliver consulting services as described in the Statement of Work,",
    "including but not limited to strategic advisory, technical implementation, and ongoing support.",
    "",
    "Section 2: Payment Terms",
    "Client shall pay Provider a monthly retainer of $10,000, due on the first business day",
    "of each month. Late payments shall incur interest at 18% per annum.",
    "",
    "Section 3: Intellectual Property",
    "All work product created by Provider during the engagement shall be the exclusive",
    "property of Provider, with a limited license granted to Client.",
    "",
    "Section 4: Limitation of Liability",
    "Provider's total liability under this Agreement shall not exceed the fees paid in the",
    "twelve (12) months preceding the claim.",
  ].join("\n")

  const objects = []
  let offset = 0
  const xrefOffsets = []

  const header = "%PDF-1.4\n%\xFF\xFF\xFF\xFF\n"
  const obj1 = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
  const obj2 = "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
  const obj4 = "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"

  const lines = text.split("\n")
  let streamContent = "BT\n/F1 10 Tf\n"
  let y = 750
  for (const line of lines) {
    const escaped = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
    streamContent += `1 0 0 1 50 ${y} Tm\n(${escaped}) Tj\n`
    y -= 14
  }
  streamContent += "ET\n"

  const streamBytes = new TextEncoder().encode(streamContent)
  const obj5 = `5 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}endstream\nendobj\n`
  const obj3 =
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>\nendobj\n"

  offset = header.length
  xrefOffsets.push(offset)
  offset += obj1.length
  xrefOffsets.push(offset)
  offset += obj2.length
  xrefOffsets.push(offset)
  offset += obj3.length
  xrefOffsets.push(offset)
  offset += obj4.length
  xrefOffsets.push(offset)
  offset += obj5.length

  const xrefStart = offset

  let xref = "xref\n0 6\n"
  xref += "0000000000 65535 f \n"
  for (const off of xrefOffsets) {
    xref += `${String(off).padStart(10, "0")} 00000 n \n`
  }

  const trailer = `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  const pdf = header + obj1 + obj2 + obj3 + obj4 + obj5 + xref + trailer
  writeFileSync(join(__dirname, "sample-service-agreement.pdf"), pdf)
  console.log("Created sample-service-agreement.pdf")
}
