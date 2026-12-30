// Pure-JS Offline PDF 1.4 Report Generator (Zero CDN, Zero Dependencies)
// Features: A4 Portrait & Landscape, custom margins, blue title banner,
// repeated table headers on every page, alternating row shading, page numbers (Page X of Y),
// family-grouped blocks, and summary statistics reports.

function pdfEsc(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars) {
  const s = String(text ?? '').trim();
  if (!s) return [''];
  if (maxChars <= 2) return [s.slice(0, maxChars)];
  const words = s.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w.length > maxChars ? w.slice(0, maxChars) : w;
      if (w.length > maxChars) {
        let rest = w.slice(maxChars);
        while (rest.length > maxChars) {
          lines.push(cur);
          cur = rest.slice(0, maxChars);
          rest = rest.slice(maxChars);
        }
        if (rest) { lines.push(cur); cur = rest; }
      }
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      cur = w.length > maxChars ? w.slice(0, maxChars) : w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

class PDFBuilder {
  constructor(orientation = 'portrait', margin = 32) {
    this.orientation = orientation;
    this.width = orientation === 'landscape' ? 841.89 : 595.28;
    this.height = orientation === 'landscape' ? 595.28 : 841.89;
    this.margin = margin;
    this.contentW = this.width - margin * 2;
    this.pages = [];
    this.curOps = null;
    this.y = 0;
  }

  newPage() {
    this.curOps = [];
    this.pages.push(this.curOps);
    this.y = this.height - this.margin;
    return this.curOps;
  }

  rectFill(x, y, w, h, r, g, b) {
    this.curOps.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  rectStroke(x, y, w, h, r, g, b, lw = 0.5) {
    this.curOps.push(`${lw} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  }

  text(str, x, y, size = 9, bold = false, r = 0.06, g = 0.09, b = 0.16) {
    const f = bold ? '/F2' : '/F1';
    this.curOps.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg BT ${f} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfEsc(str)}) Tj ET`);
  }

  drawBanner(title, subtitle, rightNote = '') {
    const h = 42;
    const topY = this.y;
    this.rectFill(this.margin, topY - h, this.contentW, h, 0.114, 0.306, 0.847); // #1d4ed8
    this.text(title, this.margin + 12, topY - 18, 13, true, 1, 1, 1);
    if (subtitle) {
      this.text(subtitle, this.margin + 12, topY - 32, 8.2, false, 0.86, 0.92, 1);
    }
    if (rightNote) {
      const approxW = rightNote.length * 4.2;
      this.text(rightNote, this.margin + this.contentW - approxW - 12, topY - 22, 8, false, 0.9, 0.95, 1);
    }
    this.y = topY - h - 10;
  }

  /**
   * Build final valid PDF 1.4 Blob with Helvetica (/F1) & Helvetica-Bold (/F2).
   */
  toBlob(footerLeft = 'MALDA VOTER DIRECTORY (Offline Export)') {
    const total = this.pages.length;
    // Stamp footers + page numbers onto every page
    for (let i = 0; i < total; i++) {
      this.curOps = this.pages[i];
      const fy = this.margin - 16;
      this.rectFill(this.margin, fy + 10, this.contentW, 0.6, 0.79, 0.83, 0.88);
      this.text(footerLeft, this.margin, fy, 7.5, false, 0.39, 0.45, 0.55);
      const pLabel = `Page ${i + 1} of ${total}`;
      this.text(pLabel, this.width - this.margin - pLabel.length * 4.2, fy, 7.5, true, 0.28, 0.33, 0.41);
    }

    // Assemble PDF objects
    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length;
    };

    const catalogId = addObj(''); // placeholder 1
    const pagesId = addObj('');   // placeholder 2
    const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    const pageIds = [];
    for (let i = 0; i < this.pages.length; i++) {
      const stream = this.pages[i].join('\n');
      const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.width.toFixed(2)} ${this.height.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

    return new Blob([pdf], { type: 'application/pdf' });
  }
}

/**
 * Generate a tabular PDF report with repeated headers on every page.
 * @param {{
 *   title: string,
 *   subtitle?: string,
 *   orientation?: 'portrait'|'landscape',
 *   columns: Array<{header: string, weight: number}>,
 *   rows: Array<Array<string>>,
 *   summary?: Array<{label: string, value: string}>,
 *   footerLeft?: string,
 * }} opts
 */
export function generateTablePDF(opts) {
  const orientation = opts.orientation || 'landscape';
  const doc = new PDFBuilder(orientation, 30);
  const nowStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const fontSize = 7.4;
  const lineH = 9.5;
  const padX = 4;
  const padY = 3.5;

  const totalWeight = opts.columns.reduce((a, c) => a + c.weight, 0);
  const colWidths = opts.columns.map((c) => (c.weight / totalWeight) * doc.contentW);

  function drawTableHeader() {
    const h = 18;
    let x = doc.margin;
    for (let c = 0; c < opts.columns.length; c++) {
      doc.rectFill(x, doc.y - h, colWidths[c], h, 0.91, 0.94, 0.98);
      doc.rectStroke(x, doc.y - h, colWidths[c], h, 0.72, 0.78, 0.86, 0.4);
      doc.text(opts.columns[c].header, x + padX, doc.y - 12, 7.2, true, 0.11, 0.25, 0.56);
      x += colWidths[c];
    }
    doc.y -= h;
  }

  function startPage(isFirst) {
    doc.newPage();
    doc.drawBanner(
      opts.title,
      opts.subtitle || '',
      `Generated: ${nowStr}`
    );
    if (isFirst && opts.summary && opts.summary.length) {
      const boxW = doc.contentW / opts.summary.length;
      const boxH = 30;
      for (let i = 0; i < opts.summary.length; i++) {
        const bx = doc.margin + i * boxW;
        doc.rectFill(bx + (i > 0 ? 3 : 0), doc.y - boxH, boxW - (i > 0 ? 3 : 0), boxH, 0.96, 0.97, 0.99);
        doc.rectStroke(bx + (i > 0 ? 3 : 0), doc.y - boxH, boxW - (i > 0 ? 3 : 0), boxH, 0.85, 0.88, 0.93, 0.4);
        doc.text(opts.summary[i].label, bx + 8, doc.y - 11, 6.8, false, 0.39, 0.45, 0.55);
        doc.text(opts.summary[i].value, bx + 8, doc.y - 23, 10.5, true, 0.11, 0.31, 0.85);
      }
      doc.y -= boxH + 8;
    }
    drawTableHeader();
  }

  startPage(true);

  for (let r = 0; r < opts.rows.length; r++) {
    const row = opts.rows[r];
    const wrapped = row.map((val, c) => {
      const maxChars = Math.max(4, Math.floor((colWidths[c] - padX * 2) / (fontSize * 0.52)));
      return wrapText(val, maxChars);
    });
    const maxLines = Math.max(...wrapped.map((w) => w.length));
    const rowH = maxLines * lineH + padY * 2;

    if (doc.y - rowH < doc.margin + 12) {
      startPage(false);
    }

    const shaded = r % 2 === 1;
    let x = doc.margin;
    for (let c = 0; c < opts.columns.length; c++) {
      if (shaded) {
        doc.rectFill(x, doc.y - rowH, colWidths[c], rowH, 0.97, 0.98, 0.995);
      }
      doc.rectStroke(x, doc.y - rowH, colWidths[c], rowH, 0.86, 0.89, 0.93, 0.35);
      const lines = wrapped[c];
      for (let li = 0; li < lines.length; li++) {
        doc.text(lines[li], x + padX, doc.y - padY - 6.8 - li * lineH, fontSize, false, 0.08, 0.11, 0.18);
      }
      x += colWidths[c];
    }
    doc.y -= rowH;
  }

  return doc.toBlob(opts.footerLeft);
}

/**
 * Generate a clean Family-Wise PDF report (each family grouped under its own heading).
 */
export function generateFamilyReportPDF(opts) {
  const orientation = opts.orientation || 'portrait';
  const doc = new PDFBuilder(orientation, 30);
  const nowStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const cols = [
    { header: 'Sl No', weight: 0.7 },
    { header: 'Elector Name', weight: 2.3 },
    { header: 'Relation / Relative', weight: 2.3 },
    { header: 'Gender', weight: 0.85 },
    { header: 'Age', weight: 0.55 },
    { header: 'EPIC No', weight: 1.7 },
    { header: 'Mobile / Remark', weight: 1.5 },
  ];
  const totalW = cols.reduce((a, c) => a + c.weight, 0);
  const cw = cols.map((c) => (c.weight / totalW) * doc.contentW);

  function startPage() {
    doc.newPage();
    doc.drawBanner(opts.title, opts.subtitle || '', `Generated: ${nowStr}`);
  }

  startPage();

  for (const group of opts.families) {
    const members = group.members || [];
    const estHeight = 20 + 15 + Math.min(members.length, 4) * 14;
    if (doc.y - estHeight < doc.margin + 16) startPage();

    // Family header strip
    const fh = 19;
    doc.rectFill(doc.margin, doc.y - fh, doc.contentW, fh, 0.88, 0.93, 0.99);
    doc.rectStroke(doc.margin, doc.y - fh, doc.contentW, fh, 0.58, 0.72, 0.92, 0.5);
    const fTitle = `House #${group.family.houseNo || '-'} | Ward ${group.family.wardNo || '-'} | ${group.family.id} | Fam Sl: ${group.family.familySerialNo || '-'}`;
    const fMeta = `Members: ${members.length} (M:${group.male} / F:${group.female}) | Head: ${group.headName || '-'}`;
    doc.text(fTitle, doc.margin + 6, doc.y - 12.5, 7.6, true, 0.11, 0.25, 0.56);
    const mW = fMeta.length * 3.85;
    if (mW < doc.contentW * 0.48) {
      doc.text(fMeta, doc.margin + doc.contentW - mW - 6, doc.y - 12.5, 7.0, false, 0.2, 0.3, 0.45);
    }
    doc.y -= fh;

    // Table column header
    const hh = 14;
    let hx = doc.margin;
    for (let c = 0; c < cols.length; c++) {
      doc.rectFill(hx, doc.y - hh, cw[c], hh, 0.95, 0.96, 0.98);
      doc.rectStroke(hx, doc.y - hh, cw[c], hh, 0.78, 0.82, 0.88, 0.35);
      doc.text(cols[c].header, hx + 4, doc.y - 9.8, 6.6, true, 0.28, 0.33, 0.41);
      hx += cw[c];
    }
    doc.y -= hh;

    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      const rh = 13.5;
      if (doc.y - rh < doc.margin + 12) startPage();
      const cells = [
        m.serialNo || '-',
        `${m.name || ''}${m.id === group.family.headVoterId ? ' (Head)' : ''}`.slice(0, 34),
        `${m.relationType ? m.relationType + ': ' : ''}${m.relativeName || ''}`.slice(0, 34),
        m.gender || '-',
        m.age !== null && m.age !== undefined ? String(m.age) : '-',
        m.epicNo || 'No EPIC',
        m.mobile || m.remarks || '-',
      ];
      let x = doc.margin;
      for (let c = 0; c < cols.length; c++) {
        if (i % 2 === 1) doc.rectFill(x, doc.y - rh, cw[c], rh, 0.98, 0.985, 0.995);
        doc.rectStroke(x, doc.y - rh, cw[c], rh, 0.86, 0.89, 0.93, 0.3);
        doc.text(cells[c], x + 3.5, doc.y - 9.4, 6.9, false, 0.08, 0.11, 0.18);
        x += cw[c];
      }
      doc.y -= rh;
    }
    doc.y -= 8;
  }

  return doc.toBlob(opts.footerLeft);
}
