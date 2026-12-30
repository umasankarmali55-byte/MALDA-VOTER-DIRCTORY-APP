// Complete Modal & Print Dialog Controller

import {
  state,
  getFamilyById,
  getVoterById,
  getFamilyMembers,
  getUniqueWards,
  addVoter,
  updateVoter,
  bulkUpdateVoters,
  deleteVoter,
  deleteVotersBulk,
  restoreDeletedVoter,
  purgeDeletedVoter,
  emptyRecycleBin,
  addFamily,
  updateFamily,
  removeVoterFromFamily,
  moveVoterToFamily,
  changeFamilyHead,
  deleteFamily,
  mergeFamilies,
  splitFamily,
} from './state.js';
import {
  ICONS,
  escapeHtml,
  validateVoter,
  normalizeEpic,
  formatDateTime,
  genderBadge,
  wardBadge,
  naturalCompare,
  uid,
} from './utils.js';

let modalRoot = null;
let toastHandler = () => {};

export function initModals(rootEl, onToast) {
  modalRoot = rootEl;
  toastHandler = onToast || (() => {});
}

export function closeModal() {
  if (!modalRoot) return;
  modalRoot.innerHTML = '';
  document.body.style.overflow = '';
}

function showModal(html, sizeClass = '') {
  if (!modalRoot) return null;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="active-backdrop">
      <div class="modal ${sizeClass}" role="dialog" aria-modal="true">
        ${html}
      </div>
    </div>
  `;
  document.body.style.overflow = 'hidden';
  const backdrop = modalRoot.querySelector('#active-backdrop');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  const closeBtns = modalRoot.querySelectorAll('[data-close-modal]');
  closeBtns.forEach((b) => b.addEventListener('click', closeModal));
  return modalRoot.querySelector('.modal');
}

function familyOptionsHtml(selectedId = '', excludeId = '') {
  const sorted = [...state.families]
    .filter((f) => f.id !== excludeId)
    .sort((a, b) => naturalCompare(a.wardNo, b.wardNo) || naturalCompare(a.houseNo, b.houseNo) || naturalCompare(a.familySerialNo, b.familySerialNo));
  return sorted
    .map((f) => {
      const cnt = state.voters.filter((v) => v.familyId === f.id).length;
      return `<option value="${escapeHtml(f.id)}" ${f.id === selectedId ? 'selected' : ''}>House #${escapeHtml(f.houseNo || '-')} · Ward ${escapeHtml(f.wardNo || '-')} · ${escapeHtml(f.id)} (${cnt} members)</option>`;
    })
    .join('');
}

