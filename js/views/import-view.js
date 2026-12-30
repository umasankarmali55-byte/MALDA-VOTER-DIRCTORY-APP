// Import Wizard View: CSV, Excel (.xlsx), JSON Backup (plain/encrypted), & Local PDF Text Extraction
// Workflow: Select -> Map Columns -> Preview & Validate -> Confirm -> Summary

import { state, importVoterRecords, loadAllData } from '../state.js';
import { validateBackupPayload, restoreDatabasePayload } from '../db.js';
import { isEncryptedBackup, decryptBackupObject } from '../crypto-backup.js';
import { parseCSV } from '../csv-engine.js';
import { parseXLSX } from '../xlsx-engine.js';
import { ICONS, escapeHtml, normalizeEpic, normalizeGender } from '../utils.js';

const TARGET_FIELDS = [
  { key: 'serialNo', label: 'Serial No', match: ['voter sl', 'sl no', 'serial', 'slno'] },
  { key: 'epicNo', label: 'EPIC / Voter ID', match: ['epic', 'voter id', 'card no'] },
  { key: 'name', label: 'Voter Name *', match: ['elector name', 'voter name', 'name'] },
  { key: 'relationType', label: 'Relation Type', match: ['relation'] },
  { key: 'relativeName', label: 'Relative Name', match: ['relative', 'father', 'husband', 'mother'] },
  { key: 'gender', label: 'Gender', match: ['gender', 'sex'] },
  { key: 'age', label: 'Age', match: ['age'] },
  { key: 'houseNo', label: 'House Number', match: ['house'] },
  { key: 'familySerialNo', label: 'Family Serial No', match: ['family serial', 'fam sl'] },
  { key: 'familyId', label: 'Family ID', match: ['family id', 'household id'] },
  { key: 'boothNo', label: 'Booth / Part No', match: ['booth', 'part'] },
  { key: 'wardNo', label: 'Ward No', match: ['ward'] },
  { key: 'village', label: 'Village / Locality', match: ['village', 'locality'] },
  { key: 'address', label: 'Address', match: ['address'] },
  { key: 'mobile', label: 'Mobile No', match: ['mobile', 'phone', 'contact'] },
  { key: 'remarks', label: 'Remarks', match: ['remark', 'note', 'status'] },
];

let wizard = {
  step: 'upload', // upload | map | summary
  fileName: '',
  headers: [],
  rows: [],
  mapping: {},
  skipDuplicates: true,
  fillDownFamily: true,
  summary: null,
  error: '',
};

function stripLeadingZeros(val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  return s;
}

function autoMap(headers) {
  const map = {};
  for (const field of TARGET_FIELDS) {
    const idx = headers.findIndex((h) => {
      const low = h.toLowerCase().trim();
      return field.match.some((m) => low.includes(m));
    });
    if (idx !== -1) map[field.key] = String(idx);
    else map[field.key] = '';
  }
  return map;
}

/**
 * Basic local text extractor for uncompressed/simple text blocks in a PDF or pasted PDF text.
 */
function extractTextFromPdfLines(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = [];
  const epicRe = /\b([A-Z]{3}\d{7}|[A-Z]{2}\/\d{2}\/\d{3}\/\d{6})\b/i;
  for (const line of lines) {
    // Try tab/comma/pipe separated lines first
    if (line.includes('\t')) {
      rows.push(line.split('\t').map((c) => c.trim()));
      continue;
    }
    const epicMatch = epicRe.exec(line);
    if (epicMatch) {
      const parts = line.split(/\s{2,}/).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        rows.push(parts);
      } else {
        rows.push([line.replace(epicMatch[0], '').trim(), epicMatch[0]]);
      }
    }
  }
  return rows;
}

