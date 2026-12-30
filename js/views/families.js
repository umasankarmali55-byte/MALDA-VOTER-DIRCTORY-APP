// Family Management View — Full Household Grouping, Member Operations, Split, Merge, Head & History

import { state, getUniqueWards, getFamilyMembers, getVoterById, notify } from '../state.js';
import {
  ICONS,
  escapeHtml,
  highlight,
  naturalCompare,
  genderBadge,
  wardBadge,
  fileStamp,
  downloadBlob,
} from '../utils.js';
import { generateXLSX } from '../xlsx-engine.js';
import { voterExportHeaders, voterToExportRow } from '../csv-engine.js';
import {
  openFamilyFormModal,
  openVoterFormModal,
  openVoterDetailsModal,
  openMoveMemberModal,
  confirmRemoveFromFamily,
  confirmDeleteVoter,
  openDeleteFamilyModal,
  openMergeFamiliesModal,
  openSplitFamilyModal,
  openChangeHeadModal,
  openFamilyHistoryModal,
  printReport,
} from '../modals.js';

export function buildFamilyGroups(familyList) {
  const byFam = new Map();
  for (const v of state.voters) {
    if (!v.familyId) continue;
    if (!byFam.has(v.familyId)) byFam.set(v.familyId, []);
    byFam.get(v.familyId).push(v);
  }
  return familyList.map((family) => {
    const members = (byFam.get(family.id) || []).slice().sort((a, b) => {
      if (a.id === family.headVoterId) return -1;
      if (b.id === family.headVoterId) return 1;
      return naturalCompare(a.serialNo, b.serialNo);
    });
    const male = members.filter((m) => m.gender === 'Male').length;
    const female = members.filter((m) => m.gender === 'Female').length;
    const other = members.filter((m) => m.gender === 'Other').length;
    const head = family.headVoterId ? getVoterById(family.headVoterId) : members[0];
    return { family, members, male, female, other, headName: head ? head.name : '—' };
  });
}