// ---------- 1. Add / Edit Voter Modal ----------
export function openVoterFormModal(voter = null, prefill = {}) {
  const isEdit = !!voter;
  const v = voter || {
    serialNo: '',
    epicNo: '',
    name: '',
    relationType: 'Father',
    relativeName: '',
    gender: 'Male',
    age: '',
    houseNo: prefill.houseNo || '',
    familyId: prefill.familyId || '',
    familySerialNo: prefill.familySerialNo || '',
    boothNo: prefill.boothNo || state.settings.defaultBooth || '96',
    wardNo: prefill.wardNo || '',
    village: prefill.village || state.settings.defaultVillage || 'Malda',
    address: '',
    relationshipToHead: prefill.relationshipToHead || 'Member',
    mobile: '',
    remarks: '',
  };

  const wards = getUniqueWards();
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">${isEdit ? 'Edit Voter Record' : 'Add New Voter'}</h2>
        <p class="modal-subtitle">Saved directly to your device's offline IndexedDB database.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal aria-label="Close">${ICONS.x}</button>
    </div>
    <form id="voter-form" class="modal-body">
      <div id="voter-form-error"></div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Voter Name <span class="req">*</span></label>
          <input class="form-control" name="name" required value="${escapeHtml(v.name)}" placeholder="Full elector name"/>
        </div>
        <div class="form-group">
          <label class="form-label">EPIC / Voter ID No</label>
          <input class="form-control mono" name="epicNo" value="${escapeHtml(v.epicNo)}" placeholder="e.g. XAF0172866"/>
        </div>
        <div class="form-group">
          <label class="form-label">Relation Type</label>
          <select class="form-control" name="relationType">
            ${['Father', 'Husband', 'Mother', 'Other'].map((r) => `<option value="${r}" ${v.relationType === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Father's / Husband's / Mother's Name</label>
          <input class="form-control" name="relativeName" value="${escapeHtml(v.relativeName)}" placeholder="Relative name"/>
        </div>
        <div class="form-group">
          <label class="form-label">Gender <span class="req">*</span></label>
          <select class="form-control" name="gender" required>
            <option value="Male" ${v.gender === 'Male' ? 'selected' : ''}>Male</option>
            <option value="Female" ${v.gender === 'Female' ? 'selected' : ''}>Female</option>
            <option value="Other" ${v.gender === 'Other' ? 'selected' : ''}>Other</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Age</label>
          <input class="form-control" type="number" min="18" max="125" name="age" value="${v.age ?? ''}" placeholder="18–125"/>
        </div>
        <div class="form-group">
          <label class="form-label">Official Serial Number</label>
          <input class="form-control mono" name="serialNo" value="${escapeHtml(v.serialNo)}" placeholder="e.g. 727"/>
        </div>
        <div class="form-group">
          <label class="form-label">Mobile Number</label>
          <input class="form-control mono" type="tel" name="mobile" value="${escapeHtml(v.mobile)}" placeholder="10-digit mobile"/>
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Assign to Family / Household</label>
          <select class="form-control" name="familyId">
            <option value="">— Unassigned (No Family) —</option>
            ${familyOptionsHtml(v.familyId)}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Relationship with Family Head</label>
          <select class="form-control" name="relationshipToHead">
            ${['', 'Head', 'Spouse', 'Son/Daughter', 'Father/Mother', 'Brother/Sister', 'Daughter-in-law', 'Son-in-law', 'Grandchild', 'Relative', 'Member'].map((r) => `<option value="${r}" ${v.relationshipToHead === r ? 'selected' : ''}>${r || '— Select —'}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">House Number</label>
          <input class="form-control" name="houseNo" value="${escapeHtml(v.houseNo)}" placeholder="e.g. 12"/>
        </div>
        <div class="form-group">
          <label class="form-label">Ward Number</label>
          <input class="form-control" name="wardNo" list="ward-suggestions" value="${escapeHtml(v.wardNo)}" placeholder="e.g. 2, 3, 4"/>
          <datalist id="ward-suggestions">${wards.map((w) => `<option value="${escapeHtml(w)}">`).join('')}</datalist>
        </div>
        <div class="form-group">
          <label class="form-label">Booth / Part Number</label>
          <input class="form-control" name="boothNo" value="${escapeHtml(v.boothNo)}" placeholder="e.g. 96"/>
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Address</label>
          <input class="form-control" name="address" value="${escapeHtml(v.address)}" placeholder="House #, Ward, Village"/>
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Remarks (Optional)</label>
          <input class="form-control" name="remarks" value="${escapeHtml(v.remarks)}" placeholder="e.g. Form 16, New Member, Shifted"/>
        </div>
      </div>
    </form>
    <div class="modal-footer">
      <button type="button" class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="voter-form" class="btn btn-primary">${ICONS.check} ${isEdit ? 'Save Changes' : 'Save Voter'}</button>
    </div>
  `, 'modal-lg');

  const form = modal.querySelector('#voter-form');
  // Auto-fill house/ward/booth when selecting a family
  form.elements.familyId.addEventListener('change', (e) => {
    const fam = getFamilyById(e.target.value);
    if (fam) {
      if (!form.elements.houseNo.value || !isEdit) form.elements.houseNo.value = fam.houseNo || '';
      if (!form.elements.wardNo.value || !isEdit) form.elements.wardNo.value = fam.wardNo || '';
      if (!form.elements.boothNo.value || !isEdit) form.elements.boothNo.value = fam.boothNo || '';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const errors = validateVoter(data);
    if (errors.length) {
      modal.querySelector('#voter-form-error').innerHTML = `<div class="callout danger">${escapeHtml(errors.join(' '))}</div>`;
      return;
    }
    const normEpic = normalizeEpic(data.epicNo);
    if (normEpic) {
      const dupe = state.voters.find((x) => normalizeEpic(x.epicNo) === normEpic && (!isEdit || x.id !== voter.id));
      if (dupe) {
        const proceed = confirm(`Warning: EPIC "${normEpic}" already belongs to "${dupe.name}" (House #${dupe.houseNo || '-'}). Save anyway?`);
        if (!proceed) return;
      }
    }
    try {
      if (isEdit) {
        await updateVoter(voter.id, data);
        toastHandler(`Updated voter "${data.name}"`, 'success');
      } else {
        await addVoter(data);
        toastHandler(`Added voter "${data.name}"`, 'success');
      }
      closeModal();
    } catch (err) {
      modal.querySelector('#voter-form-error').innerHTML = `<div class="callout danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

// ---------- 2. View Complete Voter Details ----------
export function openVoterDetailsModal(voterId) {
  const v = getVoterById(voterId);
  if (!v) return;
  const fam = v.familyId ? getFamilyById(v.familyId) : null;
  const isHead = fam && fam.headVoterId === v.id;

  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">${escapeHtml(v.name)} ${isHead ? '<span class="badge badge-blue">Family Head</span>' : ''}</h2>
        <p class="modal-subtitle">Serial #${escapeHtml(v.serialNo || '—')} · ${v.epicNo ? escapeHtml(v.epicNo) : 'No EPIC'} · ${escapeHtml(v.id)}</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      <div class="flex flex-wrap gap-2 mb-3">
        ${genderBadge(v.gender)}
        ${wardBadge(v.wardNo)}
        ${v.remarks ? `<span class="badge badge-warn">${escapeHtml(v.remarks)}</span>` : ''}
        ${!v.familyId ? '<span class="badge badge-danger">Unassigned</span>' : ''}
      </div>
      <div class="kv-grid">
        <div class="kv-item"><label>Official Serial No</label><span class="mono">${escapeHtml(v.serialNo || '—')}</span></div>
        <div class="kv-item"><label>EPIC / Voter ID</label><span class="mono">${escapeHtml(v.epicNo || 'No EPIC')}</span></div>
        <div class="kv-item"><label>${escapeHtml(v.relationType || 'Relative')}</label><span>${escapeHtml(v.relativeName || '—')}</span></div>
        <div class="kv-item"><label>Age</label><span>${v.age !== null && v.age !== undefined ? `${v.age} years` : '—'}</span></div>
        <div class="kv-item"><label>House Number</label><span>${escapeHtml(v.houseNo || '—')}</span></div>
        <div class="kv-item"><label>Family ID</label><span class="mono">${escapeHtml(v.familyId || 'Unassigned')}</span></div>
        <div class="kv-item"><label>Relationship to Head</label><span>${escapeHtml(v.relationshipToHead || '—')}</span></div>
        <div class="kv-item"><label>Booth / Ward</label><span>Booth ${escapeHtml(v.boothNo || '—')} · Ward ${escapeHtml(v.wardNo || '—')}</span></div>
        <div class="kv-item"><label>Mobile Number</label><span>${v.mobile ? `<a class="phone-link" href="tel:${escapeHtml(v.mobile)}">${ICONS.phone} ${escapeHtml(v.mobile)}</a>` : '—'}</span></div>
        <div class="kv-item"><label>Remarks</label><span>${escapeHtml(v.remarks || '—')}</span></div>
        <div class="kv-item" style="grid-column:1 / -1;"><label>Address</label><span>${escapeHtml(v.address || '—')}</span></div>
        <div class="kv-item"><label>Created</label><span class="text-sm">${escapeHtml(formatDateTime(v.createdAt))}</span></div>
        <div class="kv-item"><label>Last Modified</label><span class="text-sm">${escapeHtml(formatDateTime(v.updatedAt))}</span></div>
      </div>
    </div>
    <div class="modal-footer" style="justify-content:space-between;">
      <div class="flex gap-2 flex-wrap">
        <button type="button" class="btn btn-sm" id="vd-move">${ICONS.move} Move Family</button>
        ${v.familyId ? `<button type="button" class="btn btn-sm" id="vd-remove-fam">${ICONS.userMinus} Remove from Family</button>` : ''}
        <button type="button" class="btn btn-sm btn-outline-danger" id="vd-delete">${ICONS.trash} Delete Voter</button>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn btn-primary btn-sm" id="vd-edit">${ICONS.edit} Edit</button>
        <button type="button" class="btn btn-sm" data-close-modal>Close</button>
      </div>
    </div>
  `);

  modal.querySelector('#vd-edit').addEventListener('click', () => openVoterFormModal(v));
  modal.querySelector('#vd-move').addEventListener('click', () => openMoveMemberModal(v.id));
  modal.querySelector('#vd-remove-fam')?.addEventListener('click', () => confirmRemoveFromFamily(v.id));
  modal.querySelector('#vd-delete').addEventListener('click', () => confirmDeleteVoter(v.id));
}

// ---------- 3. Remove From Family (DO NOT DELETE VOTER) ----------
export function confirmRemoveFromFamily(voterId) {
  const v = getVoterById(voterId);
  if (!v) return;
  const fam = getFamilyById(v.familyId);
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Remove from Family</h2>
        <p class="modal-subtitle">Keeps the voter record safely in the main directory.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      <div class="callout info">
        <div>
          <strong>"${escapeHtml(v.name)}"</strong> will be removed from <strong>House #${escapeHtml(fam?.houseNo || '-')} (${escapeHtml(fam?.id || '-')})</strong>,
          but their voter record and official serial number (<strong>#${escapeHtml(v.serialNo || '—')}</strong>) will be <strong>kept</strong> as an unassigned voter.
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button class="btn btn-primary" id="confirm-rm-fam">${ICONS.userMinus} Remove from Family</button>
    </div>
  `, 'modal-sm');

  modal.querySelector('#confirm-rm-fam').addEventListener('click', async () => {
    await removeVoterFromFamily(voterId);
    closeModal();
    toastHandler(`Removed "${v.name}" from family (voter kept)`, 'info', { undo: true });
  });
}

// ---------- 4. Delete Voter (Recoverable Recycle Bin + Undo) ----------
export function confirmDeleteVoter(voterId) {
  const v = getVoterById(voterId);
  if (!v) return;
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Delete Voter Record?</h2>
        <p class="modal-subtitle">Other voters' official serial numbers will NOT change.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      <div class="callout danger">
        <div>
          You are deleting <strong>"${escapeHtml(v.name)}"</strong>
          (${v.epicNo ? escapeHtml(v.epicNo) : 'No EPIC'}, Sl #${escapeHtml(v.serialNo || '—')})
          from the voter directory. You can restore it anytime from Undo or the Recycle Bin.
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button class="btn btn-danger" id="confirm-del-voter">${ICONS.trash} Delete Voter</button>
    </div>
  `, 'modal-sm');

  modal.querySelector('#confirm-del-voter').addEventListener('click', async () => {
    await deleteVoter(voterId);
    closeModal();
    toastHandler(`Deleted "${v.name}"`, 'warn', { undo: true });
  });
}

// ---------- 5. Add / Edit Family Modal ----------
export function openFamilyFormModal(family = null) {
  const isEdit = !!family;
  const f = family || {
    id: `FAM-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    houseNo: '',
    familySerialNo: '',
    wardNo: '',
    boothNo: state.settings.defaultBooth || '96',
    village: state.settings.defaultVillage || 'Malda',
    notes: '',
  };
  const wards = getUniqueWards();
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">${isEdit ? 'Edit Family Details' : 'Create New Family / Household'}</h2>
        <p class="modal-subtitle">${isEdit ? escapeHtml(f.id) : 'Create a household group to organize voters.'}</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <form id="family-form" class="modal-body">
      <div id="family-form-error"></div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Family ID <span class="req">*</span></label>
          <input class="form-control mono" name="id" required ${isEdit ? 'readonly' : ''} value="${escapeHtml(f.id)}"/>
        </div>
        <div class="form-group">
          <label class="form-label">House Number <span class="req">*</span></label>
          <input class="form-control" name="houseNo" required value="${escapeHtml(f.houseNo)}" placeholder="e.g. 25"/>
        </div>
        <div class="form-group">
          <label class="form-label">Family Serial No</label>
          <input class="form-control mono" name="familySerialNo" value="${escapeHtml(f.familySerialNo)}" placeholder="e.g. 105"/>
        </div>
        <div class="form-group">
          <label class="form-label">Ward Number <span class="req">*</span></label>
          <input class="form-control" name="wardNo" required list="fam-wards" value="${escapeHtml(f.wardNo)}" placeholder="e.g. 2, 3, 4"/>
          <datalist id="fam-wards">${wards.map((w) => `<option value="${escapeHtml(w)}">`).join('')}</datalist>
        </div>
        <div class="form-group">
          <label class="form-label">Booth / Part Number</label>
          <input class="form-control" name="boothNo" value="${escapeHtml(f.boothNo)}"/>
        </div>
        <div class="form-group">
          <label class="form-label">Village / Locality</label>
          <input class="form-control" name="village" value="${escapeHtml(f.village)}"/>
        </div>
        <div class="form-group form-span-2">
          <label class="form-label">Notes (Optional)</label>
          <textarea class="form-control" name="notes" placeholder="Optional household remarks">${escapeHtml(f.notes || '')}</textarea>
        </div>
      </div>
    </form>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="family-form" class="btn btn-primary">${ICONS.check} ${isEdit ? 'Save Changes' : 'Create Family'}</button>
    </div>
  `);

  const form = modal.querySelector('#family-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      if (isEdit) {
        await updateFamily(family.id, data);
        toastHandler(`Updated family House #${data.houseNo}`, 'success');
      } else {
        if (getFamilyById(data.id.trim())) {
          modal.querySelector('#family-form-error').innerHTML = `<div class="callout danger">Family ID "${escapeHtml(data.id)}" already exists.</div>`;
          return;
        }
        await addFamily(data);
        toastHandler(`Created family House #${data.houseNo}`, 'success');
      }
      closeModal();
    } catch (err) {
      modal.querySelector('#family-form-error').innerHTML = `<div class="callout danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

// ---------- 6. Delete Family (Explicit Retain vs Delete Choice) ----------
export function openDeleteFamilyModal(familyId) {
  const fam = getFamilyById(familyId);
  if (!fam) return;
  const members = getFamilyMembers(familyId);

  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Delete Family — House #${escapeHtml(fam.houseNo || '-')}</h2>
        <p class="modal-subtitle">${escapeHtml(fam.id)} · Ward ${escapeHtml(fam.wardNo || '-')} · ${members.length} member(s)</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      <p class="text-sm mb-3">Choose what should happen to the <strong>${members.length}</strong> voter record(s) currently in this family:</p>
      <label class="checklist-item" style="border:1px solid var(--border);border-radius:10px;margin-bottom:10px;">
        <input type="radio" name="del-fam-mode" value="retain" checked/>
        <div>
          <div class="font-bold">Retain all voter records (Recommended)</div>
          <div class="text-xs text-muted">Deletes only the family grouping. All ${members.length} member(s) stay safely in the Voter Directory as unassigned voters.</div>
        </div>
      </label>
      <label class="checklist-item" style="border:1px solid var(--danger-border);border-radius:10px;background:var(--danger-bg);">
        <input type="radio" name="del-fam-mode" value="delete"/>
        <div>
          <div class="font-bold" style="color:var(--danger-text);">Delete family AND move ${members.length} voter(s) to Recycle Bin</div>
          <div class="text-xs text-muted">All members will be removed from the active directory (recoverable from Recycle Bin).</div>
        </div>
      </label>
    </div>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button class="btn btn-danger" id="confirm-del-fam">${ICONS.trash} Confirm Delete Family</button>
    </div>
  `, 'modal-sm');

  modal.querySelector('#confirm-del-fam').addEventListener('click', async () => {
    const mode = modal.querySelector('input[name="del-fam-mode"]:checked').value;
    await deleteFamily(familyId, mode === 'delete');
    closeModal();
    toastHandler(
      mode === 'delete'
        ? `Deleted family & moved ${members.length} voter(s) to Recycle Bin`
        : `Deleted family & retained ${members.length} voter(s) as unassigned`,
      'warn'
    );
  });
}

