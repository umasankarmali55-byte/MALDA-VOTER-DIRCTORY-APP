// IndexedDB Primary Local Database
// Stores: voters, families, deletedVoters, history, backups, settings
// 100% offline, persistent across browser restarts & device reboots.

import { SEED_FAMILIES, SEED_VOTERS, SEED_META } from './seed-data.js';

const DB_NAME = 'malda_voter_directory_db';
const DB_VERSION = 1;

export const DEFAULT_SETTINGS = {
  id: 'app',
  appName: 'MALDA VOTER DIRECTORY',
  boothInfo: 'Booth 96 — Village Malda',
  defaultBooth: '96',
  defaultVillage: 'Malda',
  wardInfo: 'Wards 2, 3 & 4',
  theme: 'light',
  defaultExportFormat: 'xlsx',
  defaultPrintLayout: 'portrait',
  autoLocalBackup: true,
  lastBackupAt: null,
  version: SEED_META.version,
  initialized: true,
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('voters')) {
        const vs = db.createObjectStore('voters', { keyPath: 'id' });
        vs.createIndex('familyId', 'familyId', { unique: false });
        vs.createIndex('wardNo', 'wardNo', { unique: false });
        vs.createIndex('boothNo', 'boothNo', { unique: false });
        vs.createIndex('epicNo', 'epicNo', { unique: false });
      }
      if (!db.objectStoreNames.contains('families')) {
        const fs = db.createObjectStore('families', { keyPath: 'id' });
        fs.createIndex('wardNo', 'wardNo', { unique: false });
        fs.createIndex('houseNo', 'houseNo', { unique: false });
      }
      if (!db.objectStoreNames.contains('deletedVoters')) {
        db.createObjectStore('deletedVoters', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('history')) {
        const hs = db.createObjectStore('history', { keyPath: 'id' });
        hs.createIndex('familyId', 'familyId', { unique: false });
        hs.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains('backups')) {
        db.createObjectStore('backups', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'id' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return reqPromise(tx.objectStore(storeName).getAll());
}

export async function getOne(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readonly');
  return reqPromise(tx.objectStore(storeName).get(key));
}

export async function putOne(storeName, record) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(record);
  await txDone(tx);
  return record;
}

export async function putMany(storeName, records) {
  if (!records || !records.length) return;
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const r of records) store.put(r);
  await txDone(tx);
}

export async function deleteOne(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await txDone(tx);
}

export async function deleteMany(storeName, keys) {
  if (!keys || !keys.length) return;
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const k of keys) store.delete(k);
  await txDone(tx);
}

export async function clearStore(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).clear();
  await txDone(tx);
}

/**
 * Seed initial database on first launch only (never overwrites user edits).
 */
export async function ensureInitialized() {
  const db = await openDB();
  const settings = await getOne('settings', 'app');
  if (settings && settings.initialized) {
    return settings;
  }
  const tx = db.transaction(['voters', 'families', 'history', 'settings'], 'readwrite');
  const vStore = tx.objectStore('voters');
  const fStore = tx.objectStore('families');
  const hStore = tx.objectStore('history');
  const sStore = tx.objectStore('settings');

  for (const f of SEED_FAMILIES) fStore.put({ ...f });
  for (const v of SEED_VOTERS) vStore.put({ ...v });

  hStore.put({
    id: 'H-INIT',
    familyId: null,
    action: 'SEED_LOADED',
    description: `Loaded initial Booth 96 directory (${SEED_VOTERS.length} voters in ${SEED_FAMILIES.length} families).`,
    timestamp: new Date().toISOString(),
  });

  const initialSettings = { ...DEFAULT_SETTINGS };
  sStore.put(initialSettings);
  await txDone(tx);
  return initialSettings;
}

/**
 * Atomic multi-store transaction helper.
 */
export async function runTransaction(storeNames, mode, fn) {
  const db = await openDB();
  const tx = db.transaction(storeNames, mode);
  const result = await fn(tx);
  await txDone(tx);
  return result;
}

/**
 * Build full backup object of the entire database.
 */
export async function exportDatabasePayload() {
  const [voters, families, deletedVoters, history, settings] = await Promise.all([
    getAll('voters'),
    getAll('families'),
    getAll('deletedVoters'),
    getAll('history'),
    getOne('settings', 'app'),
  ]);
  return {
    format: 'MALDA_VOTER_DIRECTORY_BACKUP',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    appVersion: SEED_META.version,
    counts: {
      voters: voters.length,
      families: families.length,
      deletedVoters: deletedVoters.length,
      history: history.length,
    },
    settings: settings || DEFAULT_SETTINGS,
    families,
    voters,
    deletedVoters,
    history,
  };
}

