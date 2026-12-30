// Reactive Application State & Transaction-Safe Domain Operations

import * as db from './db.js';
import {
  uid,
  normalizeGender,
  normalizeEpic,
  findDuplicateEpics,
  getIncompleteReasons,
} from './utils.js';

export const state = {
  route: 'dashboard', // dashboard | voters | families | import | reports | settings
  voters: [],
  families: [],
  deletedVoters: [],
  history: [],
  backups: [],
  settings: { ...db.DEFAULT_SETTINGS },
  selectedVoterIds: new Set(),
  selectedFamilyIds: new Set(),
  globalQuery: '',
  // Filter states preserved across re-renders
  voterFilters: {
    query: '',
    gender: '',
    ward: '',
    booth: '',
    familyId: '',
    flag: '', // '' | 'unassigned' | 'duplicate' | 'incomplete' | 'noepic' | 'form16' | 'hasmobile'
    sortBy: 'serialNo',
    sortDir: 'asc',
    viewMode: 'table', // table | cards
    page: 1,
    pageSize: 50,
  },
  familyFilters: {
    query: '',
    ward: '',
    booth: '',
    sortBy: 'house', // house | size | ward | serial
    limit: 36,
  },
  reportTab: 'export', // export | reports | backup
  deferredInstallPrompt: null,
  lastUndo: null,
};

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function notify() {
  for (const fn of listeners) fn(state);
}

export async function loadAllData() {
  const settings = await db.ensureInitialized();
  const [voters, families, deletedVoters, history, backups] = await Promise.all([
    db.getAll('voters'),
    db.getAll('families'),
    db.getAll('deletedVoters'),
    db.getAll('history'),
    db.getAll('backups'),
  ]);
  state.settings = settings;
  state.voters = voters;
  state.families = families;
  state.deletedVoters = deletedVoters;
  state.history = history.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  state.backups = backups.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  applyTheme(settings.theme || 'light');
  notify();
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f172a' : '#1d4ed8');
}

export async function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch, id: 'app', initialized: true };
  await db.putOne('settings', state.settings);
  if (patch.theme) applyTheme(patch.theme);
  notify();
}

async function logHistory(familyId, action, description) {
  const entry = {
    id: uid('H'),
    familyId: familyId || null,
    action,
    description,
    timestamp: new Date().toISOString(),
  };
  await db.putOne('history', entry);
  state.history.unshift(entry);
  if (state.history.length > 500) state.history.length = 500;
}

// ---------- Derived Lookup Helpers ----------

export function getFamilyById(familyId) {
  if (!familyId) return null;
  return state.families.find((f) => f.id === familyId) || null;
}

export function getVoterById(voterId) {
  if (!voterId) return null;
  return state.voters.find((v) => v.id === voterId) || null;
}

export function getFamilyMembers(familyId) {
  if (!familyId) return [];
  return state.voters.filter((v) => v.familyId === familyId);
}