// ---------- 7. Move Member Between Families ----------
export function openMoveMemberModal(voterId) {
  const v = getVoterById(voterId);
  if (!v) return;
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Move Member to Family</h2>
        <p class="modal-subtitle">Moving <strong>${escapeHtml(v.name)}</strong> (Sl #${escapeHtml(v.serialNo || '—')}) — official serial number is preserved.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <form id="move-member-form" class="modal-body">
      <div class="form-group mb-3">
        <label class="form-label">Select Target Family <span class="req">*</span></label>
        <select class="form-control" name="targetFamilyId" required>
          <option value="">— Choose a family —</option>
          ${familyOptionsHtml('', v.familyId)}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Relationship with New Family Head</label>
        <select class="form-control" name="relationship">
          ${['Member', 'Spouse', 'Son/Daughter', 'Father/Mother', 'Brother/Sister', 'Daughter-in-law', 'Son-in-law', 'Relative'].map((r) => `<option value="${r}">${r}</option>`).join('')}
        </select>
      </div>
    </form>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="move-member-form" class="btn btn-primary">${ICONS.move} Move Member</button>
    </div>
  `, 'modal-sm');

  modal.querySelector('#move-member-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    if (!data.targetFamilyId) return;
    await moveVoterToFamily(voterId, data.targetFamilyId, data.relationship);
    closeModal();
    toastHandler(`Moved "${v.name}" to selected family`, 'success');
  });
}

// ---------- 8. Merge Two Families ----------
export function openMergeFamiliesModal(preselectedSourceId = '') {
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Merge Two Families</h2>
        <p class="modal-subtitle">All members from the source family will be moved into the target family. Serial numbers are preserved.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <form id="merge-fam-form" class="modal-body">
      <div id="merge-error"></div>
      <div class="form-group mb-3">
        <label class="form-label">Source Family (will be merged & removed) <span class="req">*</span></label>
        <select class="form-control" name="sourceId" required>
          <option value="">— Select source family —</option>
          ${familyOptionsHtml(preselectedSourceId)}
        </select>
      </div>
      <div class="form-group mb-3">
        <label class="form-label">Target Family (keeps all merged members) <span class="req">*</span></label>
        <select class="form-control" name="targetId" required>
          <option value="">— Select target family —</option>
          ${familyOptionsHtml()}
        </select>
      </div>
      <div id="merge-preview" class="callout info hidden"></div>
    </form>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="merge-fam-form" class="btn btn-primary">${ICONS.merge} Merge Families</button>
    </div>
  `);

  const form = modal.querySelector('#merge-fam-form');
  const preview = modal.querySelector('#merge-preview');
  const updatePreview = () => {
    const s = form.elements.sourceId.value;
    const t = form.elements.targetId.value;
    if (s && t && s !== t) {
      const sc = getFamilyMembers(s).length;
      const tc = getFamilyMembers(t).length;
      preview.classList.remove('hidden');
      preview.innerHTML = `Result: Target family will have <strong>${sc + tc} total members</strong> (${tc} existing + ${sc} moved). Source family will be removed.`;
    } else {
      preview.classList.add('hidden');
    }
  };
  form.elements.sourceId.addEventListener('change', updatePreview);
  form.elements.targetId.addEventListener('change', updatePreview);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const s = form.elements.sourceId.value;
    const t = form.elements.targetId.value;
    if (!s || !t || s === t) {
      modal.querySelector('#merge-error').innerHTML = '<div class="callout danger">Please select two different families to merge.</div>';
      return;
    }
    try {
      const target = await mergeFamilies(s, t);
      closeModal();
      toastHandler(`Merged families into House #${target.houseNo}`, 'success');
    } catch (err) {
      modal.querySelector('#merge-error').innerHTML = `<div class="callout danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

// ---------- 9. Advanced Split Family Modal ----------
export function openSplitFamilyModal(sourceFamilyId) {
  const src = getFamilyById(sourceFamilyId);
  if (!src) return;
  const members = getFamilyMembers(sourceFamilyId);
  if (members.length < 2) {
    toastHandler('A family needs at least 2 members to split.', 'warn');
    return;
  }
  const suggestedId = `${src.id}-B`;

  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Split Family — House #${escapeHtml(src.houseNo || '-')}</h2>
        <p class="modal-subtitle">Select members moving to the new household. Original serial numbers are strictly preserved.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <form id="split-form" class="modal-body">
      <div id="split-error"></div>
      <div class="callout info" id="split-summary">
        Select members to move into the new family. (Original has <strong>${members.length}</strong> members.)
      </div>
      <div class="form-label mb-2">1. Select Members Moving to New Family:</div>
      <div class="checklist mb-3">
        ${members.map((m) => `
          <label class="checklist-item">
            <input type="checkbox" name="moveIds" value="${escapeHtml(m.id)}"/>
            <div style="flex:1;min-width:0;">
              <div class="font-bold">${escapeHtml(m.name)} ${m.id === src.headVoterId ? '<span class="badge badge-blue">Head</span>' : ''}</div>
              <div class="text-xs text-muted">Sl #${escapeHtml(m.serialNo || '—')} · ${escapeHtml(m.gender || '')} · ${m.age ?? '—'} yrs · ${escapeHtml(m.epicNo || 'No EPIC')}</div>
            </div>
          </label>
        `).join('')}
      </div>
      <div class="form-label mb-2">2. New Household Details:</div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">New Family ID <span class="req">*</span></label>
          <input class="form-control mono" name="newId" required value="${escapeHtml(suggestedId)}"/>
        </div>
        <div class="form-group">
          <label class="form-label">New House Number <span class="req">*</span></label>
          <input class="form-control" name="newHouseNo" required value="${escapeHtml(src.houseNo ? `${src.houseNo}A` : '')}"/>
        </div>
        <div class="form-group">
          <label class="form-label">New Family Serial No</label>
          <input class="form-control mono" name="newFamilySerialNo" value="${escapeHtml(src.familySerialNo ? `${src.familySerialNo}-B` : '')}"/>
        </div>
        <div class="form-group">
          <label class="form-label">Ward Number</label>
          <input class="form-control" name="newWardNo" value="${escapeHtml(src.wardNo)}"/>
        </div>
      </div>
    </form>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="split-form" class="btn btn-primary">${ICONS.split} Split Family</button>
    </div>
  `, 'modal-lg');

  const form = modal.querySelector('#split-form');
  const summaryEl = modal.querySelector('#split-summary');
  const checkboxes = form.querySelectorAll('input[name="moveIds"]');

  const updateSummary = () => {
    const movingCount = [...checkboxes].filter((c) => c.checked).length;
    const stayingCount = members.length - movingCount;
    summaryEl.innerHTML = `Moving to new family: <strong>${movingCount}</strong> member(s) · Remaining in original family: <strong>${stayingCount}</strong> member(s).`;
  };
  checkboxes.forEach((cb) => cb.addEventListener('change', updateSummary));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const moveIds = [...checkboxes].filter((c) => c.checked).map((c) => c.value);
    if (moveIds.length === 0) {
      modal.querySelector('#split-error').innerHTML = '<div class="callout danger">Select at least 1 member to move into the new family.</div>';
      return;
    }
    if (moveIds.length >= members.length) {
      modal.querySelector('#split-error').innerHTML = '<div class="callout danger">At least 1 member must remain in the original family.</div>';
      return;
    }
    try {
      const newFam = await splitFamily(sourceFamilyId, moveIds, {
        id: form.elements.newId.value.trim(),
        houseNo: form.elements.newHouseNo.value.trim(),
        familySerialNo: form.elements.newFamilySerialNo.value.trim(),
        wardNo: form.elements.newWardNo.value.trim(),
        boothNo: src.boothNo,
        village: src.village,
      });
      closeModal();
      toastHandler(`Split complete! Created ${newFam.id} (House #${newFam.houseNo}) with ${moveIds.length} member(s).`, 'success');
    } catch (err) {
      modal.querySelector('#split-error').innerHTML = `<div class="callout danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

// ---------- 10. Change Family Head ----------
export function openChangeHeadModal(familyId) {
  const fam = getFamilyById(familyId);
  if (!fam) return;
  const members = getFamilyMembers(familyId);
  if (!members.length) return;

  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Change Family Head</h2>
        <p class="modal-subtitle">House #${escapeHtml(fam.houseNo || '-')} (${escapeHtml(fam.id)})</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <form id="head-form" class="modal-body">
      <div class="checklist">
        ${members.map((m) => `
          <label class="checklist-item">
            <input type="radio" name="headId" value="${escapeHtml(m.id)}" ${m.id === fam.headVoterId ? 'checked' : ''}/>
            <div>
              <div class="font-bold">${escapeHtml(m.name)} ${m.id === fam.headVoterId ? '<span class="badge badge-blue">Current Head</span>' : ''}</div>
              <div class="text-xs text-muted">Sl #${escapeHtml(m.serialNo || '—')} · ${escapeHtml(m.gender || '')} · ${m.age ?? '—'} yrs</div>
            </div>
          </label>
        `).join('')}
      </div>
    </form>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="head-form" class="btn btn-primary">${ICONS.crown} Set as Head</button>
    </div>
  `, 'modal-sm');

  modal.querySelector('#head-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const headId = e.target.elements.headId.value;
    if (!headId) return;
    await changeFamilyHead(familyId, headId);
    closeModal();
    toastHandler('Family head updated successfully', 'success');
  });
}

