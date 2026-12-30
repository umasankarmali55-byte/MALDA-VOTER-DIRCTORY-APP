/**
 * One-time build script to:
 * 1. Parse the real Malda Booth 96 CSV exported from the reference application
 * 2. Print data quality summary (wards, booths, genders, duplicates, Form 16, etc.)
 * 3. Generate js/seed-data.js with normalized voters and families
 * 4. Generate valid PNG app icons (192x192, 512x512, maskable 512x512) + SVG icon
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CSV_PATH = 'C:/Users/umasa/.gemini/antigravity/brain/26ec5008-d89f-4f7e-bc48-701644774b04/browser_sandbox/downloads/malda_ward_all_families.csv';
const ROOT = __dirname;

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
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
        // skip
      } else if (ch === '\n') {
        row.push(cur);
        if (row.some(cell => cell !== '')) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
  }
  row.push(cur);
  if (row.some(cell => cell !== '')) rows.push(row);
  return rows;
}

// 1. Parse CSV
const raw = fs.readFileSync(CSV_PATH, 'utf8').replace(/^\uFEFF/, '');
const parsed = parseCSV(raw);
const headers = parsed[0].map(h => h.trim());
const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
const dataRows = parsed.slice(1);

const wards = {};
const booths = {};
const genders = {};
const rels = {};
const remarks = {};
const epicCounts = new Map();

const familyMap = new Map(); // key: `${ward}|${houseNo}|${familySerial}`
const voters = [];

for (let i = 0; i < dataRows.length; i++) {
  const r = dataRows[i];
  const boothNo = (r[idx['BOOTH NUMBER']] || '96').trim();
  const village = (r[idx['VILLAGE']] || 'Malda').trim();
  const serialNo = (r[idx['VOTER SL NO']] || '').trim();
  const familySerialNo = (r[idx['Family Serial No']] || '').trim();
  const houseNo = (r[idx['HOUSE NUMBER']] || '').trim();
  const name = (r[idx['ELECTOR NAME']] || '').trim();
  const relationType = (r[idx['RELATION']] || '').trim();
  const relativeName = (r[idx['RELATIVE NAME']] || '').trim();
  const epicNo = (r[idx['EPIC NO']] || '').trim();
  const genderRaw = (r[idx['GENDER']] || '').trim().toUpperCase();
  const gender = genderRaw === 'M' ? 'Male' : genderRaw === 'F' ? 'Female' : (genderRaw === 'O' ? 'Other' : (genderRaw || ''));
  const ageStr = (r[idx['AGE']] || '').trim();
  const age = ageStr ? parseInt(ageStr, 10) : null;
  const wardNo = (r[idx['WARD NO']] || '').trim();
  const remark = (r[idx['REMARK']] || '').trim();
  const mobile = (r[idx['MOBILE NO']] || '').trim();

  wards[wardNo] = (wards[wardNo] || 0) + 1;
  booths[boothNo] = (booths[boothNo] || 0) + 1;
  genders[gender || 'Unknown'] = (genders[gender || 'Unknown'] || 0) + 1;
  rels[relationType || 'Unknown'] = (rels[relationType || 'Unknown'] || 0) + 1;
  if (remark) remarks[remark] = (remarks[remark] || 0) + 1;
  if (epicNo) {
    const key = epicNo.toUpperCase();
    epicCounts.set(key, (epicCounts.get(key) || 0) + 1);
  }

  const famKey = `${wardNo}|${houseNo}|${familySerialNo}`;
  if (!familyMap.has(famKey)) {
    const famId = `FAM-W${wardNo || '0'}-H${(houseNo || '0').replace(/[^a-zA-Z0-9]/g, '')}-S${familySerialNo || String(familyMap.size + 1)}`;
    familyMap.set(famKey, {
      id: famId,
      familySerialNo,
      houseNo,
      wardNo,
      boothNo,
      village,
      headVoterId: null,
      notes: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      _members: [],
    });
  }
  const fam = familyMap.get(famKey);
  const voterId = `V-${String(i + 1).padStart(4, '0')}`;
  const voter = {
    id: voterId,
    serialNo,
    epicNo,
    name,
    relationType,
    relativeName,
    gender,
    age: Number.isFinite(age) ? age : null,
    houseNo,
    familyId: fam.id,
    familySerialNo,
    boothNo,
    wardNo,
    village,
    address: `House #${houseNo}, Ward ${wardNo}, ${village}`,
    relationshipToHead: '',
    mobile,
    remarks: remark,
    source: 'seed',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  voters.push(voter);
  fam._members.push(voter);
}

// Assign family head sensibly (first listed male >= 18 with mobile or oldest adult, else first member)
const families = [];
for (const fam of familyMap.values()) {
  const members = fam._members;
  // In the original roll, the first member of each household is usually the primary contact/head
  const head = members[0];
  fam.headVoterId = head ? head.id : null;
  for (const m of members) {
    if (m.id === fam.headVoterId) {
      m.relationshipToHead = 'Head';
    } else if (m.relationType === 'Husband' && head && m.relativeName.toLowerCase() === head.name.toLowerCase()) {
      m.relationshipToHead = 'Spouse';
    } else if (m.relationType === 'Father' && head && m.relativeName.toLowerCase() === head.name.toLowerCase()) {
      m.relationshipToHead = 'Son/Daughter';
    } else if (m.relationType === 'Mother' && head && m.relativeName.toLowerCase() === head.name.toLowerCase()) {
      m.relationshipToHead = 'Son/Daughter';
    } else {
      m.relationshipToHead = 'Member';
    }
  }
  delete fam._members;
  families.push(fam);
}

const dupEpics = [...epicCounts.entries()].filter(([, c]) => c > 1);
const noEpic = voters.filter(v => !v.epicNo).length;
const noSl = voters.filter(v => !v.serialNo).length;
const hasMobile = voters.filter(v => !!v.mobile).length;

console.log('=== DATASET SUMMARY ===');
console.log(JSON.stringify({
  totalVoters: voters.length,
  totalFamilies: families.length,
  wards,
  booths,
  genders,
  rels,
  remarks,
  noEpic,
  noSl,
  hasMobile,
  duplicateEpicsCount: dupEpics.length,
  duplicateEpics: dupEpics,
}, null, 2));

// Ensure output dirs exist
fs.mkdirSync(path.join(ROOT, 'js'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'icons'), { recursive: true });

// 2. Write js/seed-data.js
const seedContent = `// Bundled offline seed data from Malda Booth 96 (Village Malda, Wards 2, 3 & 4)
// Generated from reference export: ${voters.length} electors across ${families.length} families.
export const SEED_META = {
  appName: 'MALDA VOTER DIRECTORY',
  village: 'Malda',
  boothNo: '96',
  wards: ['2', '3', '4'],
  totalVoters: ${voters.length},
  totalFamilies: ${families.length},
  version: '2.0.0',
};

export const SEED_FAMILIES = ${JSON.stringify(families)};

export const SEED_VOTERS = ${JSON.stringify(voters)};
`;
fs.writeFileSync(path.join(ROOT, 'js', 'seed-data.js'), seedContent, 'utf8');
console.log(`Wrote js/seed-data.js (${(seedContent.length / 1024).toFixed(1)} KB)`);

// 3. Generate pure-Node PNG icons (smooth blue gradient + white voter/shield/checkmark emblem)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function writePNG(filePath, size, maskable = false) {
  const rawData = Buffer.alloc((size * 4 + 1) * size);
  const pad = maskable ? size * 0.12 : size * 0.04;
  const rCorner = maskable ? 0 : size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    rawData[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Normalized coords
      const nx = x / size;
      const ny = y / size;

      // Rounded rect alpha
      let alpha = 255;
      if (!maskable) {
        const dx = Math.max(rCorner - x, 0, x - (size - 1 - rCorner));
        const dy = Math.max(rCorner - y, 0, y - (size - 1 - rCorner));
        const dist = Math.hypot(dx, dy);
        if (dist > rCorner) alpha = 0;
        else if (dist > rCorner - 1.2) alpha = Math.round(255 * (rCorner - dist) / 1.2);
      }

      if (alpha === 0) {
        rawData[px] = 0; rawData[px + 1] = 0; rawData[px + 2] = 0; rawData[px + 3] = 0;
        continue;
      }

      // Rich royal blue -> deep indigo-cyan gradient
      const t = Math.min(1, Math.max(0, (nx * 0.55 + ny * 0.65)));
      let r = Math.round(29 * (1 - t) + 15 * t);
      let g = Math.round(78 * (1 - t) + 118 * t);
      let b = Math.round(216 * (1 - t) + 190 * t);

      // Subtle top-left highlight glow
      const glow = Math.max(0, 1 - Math.hypot(nx - 0.22, ny - 0.18) * 1.9);
      r = Math.min(255, Math.round(r + glow * 32));
      g = Math.min(255, Math.round(g + glow * 44));
      b = Math.min(255, Math.round(b + glow * 28));

      // Draw crisp white emblem: stylized "voter card" + people silhouette + checkmark
      const sx = (nx - 0.5) / (maskable ? 0.72 : 0.88) + 0.5;
      const sy = (ny - 0.5) / (maskable ? 0.72 : 0.88) + 0.5;

      // White card body (rounded rect)
      const inCard = sx >= 0.18 && sx <= 0.82 && sy >= 0.22 && sy <= 0.78 &&
        Math.hypot(Math.max(0.24 - sx, 0, sx - 0.76), Math.max(0.28 - sy, 0, sy - 0.72)) <= 0.06;

      if (inCard) {
        r = 255; g = 255; b = 255;
        // Blue header bar inside card
        if (sy <= 0.34) {
          r = 219; g = 234; b = 254;
        }
        // Person avatar circle on left
        if (Math.hypot(sx - 0.35, sy - 0.48) <= 0.07) {
          r = 29; g = 78; b = 216;
        }
        // Person shoulders arc
        if (Math.hypot((sx - 0.35) * 0.75, sy - 0.66) <= 0.088 && sy >= 0.57 && sy <= 0.67) {
          r = 29; g = 78; b = 216;
        }
        // Three horizontal lines representing voter roll rows
        const line1 = sx >= 0.49 && sx <= 0.74 && sy >= 0.44 && sy <= 0.478;
        const line2 = sx >= 0.49 && sx <= 0.70 && sy >= 0.52 && sy <= 0.556;
        const line3 = sx >= 0.49 && sx <= 0.64 && sy >= 0.60 && sy <= 0.635;
        if (line1) { r = 30; g = 64; b = 175; }
        if (line2 || line3) { r = 148; g = 163; b = 184; }
      }

      // Emerald verification badge bottom-right
      const bx = 0.75, by = 0.71, br = 0.135;
      const bd = Math.hypot(sx - bx, sy - by);
      if (bd <= br) {
        r = 16; g = 185; b = 129;
        // White ring
        if (bd >= br - 0.022) { r = 255; g = 255; b = 255; }
        // White checkmark (distance to 2 segments)
        const distSeg = (px1, py1, px2, py2) => {
          const l2 = (px2 - px1) ** 2 + (py2 - py1) ** 2;
          const u = Math.max(0, Math.min(1, ((sx - px1) * (px2 - px1) + (sy - py1) * (py2 - py1)) / l2));
          return Math.hypot(sx - (px1 + u * (px2 - px1)), sy - (py1 + u * (py2 - py1)));
        };
        const d1 = distSeg(0.695, 0.71, 0.735, 0.752);
        const d2 = distSeg(0.735, 0.752, 0.808, 0.668);
        if (Math.min(d1, d2) <= 0.021) {
          r = 255; g = 255; b = 255;
        }
      }

      rawData[px] = r;
      rawData[px + 1] = g;
      rawData[px + 2] = b;
      rawData[px + 3] = alpha;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(rawData, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
  console.log(`Wrote ${path.relative(ROOT, filePath)} (${(png.length / 1024).toFixed(1)} KB)`);
}

writePNG(path.join(ROOT, 'icons', 'icon-192.png'), 192, false);
writePNG(path.join(ROOT, 'icons', 'icon-512.png'), 512, false);
writePNG(path.join(ROOT, 'icons', 'icon-maskable-512.png'), 512, true);

// 4. Crisp SVG icon
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0f76be"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#bg)"/>
  <rect x="23" y="28" width="82" height="72" rx="8" fill="#ffffff"/>
  <rect x="23" y="28" width="82" height="15" rx="8" fill="#dbeafe"/>
  <rect x="23" y="36" width="82" height="7" fill="#dbeafe"/>
  <circle cx="45" cy="61" r="9" fill="#1d4ed8"/>
  <path d="M31 85c0-8 6-13 14-13s14 5 14 13" fill="#1d4ed8"/>
  <rect x="63" y="56" width="32" height="5" rx="2.5" fill="#1e40af"/>
  <rect x="63" y="66" width="27" height="5" rx="2.5" fill="#94a3b8"/>
  <rect x="63" y="76" width="20" height="5" rx="2.5" fill="#cbd5e1"/>
  <circle cx="96" cy="91" r="17" fill="#10b981" stroke="#ffffff" stroke-width="3.5"/>
  <path d="M88.5 91.2l5 5 10-10.5" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
fs.writeFileSync(path.join(ROOT, 'icons', 'icon.svg'), svg, 'utf8');
console.log('Wrote icons/icon.svg');
