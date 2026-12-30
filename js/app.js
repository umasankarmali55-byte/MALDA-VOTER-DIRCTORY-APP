// MALDA VOTER DIRECTORY — Main Application Controller

import {
  state,
  subscribe,
  loadAllData,
  updateSettings,
  performUndo,
  getVoterById,
  getFamilyById,
} from './state.js';
import { ICONS, escapeHtml, highlight, debounce } from './utils.js';
import { initModals, openVoterDetailsModal, openVoterFormModal } from './modals.js';
import { renderDashboard } from './views/dashboard.js';
import { renderVoters } from './views/voters.js';
import { renderFamilies } from './views/families.js';
import { renderImport } from './views/import-view.js';
import { renderExportReports } from './views/export-reports.js';
import { renderSettings } from './views/settings.js';

const viewRoot = document.getElementById('view-root');
const toastRoot = document.getElementById('toast-root');
const modalRoot = document.getElementById('modal-root');

function toast(message, type = 'info', opts = {}) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span>${opts.undo ? `<button class="toast-action" id="t-undo">Undo</button>` : ''}`;
  toastRoot.appendChild(el);
  if (opts.undo) {
    el.querySelector('#t-undo').addEventListener('click', async () => {
      el.remove();
      const msg = await performUndo();
      if (msg) toast(msg, 'success');
    });
  }
  setTimeout(() => el.remove(), opts.undo ? 6500 : 3500);
}

initModals(modalRoot, toast);

function navigate(route) {
  state.route = route;
  renderAll();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

async function triggerInstall() {
  if (!state.deferredInstallPrompt) {
    toast('Use your browser menu (⋮ / Share) → Install App to add offline shortcut.', 'info');
    return;
  }
  state.deferredInstallPrompt.prompt();
  const choice = await state.deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    toast('MALDA VOTER DIRECTORY installed!', 'success');
    state.deferredInstallPrompt = null;
    updateChrome();
  }
}

function updateChrome() {
  // Update sidebar & bottom nav active state + counts
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === state.route);
  });
  const bv = document.getElementById('nav-count-voters');
  const bf = document.getElementById('nav-count-families');
  if (bv) bv.textContent = String(state.voters.length);
  if (bf) bf.textContent = String(state.families.length);

  // App titles
  const titleEl = document.getElementById('sidebar-app-name');
  if (titleEl) titleEl.textContent = state.settings.appName;
  const boothEl = document.getElementById('sidebar-booth-info');
  if (boothEl) boothEl.textContent = state.settings.boothInfo;
  const mobileTitle = document.getElementById('mobile-app-name');
  if (mobileTitle) mobileTitle.textContent = state.settings.appName;

  // Theme button icon
  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) {
    themeBtn.innerHTML = state.settings.theme === 'dark' ? ICONS.sun : ICONS.moon;
    themeBtn.title = state.settings.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  }

  // Install buttons visibility
  const installBtn = document.getElementById('btn-install');
  if (installBtn) installBtn.classList.toggle('hidden', !state.deferredInstallPrompt);
}

function updateOnlineStatus() {
  const pill = document.getElementById('online-pill');
  const online = navigator.onLine;
  if (pill) {
    pill.classList.toggle('offline', !online);
    pill.innerHTML = `<span class="status-dot"></span>${online ? 'Online · Offline Ready' : 'Offline Mode Active'}`;
  }
}

function renderActiveView() {
  // Preserve focus/caret for live search inputs inside views
  const active = document.activeElement;
  const activeId = active && (active.id === 'v-search' || active.id === 'fam-search') ? active.id : null;
  const selStart = activeId ? active.selectionStart : null;
  const selEnd = activeId ? active.selectionEnd : null;

  const ctx = { navigate, toast, triggerInstall };
  switch (state.route) {
    case 'dashboard': renderDashboard(viewRoot, ctx); break;
    case 'voters': renderVoters(viewRoot, ctx); break;
    case 'families': renderFamilies(viewRoot, ctx); break;
    case 'import': renderImport(viewRoot, ctx); break;
    case 'reports': renderExportReports(viewRoot, ctx); break;
    case 'settings': renderSettings(viewRoot, ctx); break;
    default: renderDashboard(viewRoot, ctx); break;
  }

  if (activeId) {
    const restored = document.getElementById(activeId);
    if (restored) {
      restored.focus();
      try { restored.setSelectionRange(selStart, selEnd); } catch {}
    }
  }
}

function renderAll() {
  updateChrome();
  renderActiveView();
}

// ---------- Global Instant Search ----------
function setupGlobalSearch() {
  const input = document.getElementById('global-search');
  const clearBtn = document.getElementById('global-search-clear');
  const dropdown = document.getElementById('global-search-results');

  const closeDrop = () => dropdown.classList.add('hidden');

  const runSearch = debounce(() => {
    const q = input.value.trim();
    clearBtn.classList.toggle('hidden', !q);
    if (!q) {
      closeDrop();
      return;
    }
    const low = q.toLowerCase();

    const matchedVoters = state.voters.filter((v) => {
      return [v.name, v.epicNo, v.serialNo, v.houseNo, v.familyId, v.wardNo, v.boothNo, v.mobile]
        .join(' ').toLowerCase().includes(low);
    }).slice(0, 8);

    const matchedFamilies = state.families.filter((f) => {
      const head = f.headVoterId ? getVoterById(f.headVoterId) : null;
      return [f.id, f.houseNo, f.familySerialNo, f.wardNo, f.boothNo, head?.name || '']
        .join(' ').toLowerCase().includes(low);
    }).slice(0, 6);

    if (!matchedVoters.length && !matchedFamilies.length) {
      dropdown.innerHTML = `<div style="padding:14px;text-align:center;" class="text-sm text-muted">No matches for "${escapeHtml(q)}"</div>`;
      dropdown.classList.remove('hidden');
      return;
    }

    let html = '';
    if (matchedVoters.length) {
      html += `<div class="search-drop-group">Voters (${matchedVoters.length})</div>`;
      html += matchedVoters.map((v) => `
        <button class="search-drop-item" data-gs-voter="${escapeHtml(v.id)}">
          <div>
            <div class="search-drop-title">${highlight(v.name, q)}</div>
            <div class="search-drop-sub">Sl #${highlight(v.serialNo || '-', q)} · ${highlight(v.epicNo || 'No EPIC', q)} · House #${highlight(v.houseNo || '-', q)} · Ward ${escapeHtml(v.wardNo || '-')}</div>
          </div>
          <span class="badge badge-neutral">${escapeHtml(v.gender || '')}</span>
        </button>
      `).join('');
    }
    if (matchedFamilies.length) {
      html += `<div class="search-drop-group">Families (${matchedFamilies.length})</div>`;
      html += matchedFamilies.map((f) => {
        const head = f.headVoterId ? getVoterById(f.headVoterId) : null;
        return `
          <button class="search-drop-item" data-gs-family="${escapeHtml(f.id)}">
            <div>
              <div class="search-drop-title">House #${highlight(f.houseNo || '-', q)} — ${highlight(f.id, q)}</div>
              <div class="search-drop-sub">Head: ${highlight(head?.name || '—', q)} · Ward ${escapeHtml(f.wardNo || '-')} · Booth ${escapeHtml(f.boothNo || '-')}</div>
            </div>
            <span class="badge badge-blue">Family</span>
          </button>
        `;
      }).join('');
    }
    dropdown.innerHTML = html;
    dropdown.classList.remove('hidden');

    dropdown.querySelectorAll('[data-gs-voter]').forEach((b) => {
      b.addEventListener('click', () => {
        closeDrop();
        openVoterDetailsModal(b.dataset.gsVoter);
      });
    });
    dropdown.querySelectorAll('[data-gs-family]').forEach((b) => {
      b.addEventListener('click', () => {
        const fam = getFamilyById(b.dataset.gsFamily);
        state.familyFilters.query = fam ? (fam.id || fam.houseNo) : '';
        closeDrop();
        navigate('families');
      });
    });
  }, 150);

  input.addEventListener('input', runSearch);
  input.addEventListener('focus', () => { if (input.value.trim()) runSearch(); });
  clearBtn.addEventListener('click', () => {
    input.value = '';
    clearBtn.classList.add('hidden');
    closeDrop();
    input.focus();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.global-search-wrap')) closeDrop();
  });
}

// ---------- Service Worker & Update Notification ----------
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./service-worker.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          const banner = document.getElementById('update-banner');
          if (banner) {
            banner.classList.remove('hidden');
            banner.querySelector('#btn-apply-update').addEventListener('click', () => {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
              window.location.reload();
            });
          }
        }
      });
    });
  }).catch(() => {
    // Silent fail on file:// previews
  });
}

// ---------- Wire Static Controls & Boot ----------
function wireShell() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });

  document.getElementById('btn-theme')?.addEventListener('click', async () => {
    const next = state.settings.theme === 'dark' ? 'light' : 'dark';
    await updateSettings({ theme: next });
  });

  document.getElementById('btn-quick-add')?.addEventListener('click', () => openVoterFormModal());
  document.getElementById('btn-install')?.addEventListener('click', triggerInstall);

  // Inject crisp SVG icons into static shell buttons
  document.querySelectorAll('[data-icon]').forEach((el) => {
    const name = el.dataset.icon;
    if (ICONS[name]) el.innerHTML = ICONS[name];
  });

  window.addEventListener('online', () => { updateOnlineStatus(); toast('Connection restored', 'info'); });
  window.addEventListener('offline', () => { updateOnlineStatus(); toast('Offline mode active — all features work locally', 'warn'); });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    updateChrome();
  });

  updateOnlineStatus();
  setupGlobalSearch();
}

subscribe(renderAll);

(async function init() {
  try {
    wireShell();
    registerServiceWorker();
    await loadAllData();
  } catch (err) {
    console.error('App startup error:', err);
    if (viewRoot) {
      viewRoot.innerHTML = `
        <div class="callout danger" style="max-width:640px;margin:24px auto;">
          <div>
            <strong>Could not load the offline voter database.</strong><br/>
            <span class="text-sm">${escapeHtml(err?.message || String(err))}</span><br/><br/>
            <span class="text-xs">Tip: On Windows, double-click <code>start-app.bat</code> instead of opening <code>index.html</code> directly.</span>
          </div>
        </div>
      `;
    }
  }
})();