export function getUniqueWards() {
  const set = new Set();
  for (const v of state.voters) if (v.wardNo) set.add(String(v.wardNo));
  for (const f of state.families) if (f.wardNo) set.add(String(f.wardNo));
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function getUniqueBooths() {
  const set = new Set();
  for (const v of state.voters) if (v.boothNo) set.add(String(v.boothNo));
  for (const f of state.families) if (f.boothNo) set.add(String(f.boothNo));
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function computeStats() {
  const voters = state.voters;
  const families = state.families;
  let male = 0;
  let female = 0;
  let other = 0;
  let unassigned = 0;
  let noEpic = 0;
  let form16 = 0;
  let hasMobile = 0;
  let incomplete = 0;

  const households = new Set();
  const booths = new Set();
  const wards = new Set();
  const wardStats = {};
  const boothStats = {};
  const ageGroups = { '18–25': 0, '26–35': 0, '36–45': 0, '46–60': 0, '60+': 0, 'Unknown': 0 };
  const familyMemberCounts = new Map();

  for (const f of families) {
    familyMemberCounts.set(f.id, 0);
    if (f.wardNo) wards.add(String(f.wardNo));
    if (f.boothNo) booths.add(String(f.boothNo));
    if (f.houseNo) households.add(`${f.wardNo || ''}|${f.houseNo}`);
  }

  for (const v of voters) {
    const g = normalizeGender(v.gender);
    if (g === 'Male') male++;
    else if (g === 'Female') female++;
    else if (g === 'Other') other++;

    if (!v.familyId || !familyMemberCounts.has(v.familyId)) {
      unassigned++;
    } else {
      familyMemberCounts.set(v.familyId, familyMemberCounts.get(v.familyId) + 1);
    }

    if (!v.epicNo?.trim()) noEpic++;
    if ((v.remarks || '').toLowerCase().includes('form 16')) form16++;
    if (v.mobile?.trim()) hasMobile++;
    if (getIncompleteReasons(v).length > 0) incomplete++;

    if (v.wardNo) {
      const w = String(v.wardNo);
      wards.add(w);
      if (!wardStats[w]) wardStats[w] = { ward: w, voters: 0, male: 0, female: 0, other: 0, families: new Set() };
      wardStats[w].voters++;
      if (g === 'Male') wardStats[w].male++;
      else if (g === 'Female') wardStats[w].female++;
      else if (g === 'Other') wardStats[w].other++;
      if (v.familyId) wardStats[w].families.add(v.familyId);
    }

    if (v.boothNo) {
      const b = String(v.boothNo);
      booths.add(b);
      if (!boothStats[b]) boothStats[b] = { booth: b, voters: 0, male: 0, female: 0, other: 0, families: new Set() };
      boothStats[b].voters++;
      if (g === 'Male') boothStats[b].male++;
      else if (g === 'Female') boothStats[b].female++;
      else if (g === 'Other') boothStats[b].other++;
      if (v.familyId) boothStats[b].families.add(v.familyId);
    }

    if (v.houseNo) households.add(`${v.wardNo || ''}|${v.houseNo}`);

    const age = Number(v.age);
    if (!Number.isFinite(age) || v.age === null || v.age === '') ageGroups['Unknown']++;
    else if (age <= 25) ageGroups['18–25']++;
    else if (age <= 35) ageGroups['26–35']++;
    else if (age <= 45) ageGroups['36–45']++;
    else if (age <= 60) ageGroups['46–60']++;
    else ageGroups['60+']++;
  }

  const sizeDist = { '0 (Empty)': 0, '1': 0, '2–3': 0, '4–5': 0, '6–7': 0, '8+': 0 };
  let totalInFamilies = 0;
  for (const cnt of familyMemberCounts.values()) {
    totalInFamilies += cnt;
    if (cnt === 0) sizeDist['0 (Empty)']++;
    else if (cnt === 1) sizeDist['1']++;
    else if (cnt <= 3) sizeDist['2–3']++;
    else if (cnt <= 5) sizeDist['4–5']++;
    else if (cnt <= 7) sizeDist['6–7']++;
    else sizeDist['8+']++;
  }

  const dupEpicMap = findDuplicateEpics(voters);
  let dupVoterCount = 0;
  for (const ids of dupEpicMap.values()) dupVoterCount += ids.length;

  const avgFamilySize = families.length ? (totalInFamilies / families.length) : 0;

  return {
    totalVoters: voters.length,
    totalFamilies: families.length,
    male,
    female,
    other,
    households: households.size,
    booths: booths.size,
    wards: wards.size,
    avgFamilySize,
    unassigned,
    noEpic,
    form16,
    hasMobile,
    incomplete,
    dupEpicGroups: dupEpicMap.size,
    dupVoterCount,
    dupEpicMap,
    wardStats: Object.values(wardStats).sort((a, b) => a.ward.localeCompare(b.ward, undefined, { numeric: true })),
    boothStats: Object.values(boothStats).sort((a, b) => a.booth.localeCompare(b.booth, undefined, { numeric: true })),
    ageGroups,
    sizeDist,
    familyMemberCounts,
  };
}

// ---------- Voter CRUD ----------

export async function addVoter(input) {
  const now = new Date().toISOString();
  const fam = input.familyId ? getFamilyById(input.familyId) : null;
  const voter = {
    id: uid('V'),
    serialNo: String(input.serialNo || '').trim(),
    epicNo: normalizeEpic(input.epicNo),
    name: String(input.name || '').trim(),
    relationType: String(input.relationType || 'Father').trim(),
    relativeName: String(input.relativeName || '').trim(),
    gender: normalizeGender(input.gender),
    age: input.age !== '' && input.age !== null && input.age !== undefined ? parseInt(input.age, 10) : null,
    houseNo: String(input.houseNo || fam?.houseNo || '').trim(),
    familyId: fam ? fam.id : null,
    familySerialNo: String(input.familySerialNo || fam?.familySerialNo || '').trim(),
    boothNo: String(input.boothNo || fam?.boothNo || state.settings.defaultBooth || '96').trim(),
    wardNo: String(input.wardNo || fam?.wardNo || '').trim(),
    village: String(input.village || fam?.village || state.settings.defaultVillage || 'Malda').trim(),
    address: String(input.address || '').trim() || `House #${input.houseNo || fam?.houseNo || '-'}, Ward ${input.wardNo || fam?.wardNo || '-'}, ${input.village || state.settings.defaultVillage || 'Malda'}`,
    relationshipToHead: String(input.relationshipToHead || 'Member').trim(),
    mobile: String(input.mobile || '').trim(),
    remarks: String(input.remarks || '').trim(),
    source: 'user',
    createdAt: now,
    updatedAt: now,
  };

  await db.putOne('voters', voter);
  state.voters.push(voter);

  if (fam && !fam.headVoterId) {
    fam.headVoterId = voter.id;
    fam.updatedAt = now;
    await db.putOne('families', fam);
  }

  await logHistory(voter.familyId, 'VOTER_ADDED', `Added voter "${voter.name}"${fam ? ` to House #${fam.houseNo} (${fam.id})` : ' (unassigned)'}.`);
  notify();
  return voter;
}

export async function updateVoter(id, patch) {
  const existing = getVoterById(id);
  if (!existing) throw new Error('Voter record not found.');
  const oldFamId = existing.familyId;
  const now = new Date().toISOString();
  const updated = {
    ...existing,
    ...patch,
    id: existing.id,
    epicNo: normalizeEpic(patch.epicNo !== undefined ? patch.epicNo : existing.epicNo),
    gender: normalizeGender(patch.gender !== undefined ? patch.gender : existing.gender),
    age: patch.age !== undefined
      ? (patch.age === '' || patch.age === null ? null : parseInt(patch.age, 10))
      : existing.age,
    familyId: patch.familyId !== undefined ? (patch.familyId || null) : existing.familyId,
    updatedAt: now,
  };

  await db.putOne('voters', updated);
  const idx = state.voters.findIndex((v) => v.id === id);
  if (idx >= 0) state.voters[idx] = updated;

  // If voter left old family and was its head, promote next member
  if (oldFamId && oldFamId !== updated.familyId) {
    await reassignHeadIfNeeded(oldFamId);
  }

  await logHistory(updated.familyId, 'VOTER_EDITED', `Updated voter details for "${updated.name}".`);
  notify();
  return updated;
}

export async function bulkUpdateVoters(ids, patch) {
  const now = new Date().toISOString();
  const updatedList = [];
  for (const id of ids) {
    const v = getVoterById(id);
    if (!v) continue;
    const upd = { ...v, ...patch, updatedAt: now };
    updatedList.push(upd);
    const idx = state.voters.findIndex((x) => x.id === id);
    if (idx >= 0) state.voters[idx] = upd;
  }
  await db.putMany('voters', updatedList);
  await logHistory(null, 'BULK_EDIT', `Bulk updated ${updatedList.length} voter record(s).`);
  state.selectedVoterIds.clear();
  notify();
  return updatedList.length;
}

/**
 * Permanently remove voter from active directory into recoverable Recycle Bin.
 * Does NOT alter any other voter's official serial number.
 */
export async function deleteVoter(id) {
  const voter = getVoterById(id);
  if (!voter) return null;
  const record = {
    ...voter,
    deletedAt: new Date().toISOString(),
  };
  await db.runTransaction(['voters', 'deletedVoters'], 'readwrite', (tx) => {
    tx.objectStore('voters').delete(id);
    tx.objectStore('deletedVoters').put(record);
  });
  state.voters = state.voters.filter((v) => v.id !== id);
  state.deletedVoters.unshift(record);
  state.selectedVoterIds.delete(id);
  if (voter.familyId) await reassignHeadIfNeeded(voter.familyId);
  await logHistory(voter.familyId, 'VOTER_DELETED', `Deleted voter "${voter.name}" (moved to Recycle Bin).`);
  state.lastUndo = { type: 'deleteVoter', ids: [id], label: `Deleted ${voter.name}` };
  notify();
  return record;
}

export async function deleteVotersBulk(ids) {
  const list = ids.map((id) => getVoterById(id)).filter(Boolean);
  if (!list.length) return 0;
  const now = new Date().toISOString();
  const records = list.map((v) => ({ ...v, deletedAt: now }));
  const famIds = new Set(list.map((v) => v.familyId).filter(Boolean));
  await db.runTransaction(['voters', 'deletedVoters'], 'readwrite', (tx) => {
    const vs = tx.objectStore('voters');
    const ds = tx.objectStore('deletedVoters');
    for (const r of records) {
      vs.delete(r.id);
      ds.put(r);
    }
  });
  const idSet = new Set(list.map((v) => v.id));
  state.voters = state.voters.filter((v) => !idSet.has(v.id));
  state.deletedVoters = [...records, ...state.deletedVoters];
  for (const id of idSet) state.selectedVoterIds.delete(id);
  for (const fid of famIds) await reassignHeadIfNeeded(fid);
  await logHistory(null, 'BULK_DELETE', `Deleted ${records.length} voter(s) (moved to Recycle Bin).`);
  state.lastUndo = { type: 'deleteVoter', ids: [...idSet], label: `Deleted ${records.length} voter(s)` };
  notify();
  return records.length;
}

export async function restoreDeletedVoter(id) {
  const idx = state.deletedVoters.findIndex((d) => d.id === id);
  if (idx === -1) return null;
  const { deletedAt, ...voter } = state.deletedVoters[idx];
  // If original family no longer exists, restore as unassigned
  if (voter.familyId && !getFamilyById(voter.familyId)) {
    voter.familyId = null;
  }
  voter.updatedAt = new Date().toISOString();
  await db.runTransaction(['voters', 'deletedVoters'], 'readwrite', (tx) => {
    tx.objectStore('deletedVoters').delete(id);
    tx.objectStore('voters').put(voter);
  });
  state.deletedVoters.splice(idx, 1);
  state.voters.push(voter);
  await logHistory(voter.familyId, 'VOTER_RESTORED', `Restored voter "${voter.name}" from Recycle Bin.`);
  notify();
  return voter;
}

export async function purgeDeletedVoter(id) {
  await db.deleteOne('deletedVoters', id);
  state.deletedVoters = state.deletedVoters.filter((d) => d.id !== id);
  notify();
}

export async function emptyRecycleBin() {
  await db.clearStore('deletedVoters');
  state.deletedVoters = [];
  notify();
}

// ---------- Family Operations ----------

async function reassignHeadIfNeeded(familyId) {
  const fam = getFamilyById(familyId);
  if (!fam) return;
  const members = getFamilyMembers(familyId);
  if (!members.some((m) => m.id === fam.headVoterId)) {
    fam.headVoterId = members[0] ? members[0].id : null;
    fam.updatedAt = new Date().toISOString();
    await db.putOne('families', fam);
    if (members[0]) {
      members[0].relationshipToHead = 'Head';
      await db.putOne('voters', members[0]);
    }
  }
}

export async function addFamily(input) {
  const now = new Date().toISOString();
  const fam = {
    id: (input.id && input.id.trim()) || uid('FAM'),
    familySerialNo: String(input.familySerialNo || '').trim(),
    houseNo: String(input.houseNo || '').trim(),
    wardNo: String(input.wardNo || '').trim(),
    boothNo: String(input.boothNo || state.settings.defaultBooth || '96').trim(),
    village: String(input.village || state.settings.defaultVillage || 'Malda').trim(),
    headVoterId: input.headVoterId || null,
    notes: String(input.notes || '').trim(),
    createdAt: now,
    updatedAt: now,
  };
  await db.putOne('families', fam);
  state.families.push(fam);
  await logHistory(fam.id, 'FAMILY_CREATED', `Created new family ${fam.id} (House #${fam.houseNo || '-'}, Ward ${fam.wardNo || '-'}).`);
  notify();
  return fam;
}

export async function updateFamily(id, patch) {
  const fam = getFamilyById(id);
  if (!fam) throw new Error('Family not found.');
  const now = new Date().toISOString();
  const updated = { ...fam, ...patch, id: fam.id, updatedAt: now };
  await db.putOne('families', updated);
  const idx = state.families.findIndex((f) => f.id === id);
  if (idx >= 0) state.families[idx] = updated;
  await logHistory(id, 'FAMILY_EDITED', `Updated family ${id} (House #${updated.houseNo || '-'}, Ward ${updated.wardNo || '-'}).`);
  notify();
  return updated;
}

/**
 * Remove a voter from their family WITHOUT deleting the voter record.
 * The voter remains safely in the main directory as an Unassigned Voter.
 */
export async function removeVoterFromFamily(voterId) {
  const voter = getVoterById(voterId);
  if (!voter || !voter.familyId) return null;
  const oldFamId = voter.familyId;
  const oldFam = getFamilyById(oldFamId);
  const now = new Date().toISOString();
  voter.familyId = null;
  voter.relationshipToHead = '';
  voter.updatedAt = now;
  await db.putOne('voters', voter);
  await reassignHeadIfNeeded(oldFamId);
  await logHistory(oldFamId, 'MEMBER_REMOVED', `Removed "${voter.name}" from family ${oldFam ? `House #${oldFam.houseNo} (${oldFam.id})` : oldFamId}. Voter kept as unassigned.`);
  state.lastUndo = { type: 'removeFromFamily', voterId, oldFamId, label: `Removed ${voter.name} from family` };
  notify();
  return voter;
}

export async function moveVoterToFamily(voterId, targetFamilyId, relationship = 'Member') {
  const voter = getVoterById(voterId);
  const target = getFamilyById(targetFamilyId);
  if (!voter || !target) throw new Error('Voter or target family not found.');
  const oldFamId = voter.familyId;
  const now = new Date().toISOString();
  voter.familyId = target.id;
  voter.houseNo = target.houseNo || voter.houseNo;
  voter.wardNo = target.wardNo || voter.wardNo;
  voter.boothNo = target.boothNo || voter.boothNo;
  voter.familySerialNo = target.familySerialNo || voter.familySerialNo;
  voter.relationshipToHead = relationship || 'Member';
  voter.updatedAt = now;
  await db.putOne('voters', voter);

  if (!target.headVoterId) {
    target.headVoterId = voter.id;
    target.updatedAt = now;
    await db.putOne('families', target);
  }
  if (oldFamId && oldFamId !== target.id) {
    await reassignHeadIfNeeded(oldFamId);
    await logHistory(oldFamId, 'MEMBER_MOVED_OUT', `Moved "${voter.name}" to House #${target.houseNo} (${target.id}).`);
  }
  await logHistory(target.id, 'MEMBER_MOVED_IN', `Moved "${voter.name}" into House #${target.houseNo} (${target.id}).`);
  notify();
  return voter;
}

export async function changeFamilyHead(familyId, newHeadVoterId) {
  const fam = getFamilyById(familyId);
  const newHead = getVoterById(newHeadVoterId);
  if (!fam || !newHead) throw new Error('Family or voter not found.');
  const oldHead = fam.headVoterId ? getVoterById(fam.headVoterId) : null;
  const now = new Date().toISOString();

  fam.headVoterId = newHeadVoterId;
  fam.updatedAt = now;
  const updates = [];
  if (oldHead && oldHead.id !== newHeadVoterId) {
    oldHead.relationshipToHead = 'Member';
    oldHead.updatedAt = now;
    updates.push(oldHead);
  }
  newHead.relationshipToHead = 'Head';
  newHead.updatedAt = now;
  updates.push(newHead);

  await db.putOne('families', fam);
  await db.putMany('voters', updates);
  await logHistory(familyId, 'HEAD_CHANGED', `Changed family head to "${newHead.name}"${oldHead ? ` (was "${oldHead.name}")` : ''}.`);
  notify();
}

export async function deleteFamily(familyId, deleteMembers = false) {
  const fam = getFamilyById(familyId);
  if (!fam) return;
  const members = getFamilyMembers(familyId);
  const now = new Date().toISOString();

  if (deleteMembers) {
    const records = members.map((m) => ({ ...m, deletedAt: now }));
    await db.runTransaction(['families', 'voters', 'deletedVoters'], 'readwrite', (tx) => {
      tx.objectStore('families').delete(familyId);
      const vs = tx.objectStore('voters');
      const ds = tx.objectStore('deletedVoters');
      for (const r of records) {
        vs.delete(r.id);
        ds.put(r);
      }
    });
    const mIds = new Set(members.map((m) => m.id));
    state.voters = state.voters.filter((v) => !mIds.has(v.id));
    state.deletedVoters = [...records, ...state.deletedVoters];
    await logHistory(familyId, 'FAMILY_DELETED', `Deleted family ${familyId} (House #${fam.houseNo}) AND moved its ${members.length} member(s) to Recycle Bin.`);
  } else {
    for (const m of members) {
      m.familyId = null;
      m.relationshipToHead = '';
      m.updatedAt = now;
    }
    await db.runTransaction(['families', 'voters'], 'readwrite', (tx) => {
      tx.objectStore('families').delete(familyId);
      const vs = tx.objectStore('voters');
      for (const m of members) vs.put(m);
    });
    await logHistory(familyId, 'FAMILY_DELETED_RETAINED', `Deleted family ${familyId} (House #${fam.houseNo}). Retained ${members.length} member(s) as unassigned voters.`);
  }

  state.families = state.families.filter((f) => f.id !== familyId);
  state.selectedFamilyIds.delete(familyId);
  notify();
}

export async function mergeFamilies(sourceFamilyId, targetFamilyId) {
  if (sourceFamilyId === targetFamilyId) throw new Error('Select two different families to merge.');
  const src = getFamilyById(sourceFamilyId);
  const tgt = getFamilyById(targetFamilyId);
  if (!src || !tgt) throw new Error('One or both families not found.');
  const srcMembers = getFamilyMembers(sourceFamilyId);
  const now = new Date().toISOString();

  for (const m of srcMembers) {
    m.familyId = tgt.id;
    m.houseNo = tgt.houseNo || m.houseNo;
    m.wardNo = tgt.wardNo || m.wardNo;
    m.boothNo = tgt.boothNo || m.boothNo;
    m.familySerialNo = tgt.familySerialNo || m.familySerialNo;
    if (m.relationshipToHead === 'Head' && tgt.headVoterId) m.relationshipToHead = 'Member';
    m.updatedAt = now;
  }
  if (!tgt.headVoterId && srcMembers[0]) tgt.headVoterId = srcMembers[0].id;
  tgt.updatedAt = now;

  await db.runTransaction(['families', 'voters'], 'readwrite', (tx) => {
    tx.objectStore('families').delete(src.id);
    tx.objectStore('families').put(tgt);
    const vs = tx.objectStore('voters');
    for (const m of srcMembers) vs.put(m);
  });

  state.families = state.families.filter((f) => f.id !== src.id);
  state.selectedFamilyIds.delete(src.id);
  await logHistory(tgt.id, 'FAMILY_MERGED', `Merged ${srcMembers.length} member(s) from ${src.id} (House #${src.houseNo}) into ${tgt.id} (House #${tgt.houseNo}). Official serial numbers preserved.`);
  notify();
  return tgt;
}

/**
 * Advanced Family Splitting:
 * Move selected members from source family into a newly created family.
 * Official voter serial numbers are strictly preserved.
 */
export async function splitFamily(sourceFamilyId, memberIds, newFamilyInput) {
  const src = getFamilyById(sourceFamilyId);
  if (!src) throw new Error('Source family not found.');
  const allMembers = getFamilyMembers(sourceFamilyId);
  const moveSet = new Set(memberIds);
  const moving = allMembers.filter((m) => moveSet.has(m.id));
  const staying = allMembers.filter((m) => !moveSet.has(m.id));

  if (!moving.length) throw new Error('Select at least one member to move to the new family.');
  if (!staying.length) throw new Error('At least one member must remain in the original family.');

  const now = new Date().toISOString();
  const newFamId = (newFamilyInput.id && newFamilyInput.id.trim()) || uid('FAM');
  if (getFamilyById(newFamId)) throw new Error(`Family ID "${newFamId}" already exists. Choose a unique ID.`);

  const newHeadId = (newFamilyInput.headVoterId && moveSet.has(newFamilyInput.headVoterId))
    ? newFamilyInput.headVoterId
    : moving[0].id;

  const newFam = {
    id: newFamId,
    familySerialNo: String(newFamilyInput.familySerialNo || '').trim(),
    houseNo: String(newFamilyInput.houseNo || src.houseNo).trim(),
    wardNo: String(newFamilyInput.wardNo || src.wardNo).trim(),
    boothNo: String(newFamilyInput.boothNo || src.boothNo).trim(),
    village: String(newFamilyInput.village || src.village || 'Malda').trim(),
    headVoterId: newHeadId,
    notes: String(newFamilyInput.notes || `Split from ${src.id} (House #${src.houseNo})`).trim(),
    createdAt: now,
    updatedAt: now,
  };

  for (const m of moving) {
    m.familyId = newFam.id;
    m.houseNo = newFam.houseNo;
    m.wardNo = newFam.wardNo;
    m.boothNo = newFam.boothNo;
    m.familySerialNo = newFam.familySerialNo;
    m.relationshipToHead = m.id === newHeadId ? 'Head' : (m.relationshipToHead === 'Head' ? 'Member' : m.relationshipToHead);
    m.updatedAt = now;
  }

  // Update original family head if head moved out
  if (moveSet.has(src.headVoterId)) {
    src.headVoterId = staying[0].id;
    staying[0].relationshipToHead = 'Head';
    staying[0].updatedAt = now;
  }
  src.updatedAt = now;

  await db.runTransaction(['families', 'voters'], 'readwrite', (tx) => {
    const fs = tx.objectStore('families');
    const vs = tx.objectStore('voters');
    fs.put(src);
    fs.put(newFam);
    for (const m of moving) vs.put(m);
    if (staying[0]) vs.put(staying[0]);
  });

  state.families.push(newFam);
  await logHistory(src.id, 'FAMILY_SPLIT', `Split ${moving.length} member(s) out to new family ${newFam.id} (House #${newFam.houseNo}). ${staying.length} member(s) remained.`);
  await logHistory(newFam.id, 'FAMILY_CREATED_SPLIT', `Created by splitting ${moving.length} member(s) from ${src.id} (House #${src.houseNo}).`);
  notify();
  return newFam;
}

/**
 * Bulk import validated voter records without silently overwriting existing records.
 */
export async function importVoterRecords(records, { skipDuplicates = true } = {}) {
  const normNum = (val) => {
    const s = String(val ?? '').trim();
    return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s;
  };
  const existingEpics = new Set(state.voters.map((v) => normalizeEpic(v.epicNo)).filter(Boolean));
  const famLookup = new Map();
  for (const f of state.families) {
    famLookup.set(f.id, f);
    if (f.houseNo) famLookup.set(`${normNum(f.wardNo)}|${normNum(f.houseNo)}|${normNum(f.familySerialNo)}`, f);
  }

  const newVoters = [];
  const newFamilies = [];
  let skipped = 0;
  const now = new Date().toISOString();

  for (const r of records) {
    const epic = normalizeEpic(r.epicNo);
    if (skipDuplicates && epic && existingEpics.has(epic)) {
      skipped++;
      continue;
    }

    const rWard = normNum(r.wardNo);
    const rHouse = normNum(r.houseNo);
    const rFamSl = normNum(r.familySerialNo);

    let fam = null;
    if (r.familyId && famLookup.has(r.familyId)) {
      fam = famLookup.get(r.familyId);
    } else if (rHouse) {
      const key = `${rWard}|${rHouse}|${rFamSl}`;
      if (famLookup.has(key)) {
        fam = famLookup.get(key);
      } else {
        fam = {
          id: r.familyId || `FAM-W${rWard || '0'}-H${String(rHouse).replace(/[^a-zA-Z0-9]/g, '')}-S${rFamSl || uid('S')}`,
          familySerialNo: rFamSl,
          houseNo: rHouse,
          wardNo: rWard,
          boothNo: String(r.boothNo || state.settings.defaultBooth || '96').trim(),
          village: String(r.village || state.settings.defaultVillage || 'Malda').trim(),
          headVoterId: null,
          notes: 'Created during import',
          createdAt: now,
          updatedAt: now,
        };
        newFamilies.push(fam);
        famLookup.set(fam.id, fam);
        famLookup.set(key, fam);
      }
    }

    const voter = {
      id: uid('V'),
      serialNo: String(r.serialNo || '').trim(),
      epicNo: epic,
      name: String(r.name || '').trim(),
      relationType: String(r.relationType || 'Father').trim(),
      relativeName: String(r.relativeName || '').trim(),
      gender: normalizeGender(r.gender),
      age: r.age !== '' && r.age !== null && r.age !== undefined ? parseInt(r.age, 10) : null,
      houseNo: rHouse || fam?.houseNo || '',
      familyId: fam ? fam.id : null,
      familySerialNo: rFamSl || fam?.familySerialNo || '',
      boothNo: String(r.boothNo || fam?.boothNo || state.settings.defaultBooth || '96').trim(),
      wardNo: rWard || fam?.wardNo || '',
      village: String(r.village || fam?.village || state.settings.defaultVillage || 'Malda').trim(),
      address: String(r.address || '').trim() || `House #${rHouse || '-'}, Ward ${rWard || '-'}, ${r.village || state.settings.defaultVillage || 'Malda'}`,
      relationshipToHead: String(r.relationshipToHead || (fam && !fam.headVoterId ? 'Head' : 'Member')).trim(),
      mobile: String(r.mobile || '').trim(),
      remarks: String(r.remarks || '').trim(),
      source: 'import',
      createdAt: now,
      updatedAt: now,
    };

    if (fam && !fam.headVoterId) fam.headVoterId = voter.id;
    if (epic) existingEpics.add(epic);
    newVoters.push(voter);
  }

  await db.putMany('families', newFamilies);
  await db.putMany('voters', newVoters);
  state.families.push(...newFamilies);
  state.voters.push(...newVoters);
  await logHistory(null, 'IMPORT', `Imported ${newVoters.length} voter(s), created ${newFamilies.length} new family/families, skipped ${skipped} duplicate(s).`);
  notify();
  return { imported: newVoters.length, newFamilies: newFamilies.length, skipped };
}

export async function performUndo() {
  const u = state.lastUndo;
  if (!u) return null;
  state.lastUndo = null;
  if (u.type === 'deleteVoter') {
    for (const id of u.ids) await restoreDeletedVoter(id);
    return `Restored ${u.ids.length} voter(s).`;
  }
  if (u.type === 'removeFromFamily') {
    const fam = getFamilyById(u.oldFamId);
    if (fam) {
      await moveVoterToFamily(u.voterId, u.oldFamId, 'Member');
      return 'Restored member back to their family.';
    }
  }
  return null;
}
