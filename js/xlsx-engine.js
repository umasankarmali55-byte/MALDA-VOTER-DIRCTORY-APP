// Pure-JS Offline Excel (.xlsx) Writer & Reader (OOXML / ZIP)
// Zero CDN or external library dependencies.
// Supports multi-sheet export with styled blue header row, frozen pane, auto-width.
// Supports importing standard Excel .xlsx files (STORE and DEFLATE via DecompressionStream).

const enc = new TextEncoder();
const dec = new TextDecoder();

// Precomputed CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function xmlEsc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function sanitizeSheetName(name, fallback = 'Sheet') {
  const cleaned = String(name || fallback).replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || fallback).slice(0, 31);
}

/**
 * Minimal ZIP builder using STORE method (universally valid & instant).
 */
function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = typeof f.content === 'string' ? enc.encode(f.content) : f.content;
    const crc = crc32(data);
    const size = data.length;

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0, true);  // flags
    lv.setUint16(8, 0, true);  // method: STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, data);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + data.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function buildWorksheetXml(headers, rows) {
  const colWidths = headers.map((h, ci) => {
    let max = String(h || '').length;
    const sample = Math.min(rows.length, 150);
    for (let r = 0; r < sample; r++) {
      const len = String(rows[r][ci] ?? '').length;
      if (len > max) max = len;
    }
    return Math.min(44, Math.max(10, max + 3));
  });

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  let rowsXml = '';
  // Header row (style index 1 = bold white text on blue fill)
  rowsXml += '<row r="1" ht="22" customHeight="1">';
  for (let c = 0; c < headers.length; c++) {
    const ref = `${colLetter(c)}1`;
    rowsXml += `<c r="${ref}" t="inlineStr" s="1"><is><t>${xmlEsc(headers[c])}</t></is></c>`;
  }
  rowsXml += '</row>';

  for (let r = 0; r < rows.length; r++) {
    const rn = r + 2;
    const row = rows[r];
    rowsXml += `<row r="${rn}">`;
    for (let c = 0; c < headers.length; c++) {
      const val = row[c];
      if (val === null || val === undefined || val === '') continue;
      const ref = `${colLetter(c)}${rn}`;
      const isNum = typeof val === 'number' && Number.isFinite(val);
      if (isNum) {
        rowsXml += `<c r="${ref}" s="2"><v>${val}</v></c>`;
      } else {
        rowsXml += `<c r="${ref}" t="inlineStr" s="2"><is><t>${xmlEsc(val)}</t></is></c>`;
      }
    }
    rowsXml += '</row>';
  }

  const lastRef = `${colLetter(Math.max(0, headers.length - 1))}${Math.max(1, rows.length + 1)}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
  <autoFilter ref="A1:${lastRef}"/>
</worksheet>`;
}

/**
 * Generate a genuine multi-sheet .xlsx Blob.
 * @param {Array<{name: string, headers: string[], rows: Array<Array<any>>}>} sheets
 */
export function generateXLSX(sheets) {
  const safeSheets = sheets.map((s, i) => ({
    name: sanitizeSheetName(s.name, `Sheet${i + 1}`),
    headers: s.headers,
    rows: s.rows,
  }));

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${safeSheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${safeSheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const files = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
    { name: 'xl/styles.xml', content: stylesXml },
  ];

  safeSheets.forEach((s, i) => {
    files.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s.headers, s.rows),
    });
  });

  return buildZip(files);
}

// ---------- OFFLINE XLSX READER ----------

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support DecompressionStream for compressed XLSX files. Please save as CSV or use Chrome/Edge.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readZipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Locate EOCD signature from the end
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Invalid XLSX archive (ZIP directory not found).');

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries = new Map();

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

    const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    entries.set(name, { method, rawSlice });
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  async function getText(path) {
    const entry = entries.get(path);
    if (!entry) return null;
    if (entry.method === 0) return dec.decode(entry.rawSlice);
    if (entry.method === 8) return dec.decode(await inflateRaw(entry.rawSlice));
    throw new Error(`Unsupported ZIP compression method (${entry.method}) inside XLSX.`);
  }

  return { entries, getText };
}

function colRefToIndex(ref) {
  const m = /^([A-Z]+)/i.exec(ref || '');
  if (!m) return 0;
  const s = m[1].toUpperCase();
  let n = 0;
  for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n - 1;
}

/**
 * Parse the first worksheet of an Excel (.xlsx) ArrayBuffer into { headers, rows }.
 */
export async function parseXLSX(arrayBuffer) {
  const zip = await readZipEntries(arrayBuffer);
  const parser = new DOMParser();

  // Shared strings table (optional)
  const sharedStrings = [];
  const ssXml = await zip.getText('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siNodes = ssDoc.getElementsByTagName('si');
    for (let i = 0; i < siNodes.length; i++) {
      const tNodes = siNodes[i].getElementsByTagName('t');
      let text = '';
      for (let j = 0; j < tNodes.length; j++) text += tNodes[j].textContent || '';
      sharedStrings.push(text);
    }
  }

  // Locate first worksheet XML
  let sheetPath = 'xl/worksheets/sheet1.xml';
  if (!zip.entries.has(sheetPath)) {
    for (const k of zip.entries.keys()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(k)) {
        sheetPath = k;
        break;
      }
    }
  }
  const sheetXml = await zip.getText(sheetPath);
  if (!sheetXml) throw new Error('No worksheet found inside Excel file.');

  const doc = parser.parseFromString(sheetXml, 'application/xml');
  const rowNodes = doc.getElementsByTagName('row');
  const matrix = [];
  let maxCols = 0;

  for (let i = 0; i < rowNodes.length; i++) {
    const cellNodes = rowNodes[i].getElementsByTagName('c');
    const rowArr = [];
    for (let j = 0; j < cellNodes.length; j++) {
      const cell = cellNodes[j];
      const ref = cell.getAttribute('r') || '';
      const ci = ref ? colRefToIndex(ref) : j;
      const type = cell.getAttribute('t') || '';
      let val = '';

      if (type === 's') {
        const vNode = cell.getElementsByTagName('v')[0];
        const idx = vNode ? parseInt(vNode.textContent, 10) : -1;
        val = idx >= 0 ? (sharedStrings[idx] ?? '') : '';
      } else if (type === 'inlineStr') {
        const tNodes = cell.getElementsByTagName('t');
        for (let k = 0; k < tNodes.length; k++) val += tNodes[k].textContent || '';
      } else if (type === 'b') {
        const vNode = cell.getElementsByTagName('v')[0];
        val = vNode && vNode.textContent === '1' ? 'TRUE' : 'FALSE';
      } else {
        const vNode = cell.getElementsByTagName('v')[0];
        val = vNode ? (vNode.textContent || '') : '';
      }

      rowArr[ci] = String(val).trim();
      if (ci + 1 > maxCols) maxCols = ci + 1;
    }
    if (rowArr.some((x) => x && x !== '')) {
      matrix.push(rowArr);
    }
  }

  if (!matrix.length) return { headers: [], rows: [] };
  const headers = Array.from({ length: maxCols }, (_, i) => (matrix[0][i] || `Column ${i + 1}`).trim());
  const rows = matrix.slice(1).map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ''));
  return { headers, rows };
}