// ---------- 11. Family History & Membership Log ----------
export function openFamilyHistoryModal(familyId) {
  const fam = getFamilyById(familyId);
  if (!fam) return;
  const members = getFamilyMembers(familyId);
  const events = state.history.filter((h) => h.familyId === familyId);

  showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Family History — House #${escapeHtml(fam.houseNo || '-')}</h2>
        <p class="modal-subtitle">${escapeHtml(fam.id)} · ${members.length} current member(s)</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      <h4 class="mb-2" style="margin-top:0;">Current Membership</h4>
      <div class="flex flex-wrap gap-2 mb-4">
        ${members.map((m) => `<span class="badge ${m.id === fam.headVoterId ? 'badge-blue' : 'badge-neutral'}">${escapeHtml(m.name)} ${m.id === fam.headVoterId ? '(Head)' : ''}</span>`).join('') || '<span class="text-muted text-sm">No current members</span>'}
      </div>
      <h4 class="mb-2">Activity Timeline</h4>
      ${events.length ? `
        <div class="timeline">
          ${events.map((ev) => `
            <div class="timeline-item">
              <div><strong>${escapeHtml(ev.action.replace(/_/g, ' '))}:</strong> ${escapeHtml(ev.description)}</div>
              <div class="timeline-time">${escapeHtml(formatDateTime(ev.timestamp))}</div>
            </div>
          `).join('')}
        </div>
      ` : '<div class="text-muted text-sm">No edits recorded yet since initial import.</div>'}
    </div>
    <div class="modal-footer">
      <button class="btn btn-primary" data-close-modal>Close</button>
    </div>
  `);
}

// ---------- 12. Bulk Edit Voters ----------
export function openBulkEditModal(ids) {
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Bulk Edit (${ids.length} Voters)</h2>
        <p class="modal-subtitle">Leave any field blank to keep its existing value unchanged.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <form id="bulk-edit-form" class="modal-body">
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Set Ward Number</label>
          <input class="form-control" name="wardNo" placeholder="Leave blank to keep"/>
        </div>
        <div class="form-group">
          <label class="form-label">Set Booth Number</label>
          <input class="form-control" name="boothNo" placeholder="Leave blank to keep"/>
        </div>
        <div class="form-group">
          <label class="form-label">Set Remarks</label>
          <input class="form-control" name="remarks" placeholder="Leave blank to keep"/>
        </div>
        <div class="form-group">
          <label class="form-label">Assign to Family</label>
          <select class="form-control" name="familyId">
            <option value="">— Do not change —</option>
            ${familyOptionsHtml()}
          </select>
        </div>
      </div>
    </form>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button type="submit" form="bulk-edit-form" class="btn btn-primary">${ICONS.check} Apply to ${ids.length} Voters</button>
    </div>
  `);

  modal.querySelector('#bulk-edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = Object.fromEntries(new FormData(e.target).entries());
    const patch = {};
    if (raw.wardNo.trim()) patch.wardNo = raw.wardNo.trim();
    if (raw.boothNo.trim()) patch.boothNo = raw.boothNo.trim();
    if (raw.remarks.trim()) patch.remarks = raw.remarks.trim();
    if (raw.familyId) {
      const fam = getFamilyById(raw.familyId);
      patch.familyId = raw.familyId;
      if (fam) {
        patch.houseNo = fam.houseNo || '';
        patch.wardNo = fam.wardNo || patch.wardNo;
      }
    }
    if (!Object.keys(patch).length) {
      toastHandler('Enter at least one field to update.', 'warn');
      return;
    }
    const count = await bulkUpdateVoters(ids, patch);
    closeModal();
    toastHandler(`Updated ${count} voter record(s)`, 'success');
  });
}

