// Comprehensive Voter Directory View
// Search, Sort, Filter, Multi-select, Bulk Edit/Delete, Duplicate EPICs, Incomplete Highlights, Table/Cards View

import { state, computeStats, getUniqueWards, getUniqueBooths, notify } from '../state.js';
import {
  ICONS,
  escapeHtml,
  highlight,
  naturalCompare,
  genderBadge,
  wardBadge,
  getIncompleteReasons,
  normalizeEpic,
  fileStamp,
  downloadBlob,
} from '../utils.js';
import { generateCSV, voterExportHeaders, voterToExportRow } from '../csv-engine.js';
import { generateXLSX } from '../xlsx-engine.js';
import {
  openVoterFormModal,
  openVoterDetailsModal,
  confirmDeleteVoter,
  confirmRemoveFromFamily,
  openMoveMemberModal,
  openBulkEditModal,
  confirmBulkDeleteVoters,
  openRecycleBinModal,
  printReport,
} from '../modals.js';

export function getFilteredVoters() {
  const f = state.voterFilters;
  const q = (f.query || '').trim().toLowerCase();
  const dupMap = computeStats().dupEpicMap;

  let list = state.voters.filter((v) => {
    if (f.gender && v.gender !== f.gender) return false;
    if (f.ward && String(v.wardNo) !== String(f.ward)) return false;
    if (f.booth && String(v.boothNo) !== String(f.booth)) return false;
    if (f.familyId && v.familyId !== f.familyId) return false;

    if (f.flag === 'unassigned' && v.familyId) return false;
    if (f.flag === 'noepic' && v.epicNo?.trim()) return false;
    if (f.flag === 'form16' && !(v.remarks || '').toLowerCase().includes('form 16')) return false;
    if (f.flag === 'hasmobile' && !v.mobile?.trim()) return false;
    if (f.flag === 'incomplete' && getIncompleteReasons(v).length === 0) return false;
    if (f.flag === 'duplicate' && !dupMap.has(normalizeEpic(v.epicNo))) return false;

    if (q) {
      const hay = [
        v.name,
        v.epicNo,
        v.serialNo,
        v.houseNo,
        v.relativeName,
        v.familyId,
        v.mobile,
        v.wardNo,
        v.boothNo,
        v.remarks,
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = f.sortDir === 'desc' ? -1 : 1;
  list.sort((a, b) => {
    if (f.sortBy === 'name') return naturalCompare(a.name, b.name) * dir;
    if (f.sortBy === 'age') return ((a.age ?? 999) - (b.age ?? 999)) * dir;
    if (f.sortBy === 'houseNo') return (naturalCompare(a.wardNo, b.wardNo) || naturalCompare(a.houseNo, b.houseNo)) * dir;
    // default: official serialNo
    return naturalCompare(a.serialNo, b.serialNo) * dir;
  });

  return { list, dupMap };
}

export function renderVoters(container, { toast }) {
  const f = state.voterFilters;
  const stats = computeStats();
  const wards = getUniqueWards();
  const booths = getUniqueBooths();
  const { list, dupMap } = getFilteredVoters();

  const totalPages = Math.max(1, Math.ceil(list.length / f.pageSize));
  if (f.page > totalPages) f.page = totalPages;
  const start = (f.page - 1) * f.pageSize;
  const pageItems = list.slice(start, start + f.pageSize);
  const selectedCount = state.selectedVoterIds.size;
  const allPageSelected = pageItems.length > 0 && pageItems.every((v) => state.selectedVoterIds.has(v.id));

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Voter Directory</h2>
        <p class="page-subtitle">Showing <strong>${list.length}</strong> of ${state.voters.length} voters · Official serial numbers are strictly preserved.</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="v-bin">${ICONS.restore} Recycle Bin (${state.deletedVoters.length})</button>
        <button class="btn btn-primary btn-mobile-grow" id="v-add">${ICONS.plus} Add Voter</button>
      </div>
    </div>

    <div class="chips-row">
      <button class="chip ${f.flag === '' ? 'active' : ''}" data-flag="">All Voters <span class="chip-count">${stats.totalVoters}</span></button>
      <button class="chip ${f.flag === 'unassigned' ? 'active' : ''}" data-flag="unassigned">Unassigned <span class="chip-count">${stats.unassigned}</span></button>
      <button class="chip ${f.flag === 'duplicate' ? 'active' : ''}" data-flag="duplicate">Duplicate EPIC <span class="chip-count">${stats.dupVoterCount}</span></button>
      <button class="chip ${f.flag === 'incomplete' ? 'active' : ''}" data-flag="incomplete">Incomplete <span class="chip-count">${stats.incomplete}</span></button>
      <button class="chip ${f.flag === 'form16' ? 'active' : ''}" data-flag="form16">Form 16 <span class="chip-count">${stats.form16}</span></button>
      <button class="chip ${f.flag === 'noepic' ? 'active' : ''}" data-flag="noepic">No EPIC <span class="chip-count">${stats.noEpic}</span></button>
      <button class="chip ${f.flag === 'hasmobile' ? 'active' : ''}" data-flag="hasmobile">Has Mobile <span class="chip-count">${stats.hasMobile}</span></button>
    </div>

    <div class="toolbar">
      <div class="toolbar-search">
        ${ICONS.search}
        <input id="v-search" type="search" value="${escapeHtml(f.query)}" placeholder="Search name, EPIC, serial no, house no, mobile..."/>
      </div>
      <select class="input-inline" id="v-gender" aria-label="Filter by gender">
        <option value="">All Genders</option>
        <option value="Male" ${f.gender === 'Male' ? 'selected' : ''}>Male</option>
        <option value="Female" ${f.gender === 'Female' ? 'selected' : ''}>Female</option>
        <option value="Other" ${f.gender === 'Other' ? 'selected' : ''}>Other</option>
      </select>
      <select class="input-inline" id="v-ward" aria-label="Filter by ward">
        <option value="">All Wards</option>
        ${wards.map((w) => `<option value="${escapeHtml(w)}" ${f.ward === w ? 'selected' : ''}>Ward ${escapeHtml(w)}</option>`).join('')}
      </select>
      <select class="input-inline" id="v-booth" aria-label="Filter by booth">
        <option value="">All Booths</option>
        ${booths.map((b) => `<option value="${escapeHtml(b)}" ${f.booth === b ? 'selected' : ''}>Booth ${escapeHtml(b)}</option>`).join('')}
      </select>
      <select class="input-inline" id="v-sort" aria-label="Sort voters">
        <option value="serialNo:asc" ${f.sortBy === 'serialNo' && f.sortDir === 'asc' ? 'selected' : ''}>Serial No (↑)</option>
        <option value="serialNo:desc" ${f.sortBy === 'serialNo' && f.sortDir === 'desc' ? 'selected' : ''}>Serial No (↓)</option>
        <option value="name:asc" ${f.sortBy === 'name' && f.sortDir === 'asc' ? 'selected' : ''}>Name (A–Z)</option>
        <option value="name:desc" ${f.sortBy === 'name' && f.sortDir === 'desc' ? 'selected' : ''}>Name (Z–A)</option>
        <option value="age:asc" ${f.sortBy === 'age' && f.sortDir === 'asc' ? 'selected' : ''}>Age (Low–High)</option>
        <option value="age:desc" ${f.sortBy === 'age' && f.sortDir === 'desc' ? 'selected' : ''}>Age (High–Low)</option>
        <option value="houseNo:asc" ${f.sortBy === 'houseNo' ? 'selected' : ''}>House No</option>
      </select>
      <button class="btn btn-sm" id="v-view-toggle" title="Toggle Table/Cards view">
        ${f.viewMode === 'table' ? ICONS.grid : ICONS.list} ${f.viewMode === 'table' ? 'Cards' : 'Table'}
      </button>
      ${(f.query || f.gender || f.ward || f.booth || f.flag || f.familyId) ? `<button class="btn btn-sm btn-ghost" id="v-reset">Reset</button>` : ''}
    </div>

    ${selectedCount > 0 ? `
      <div class="selection-bar">
        <span>${selectedCount} voter(s) selected</span>
        <div class="flex gap-2 flex-wrap">
          <button class="btn" id="bulk-select-all">Select All Filtered (${list.length})</button>
          <button class="btn" id="bulk-edit">${ICONS.edit} Bulk Edit</button>
          <button class="btn" id="bulk-xlsx">${ICONS.download} Excel</button>
          <button class="btn" id="bulk-csv">CSV</button>
          <button class="btn" id="bulk-print">${ICONS.printer} Print</button>
          <button class="btn btn-danger" id="bulk-delete">${ICONS.trash} Delete</button>
          <button class="btn" id="bulk-clear">Clear</button>
        </div>
      </div>
    ` : ''}

    ${!pageItems.length ? `
      <div class="empty-state">
        <h3>No matching voters found</h3>
        <p>Try a different search query or reset the active filters.</p>
        <button class="btn btn-primary" id="v-empty-reset">Clear Filters</button>
      </div>
    ` : f.viewMode === 'table' ? `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:36px;"><input type="checkbox" id="v-check-page" ${allPageSelected ? 'checked' : ''} aria-label="Select page"/></th>
              <th>Sl No</th>
              <th>Elector Name</th>
              <th>EPIC No</th>
              <th>Relative</th>
              <th>Gender / Age</th>
              <th>House / Ward</th>
              <th>Family / Status</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${pageItems.map((v) => {
              const inc = getIncompleteReasons(v);
              const isDup = dupMap.has(normalizeEpic(v.epicNo));
              const sel = state.selectedVoterIds.has(v.id);
              return `
                <tr class="${sel ? 'row-selected' : ''} ${isDup ? 'row-duplicate' : (inc.length ? 'row-incomplete' : '')}">
                  <td><input type="checkbox" class="v-row-check" data-id="${escapeHtml(v.id)}" ${sel ? 'checked' : ''}/></td>
                  <td class="mono font-bold">#${highlight(v.serialNo || '-', f.query)}</td>
                  <td>
                    <div class="font-bold">${highlight(v.name, f.query)}</div>
                    ${v.mobile ? `<a class="phone-link mt-2" href="tel:${escapeHtml(v.mobile)}" style="margin-top:3px;font-size:0.71rem;padding:2px 7px;">${ICONS.phone} ${escapeHtml(v.mobile)}</a>` : ''}
                  </td>
                  <td>
                    ${v.epicNo ? `<span class="epic-pill">${highlight(v.epicNo, f.query)}</span>` : '<span class="badge badge-neutral">No EPIC</span>'}
                    ${isDup ? '<div><span class="badge badge-danger" style="margin-top:3px;">Duplicate EPIC</span></div>' : ''}
                  </td>
                  <td>
                    <div class="text-sm">${escapeHtml(v.relationType || '')}: ${highlight(v.relativeName || '-', f.query)}</div>
                  </td>
                  <td>
                    <div class="flex gap-2" style="align-items:center;">${genderBadge(v.gender)} <span class="text-sm font-bold">${v.age ?? '—'}</span></div>
                  </td>
                  <td>
                    <div class="font-bold text-sm">House #${highlight(v.houseNo || '-', f.query)}</div>
                    <div class="flex gap-2 mt-2" style="margin-top:3px;">${wardBadge(v.wardNo)} <span class="text-xs text-muted">B${escapeHtml(v.boothNo || '-')}</span></div>
                  </td>
                  <td>
                    ${v.familyId ? `<span class="badge badge-blue mono" style="font-size:0.69rem;">${escapeHtml(v.familyId)}</span>` : '<span class="badge badge-warn">Unassigned</span>'}
                    ${v.remarks ? `<div><span class="badge badge-warn" style="margin-top:3px;">${escapeHtml(v.remarks)}</span></div>` : ''}
                    ${inc.length ? `<div class="text-xs text-muted" style="margin-top:2px;">Missing: ${escapeHtml(inc.join(', '))}</div>` : ''}
                  </td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button class="btn btn-sm btn-icon btn-ghost" data-view="${escapeHtml(v.id)}" title="View Details">${ICONS.eye}</button>
                    <button class="btn btn-sm btn-icon btn-ghost" data-edit="${escapeHtml(v.id)}" title="Edit Voter">${ICONS.edit}</button>
                    <button class="btn btn-sm btn-icon btn-ghost" data-move="${escapeHtml(v.id)}" title="Move to Family">${ICONS.move}</button>
                    ${v.familyId ? `<button class="btn btn-sm btn-icon btn-ghost" data-rmfam="${escapeHtml(v.id)}" title="Remove from Family (keep voter)">${ICONS.userMinus}</button>` : ''}
                    <button class="btn btn-sm btn-icon btn-ghost" style="color:var(--danger-text);" data-del="${escapeHtml(v.id)}" title="Delete Voter">${ICONS.trash}</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : `
      <div class="voter-cards-grid">
        ${pageItems.map((v) => {
          const inc = getIncompleteReasons(v);
          const isDup = dupMap.has(normalizeEpic(v.epicNo));
          const sel = state.selectedVoterIds.has(v.id);
          return `
            <div class="voter-card ${sel ? 'selected' : ''} ${isDup ? 'duplicate' : (inc.length ? 'incomplete' : '')}">
              <div class="flex-between">
                <div class="flex gap-2" style="align-items:center;">
                  <input type="checkbox" class="v-row-check" data-id="${escapeHtml(v.id)}" ${sel ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--primary-600);"/>
                  <span class="member-sl">#${highlight(v.serialNo || '-', f.query)}</span>
                  <strong style="font-size:0.96rem;">${highlight(v.name, f.query)}</strong>
                </div>
                ${genderBadge(v.gender)}
              </div>
              <div class="text-sm text-muted">${escapeHtml(v.relationType || '')}: ${highlight(v.relativeName || '-', f.query)} · Age: <strong>${v.age ?? '—'}</strong></div>
              <div class="flex flex-wrap gap-2">
                ${v.epicNo ? `<span class="epic-pill">${highlight(v.epicNo, f.query)}</span>` : '<span class="badge badge-neutral">No EPIC</span>'}
                ${wardBadge(v.wardNo)}
                <span class="badge badge-neutral">House #${highlight(v.houseNo || '-', f.query)}</span>
                ${!v.familyId ? '<span class="badge badge-warn">Unassigned</span>' : ''}
                ${isDup ? '<span class="badge badge-danger">Duplicate EPIC</span>' : ''}
                ${v.remarks ? `<span class="badge badge-warn">${escapeHtml(v.remarks)}</span>` : ''}
                ${v.mobile ? `<a class="phone-link" href="tel:${escapeHtml(v.mobile)}">${ICONS.phone} ${escapeHtml(v.mobile)}</a>` : ''}
              </div>
              <div class="flex gap-2 mt-2" style="border-top:1px solid var(--border);padding-top:8px;justify-content:flex-end;">
                <button class="btn btn-sm" data-view="${escapeHtml(v.id)}">${ICONS.eye} View</button>
                <button class="btn btn-sm" data-edit="${escapeHtml(v.id)}">${ICONS.edit} Edit</button>
                <button class="btn btn-sm btn-outline-danger" data-del="${escapeHtml(v.id)}">${ICONS.trash}</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}

    ${list.length > 0 ? `
      <div class="pagination-bar">
        <span>Showing ${start + 1}–${Math.min(start + f.pageSize, list.length)} of ${list.length} voter(s)</span>
        <div class="flex gap-2" style="align-items:center;">
          <button class="btn btn-sm" id="v-prev" ${f.page <= 1 ? 'disabled' : ''}>Prev</button>
          <span class="text-sm font-bold">Page ${f.page} / ${totalPages}</span>
          <button class="btn btn-sm" id="v-next" ${f.page >= totalPages ? 'disabled' : ''}>Next</button>
        </div>
      </div>
    ` : ''}
  `;

  // Wire events
  container.querySelector('#v-add').addEventListener('click', () => openVoterFormModal());
  container.querySelector('#v-bin').addEventListener('click', () => openRecycleBinModal());

  let searchTimer;
  const searchInput = container.querySelector('#v-search');
  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const val = e.target.value;
    searchTimer = setTimeout(() => {
      state.voterFilters.query = val;
      state.voterFilters.page = 1;
      notify();
    }, 180);
  });

  container.querySelector('#v-gender').addEventListener('change', (e) => { f.gender = e.target.value; f.page = 1; notify(); });
  container.querySelector('#v-ward').addEventListener('change', (e) => { f.ward = e.target.value; f.page = 1; notify(); });
  container.querySelector('#v-booth').addEventListener('change', (e) => { f.booth = e.target.value; f.page = 1; notify(); });
  container.querySelector('#v-sort').addEventListener('change', (e) => {
    const [by, dir] = e.target.value.split(':');
    f.sortBy = by; f.sortDir = dir; f.page = 1; notify();
  });
  container.querySelector('#v-view-toggle').addEventListener('click', () => {
    f.viewMode = f.viewMode === 'table' ? 'cards' : 'table';
    notify();
  });

  const resetAll = () => {
    f.query = ''; f.gender = ''; f.ward = ''; f.booth = ''; f.familyId = ''; f.flag = ''; f.page = 1; notify();
  };
  container.querySelector('#v-reset')?.addEventListener('click', resetAll);
  container.querySelector('#v-empty-reset')?.addEventListener('click', resetAll);

  container.querySelectorAll('[data-flag]').forEach((btn) => {
    btn.addEventListener('click', () => { f.flag = btn.dataset.flag; f.page = 1; notify(); });
  });

  container.querySelector('#v-prev')?.addEventListener('click', () => { f.page--; notify(); });
  container.querySelector('#v-next')?.addEventListener('click', () => { f.page++; notify(); });

  // Selection checkboxes
  container.querySelector('#v-check-page')?.addEventListener('change', (e) => {
    for (const v of pageItems) {
      if (e.target.checked) state.selectedVoterIds.add(v.id);
      else state.selectedVoterIds.delete(v.id);
    }
    notify();
  });
  container.querySelectorAll('.v-row-check').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedVoterIds.add(cb.dataset.id);
      else state.selectedVoterIds.delete(cb.dataset.id);
      notify();
    });
  });

  // Bulk bar actions
  container.querySelector('#bulk-select-all')?.addEventListener('click', () => {
    for (const v of list) state.selectedVoterIds.add(v.id);
    notify();
  });
  container.querySelector('#bulk-clear')?.addEventListener('click', () => { state.selectedVoterIds.clear(); notify(); });
  container.querySelector('#bulk-edit')?.addEventListener('click', () => openBulkEditModal([...state.selectedVoterIds]));
  container.querySelector('#bulk-delete')?.addEventListener('click', () => confirmBulkDeleteVoters([...state.selectedVoterIds]));
  container.querySelector('#bulk-csv')?.addEventListener('click', () => {
    const chosen = state.voters.filter((v) => state.selectedVoterIds.has(v.id));
    const csv = generateCSV(voterExportHeaders(), chosen.map(voterToExportRow));
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `malda_selected_voters_${fileStamp()}.csv`);
    toast(`Exported ${chosen.length} selected voters to CSV`, 'success');
  });
  container.querySelector('#bulk-xlsx')?.addEventListener('click', () => {
    const chosen = state.voters.filter((v) => state.selectedVoterIds.has(v.id));
    const blob = generateXLSX([{ name: 'Selected Voters', headers: voterExportHeaders(), rows: chosen.map(voterToExportRow) }]);
    downloadBlob(blob, `malda_selected_voters_${fileStamp()}.xlsx`);
    toast(`Exported ${chosen.length} selected voters to Excel`, 'success');
  });
  container.querySelector('#bulk-print')?.addEventListener('click', () => {
    const chosen = state.voters.filter((v) => state.selectedVoterIds.has(v.id));
    printReport({ title: `${state.settings.appName} — Selected Voters (${chosen.length})`, subtitle: state.settings.boothInfo, voters: chosen, orientation: state.settings.defaultPrintLayout });
  });

  // Row actions
  container.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => openVoterDetailsModal(b.dataset.view)));
  container.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const v = state.voters.find((x) => x.id === b.dataset.edit);
    if (v) openVoterFormModal(v);
  }));
  container.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => openMoveMemberModal(b.dataset.move)));
  container.querySelectorAll('[data-rmfam]').forEach((b) => b.addEventListener('click', () => confirmRemoveFromFamily(b.dataset.rmfam)));
  container.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => confirmDeleteVoter(b.dataset.del)));
}
