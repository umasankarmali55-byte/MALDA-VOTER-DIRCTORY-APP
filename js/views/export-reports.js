// Export, Reports & Backup Center
// 100% Offline: Excel (.xlsx), CSV (.csv), Genuine PDF (A4 Portrait/Landscape), Print, 10 Analytical Reports, Encrypted JSON Backup/Restore

import { state, computeStats, getUniqueWards, getUniqueBooths, loadAllData, updateSettings } from '../state.js';
import {
  exportDatabasePayload,
  validateBackupPayload,
  restoreDatabasePayload,
  saveAutoLocalBackup,
  getAll,
} from '../db.js';
import { encryptBackupObject, decryptBackupObject, isEncryptedBackup } from '../crypto-backup.js';
import { generateCSV, voterExportHeaders, voterToExportRow } from '../csv-engine.js';
import { generateXLSX } from '../xlsx-engine.js';
import { generateTablePDF, generateFamilyReportPDF } from '../pdf-engine.js';
import { getFilteredVoters } from './voters.js';
import { buildFamilyGroups } from './families.js';
import { ICONS, escapeHtml, fileStamp, downloadBlob, formatDateTime, naturalCompare } from '../utils.js';
import { printReport } from '../modals.js';

export function renderExportReports(container, { toast }) {
  const tab = state.reportTab || 'export';
  const stats = computeStats();
  const wards = getUniqueWards();
  const booths = getUniqueBooths();
  const defaultOri = state.settings.defaultPrintLayout || 'portrait';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Export, Reports & Backup</h2>
        <p class="page-subtitle">All Excel, CSV, PDF, Print, and Backup tools work 100% offline.</p>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${tab === 'export' ? 'active' : ''}" data-tab="export">${ICONS.download} Export & Print</button>
      <button class="tab-btn ${tab === 'reports' ? 'active' : ''}" data-tab="reports">${ICONS.fileText} Analytical Reports (10)</button>
      <button class="tab-btn ${tab === 'backup' ? 'active' : ''}" data-tab="backup">${ICONS.shield} Backup & Restore</button>
    </div>

    <div id="er-body"></div>
  `;

  container.querySelectorAll('[data-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      state.reportTab = b.dataset.tab;
      renderExportReports(container, { toast });
    });
  });

  const body = container.querySelector('#er-body');

  // ==================== TAB 1: EXPORT & PRINT ====================
  if (tab === 'export') {
    const filteredList = getFilteredVoters().list;
    const selectedVoters = state.voters.filter((v) => state.selectedVoterIds.has(v.id));

    body.innerHTML = `
      <div class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">Scope & Page Options</h3>
          <div class="flex gap-2 flex-wrap">
            <select class="input-inline" id="exp-ward">
              <option value="">Select Ward (for Ward Export)</option>
              ${wards.map((w) => `<option value="${escapeHtml(w)}">Ward ${escapeHtml(w)}</option>`).join('')}
            </select>
            <select class="input-inline" id="exp-booth">
              <option value="">Select Booth (for Booth Export)</option>
              ${booths.map((b) => `<option value="${escapeHtml(b)}">Booth ${escapeHtml(b)}</option>`).join('')}
            </select>
            <select class="input-inline" id="exp-ori">
              <option value="portrait" ${defaultOri === 'portrait' ? 'selected' : ''}>A4 Portrait</option>
              <option value="landscape" ${defaultOri === 'landscape' ? 'selected' : ''}>A4 Landscape</option>
            </select>
          </div>
        </div>
      </div>

      <h3 class="mb-2" style="margin-top:0;">A. Voter Directory Export</h3>
      <div class="action-tiles mb-4">
        <button class="action-tile" id="ex-all-xlsx"><strong>${ICONS.download} All Voters (.xlsx)</strong><span>${state.voters.length} voters · Styled Excel workbook</span></button>
        <button class="action-tile" id="ex-all-csv"><strong>${ICONS.download} All Voters (.csv)</strong><span>${state.voters.length} voters · UTF-8 BOM CSV</span></button>
        <button class="action-tile" id="ex-filt-xlsx"><strong>${ICONS.download} Filtered Voters (.xlsx)</strong><span>${filteredList.length} currently filtered voter(s)</span></button>
        <button class="action-tile" id="ex-sel-xlsx" ${selectedVoters.length ? '' : 'disabled'}><strong>${ICONS.download} Selected Voters (.xlsx)</strong><span>${selectedVoters.length} voter(s) selected</span></button>
        <button class="action-tile" id="ex-ward-xlsx"><strong>${ICONS.download} Ward-wise Export (.xlsx)</strong><span>Uses selected Ward above (or multi-sheet all wards)</span></button>
        <button class="action-tile" id="ex-booth-xlsx"><strong>${ICONS.download} Booth-wise Export (.xlsx)</strong><span>Uses selected Booth above (or all booths)</span></button>
      </div>

      <h3 class="mb-2">B. Family Export</h3>
      <div class="action-tiles mb-4">
        <button class="action-tile" id="ex-fam-summary-xlsx"><strong>${ICONS.home} All Families Summary (.xlsx)</strong><span>${state.families.length} families with head & counts</span></button>
        <button class="action-tile" id="ex-fam-members-xlsx"><strong>${ICONS.users} Family-wise Member List (.xlsx)</strong><span>Multi-sheet: Summary + All Members</span></button>
        <button class="action-tile" id="ex-fam-sel-xlsx" ${state.selectedFamilyIds.size ? '' : 'disabled'}><strong>${ICONS.home} Selected Families (.xlsx)</strong><span>${state.selectedFamilyIds.size} family/families selected</span></button>
        <button class="action-tile" id="ex-fam-csv"><strong>${ICONS.download} All Families (.csv)</strong><span>Household & head directory CSV</span></button>
      </div>

      <h3 class="mb-2">C. Offline PDF Reports (A4 Portrait / Landscape)</h3>
      <div class="action-tiles mb-4">
        <button class="action-tile" id="pdf-all"><strong>${ICONS.fileText} Complete Voter Directory PDF</strong><span>Repeated headers & page numbers</span></button>
        <button class="action-tile" id="pdf-families"><strong>${ICONS.fileText} Family-wise Voter List PDF</strong><span>Grouped nicely by household</span></button>
        <button class="action-tile" id="pdf-ward"><strong>${ICONS.fileText} Ward-wise Voter List PDF</strong><span>Uses selected Ward (or all)</span></button>
        <button class="action-tile" id="pdf-booth"><strong>${ICONS.fileText} Booth-wise Voter List PDF</strong><span>Uses selected Booth (or all)</span></button>
        <button class="action-tile" id="pdf-gender"><strong>${ICONS.fileText} Male / Female Statistics PDF</strong><span>Ward & Booth demographic summary</span></button>
      </div>

      <h3 class="mb-2">D. Print-Friendly Interface</h3>
      <div class="action-tiles">
        <button class="action-tile" id="pr-all-fam"><strong>${ICONS.printer} Print All Families</strong><span>Grouped A4 household roll</span></button>
        <button class="action-tile" id="pr-ward"><strong>${ICONS.printer} Print Ward-wise List</strong><span>Selected ward households</span></button>
        <button class="action-tile" id="pr-booth"><strong>${ICONS.printer} Print Booth-wise List</strong><span>Selected booth roll</span></button>
        <button class="action-tile" id="pr-filtered"><strong>${ICONS.printer} Print Filtered Voters</strong><span>${filteredList.length} filtered voter(s)</span></button>
      </div>
    `;

    const getOri = () => body.querySelector('#exp-ori').value;
    const getWard = () => body.querySelector('#exp-ward').value;
    const getBooth = () => body.querySelector('#exp-booth').value;

    const allGroups = () => buildFamilyGroups(
      [...state.families].sort((a, b) => naturalCompare(a.wardNo, b.wardNo) || naturalCompare(a.houseNo, b.houseNo))
    );

    const familySummarySheet = (groups) => ({
      name: 'Families Summary',
      headers: ['Family ID', 'House No', 'Family Serial', 'Ward', 'Booth', 'Village', 'Family Head', 'Total Members', 'Male', 'Female', 'Other', 'Notes'],
      rows: groups.map((g) => [
        g.family.id, g.family.houseNo, g.family.familySerialNo, g.family.wardNo, g.family.boothNo,
        g.family.village, g.headName, g.members.length, g.male, g.female, g.other, g.family.notes || '',
      ]),
    });

    // Voter Exports
    body.querySelector('#ex-all-xlsx').addEventListener('click', () => {
      const blob = generateXLSX([{ name: 'All Voters', headers: voterExportHeaders(), rows: state.voters.map(voterToExportRow) }]);
      downloadBlob(blob, `malda_all_voters_${fileStamp()}.xlsx`);
      toast(`Exported ${state.voters.length} voters to Excel`, 'success');
    });
    body.querySelector('#ex-all-csv').addEventListener('click', () => {
      const csv = generateCSV(voterExportHeaders(), state.voters.map(voterToExportRow));
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `malda_all_voters_${fileStamp()}.csv`);
      toast(`Exported ${state.voters.length} voters to CSV`, 'success');
    });
    body.querySelector('#ex-filt-xlsx').addEventListener('click', () => {
      const blob = generateXLSX([{ name: 'Filtered Voters', headers: voterExportHeaders(), rows: filteredList.map(voterToExportRow) }]);
      downloadBlob(blob, `malda_filtered_voters_${fileStamp()}.xlsx`);
      toast(`Exported ${filteredList.length} filtered voters`, 'success');
    });
    body.querySelector('#ex-sel-xlsx')?.addEventListener('click', () => {
      const blob = generateXLSX([{ name: 'Selected Voters', headers: voterExportHeaders(), rows: selectedVoters.map(voterToExportRow) }]);
      downloadBlob(blob, `malda_selected_voters_${fileStamp()}.xlsx`);
      toast(`Exported ${selectedVoters.length} selected voters`, 'success');
    });
    body.querySelector('#ex-ward-xlsx').addEventListener('click', () => {
      const w = getWard();
      if (w) {
        const list = state.voters.filter((v) => String(v.wardNo) === w);
        downloadBlob(generateXLSX([{ name: `Ward ${w}`, headers: voterExportHeaders(), rows: list.map(voterToExportRow) }]), `malda_ward_${w}_${fileStamp()}.xlsx`);
        toast(`Exported Ward ${w} (${list.length} voters)`, 'success');
      } else {
        const sheets = wards.map((wn) => ({
          name: `Ward ${wn}`,
          headers: voterExportHeaders(),
          rows: state.voters.filter((v) => String(v.wardNo) === wn).map(voterToExportRow),
        }));
        downloadBlob(generateXLSX(sheets), `malda_ward_wise_${fileStamp()}.xlsx`);
        toast(`Exported ${wards.length} ward sheets to Excel`, 'success');
      }
    });
    body.querySelector('#ex-booth-xlsx').addEventListener('click', () => {
      const b = getBooth();
      const targetBooths = b ? [b] : booths;
      const sheets = targetBooths.map((bn) => ({
        name: `Booth ${bn}`,
        headers: voterExportHeaders(),
        rows: state.voters.filter((v) => String(v.boothNo) === bn).map(voterToExportRow),
      }));
      downloadBlob(generateXLSX(sheets), `malda_booth_${b || 'all'}_${fileStamp()}.xlsx`);
      toast(`Exported booth-wise Excel`, 'success');
    });

    // Family Exports
    body.querySelector('#ex-fam-summary-xlsx').addEventListener('click', () => {
      downloadBlob(generateXLSX([familySummarySheet(allGroups())]), `malda_families_summary_${fileStamp()}.xlsx`);
      toast(`Exported ${state.families.length} families summary`, 'success');
    });
    body.querySelector('#ex-fam-members-xlsx').addEventListener('click', () => {
      const groups = allGroups();
      const memberRows = groups.flatMap((g) => g.members.map(voterToExportRow));
      downloadBlob(generateXLSX([
        familySummarySheet(groups),
        { name: 'Family Members', headers: voterExportHeaders(), rows: memberRows },
      ]), `malda_family_wise_list_${fileStamp()}.xlsx`);
      toast(`Exported family-wise workbook (${groups.length} families)`, 'success');
    });
    body.querySelector('#ex-fam-sel-xlsx')?.addEventListener('click', () => {
      const groups = allGroups().filter((g) => state.selectedFamilyIds.has(g.family.id));
      const memberRows = groups.flatMap((g) => g.members.map(voterToExportRow));
      downloadBlob(generateXLSX([
        familySummarySheet(groups),
        { name: 'Selected Members', headers: voterExportHeaders(), rows: memberRows },
      ]), `malda_selected_families_${fileStamp()}.xlsx`);
      toast(`Exported ${groups.length} selected families`, 'success');
    });
    body.querySelector('#ex-fam-csv').addEventListener('click', () => {
      const sheet = familySummarySheet(allGroups());
      const csv = generateCSV(sheet.headers, sheet.rows);
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `malda_families_${fileStamp()}.csv`);
      toast(`Exported ${state.families.length} families to CSV`, 'success');
    });

    // PDF Exports
    const voterCols = [
      { header: 'Sl', weight: 0.6 },
      { header: 'House', weight: 0.65 },
      { header: 'W', weight: 0.4 },
      { header: 'Elector Name', weight: 2.0 },
      { header: 'Relative', weight: 2.0 },
      { header: 'Gen', weight: 0.65 },
      { header: 'Age', weight: 0.45 },
      { header: 'EPIC No', weight: 1.5 },
      { header: 'Mobile / Remark', weight: 1.3 },
    ];
    const toPdfRows = (list) => list.map((v) => [
      v.serialNo || '-', v.houseNo || '-', v.wardNo || '-', v.name || '',
      `${v.relationType ? v.relationType + ': ' : ''}${v.relativeName || ''}`,
      v.gender || '-', v.age !== null && v.age !== undefined ? String(v.age) : '-',
      v.epicNo || 'No EPIC', v.mobile || v.remarks || '-',
    ]);

    body.querySelector('#pdf-all').addEventListener('click', () => {
      const sorted = [...state.voters].sort((a, b) => naturalCompare(a.wardNo, b.wardNo) || naturalCompare(a.serialNo, b.serialNo));
      const blob = generateTablePDF({
        title: `${state.settings.appName} — Complete Voter Directory`,
        subtitle: `${state.settings.boothInfo} · ${sorted.length} Voters`,
        orientation: getOri(),
        columns: voterCols,
        rows: toPdfRows(sorted),
        summary: [
          { label: 'TOTAL VOTERS', value: String(stats.totalVoters) },
          { label: 'FAMILIES', value: String(stats.totalFamilies) },
          { label: 'MALE', value: String(stats.male) },
          { label: 'FEMALE', value: String(stats.female) },
        ],
      });
      downloadBlob(blob, `malda_voter_directory_${fileStamp()}.pdf`);
      toast('Generated Complete Voter Directory PDF', 'success');
    });

    body.querySelector('#pdf-families').addEventListener('click', () => {
      const groups = allGroups();
      const blob = generateFamilyReportPDF({
        title: `${state.settings.appName} — Family-wise Voter List`,
        subtitle: `${state.settings.boothInfo} · ${groups.length} Families · ${state.voters.length} Voters`,
        orientation: getOri(),
        families: groups,
      });
      downloadBlob(blob, `malda_family_wise_${fileStamp()}.pdf`);
      toast('Generated Family-wise PDF report', 'success');
    });

    body.querySelector('#pdf-ward').addEventListener('click', () => {
      const w = getWard();
      const list = (w ? state.voters.filter((v) => String(v.wardNo) === w) : state.voters)
        .sort((a, b) => naturalCompare(a.wardNo, b.wardNo) || naturalCompare(a.houseNo, b.houseNo) || naturalCompare(a.serialNo, b.serialNo));
      const blob = generateTablePDF({
        title: `${state.settings.appName} — ${w ? `Ward ${w}` : 'All Wards'} Voter List`,
        subtitle: `${state.settings.boothInfo} · ${list.length} Voters`,
        orientation: getOri(),
        columns: voterCols,
        rows: toPdfRows(list),
      });
      downloadBlob(blob, `malda_ward_${w || 'all'}_${fileStamp()}.pdf`);
      toast(`Generated Ward PDF (${list.length} voters)`, 'success');
    });

    body.querySelector('#pdf-booth').addEventListener('click', () => {
      const b = getBooth();
      const list = (b ? state.voters.filter((v) => String(v.boothNo) === b) : state.voters)
        .sort((a, b2) => naturalCompare(a.serialNo, b2.serialNo));
      const blob = generateTablePDF({
        title: `${state.settings.appName} — ${b ? `Booth ${b}` : 'All Booths'} Voter List`,
        subtitle: `${state.settings.boothInfo} · ${list.length} Voters`,
        orientation: getOri(),
        columns: voterCols,
        rows: toPdfRows(list),
      });
      downloadBlob(blob, `malda_booth_${b || 'all'}_${fileStamp()}.pdf`);
      toast(`Generated Booth PDF (${list.length} voters)`, 'success');
    });

    body.querySelector('#pdf-gender').addEventListener('click', () => {
      const rows = stats.wardStats.map((w) => [
        `Ward ${w.ward}`, String(w.families.size), String(w.voters), String(w.male), String(w.female), String(w.other),
        w.voters ? `${((w.male / w.voters) * 100).toFixed(1)}%` : '0%',
        w.voters ? `${((w.female / w.voters) * 100).toFixed(1)}%` : '0%',
      ]);
      rows.push([
        'TOTAL', String(stats.totalFamilies), String(stats.totalVoters), String(stats.male), String(stats.female), String(stats.other),
        stats.totalVoters ? `${((stats.male / stats.totalVoters) * 100).toFixed(1)}%` : '0%',
        stats.totalVoters ? `${((stats.female / stats.totalVoters) * 100).toFixed(1)}%` : '0%',
      ]);
      const blob = generateTablePDF({
        title: `${state.settings.appName} — Male / Female Statistical Report`,
        subtitle: state.settings.boothInfo,
        orientation: 'portrait',
        columns: [
          { header: 'Ward', weight: 1.2 },
          { header: 'Families', weight: 1 },
          { header: 'Total Voters', weight: 1.2 },
          { header: 'Male', weight: 1 },
          { header: 'Female', weight: 1 },
          { header: 'Other', weight: 0.8 },
          { header: 'Male %', weight: 1 },
          { header: 'Female %', weight: 1 },
        ],
        rows,
      });
      downloadBlob(blob, `malda_gender_statistics_${fileStamp()}.pdf`);
      toast('Generated Gender Statistics PDF', 'success');
    });

    // Print
    body.querySelector('#pr-all-fam').addEventListener('click', () => printReport({ title: `${state.settings.appName} — All Families`, subtitle: state.settings.boothInfo, families: allGroups(), orientation: getOri() }));
    body.querySelector('#pr-ward').addEventListener('click', () => {
      const w = getWard();
      const grps = allGroups().filter((g) => !w || String(g.family.wardNo) === w);
      printReport({ title: `${state.settings.appName} — ${w ? `Ward ${w}` : 'All Wards'}`, subtitle: state.settings.boothInfo, families: grps, orientation: getOri() });
    });
    body.querySelector('#pr-booth').addEventListener('click', () => {
      const b = getBooth();
      const grps = allGroups().filter((g) => !b || String(g.family.boothNo) === b);
      printReport({ title: `${state.settings.appName} — ${b ? `Booth ${b}` : 'All Booths'}`, subtitle: state.settings.boothInfo, families: grps, orientation: getOri() });
    });
    body.querySelector('#pr-filtered').addEventListener('click', () => printReport({ title: `${state.settings.appName} — Filtered Voters (${filteredList.length})`, subtitle: state.settings.boothInfo, voters: filteredList, orientation: getOri() }));
    return;
  }

  // ==================== TAB 2: 10 ANALYTICAL REPORTS ====================
  if (tab === 'reports') {
    const reports = [
      {
        id: 'booth',
        title: '1. Booth-wise Statistics',
        headers: ['Booth', 'Families', 'Total Voters', 'Male', 'Female', 'Other'],
        rows: stats.boothStats.map((b) => [b.booth, b.families.size, b.voters, b.male, b.female, b.other]),
      },
      {
        id: 'ward',
        title: '2. Ward-wise Statistics',
        headers: ['Ward', 'Families', 'Total Voters', 'Male', 'Female', 'Other'],
        rows: stats.wardStats.map((w) => [`Ward ${w.ward}`, w.families.size, w.voters, w.male, w.female, w.other]),
      },
      {
        id: 'famsize',
        title: '3. Family-size Analysis',
        headers: ['Family Size Group', 'Number of Families'],
        rows: Object.entries(stats.sizeDist).map(([k, v]) => [k, v]),
      },
      {
        id: 'gender',
        title: '4. Gender-wise Analysis',
        headers: ['Gender', 'Count', 'Percentage'],
        rows: [
          ['Male', stats.male, `${stats.totalVoters ? ((stats.male / stats.totalVoters) * 100).toFixed(1) : 0}%`],
          ['Female', stats.female, `${stats.totalVoters ? ((stats.female / stats.totalVoters) * 100).toFixed(1) : 0}%`],
          ['Other', stats.other, `${stats.totalVoters ? ((stats.other / stats.totalVoters) * 100).toFixed(1) : 0}%`],
        ],
      },
      {
        id: 'age',
        title: '5. Age-group Analysis',
        headers: ['Age Group', 'Voter Count', 'Share %'],
        rows: Object.entries(stats.ageGroups).map(([k, v]) => [k, v, `${stats.totalVoters ? ((v / stats.totalVoters) * 100).toFixed(1) : 0}%`]),
      },
      {
        id: 'dist',
        title: '6. Family Member Distribution (Top 20 Largest)',
        headers: ['Family ID', 'House No', 'Ward', 'Members'],
        rows: buildFamilyGroups(state.families)
          .sort((a, b) => b.members.length - a.members.length)
          .slice(0, 20)
          .map((g) => [g.family.id, g.family.houseNo, g.family.wardNo, g.members.length]),
      },
      {
        id: 'unassigned',
        title: '7. Unassigned Voter Report',
        headers: ['Sl No', 'Name', 'EPIC', 'Ward', 'House'],
        rows: state.voters.filter((v) => !v.familyId).map((v) => [v.serialNo || '-', v.name, v.epicNo || 'No EPIC', v.wardNo, v.houseNo]),
      },
      {
        id: 'dupes',
        title: '8. Duplicate EPIC Voter Report',
        headers: ['EPIC No', 'Voter Name', 'Sl No', 'House', 'Ward'],
        rows: [...stats.dupEpicMap.entries()].flatMap(([epic, ids]) =>
          ids.map((id) => {
            const v = state.voters.find((x) => x.id === id);
            return [epic, v?.name || '', v?.serialNo || '-', v?.houseNo || '-', v?.wardNo || '-'];
          })
        ),
      },
      {
        id: 'recentAdd',
        title: '9. Recently Added Records',
        headers: ['Name', 'EPIC', 'Ward', 'Source', 'Added At'],
        rows: [...state.voters].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 20)
          .map((v) => [v.name, v.epicNo || '-', v.wardNo, v.source || '-', formatDateTime(v.createdAt)]),
      },
      {
        id: 'recentMod',
        title: '10. Recently Modified Records',
        headers: ['Name', 'EPIC', 'Ward', 'Modified At'],
        rows: [...state.voters].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 20)
          .map((v) => [v.name, v.epicNo || '-', v.wardNo, formatDateTime(v.updatedAt)]),
      },
    ];

    body.innerHTML = reports.map((rep) => `
      <div class="card mb-3">
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(rep.title)} <span class="badge badge-neutral">${rep.rows.length} rows</span></h3>
          <div class="flex gap-2">
            <button class="btn btn-sm" data-rx-xlsx="${rep.id}">Excel</button>
            <button class="btn btn-sm" data-rx-csv="${rep.id}">CSV</button>
            <button class="btn btn-sm" data-rx-pdf="${rep.id}">PDF</button>
          </div>
        </div>
        ${rep.rows.length ? `
          <div class="table-wrap" style="border:none;border-radius:0;max-height:260px;">
            <table class="data-table">
              <thead><tr>${rep.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
              <tbody>${rep.rows.slice(0, 12).map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        ` : '<div class="card-body text-sm text-muted">No records in this report.</div>'}
      </div>
    `).join('');

    reports.forEach((rep) => {
      body.querySelector(`[data-rx-xlsx="${rep.id}"]`)?.addEventListener('click', () => {
        downloadBlob(generateXLSX([{ name: rep.id, headers: rep.headers, rows: rep.rows }]), `malda_report_${rep.id}_${fileStamp()}.xlsx`);
        toast(`Exported ${rep.title} to Excel`, 'success');
      });
      body.querySelector(`[data-rx-csv="${rep.id}"]`)?.addEventListener('click', () => {
        downloadBlob(new Blob([generateCSV(rep.headers, rep.rows)], { type: 'text/csv;charset=utf-8' }), `malda_report_${rep.id}_${fileStamp()}.csv`);
        toast(`Exported ${rep.title} to CSV`, 'success');
      });
      body.querySelector(`[data-rx-pdf="${rep.id}"]`)?.addEventListener('click', () => {
        const blob = generateTablePDF({
          title: `${state.settings.appName} — ${rep.title}`,
          subtitle: state.settings.boothInfo,
          orientation: rep.headers.length > 5 ? 'landscape' : 'portrait',
          columns: rep.headers.map((h) => ({ header: h, weight: 1 })),
          rows: rep.rows.map((r) => r.map((c) => String(c ?? ''))),
        });
        downloadBlob(blob, `malda_report_${rep.id}_${fileStamp()}.pdf`);
        toast(`Generated PDF for ${rep.title}`, 'success');
      });
    });
    return;
  }

  // ==================== TAB 3: BACKUP & RESTORE ====================
  body.innerHTML = `
    <div class="callout info">
      <span>${ICONS.shield}</span>
      <div>
        <strong>Local Data Safety:</strong> All records live inside your device's IndexedDB database.
        Clearing browser/site data can remove locally stored records — always keep a downloaded JSON backup.
      </div>
    </div>

    <div class="charts-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">${ICONS.download} Download Full Backup</h3></div>
        <div class="card-body">
          <p class="text-sm text-muted mb-3">Exports all <strong>${state.voters.length}</strong> voters, <strong>${state.families.length}</strong> families, Recycle Bin, history log, and settings.</p>
          <p class="text-xs text-muted mb-3">Last backup: <strong>${escapeHtml(formatDateTime(state.settings.lastBackupAt))}</strong></p>
          <div class="flex flex-col gap-2" style="display:flex;flex-direction:column;gap:10px;">
            <button class="btn btn-primary" id="bk-json">${ICONS.download} Download JSON Backup</button>
            <button class="btn" id="bk-encrypted">${ICONS.shield} Download Password-Encrypted Backup (AES-256)</button>
            <button class="btn" id="bk-snap">${ICONS.restore} Save Local Snapshot Inside App</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">${ICONS.upload} Restore From JSON Backup</h3></div>
        <div class="card-body">
          <p class="text-sm text-muted mb-3">Select a previously downloaded plain or password-encrypted <code>.json</code> backup file. Data is validated before restoration.</p>
          <input type="file" id="bk-file" accept=".json,application/json" hidden/>
          <button class="btn btn-primary" id="bk-restore-btn">${ICONS.upload} Select Backup File to Restore</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">${ICONS.history} Automatic Local Snapshots (${state.backups.length})</h3></div>
      <div class="card-body">
        ${state.backups.length ? state.backups.map((b) => `
          <div class="flex-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
            <div>
              <div class="font-bold">${escapeHtml(formatDateTime(b.createdAt))}</div>
              <div class="text-xs text-muted">${b.counts?.voters || 0} voters · ${b.counts?.families || 0} families</div>
            </div>
            <button class="btn btn-sm" data-snap-restore="${escapeHtml(b.id)}">${ICONS.restore} Restore Snapshot</button>
          </div>
        `).join('') : '<div class="text-sm text-muted">No local snapshots saved yet. Click "Save Local Snapshot Inside App" above.</div>'}
      </div>
    </div>
  `;

  body.querySelector('#bk-json').addEventListener('click', async () => {
    const payload = await exportDatabasePayload();
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `malda_full_backup_${fileStamp()}.json`);
    await updateSettings({ lastBackupAt: new Date().toISOString() });
    toast('Downloaded full JSON backup', 'success');
  });

  body.querySelector('#bk-encrypted').addEventListener('click', async () => {
    const pw = prompt('Enter a strong password to encrypt this backup (remember it — it cannot be recovered):');
    if (!pw || pw.length < 4) { toast('Password must be at least 4 characters.', 'warn'); return; }
    const payload = await exportDatabasePayload();
    const encrypted = await encryptBackupObject(payload, pw);
    downloadBlob(new Blob([JSON.stringify(encrypted)], { type: 'application/json' }), `malda_encrypted_backup_${fileStamp()}.json`);
    await updateSettings({ lastBackupAt: new Date().toISOString() });
    toast('Downloaded AES-256 encrypted backup', 'success');
  });

  body.querySelector('#bk-snap').addEventListener('click', async () => {
    await saveAutoLocalBackup();
    state.backups = (await getAll('backups')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    renderExportReports(container, { toast });
    toast('Saved local backup snapshot in IndexedDB', 'success');
  });

  const fileInput = body.querySelector('#bk-file');
  body.querySelector('#bk-restore-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      let json = JSON.parse(await file.text());
      if (isEncryptedBackup(json)) {
        const pw = prompt('This backup is encrypted. Enter password:');
        if (!pw) return;
        json = await decryptBackupObject(json, pw);
      }
      const check = validateBackupPayload(json);
      if (!check.valid) { toast('Invalid backup: ' + check.errors.join(' '), 'error'); return; }
      const ok = confirm(`Restore backup from "${file.name}"?\n\nVoters: ${check.summary.voters}\nFamilies: ${check.summary.families}\n\nThis will replace current local records.`);
      if (!ok) return;
      await restoreDatabasePayload(json);
      await loadAllData();
      toast('Backup restored successfully!', 'success');
    } catch (err) {
      toast('Restore failed: ' + err.message, 'error');
    }
  });

  body.querySelectorAll('[data-snap-restore]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const snap = state.backups.find((s) => s.id === btn.dataset.snapRestore);
      if (!snap) return;
      if (!confirm(`Restore snapshot from ${formatDateTime(snap.createdAt)} (${snap.counts?.voters || 0} voters)?`)) return;
      await restoreDatabasePayload(snap.payload);
      await loadAllData();
      toast('Restored from local snapshot!', 'success');
    });
  });
}