// ---------- 13. Confirm Bulk Delete Voters ----------
export function confirmBulkDeleteVoters(ids) {
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Delete ${ids.length} Selected Voters?</h2>
        <p class="modal-subtitle">Moved to Recycle Bin — official serial numbers of other voters remain unchanged.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      <div class="callout danger">
        Are you sure you want to delete <strong>${ids.length}</strong> selected voter record(s)? You can restore them later from the Recycle Bin.
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn" data-close-modal>Cancel</button>
      <button class="btn btn-danger" id="confirm-bulk-del">${ICONS.trash} Delete ${ids.length} Voters</button>
    </div>
  `, 'modal-sm');

  modal.querySelector('#confirm-bulk-del').addEventListener('click', async () => {
    const n = await deleteVotersBulk(ids);
    closeModal();
    toastHandler(`Deleted ${n} voter(s)`, 'warn', { undo: true });
  });
}

// ---------- 14. Recycle Bin / Restore Deleted Voters ----------
export function openRecycleBinModal() {
  const items = state.deletedVoters;
  const modal = showModal(`
    <div class="modal-header">
      <div>
        <h2 class="modal-title">Recycle Bin (${items.length})</h2>
        <p class="modal-subtitle">Restore recently deleted voters back to the directory.</p>
      </div>
      <button class="btn btn-ghost btn-icon" data-close-modal>${ICONS.x}</button>
    </div>
    <div class="modal-body">
      ${items.length ? `
        <div class="checklist" style="max-height:380px;">
          ${items.map((d) => `
            <div class="checklist-item" style="justify-content:space-between;cursor:default;">
              <div style="min-width:0;">
                <div class="font-bold">${escapeHtml(d.name)}</div>
                <div class="text-xs text-muted">Sl #${escapeHtml(d.serialNo || '—')} · ${escapeHtml(d.epicNo || 'No EPIC')} · Deleted ${escapeHtml(formatDateTime(d.deletedAt))}</div>
              </div>
              <div class="flex gap-2">
                <button class="btn btn-sm btn-success" data-restore="${escapeHtml(d.id)}">${ICONS.restore} Restore</button>
                <button class="btn btn-sm btn-outline-danger" data-purge="${escapeHtml(d.id)}" title="Delete forever">${ICONS.trash}</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : '<div class="empty-state"><h3>Recycle Bin is Empty</h3><p>Deleted voters appear here so you can restore them anytime.</p></div>'}
    </div>
    <div class="modal-footer" style="justify-content:space-between;">
      ${items.length ? `<button class="btn btn-outline-danger btn-sm" id="bin-empty">${ICONS.trash} Empty Recycle Bin</button>` : '<span></span>'}
      <button class="btn" data-close-modal>Close</button>
    </div>
  `, 'modal-lg');

  modal.querySelectorAll('[data-restore]').forEach((b) => {
    b.addEventListener('click', async () => {
      const r = await restoreDeletedVoter(b.dataset.restore);
      toastHandler(`Restored "${r?.name || 'voter'}"`, 'success');
      openRecycleBinModal();
    });
  });
  modal.querySelectorAll('[data-purge]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (!confirm('Permanently erase this voter? This cannot be undone.')) return;
      await purgeDeletedVoter(b.dataset.purge);
      openRecycleBinModal();
    });
  });
  modal.querySelector('#bin-empty')?.addEventListener('click', async () => {
    if (!confirm('Permanently delete ALL voters in the Recycle Bin? This cannot be undone.')) return;
    await emptyRecycleBin();
    toastHandler('Recycle bin emptied', 'info');
    openRecycleBinModal();
  });
}

// ---------- 15. Print Helper (Family-Grouped or Flat Table) ----------
export function printReport({ title, subtitle, families = null, voters = null, orientation = 'portrait' }) {
  const root = document.getElementById('print-root');
  if (!root) return;
  document.body.classList.toggle('print-landscape', orientation === 'landscape');
  const nowStr = new Date().toLocaleString('en-IN');

  let bodyHtml = '';
  if (families && families.length) {
    bodyHtml = families.map((grp) => {
      const f = grp.family;
      const members = grp.members || [];
      return `
        <div class="print-family-block">
          <div class="print-family-head">
            <span>House #${escapeHtml(f.houseNo || '-')} · Ward ${escapeHtml(f.wardNo || '-')} · ${escapeHtml(f.id)} · Fam Sl: ${escapeHtml(f.familySerialNo || '-')}</span>
            <span>${members.length} member(s) (M:${grp.male} / F:${grp.female})</span>
          </div>
          <table class="print-table">
            <thead>
              <tr>
                <th style="width:7%;">Sl No</th>
                <th style="width:24%;">Elector Name</th>
                <th style="width:24%;">Relation / Relative</th>
                <th style="width:9%;">Gender</th>
                <th style="width:6%;">Age</th>
                <th style="width:16%;">EPIC No</th>
                <th style="width:14%;">Mobile / Remark</th>
              </tr>
            </thead>
            <tbody>
              ${members.map((m) => `
                <tr>
                  <td>${escapeHtml(m.serialNo || '-')}</td>
                  <td><strong>${escapeHtml(m.name)}</strong>${m.id === f.headVoterId ? ' (Head)' : ''}</td>
                  <td>${escapeHtml(m.relationType ? `${m.relationType}: ` : '')}${escapeHtml(m.relativeName || '-')}</td>
                  <td>${escapeHtml(m.gender || '-')}</td>
                  <td>${m.age ?? '-'}</td>
                  <td>${escapeHtml(m.epicNo || 'No EPIC')}</td>
                  <td>${escapeHtml(m.mobile || m.remarks || '-')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }).join('');
  } else if (voters) {
    bodyHtml = `
      <table class="print-table">
        <thead>
          <tr>
            <th>Sl No</th>
            <th>House</th>
            <th>Ward</th>
            <th>Elector Name</th>
            <th>Relation / Relative</th>
            <th>Gender</th>
            <th>Age</th>
            <th>EPIC No</th>
            <th>Mobile / Remark</th>
          </tr>
        </thead>
        <tbody>
          ${voters.map((m) => `
            <tr>
              <td>${escapeHtml(m.serialNo || '-')}</td>
              <td>${escapeHtml(m.houseNo || '-')}</td>
              <td>${escapeHtml(m.wardNo || '-')}</td>
              <td><strong>${escapeHtml(m.name)}</strong></td>
              <td>${escapeHtml(m.relationType ? `${m.relationType}: ` : '')}${escapeHtml(m.relativeName || '-')}</td>
              <td>${escapeHtml(m.gender || '-')}</td>
              <td>${m.age ?? '-'}</td>
              <td>${escapeHtml(m.epicNo || 'No EPIC')}</td>
              <td>${escapeHtml(m.mobile || m.remarks || '-')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  root.innerHTML = `
    <div class="print-header">
      <div>
        <h1>${escapeHtml(title || state.settings.appName)}</h1>
        <p>${escapeHtml(subtitle || state.settings.boothInfo)}</p>
      </div>
      <div class="print-meta">
        Printed: ${escapeHtml(nowStr)}<br/>
        Orientation: ${orientation.toUpperCase()} A4
      </div>
    </div>
    ${bodyHtml}
    <div class="print-footer">${escapeHtml(state.settings.appName)} · Offline Local Record Printout</div>
  `;

  setTimeout(() => window.print(), 120);
}
