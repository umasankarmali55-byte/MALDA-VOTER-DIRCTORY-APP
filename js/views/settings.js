// Settings, Data Management, PWA Install & About View

import { state, updateSettings, loadAllData } from '../state.js';
import { resetDatabase } from '../db.js';
import { ICONS, escapeHtml, formatDateTime } from '../utils.js';

export function renderSettings(container, { toast, navigate, triggerInstall }) {
  const s = state.settings;
  const canInstall = !!state.deferredInstallPrompt;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Settings & Data Management</h2>
        <p class="page-subtitle">Configure application preferences, theme, backups, offline install, and local storage.</p>
      </div>
    </div>

    <div class="charts-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">${ICONS.settings} Application Details</h3></div>
        <form id="settings-form" class="card-body">
          <div class="form-group mb-3">
            <label class="form-label">Application Name</label>
            <input class="form-control" name="appName" value="${escapeHtml(s.appName)}"/>
          </div>
          <div class="form-group mb-3">
            <label class="form-label">Booth Information</label>
            <input class="form-control" name="boothInfo" value="${escapeHtml(s.boothInfo)}"/>
          </div>
          <div class="form-group mb-3">
            <label class="form-label">Ward Information</label>
            <input class="form-control" name="wardInfo" value="${escapeHtml(s.wardInfo)}"/>
          </div>
          <div class="form-grid mb-3">
            <div class="form-group">
              <label class="form-label">Default Export Format</label>
              <select class="form-control" name="defaultExportFormat">
                <option value="xlsx" ${s.defaultExportFormat === 'xlsx' ? 'selected' : ''}>Excel (.xlsx)</option>
                <option value="csv" ${s.defaultExportFormat === 'csv' ? 'selected' : ''}>CSV (.csv)</option>
                <option value="pdf" ${s.defaultExportFormat === 'pdf' ? 'selected' : ''}>PDF (.pdf)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Default Print Layout</label>
              <select class="form-control" name="defaultPrintLayout">
                <option value="portrait" ${s.defaultPrintLayout === 'portrait' ? 'selected' : ''}>A4 Portrait</option>
                <option value="landscape" ${s.defaultPrintLayout === 'landscape' ? 'selected' : ''}>A4 Landscape</option>
              </select>
            </div>
          </div>
          <div class="flex-between mb-3" style="padding:10px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border);">
            <div>
              <div class="font-bold text-sm">Dark Mode</div>
              <div class="text-xs text-muted">Switch between crisp Light and Dark themes.</div>
            </div>
            <label class="switch">
              <input type="checkbox" id="st-dark" ${s.theme === 'dark' ? 'checked' : ''}/>
              <span class="switch-slider"></span>
            </label>
          </div>
          <button type="submit" class="btn btn-primary">${ICONS.check} Save Settings</button>
        </form>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <div class="card-header"><h3 class="card-title">${ICONS.install} Install as Offline App (PWA)</h3></div>
          <div class="card-body">
            <p class="text-sm text-muted mb-3">Install MALDA VOTER DIRECTORY on your Android phone, tablet, or Windows 11 computer for instant offline launch.</p>
            <button class="btn btn-primary mb-3" id="st-install" ${canInstall ? '' : 'disabled'}>${ICONS.install} ${canInstall ? 'Install App Now' : 'Install via Browser Menu'}</button>
            <div class="text-xs text-muted" style="line-height:1.6;">
              <strong>Android (Chrome):</strong> Tap menu (⋮) → <em>Install app</em> / <em>Add to Home screen</em>.<br/>
              <strong>Windows 11 (Edge / Chrome):</strong> Click the install icon in the address bar → <em>Install</em>.
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">${ICONS.shield} Database & Backup</h3></div>
          <div class="card-body">
            <div class="text-sm mb-2">Stored records: <strong>${state.voters.length} voters</strong> · <strong>${state.families.length} families</strong></div>
            <div class="text-xs text-muted mb-3">Last backup: ${escapeHtml(formatDateTime(s.lastBackupAt))}</div>
            <button class="btn btn-primary btn-sm" id="st-go-backup">${ICONS.download} Open Backup & Restore</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title" style="color:var(--danger-text);">${ICONS.alert} Data Management & Reset</h3></div>
          <div class="card-body">
            <div class="callout warn">
              Warning: Clearing browser or site data will erase locally stored records. Always download a JSON backup first.
            </div>
            <div class="flex gap-2 flex-wrap">
              <button class="btn btn-sm" id="st-reset-seed">${ICONS.restore} Restore Original Booth 96 Roll</button>
              <button class="btn btn-sm btn-outline-danger" id="st-clear-all">${ICONS.trash} Clear All Data</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="card mt-4">
      <div class="card-header"><h3 class="card-title">About</h3></div>
      <div class="card-body">
        <div class="kv-grid">
          <div class="kv-item"><label>Application</label><span>${escapeHtml(s.appName)}</span></div>
          <div class="kv-item"><label>Version</label><span class="mono">v${escapeHtml(s.version)}</span></div>
          <div class="kv-item"><label>Primary Database</label><span>IndexedDB (100% Local Offline)</span></div>
          <div class="kv-item"><label>External Tracking / CDN</label><span>None — 100% Private & Offline</span></div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    await updateSettings(data);
    toast('Settings saved!', 'success');
  });

  container.querySelector('#st-dark').addEventListener('change', async (e) => {
    await updateSettings({ theme: e.target.checked ? 'dark' : 'light' });
  });

  container.querySelector('#st-install')?.addEventListener('click', triggerInstall);
  container.querySelector('#st-go-backup').addEventListener('click', () => { state.reportTab = 'backup'; navigate('reports'); });

  container.querySelector('#st-reset-seed').addEventListener('click', async () => {
    if (!confirm('Restore original Booth 96 roll (1,013 voters, 296 families)? Any local edits will be replaced.')) return;
    if (!confirm('Final confirmation: Download a backup first if needed. Continue restoring seed roll?')) return;
    await resetDatabase('seed');
    await loadAllData();
    toast('Restored original Booth 96 roll', 'info');
  });

  container.querySelector('#st-clear-all').addEventListener('click', async () => {
    if (!confirm('WARNING: This will erase ALL voters, families, and history on this device.')) return;
    const typed = prompt('Type DELETE to confirm clearing ALL data:');
    if (typed !== 'DELETE') { toast('Clear data cancelled.', 'info'); return; }
    await resetDatabase('empty');
    await loadAllData();
    toast('All data cleared.', 'warn');
  });
}
