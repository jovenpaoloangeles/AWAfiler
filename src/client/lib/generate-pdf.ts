import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Entry, Profile } from "./api";
import { registerArial } from "./fonts/register-arial";

function formatDateForPdf(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** Build the report without saving it, so it can be previewed first. */
export async function buildPdf(
  entries: Entry[],
  profile: Profile,
  coveredPeriodLabel: string
): Promise<{ blob: Blob; filename: string }> {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 72; // 2.54cm = 1 inch = 72pt
  const marginLeft = margin;
  const marginRight = margin;
  let y = margin;

  // --- Register Arial font ---
  await registerArial(doc);

  // --- Header ---
  doc.setFont("Arial", "bold");
  doc.setFontSize(14);
  doc.text("DEPARTMENT OF SCIENCE AND TECHNOLOGY", pageWidth / 2, y, {
    align: "center",
  });
  y += 18;

  doc.setFont("Arial", "italic");
  doc.setFontSize(14);
  doc.text("Advanced Science and Technology Institute", pageWidth / 2, y, {
    align: "center",
  });
  y += 30;

  // --- Title ---
  doc.setFont("Arial", "bold");
  doc.setFontSize(14);
  doc.text(
    "INDIVIDUAL WORK FROM HOME ACCOMPLISHMENT REPORT",
    pageWidth / 2,
    y,
    { align: "center" }
  );
  y += 18;

  doc.setFont("Arial", "normal");
  doc.setFontSize(14);
  doc.text(`Covered Period: ${coveredPeriodLabel}`, pageWidth / 2, y, {
    align: "center",
  });
  y += 24;

  // --- Profile Info ---
  doc.setFont("Arial", "bold");
  doc.setFontSize(12);
  const lineHeight = 16;

  doc.text(`Name: ${profile.name}`, marginLeft, y);
  y += lineHeight;
  doc.text(`Position: ${profile.position}`, marginLeft, y);
  y += lineHeight;
  doc.text(`Division: ${profile.division}`, marginLeft, y);
  y += 25;

  // --- Sort entries by date ---
  const sorted = [...entries].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  // --- Build table body (1 WFH day = 1 row) ---
  const body: string[][] =
    sorted.map((entry) => {
      const days = entry.duration_days || 1;
      return [
        `${days} Day${days !== 1 ? "s" : ""}`,
        entry.work_assignment,
        formatDateForPdf(entry.date),
        entry.accomplishments,
      ];
    });

  // --- Table ---
  const tableWidth = pageWidth - marginLeft - marginRight;
  const colDuration = tableWidth * 0.16;
  const colWork = tableWidth * 0.25;
  // 18% ≈ 72pt text width — fits the longest month name ("September", 55pt at 12pt bold) so
  // dates wrap per word; narrower widths make autoTable fall back to mid-word chopping.
  const colDate = tableWidth * 0.18;
  const colAccomp = tableWidth * 0.41;

  autoTable(doc, {
    startY: y,
    margin: { left: marginLeft, right: marginRight, top: margin },
    // Move a row that doesn't fit to the next page whole, instead of splitting it mid-text
    rowPageBreak: "avoid",
    theme: "grid",
    styles: {
      fontSize: 12,
      cellPadding: 6,
      lineColor: [0, 0, 0],
      lineWidth: 0.5,
      textColor: [0, 0, 0],
      font: "Arial",
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      halign: "center",
      lineColor: [0, 0, 0],
      lineWidth: 0.5,
    },
    head: [
      [
        {
          content: "EXPECTED OUTPUT",
          colSpan: 2,
          styles: { halign: "center" },
        },
        {
          content: "ACTUAL ACCOMPLISHMENTS",
          colSpan: 2,
          styles: { halign: "center" },
        },
      ],
      [
        { content: "DURATION", styles: { halign: "center" } },
        { content: "WORK ASSIGNMENT", styles: { halign: "center" } },
        { content: "DATE", styles: { halign: "center" } },
        {
          content: "ACCOMPLISHMENTS/\nUPDATES",
          styles: { halign: "center" },
        },
      ],
    ],
    body,
    columnStyles: {
      0: { cellWidth: colDuration, halign: "center", valign: "middle" },
      1: { cellWidth: colWork },
      2: { cellWidth: colDate, halign: "center", fontStyle: "bold" },
      3: { cellWidth: colAccomp },
    },
  });

  // --- Signature Section ---
  const tableEndY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  // Height of the signature content below the initial gap ( Prepared/Appproved line + 40pt + name + 14pt + title )
  const sigContentHeight = 57;
  const spaceBelow = pageHeight - margin - tableEndY;

  let sigGap = 40;
  if (spaceBelow < 40 + sigContentHeight && spaceBelow >= sigContentHeight + 10) {
    // Signature barely fits — shrink the gap to avoid orphaning it alone on a new page
    sigGap = spaceBelow - sigContentHeight;
  }

  const finalY = tableEndY + sigGap;

  const sigLeftX = marginLeft;
  const sigRightX = pageWidth / 2 + 20;
  // Wrap long names/titles per word instead of overflowing the page edge
  const sigLeftWidth = sigRightX - sigLeftX - 12;
  const sigRightWidth = pageWidth - marginRight - sigRightX;

  doc.setFont("Arial", "normal");
  doc.setFontSize(12);

  doc.text("Prepared by:", sigLeftX, finalY);
  doc.text("Approved by:", sigRightX, finalY);

  const sigNameY = finalY + 40;

  doc.setFont("Arial", "bold");
  doc.setFontSize(12);
  doc.text(profile.name.toUpperCase(), sigLeftX, sigNameY, {
    maxWidth: sigLeftWidth,
  });
  doc.text((profile.approver_name || "").toUpperCase(), sigRightX, sigNameY, {
    maxWidth: sigRightWidth,
  });

  const sigTitleY = sigNameY + 14;
  doc.setFont("Arial", "italic");
  doc.setFontSize(12);
  doc.text(profile.position, sigLeftX, sigTitleY, {
    maxWidth: sigLeftWidth,
  });
  doc.text(profile.approver_title || "", sigRightX, sigTitleY, {
    maxWidth: sigRightWidth,
  });

  // --- Filename ---
  // e.g. "Angeles_Individual Work From Home Accomplishment Report_November_16-30_2026.pdf"
  const lastName = profile.name.trim().split(/\s+/).pop() || "Report";
  const safePeriod = coveredPeriodLabel.replace(/[^a-zA-Z0-9 -]/g, "").replace(/\s+/g, "_");
  return {
    blob: doc.output("blob"),
    filename: `${lastName}_Individual Work From Home Accomplishment Report_${safePeriod}.pdf`,
  };
}