export function renderImport(container, { toast }) {
  const buildMappedRecords = () => {
    const existingEpics = new Set(state.voters.map((v) => normalizeEpic(v.epicNo)).filter(Boolean));
    const seenInFile = new Set();
    const mapped = [];
    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;

    // Fill-down state for Excel sheets where Family Serial No / House No only appear on the first row of each family
    let lastHouseNo = '';
    let lastFamilySerialNo = '';
    let lastFamilyId = '';
    let lastWardNo = '';

    for (const r of wizard.rows) {
      const rec = {};
      for (const f of TARGET_FIELDS) {
        const colIdx = wizard.mapping[f.key];
        rec[f.key] = colIdx !== '' && colIdx !== undefined ? String(r[Number(colIdx)] ?? '').trim() : '';
      }
      rec.gender = normalizeGender(rec.gender) || 'Male';
      rec.epicNo = normalizeEpic(rec.epicNo);
      rec.wardNo = stripLeadingZeros(rec.wardNo);
      rec.houseNo = stripLeadingZeros(rec.houseNo);
      rec.familySerialNo = stripLeadingZeros(rec.familySerialNo);

      if (wizard.fillDownFamily) {
        const hasNewHouse = !!rec.houseNo;
        const hasNewFamSl = !!rec.familySerialNo;
        const hasNewFamId = !!rec.familyId;
        const wardChanged = rec.wardNo && lastWardNo && rec.wardNo !== lastWardNo;

        if (hasNewHouse || hasNewFamSl || hasNewFamId || wardChanged) {
          // New family row started — do NOT carry over an old familySerialNo if this row has a new house number
          if (hasNewHouse) lastHouseNo = rec.houseNo;
          if (hasNewFamSl) lastFamilySerialNo = rec.familySerialNo;
          else if (hasNewHouse || wardChanged) lastFamilySerialNo = '';
          if (hasNewFamId) lastFamilyId = rec.familyId;
          else if (hasNewHouse || hasNewFamSl || wardChanged) lastFamilyId = '';
          if (rec.wardNo) lastWardNo = rec.wardNo;
        } else {
          // Blank family columns -> inherit from the family header row immediately above
          if (!rec.houseNo && lastHouseNo) rec.houseNo = lastHouseNo;
          if (!rec.familySerialNo && lastFamilySerialNo) rec.familySerialNo = lastFamilySerialNo;
          if (!rec.familyId && lastFamilyId) rec.familyId = lastFamilyId;
          if (!rec.wardNo && lastWardNo) rec.wardNo = lastWardNo;
        }
      }

      const reasons = [];
      if (!rec.name) reasons.push('Missing Name');
      if (rec.age && (Number.isNaN(Number(rec.age)) || Number(rec.age) < 18 || Number(rec.age) > 125)) {
        reasons.push('Invalid Age');
      }

      const isDup = rec.epicNo && (existingEpics.has(rec.epicNo) || seenInFile.has(rec.epicNo));
      if (rec.epicNo) seenInFile.add(rec.epicNo);

      if (reasons.length) invalidCount++;
      else validCount++;
      if (isDup) duplicateCount++;

      mapped.push({ rec, reasons, isDup });
    }
    return { mapped, validCount, invalidCount, duplicateCount };
  };

  if (wizard.step === 'upload') {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Import Voter Data</h2>
          <p class="page-subtitle">Import CSV, Excel (.xlsx), JSON backups, or extracted PDF voter list text — 100% offline. Existing records are never silently overwritten.</p>
        </div>
      </div>

      ${wizard.error ? `<div class="callout danger">${escapeHtml(wizard.error)}</div>` : ''}

      <div class="card mb-4">
        <div class="card-body">
          <div class="drop-zone" id="imp-drop">
            <div style="color:var(--primary-600);margin-bottom:8px;">${ICONS.upload}</div>
            <h3 style="margin:0 0 6px;">Choose or Drop a File Here</h3>
            <p class="text-sm text-muted" style="margin:0 0 14px;">Supports <strong>.csv</strong>, <strong>.xlsx</strong> (Excel), and <strong>.json</strong> (Full / Encrypted Backup)</p>
            <input type="file" id="imp-file" accept=".csv,.xlsx,.json,text/csv,application/json" hidden/>
            <button type="button" class="btn btn-primary" id="imp-browse">${ICONS.upload} Select File</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${ICONS.fileText} Local PDF Voter List Text Extraction</h3>
        </div>
        <div class="card-body">
          <p class="text-sm text-muted mb-3">Paste copied voter list lines (tab-separated, multi-space, or containing EPIC numbers) from any official PDF voter roll to parse, preview, validate, and verify before importing locally.</p>
          <textarea class="form-control mono" id="pdf-paste" rows="5" placeholder="Paste lines copied from PDF voter roll here..."></textarea>
          <div class="flex gap-2 mt-3" style="justify-content:flex-end;">
            <button class="btn btn-primary" id="pdf-parse-btn">${ICONS.check} Parse & Preview Lines</button>
          </div>
        </div>
      </div>
    `;

    const fileInput = container.querySelector('#imp-file');
    const dropZone = container.querySelector('#imp-drop');
    container.querySelector('#imp-browse').addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('click', (e) => { if (e.target.id === 'imp-drop') fileInput.click(); });
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
      if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files[0]) handleFile(e.target.files[0]);
    });

    container.querySelector('#pdf-parse-btn').addEventListener('click', () => {
      const txt = container.querySelector('#pdf-paste').value.trim();
      if (!txt) { toast('Paste some text lines first.', 'warn'); return; }
      const rows = extractTextFromPdfLines(txt);
      if (!rows.length) {
        wizard.error = 'No structured voter lines detected. Try tab-separated columns or CSV format.';
        renderImport(container, { toast });
        return;
      }
      const maxCols = Math.max(...rows.map((r) => r.length));
      const headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`);
      wizard = { step: 'map', fileName: 'Pasted PDF Text', headers, rows, mapping: autoMap(headers), skipDuplicates: true, summary: null, error: '' };
      renderImport(container, { toast });
    });

    async function handleFile(file) {
      wizard.error = '';
      try {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.json')) {
          const text = await file.text();
          let json = JSON.parse(text);
          if (isEncryptedBackup(json)) {
            const pw = prompt('This backup is password-protected. Enter backup password:');
            if (!pw) return;
            json = await decryptBackupObject(json, pw);
          }
          const check = validateBackupPayload(json);
          if (!check.valid) {
            wizard.error = 'Invalid backup file: ' + check.errors.join(' ');
            renderImport(container, { toast });
            return;
          }
          const ok = confirm(`Restore full backup "${file.name}"?\n\nVoters: ${check.summary.voters}\nFamilies: ${check.summary.families}\n\nThis will replace the current local database.`);
          if (!ok) return;
          await restoreDatabasePayload(json);
          await loadAllData();
          toast(`Restored backup (${check.summary.voters} voters, ${check.summary.families} families)`, 'success');
          return;
        }

        let parsed;
        if (lower.endsWith('.xlsx')) {
          const buf = await file.arrayBuffer();
          parsed = await parseXLSX(buf);
        } else {
          const text = await file.text();
          parsed = parseCSV(text);
        }

        if (!parsed.headers.length || !parsed.rows.length) {
          wizard.error = 'No data rows found in the selected file.';
          renderImport(container, { toast });
          return;
        }

        wizard = {
          step: 'map',
          fileName: file.name,
          headers: parsed.headers,
          rows: parsed.rows,
          mapping: autoMap(parsed.headers),
          skipDuplicates: true,
          summary: null,
          error: '',
        };
        renderImport(container, { toast });
      } catch (err) {
        wizard.error = err.message || 'Failed to read file.';
        renderImport(container, { toast });
      }
    }
    return;
  }

  if (wizard.step === 'map') {
    const { mapped, validCount, invalidCount, duplicateCount } = buildMappedRecords();
    const preview = mapped.slice(0, 15);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h2 class="page-title">Map & Validate Import</h2>
          <p class="page-subtitle">File: <strong>${escapeHtml(wizard.fileName)}</strong> · ${wizard.rows.length} rows detected</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="imp-back">Cancel / Choose Another File</button>
          <button class="btn btn-primary" id="imp-confirm" ${validCount === 0 ? 'disabled' : ''}>${ICONS.check} Confirm Import (${validCount} valid)</button>
        </div>
      </div>

      <div class="stats-grid" style="grid-template-columns:repeat(auto-fill,minmax(160px,1fr));">
        <div class="stat-card"><span class="stat-label">Total Rows</span><div class="stat-value">${wizard.rows.length}</div></div>
        <div class="stat-card"><span class="stat-label">Valid Rows</span><div class="stat-value" style="color:var(--success-text);">${validCount}</div></div>
        <div class="stat-card"><span class="stat-label">Duplicate EPICs</span><div class="stat-value" style="color:var(--warn-text);">${duplicateCount}</div></div>
        <div class="stat-card"><span class="stat-label">Invalid Rows</span><div class="stat-value" style="color:var(--danger-text);">${invalidCount}</div></div>
      </div>

      <div class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">1. Map Columns</h3>
          <div class="flex gap-3 flex-wrap">
            <label class="flex gap-2" style="align-items:center;font-size:0.84rem;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="imp-fill-down" ${wizard.fillDownFamily ? 'checked' : ''}/>
              Fill down blank House / Family Serial from row above
            </label>
            <label class="flex gap-2" style="align-items:center;font-size:0.84rem;font-weight:600;cursor:pointer;">
              <input type="checkbox" id="imp-skip-dups" ${wizard.skipDuplicates ? 'checked' : ''}/>
              Skip duplicate EPIC records
            </label>
          </div>
        </div>
        <div class="card-body">
          <div class="form-grid cols-3">
            ${TARGET_FIELDS.map((f) => `
              <div class="form-group">
                <label class="form-label">${escapeHtml(f.label)}</label>
                <select class="form-control map-select" data-key="${f.key}">
                  <option value="">— Ignore —</option>
                  ${wizard.headers.map((h, i) => `<option value="${i}" ${wizard.mapping[f.key] === String(i) ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('')}
                </select>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">2. Preview First ${preview.length} Rows</h3></div>
        <div class="table-wrap" style="border:none;border-radius:0;">
          <table class="data-table">
            <thead>
              <tr><th>Status</th><th>Name</th><th>EPIC</th><th>Sl No</th><th>Gender / Age</th><th>House / Ward</th></tr>
            </thead>
            <tbody>
              ${preview.map((row) => `
                <tr class="${row.reasons.length ? 'row-duplicate' : (row.isDup ? 'row-incomplete' : '')}">
                  <td>
                    ${row.reasons.length ? `<span class="badge badge-danger">${escapeHtml(row.reasons.join(', '))}</span>`
                      : row.isDup ? '<span class="badge badge-warn">Duplicate EPIC</span>'
                      : '<span class="badge badge-green">Valid</span>'}
                  </td>
                  <td class="font-bold">${escapeHtml(row.rec.name || '—')}</td>
                  <td class="mono">${escapeHtml(row.rec.epicNo || '—')}</td>
                  <td class="mono">${escapeHtml(row.rec.serialNo || '—')}</td>
                  <td>${escapeHtml(row.rec.gender)} · ${escapeHtml(row.rec.age || '—')}</td>
                  <td>House #${escapeHtml(row.rec.houseNo || '—')} · W${escapeHtml(row.rec.wardNo || '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('#imp-back').addEventListener('click', () => { wizard.step = 'upload'; renderImport(container, { toast }); });
    container.querySelector('#imp-fill-down').addEventListener('change', (e) => {
      wizard.fillDownFamily = e.target.checked;
      renderImport(container, { toast });
    });
    container.querySelector('#imp-skip-dups').addEventListener('change', (e) => { wizard.skipDuplicates = e.target.checked; });
    container.querySelectorAll('.map-select').forEach((sel) => {
      sel.addEventListener('change', () => {
        wizard.mapping[sel.dataset.key] = sel.value;
        renderImport(container, { toast });
      });
    });
    container.querySelector('#imp-confirm').addEventListener('click', async () => {
      const validRecs = buildMappedRecords().mapped.filter((x) => x.reasons.length === 0).map((x) => x.rec);
      const res = await importVoterRecords(validRecs, { skipDuplicates: wizard.skipDuplicates });
      wizard.summary = { ...res, invalidSkipped: invalidCount };
      wizard.step = 'summary';
      renderImport(container, { toast });
      toast(`Imported ${res.imported} voter(s)!`, 'success');
    });
    return;
  }

  // Summary step
  const s = wizard.summary || { imported: 0, newFamilies: 0, skipped: 0, invalidSkipped: 0 };
  container.innerHTML = `
    <div class="card" style="max-width:640px;margin:24px auto;">
      <div class="card-header"><h3 class="card-title">Import Complete</h3></div>
      <div class="card-body">
        <div class="callout success">Data from <strong>${escapeHtml(wizard.fileName)}</strong> has been processed safely into IndexedDB.</div>
        <div class="kv-grid mb-4">
          <div class="kv-item"><label>Voters Imported</label><span>${s.imported}</span></div>
          <div class="kv-item"><label>New Families Created</label><span>${s.newFamilies}</span></div>
          <div class="kv-item"><label>Duplicates Skipped</label><span>${s.skipped}</span></div>
          <div class="kv-item"><label>Invalid Rows Ignored</label><span>${s.invalidSkipped}</span></div>
        </div>
        <button class="btn btn-primary" id="imp-done">Import Another File</button>
      </div>
    </div>
  `;
  container.querySelector('#imp-done').addEventListener('click', () => {
    wizard = { step: 'upload', fileName: '', headers: [], rows: [], mapping: {}, skipDuplicates: true, summary: null, error: '' };
    renderImport(container, { toast });
  });
}
