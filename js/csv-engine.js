// Pure-JS RFC 4180 CSV Parser & Generator (100% Offline, UTF-8 BOM for Excel compatibility)

export function parseCSV(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur);
        cur = '';
      } else if (ch === '\r') {
        // skip CR
      } else if (ch === '\n') {
        row.push(cur);
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  row.push(cur);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);

  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map((h) => h.trim());
  const data = rows.slice(1);
  return { headers, rows: data };
}

function csvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateCSV(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(csvCell).join(','));
  }
  // UTF-8 BOM ensures Excel opens names/symbols cleanly
  return '\uFEFF' + lines.join('\r\n');
}

export function voterExportHeaders() {
  return [
    'BOOTH NUMBER',
    'VILLAGE',
    'VOTER SL NO',
    'Family Serial No',
    'FAMILY ID',
    'HOUSE NUMBER',
    'ELECTOR NAME',
    'RELATION',
    'RELATIVE NAME',
    'RELATIONSHIP TO HEAD',
    'EPIC NO',
    'GENDER',
    'AGE',
    'WARD NO',
    'ADDRESS',
    'MOBILE NO',
    'REMARK',
  ];
}

export function voterToExportRow(v) {
  return [
    v.boothNo || '',
    v.village || '',
    v.serialNo || '',
    v.familySerialNo || '',
    v.familyId || '',
    v.houseNo || '',
    v.name || '',
    v.relationType || '',
    v.relativeName || '',
    v.relationshipToHead || '',
    v.epicNo || '',
    v.gender || '',
    v.age ?? '',
    v.wardNo || '',
    v.address || '',
    v.mobile || '',
    v.remarks || '',
  ];
}