export function renderFamilies(container, { toast }) {
  const f = state.familyFilters;
  const wards = getUniqueWards();
  const q = (f.query || '').trim().toLowerCase();

  let allGroups = buildFamilyGroups(state.families);

  // Ward counts for pills
  const wardCounts = {};
  for (const g of allGroups) {
    const w = String(g.family.wardNo || '');
    wardCounts[w] = (wardCounts[w] || 0) + 1;
  }

  let filtered = allGroups.filter((g) => {
    if (f.ward && String(g.family.wardNo) !== String(f.ward)) return false;
    if (f.booth && String(g.family.boothNo) !== String(f.booth)) return false;
    if (q) {
      const famHay = [
        g.family.id,
        g.family.houseNo,
        g.family.familySerialNo,
        g.family.wardNo,
        g.headName,
        ...g.members.map((m) => `${m.name} ${m.epicNo} ${m.serialNo} ${m.relativeName} ${m.mobile}`),
      ].join(' ').toLowerCase();
      if (!famHay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (f.sortBy === 'size') return b.members.length - a.members.length || naturalCompare(a.family.houseNo, b.family.houseNo);
    if (f.sortBy === 'serial') return naturalCompare(a.family.familySerialNo, b.family.familySerialNo);
    if (f.sortBy === 'ward') return naturalCompare(a.family.wardNo, b.family.wardNo) || naturalCompare(a.family.houseNo, b.family.houseNo);
    return naturalCompare(a.family.wardNo, b.family.wardNo) || naturalCompare(a.family.houseNo, b.family.houseNo) || naturalCompare(a.family.familySerialNo, b.family.familySerialNo);
  });

  const shown = filtered.slice(0, f.limit);
  const remaining = Math.max(0, filtered.length - shown.length);
  const selectedCount = state.selectedFamilyIds.size;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Family Management</h2>
        <p class="page-subtitle"><strong>${filtered.length}</strong> families · Organize households, split, merge, move members & manage family heads.</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="fam-merge-btn">${ICONS.merge} Merge Families</button>
        <button class="btn btn-primary btn-mobile-grow" id="fam-add-btn">${ICONS.plus} Add Family</button>
      </div>
    </div>

    <div class="chips-row">
      <button class="chip ${f.ward === '' ? 'active' : ''}" data-ward="">All Wards <span class="chip-count">${allGroups.length}</span></button>
      ${wards.map((w) => `<button class="chip ${f.ward === w ? 'active' : ''}" data-ward="${escapeHtml(w)}">Ward ${escapeHtml(w)} <span class="chip-count">${wardCounts[w] || 0}</span></button>`).join('')}
    </div>

    <div class="toolbar">
      <div class="toolbar-search">
        ${ICONS.search}
        <input id="fam-search" type="search" value="${escapeHtml(f.query)}" placeholder="Search family ID, house no, family head, member name or EPIC..."/>
      </div>
      <select class="input-inline" id="fam-sort" aria-label="Sort families">
        <option value="house" ${f.sortBy === 'house' ? 'selected' : ''}>Ward / House Number</option>
        <option value="serial" ${f.sortBy === 'serial' ? 'selected' : ''}>Family Serial No</option>
        <option value="size" ${f.sortBy === 'size' ? 'selected' : ''}>Largest Families First</option>
      </select>
      <button class="btn btn-sm" id="fam-select-all">${selectedCount === filtered.length && filtered.length > 0 ? 'Clear Selection' : `Select All (${filtered.length})`}</button>
    </div>

    ${selectedCount > 0 ? `
      <div class="selection-bar">
        <span>${selectedCount} family/families selected</span>
        <div class="flex gap-2 flex-wrap">
          <button class="btn" id="fbulk-xlsx">${ICONS.download} Export Excel</button>
          <button class="btn" id="fbulk-print">${ICONS.printer} Print Selected</button>
          <button class="btn" id="fbulk-clear">Clear</button>
        </div>
      </div>
    ` : ''}

    ${!shown.length ? `
      <div class="empty-state">
        <h3>No matching families found</h3>
        <p>Try a different search query or create a new family.</p>
        <button class="btn btn-primary" id="fam-empty-reset">Show All Families</button>
      </div>
    ` : `
      <div class="families-grid">
        ${shown.map((g) => {
          const fam = g.family;
          const sel = state.selectedFamilyIds.has(fam.id);
          const wardCls = fam.wardNo === '2' ? 'ward-2' : fam.wardNo === '3' ? 'ward-3' : fam.wardNo === '4' ? 'ward-4' : '';
          return `
            <article class="family-card ${sel ? 'selected' : ''}">
              <div class="family-card-head ${wardCls}">
                <div class="family-head-left">
                  <input type="checkbox" class="family-check" data-fid="${escapeHtml(fam.id)}" ${sel ? 'checked' : ''} aria-label="Select House ${escapeHtml(fam.houseNo)}"/>
                  <div style="min-width:0;">
                    <div class="family-title-row">
                      <span class="family-house-badge">House #${highlight(fam.houseNo || '-', f.query)}</span>
                      ${wardBadge(fam.wardNo)}
                      <span class="badge badge-neutral mono" style="font-size:0.7rem;">${highlight(fam.id, f.query)}</span>
                    </div>
                    <div class="family-meta">
                      Head: <strong>${highlight(g.headName, f.query)}</strong>
                      ${fam.familySerialNo ? ` · Fam Sl ${escapeHtml(fam.familySerialNo)}` : ''}
                      · Booth ${escapeHtml(fam.boothNo || '-')}
                    </div>
                    <div class="family-stats-mini">
                      <span class="badge badge-blue">${g.members.length} total</span>
                      <span class="badge badge-male">${g.male} M</span>
                      <span class="badge badge-female">${g.female} F</span>
                      ${g.other > 0 ? `<span class="badge badge-other">${g.other} O</span>` : ''}
                    </div>
                  </div>
                </div>
                <button class="btn btn-sm" data-add-member="${escapeHtml(fam.id)}">${ICONS.plus} Member</button>
              </div>

              <ul class="family-members-list">
                ${g.members.length ? g.members.map((m) => {
                  const isHead = m.id === fam.headVoterId;
                  return `
                    <li class="member-row">
                      <div style="min-width:0;flex:1;">
                        <div class="member-name-line">
                          <span class="member-sl">#${escapeHtml(m.serialNo || '-')}</span>
                          <span class="member-name">${highlight(m.name, f.query)}</span>
                          ${isHead ? '<span class="badge badge-blue">Head</span>' : ''}
                          ${m.remarks ? `<span class="badge badge-warn">${escapeHtml(m.remarks)}</span>` : ''}
                        </div>
                        <div class="member-rel">${escapeHtml(m.relationType || '')}: ${highlight(m.relativeName || '-', f.query)}</div>
                        <div class="member-badges">
                          ${m.epicNo ? `<span class="epic-pill">${highlight(m.epicNo, f.query)}</span>` : '<span class="badge badge-neutral">No EPIC</span>'}
                          ${m.mobile ? `<a class="phone-link" href="tel:${escapeHtml(m.mobile)}">${ICONS.phone} ${escapeHtml(m.mobile)}</a>` : ''}
                        </div>
                      </div>
                      <div class="member-right">
                        ${genderBadge(m.gender)}
                        <span class="member-age">${m.age ?? '—'} yrs</span>
                        <div class="member-actions-row">
                          <button class="btn btn-icon btn-ghost" style="width:28px;height:28px;min-height:28px;" data-m-view="${escapeHtml(m.id)}" title="View Details">${ICONS.eye}</button>
                          <button class="btn btn-icon btn-ghost" style="width:28px;height:28px;min-height:28px;" data-m-edit="${escapeHtml(m.id)}" title="Edit Voter">${ICONS.edit}</button>
                          <button class="btn btn-icon btn-ghost" style="width:28px;height:28px;min-height:28px;" data-m-move="${escapeHtml(m.id)}" title="Move to Another Family">${ICONS.move}</button>
                          <button class="btn btn-icon btn-ghost" style="width:28px;height:28px;min-height:28px;" data-m-rmfam="${escapeHtml(m.id)}" title="Remove from Family (Keep Voter Record)">${ICONS.userMinus}</button>
                          <button class="btn btn-icon btn-ghost" style="width:28px;height:28px;min-height:28px;color:var(--danger-text);" data-m-del="${escapeHtml(m.id)}" title="Delete Voter Permanently">${ICONS.trash}</button>
                        </div>
                      </div>
                    </li>
                  `;
                }).join('') : '<li class="member-row"><span class="text-muted text-sm">No members assigned to this family yet.</span></li>'}
              </ul>

              <div class="family-card-foot">
                <div class="flex gap-2 flex-wrap">
                  <button class="btn btn-sm" data-f-edit="${escapeHtml(fam.id)}">${ICONS.edit} Edit</button>
                  <button class="btn btn-sm" data-f-split="${escapeHtml(fam.id)}" ${g.members.length < 2 ? 'disabled' : ''}>${ICONS.split} Split</button>
                  <button class="btn btn-sm" data-f-head="${escapeHtml(fam.id)}" ${g.members.length === 0 ? 'disabled' : ''}>${ICONS.crown} Head</button>
                  <button class="btn btn-sm" data-f-history="${escapeHtml(fam.id)}">${ICONS.history}</button>
                </div>
                <div class="flex gap-2">
                  <button class="btn btn-sm" data-f-print="${escapeHtml(fam.id)}" title="Print Family">${ICONS.printer}</button>
                  <button class="btn btn-sm btn-outline-danger" data-f-del="${escapeHtml(fam.id)}" title="Delete Family">${ICONS.trash}</button>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `}

    ${remaining > 0 ? `
      <div style="text-align:center;margin-top:20px;">
        <button class="btn btn-primary" id="fam-load-more">Load More (${remaining} remaining)</button>
      </div>
    ` : ''}
  `;

  // Wire header controls
  container.querySelector('#fam-add-btn').addEventListener('click', () => openFamilyFormModal());
  container.querySelector('#fam-merge-btn').addEventListener('click', () => openMergeFamiliesModal());
  container.querySelector('#fam-empty-reset')?.addEventListener('click', () => { f.query = ''; f.ward = ''; notify(); });

  let timer;
  container.querySelector('#fam-search').addEventListener('input', (e) => {
    clearTimeout(timer);
    const val = e.target.value;
    timer = setTimeout(() => { f.query = val; f.limit = 36; notify(); }, 180);
  });
  container.querySelector('#fam-sort').addEventListener('change', (e) => { f.sortBy = e.target.value; notify(); });
  container.querySelectorAll('[data-ward]').forEach((b) => {
    b.addEventListener('click', () => { f.ward = b.dataset.ward; f.limit = 36; notify(); });
  });
  container.querySelector('#fam-load-more')?.addEventListener('click', () => { f.limit += 40; notify(); });

  container.querySelector('#fam-select-all').addEventListener('click', () => {
    if (selectedCount === filtered.length && filtered.length > 0) state.selectedFamilyIds.clear();
    else for (const g of filtered) state.selectedFamilyIds.add(g.family.id);
    notify();
  });

  container.querySelectorAll('.family-check').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedFamilyIds.add(cb.dataset.fid);
      else state.selectedFamilyIds.delete(cb.dataset.fid);
      notify();
    });
  });

  // Bulk selected family actions
  container.querySelector('#fbulk-clear')?.addEventListener('click', () => { state.selectedFamilyIds.clear(); notify(); });
  container.querySelector('#fbulk-print')?.addEventListener('click', () => {
    const groups = filtered.filter((g) => state.selectedFamilyIds.has(g.family.id));
    printReport({ title: `${state.settings.appName} — Selected Families (${groups.length})`, subtitle: state.settings.boothInfo, families: groups, orientation: state.settings.defaultPrintLayout });
  });
  container.querySelector('#fbulk-xlsx')?.addEventListener('click', () => {
    const groups = filtered.filter((g) => state.selectedFamilyIds.has(g.family.id));
    const rows = groups.flatMap((g) => g.members.map(voterToExportRow));
    const blob = generateXLSX([{ name: 'Selected Families', headers: voterExportHeaders(), rows }]);
    downloadBlob(blob, `malda_selected_families_${fileStamp()}.xlsx`);
    toast(`Exported ${groups.length} families (${rows.length} voters) to Excel`, 'success');
  });

  // Family card actions
  container.querySelectorAll('[data-add-member]').forEach((b) => {
    b.addEventListener('click', () => {
      const fam = state.families.find((x) => x.id === b.dataset.addMember);
      if (fam) openVoterFormModal(null, { familyId: fam.id, houseNo: fam.houseNo, wardNo: fam.wardNo, boothNo: fam.boothNo, familySerialNo: fam.familySerialNo, village: fam.village });
    });
  });
  container.querySelectorAll('[data-f-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const fam = state.families.find((x) => x.id === b.dataset.fEdit);
      if (fam) openFamilyFormModal(fam);
    });
  });
  container.querySelectorAll('[data-f-split]').forEach((b) => b.addEventListener('click', () => openSplitFamilyModal(b.dataset.fSplit)));
  container.querySelectorAll('[data-f-head]').forEach((b) => b.addEventListener('click', () => openChangeHeadModal(b.dataset.fHead)));
  container.querySelectorAll('[data-f-history]').forEach((b) => b.addEventListener('click', () => openFamilyHistoryModal(b.dataset.fHistory)));
  container.querySelectorAll('[data-f-del]').forEach((b) => b.addEventListener('click', () => openDeleteFamilyModal(b.dataset.fDel)));
  container.querySelectorAll('[data-f-print]').forEach((b) => {
    b.addEventListener('click', () => {
      const grp = allGroups.find((g) => g.family.id === b.dataset.fPrint);
      if (grp) printReport({ title: `Family Report — House #${grp.family.houseNo} (Ward ${grp.family.wardNo})`, subtitle: `${grp.family.id} · Head: ${grp.headName}`, families: [grp], orientation: state.settings.defaultPrintLayout });
    });
  });

  // Member row actions
  container.querySelectorAll('[data-m-view]').forEach((b) => b.addEventListener('click', () => openVoterDetailsModal(b.dataset.mView)));
  container.querySelectorAll('[data-m-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const v = state.voters.find((x) => x.id === b.dataset.mEdit);
      if (v) openVoterFormModal(v);
    });
  });
  container.querySelectorAll('[data-m-move]').forEach((b) => b.addEventListener('click', () => openMoveMemberModal(b.dataset.mMove)));
  container.querySelectorAll('[data-m-rmfam]').forEach((b) => b.addEventListener('click', () => confirmRemoveFromFamily(b.dataset.mRmfam)));
  container.querySelectorAll('[data-m-del]').forEach((b) => b.addEventListener('click', () => confirmDeleteVoter(b.dataset.mDel)));
}