/**
 * Validate a backup JSON payload before restoring.
 */
export function validateBackupPayload(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Backup file is not a valid JSON object.'] };
  }
  if (!Array.isArray(payload.voters)) errors.push('Missing "voters" list in backup.');
  if (!Array.isArray(payload.families)) errors.push('Missing "families" list in backup.');
  if (Array.isArray(payload.voters)) {
    const missingIds = payload.voters.filter((v) => !v || !v.id || !v.name).length;
    if (missingIds > 0) errors.push(`${missingIds} voter record(s) are missing required ID or name.`);
  }
  if (Array.isArray(payload.families)) {
    const missingFams = payload.families.filter((f) => !f || !f.id).length;
    if (missingFams > 0) errors.push(`${missingFams} family record(s) are missing required ID.`);
  }
  return {
    valid: errors.length === 0,
    errors,
    summary: {
      voters: Array.isArray(payload.voters) ? payload.voters.length : 0,
      families: Array.isArray(payload.families) ? payload.families.length : 0,
      deletedVoters: Array.isArray(payload.deletedVoters) ? payload.deletedVoters.length : 0,
      exportedAt: payload.exportedAt || null,
    },
  };
}

/**
 * Restore full database payload atomically (replacing current data safely).
 */
export async function restoreDatabasePayload(payload) {
  const db = await openDB();
  const tx = db.transaction(['voters', 'families', 'deletedVoters', 'history', 'settings'], 'readwrite');
  const vStore = tx.objectStore('voters');
  const fStore = tx.objectStore('families');
  const dStore = tx.objectStore('deletedVoters');
  const hStore = tx.objectStore('history');
  const sStore = tx.objectStore('settings');

  vStore.clear();
  fStore.clear();
  dStore.clear();
  hStore.clear();

  for (const f of payload.families || []) fStore.put(f);
  for (const v of payload.voters || []) vStore.put(v);
  for (const dv of payload.deletedVoters || []) dStore.put(dv);
  for (const h of payload.history || []) hStore.put(h);

  const restoredSettings = {
    ...DEFAULT_SETTINGS,
    ...(payload.settings || {}),
    id: 'app',
    initialized: true,
    lastBackupAt: new Date().toISOString(),
  };
  sStore.put(restoredSettings);

  hStore.put({
    id: `H-RESTORE-${Date.now()}`,
    familyId: null,
    action: 'BACKUP_RESTORED',
    description: `Restored backup (${(payload.voters || []).length} voters, ${(payload.families || []).length} families).`,
    timestamp: new Date().toISOString(),
  });

  await txDone(tx);
  return restoredSettings;
}

/**
 * Save a compact automatic local backup snapshot in IndexedDB (keeps latest 3).
 */
export async function saveAutoLocalBackup() {
  const payload = await exportDatabasePayload();
  const snap = {
    id: `SNAP-${Date.now()}`,
    createdAt: new Date().toISOString(),
    counts: payload.counts,
    payload,
  };
  await putOne('backups', snap);
  const all = await getAll('backups');
  all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const toRemove = all.slice(3).map((s) => s.id);
  if (toRemove.length) await deleteMany('backups', toRemove);
  return snap;
}

/**
 * Reset to factory seed data or clear all records completely.
 */
export async function resetDatabase(mode = 'seed') {
  const db = await openDB();
  const tx = db.transaction(['voters', 'families', 'deletedVoters', 'history', 'settings'], 'readwrite');
  tx.objectStore('voters').clear();
  tx.objectStore('families').clear();
  tx.objectStore('deletedVoters').clear();
  tx.objectStore('history').clear();

  if (mode === 'seed') {
    for (const f of SEED_FAMILIES) tx.objectStore('families').put({ ...f });
    for (const v of SEED_VOTERS) tx.objectStore('voters').put({ ...v });
    tx.objectStore('history').put({
      id: `H-RESET-${Date.now()}`,
      familyId: null,
      action: 'RESET_TO_SEED',
      description: `Database reset to original Booth 96 roll (${SEED_VOTERS.length} voters, ${SEED_FAMILIES.length} families).`,
      timestamp: new Date().toISOString(),
    });
  } else {
    tx.objectStore('history').put({
      id: `H-CLEAR-${Date.now()}`,
      familyId: null,
      action: 'ALL_DATA_CLEARED',
      description: 'All voter and family records were cleared by the user.',
      timestamp: new Date().toISOString(),
    });
  }
  const s = { ...DEFAULT_SETTINGS, initialized: true };
  tx.objectStore('settings').put(s);
  await txDone(tx);
  return s;
}
