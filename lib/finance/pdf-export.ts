import type { jsPDF } from 'jspdf';

export type PdfColumn<Row> = {
  label: string;
  /** Share of the page width. All shares add up to 1. */
  width: number;
  align?: 'left' | 'right';
  value: (row: Row) => string;
};

type PdfTable<Row> = {
  title: string;
  /** Lines under the title. */
  notes: string[];
  columns: Array<PdfColumn<Row>>;
  rows: Row[];
  /** Lines after the last row. */
  totals: string[];
  /** Text of the page footer, with {page} and {pages}. */
  pageLabel: string;
  filename: string;
};

const MARGIN = 12;
const FOOTER_SPACE = 12;
const LINE_HEIGHT = 4;
const CELL_PADDING = 1.5;

/** The standard PDF fonts only have Latin characters: others would print as noise. */
export function pdfText(value: string) {
  return value
    .replaceAll('→', '>')
    .replaceAll('−', '-')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/[^\u0020-\u007e\u00a1-\u00ff€–—‘’“”•…]/gu, '?');
}

export function addPageNumbers(pdf: jsPDF, pageLabel: string) {
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      pageLabel.replace('{page}', String(page)).replace('{pages}', String(pages)),
      pdf.internal.pageSize.getWidth() / 2,
      pdf.internal.pageSize.getHeight() - 6,
      { align: 'center' },
    );
  }
}

/** Draws the rows as text over as many pages as they need, with the column headings on each one. */
export async function exportTableToPDF<Row>({
  title,
  notes,
  columns,
  rows,
  totals,
  pageLabel,
  filename,
}: PdfTable<Row>) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const contentWidth = pdf.internal.pageSize.getWidth() - MARGIN * 2;
  const bottom = pdf.internal.pageSize.getHeight() - FOOTER_SPACE;
  const cells = columns.map((column, index) => {
    const left = MARGIN + columns.slice(0, index).reduce((sum, item) => sum + item.width, 0) * contentWidth;
    const width = column.width * contentWidth;
    return {
      ...column,
      textWidth: width - CELL_PADDING * 2,
      x: column.align === 'right' ? left + width - CELL_PADDING : left + CELL_PADDING,
    };
  });
  let y = MARGIN + 4;

  function drawHeadings() {
    pdf.setFillColor(226, 232, 240);
    pdf.rect(MARGIN, y, contentWidth, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    for (const cell of cells) pdf.text(pdfText(cell.label), cell.x, y + 4.8, { align: cell.align ?? 'left' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    y += 7;
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.setTextColor(15, 23, 42);
  pdf.text(pdfText(title), MARGIN, y);
  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  for (const note of notes) {
    pdf.text(pdfText(note), MARGIN, y);
    y += 5;
  }
  drawHeadings();

  rows.forEach((row, index) => {
    const lines = cells.map((cell) => pdf.splitTextToSize(pdfText(cell.value(row)), cell.textWidth) as string[]);
    const height = Math.max(...lines.map((item) => item.length)) * LINE_HEIGHT + CELL_PADDING * 2;
    if (y + height > bottom) {
      pdf.addPage();
      y = MARGIN;
      drawHeadings();
    }
    if (index % 2 === 0) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(MARGIN, y, contentWidth, height, 'F');
    }
    cells.forEach((cell, cellIndex) =>
      pdf.text(lines[cellIndex], cell.x, y + CELL_PADDING + 2.8, { align: cell.align ?? 'left' }),
    );
    y += height;
  });

  y += 6;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  for (const total of totals) {
    if (y > bottom) {
      pdf.addPage();
      y = MARGIN + 4;
    }
    pdf.text(pdfText(total), MARGIN, y);
    y += 5;
  }

  addPageNumbers(pdf, pageLabel);
  pdf.save(filename);
}

export function generateFilename(prefix: string, extension = 'pdf'): string {
  const timestamp = new Date().toISOString().slice(0, 10);
  return `${prefix}-${timestamp}.${extension}`;
}
