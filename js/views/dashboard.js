// Dashboard View: Live KPIs, Charts, Quick Actions, Alerts & Recent Activity

import { state, computeStats } from '../state.js';
import { renderDonutChart, renderBarChart, renderHorizontalBars } from '../charts.js';
import { ICONS, escapeHtml, formatDateTime } from '../utils.js';
import { openVoterFormModal, openFamilyFormModal, openMergeFamiliesModal, openRecycleBinModal } from '../modals.js';

export function renderDashboard(container, { navigate }) {
  const s = computeStats();
  const malePct = s.totalVoters ? ((s.male / s.totalVoters) * 100).toFixed(1) : '0.0';
  const femalePct = s.totalVoters ? ((s.female / s.totalVoters) * 100).toFixed(1) : '0.0';

  const genderItems = [
    { label: 'Male', value: s.male, color: '#0284c7' },
    { label: 'Female', value: s.female, color: '#e11d48' },
  ];
  if (s.other > 0) genderItems.push({ label: 'Other', value: s.other, color: '#9333ea' });

  const wardItems = s.wardStats.map((w) => ({
    label: `Ward ${w.ward}`,
    value: w.voters,
    rightText: `${w.voters} voters · ${w.families.size} families`,
    color: w.ward === '2' ? '#2563eb' : w.ward === '3' ? '#059669' : '#ea580c',
  }));

  const ageItems = Object.entries(s.ageGroups)
    .filter(([, v]) => v > 0 || true)
    .filter(([k, v]) => k !== 'Unknown' || v > 0)
    .map(([label, value]) => ({ label, value, color: '#2563eb' }));

  const sizeItems = Object.entries(s.sizeDist)
    .filter(([, v]) => v > 0)
    .map(([label, value]) => ({
      label: `${label} ${label.startsWith('0') ? '' : 'members'}`.trim(),
      value,
      rightText: `${value} families`,
      color: '#059669',
    }));

  const recentHistory = state.history.slice(0, 6);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">${escapeHtml(state.settings.appName)}</h2>
        <p class="page-subtitle">${escapeHtml(state.settings.boothInfo)} · ${escapeHtml(state.settings.wardInfo)} · Live Offline Statistics</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary btn-mobile-grow" id="dash-add-voter">${ICONS.plus} Add Voter</button>
        <button class="btn btn-mobile-grow" id="dash-add-family">${ICONS.home} New Family</button>
        <button class="btn" id="dash-export">${ICONS.download} Export & Reports</button>
      </div>
    </div>

    ${s.dupEpicGroups > 0 || s.unassigned > 0 ? `
      <div class="flex flex-wrap gap-2 mb-3">
        ${s.dupEpicGroups > 0 ? `<div class="callout danger" style="flex:1;min-width:260px;margin:0;cursor:pointer;" id="alert-dupes"><span>${ICONS.alert}</span><div><strong>${s.dupEpicGroups} duplicate EPIC group(s)</strong> (${s.dupVoterCount} voters). Click to review.</div></div>` : ''}
        ${s.unassigned > 0 ? `<div class="callout warn" style="flex:1;min-width:260px;margin:0;cursor:pointer;" id="alert-unassigned"><span>${ICONS.users}</span><div><strong>${s.unassigned} unassigned voter(s)</strong> without a family. Click to assign.</div></div>` : ''}
      </div>
    ` : ''}

    <div class="stats-grid">
      <div class="stat-card" style="cursor:pointer;" id="kpi-voters">
        <div class="stat-card-top"><span class="stat-label">Total Voters</span><span class="stat-icon blue">${ICONS.users}</span></div>
        <div class="stat-value">${s.totalVoters.toLocaleString('en-IN')}</div>
        <div class="stat-meta">${s.hasMobile} with mobile · ${s.form16} Form 16</div>
      </div>

      <div class="stat-card" style="cursor:pointer;" id="kpi-families">
        <div class="stat-card-top"><span class="stat-label">Total Families</span><span class="stat-icon green">${ICONS.home}</span></div>
        <div class="stat-value">${s.totalFamilies.toLocaleString('en-IN')}</div>
        <div class="stat-meta">Avg family size: ${s.avgFamilySize.toFixed(2)}</div>
      </div>

      <div class="stat-card">
        <div class="stat-card-top"><span class="stat-label">Male Voters</span><span class="stat-icon male">${ICONS.users}</span></div>
        <div class="stat-value">${s.male.toLocaleString('en-IN')}</div>
        <div class="stat-meta">${malePct}% of total voters</div>
      </div>

      <div class="stat-card">
        <div class="stat-card-top"><span class="stat-label">Female Voters</span><span class="stat-icon female">${ICONS.users}</span></div>
        <div class="stat-value">${s.female.toLocaleString('en-IN')}</div>
        <div class="stat-meta">${femalePct}% of total voters</div>
      </div>

      ${s.other > 0 ? `
      <div class="stat-card">
        <div class="stat-card-top"><span class="stat-label">Other Gender</span><span class="stat-icon purple">${ICONS.users}</span></div>
        <div class="stat-value">${s.other.toLocaleString('en-IN')}</div>
        <div class="stat-meta">${((s.other / (s.totalVoters || 1)) * 100).toFixed(1)}% of total voters</div>
      </div>` : ''}

      <div class="stat-card">
        <div class="stat-card-top"><span class="stat-label">Total Households</span><span class="stat-icon blue">${ICONS.home}</span></div>
        <div class="stat-value">${s.households.toLocaleString('en-IN')}</div>
        <div class="stat-meta">Unique Ward + House No</div>
      </div>

      <div class="stat-card">
        <div class="stat-card-top"><span class="stat-label">Booths & Wards</span><span class="stat-icon green">${ICONS.grid}</span></div>
        <div class="stat-value">${s.booths} / ${s.wards}</div>
        <div class="stat-meta">${s.booths} booth(s) · ${s.wards} ward(s)</div>
      </div>

      <div class="stat-card" style="cursor:pointer;" id="kpi-unassigned">
        <div class="stat-card-top"><span class="stat-label">Unassigned Voters</span><span class="stat-icon ${s.unassigned > 0 ? 'warn' : 'green'}">${ICONS.userMinus}</span></div>
        <div class="stat-value">${s.unassigned}</div>
        <div class="stat-meta">${s.unassigned === 0 ? 'All voters assigned' : 'Need family assignment'}</div>
      </div>

      <div class="stat-card" style="cursor:pointer;" id="kpi-incomplete">
        <div class="stat-card-top"><span class="stat-label">Incomplete Records</span><span class="stat-icon warn">${ICONS.alert}</span></div>
        <div class="stat-value">${s.incomplete}</div>
        <div class="stat-meta">${s.noEpic} missing EPIC No</div>
      </div>
    </div>

    <div class="charts-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Gender Distribution</h3></div>
        <div class="card-body chart-wrap">${renderDonutChart(genderItems, 'Voters')}</div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Ward-wise Voters & Families</h3></div>
        <div class="card-body chart-wrap">${renderHorizontalBars(wardItems)}</div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Age-Group Distribution</h3></div>
        <div class="card-body chart-wrap">${renderBarChart(ageItems)}</div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Family Size Analysis</h3></div>
        <div class="card-body chart-wrap">${renderHorizontalBars(sizeItems, '#059669')}</div>
      </div>
    </div>

    <div class="charts-grid">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Quick Actions</h3></div>
        <div class="card-body">
          <div class="action-tiles" style="grid-template-columns:repeat(auto-fill,minmax(175px,1fr));">
            <button class="action-tile" id="qa-voters"><strong>${ICONS.users} Voter Directory</strong><span>Search, edit, bulk manage</span></button>
            <button class="action-tile" id="qa-families"><strong>${ICONS.home} Family Manager</strong><span>Split, merge, change head</span></button>
            <button class="action-tile" id="qa-merge"><strong>${ICONS.merge} Merge Families</strong><span>Combine two households</span></button>
            <button class="action-tile" id="qa-import"><strong>${ICONS.upload} Import Data</strong><span>CSV, Excel, JSON, PDF</span></button>
            <button class="action-tile" id="qa-bin"><strong>${ICONS.restore} Recycle Bin</strong><span>${state.deletedVoters.length} deleted voter(s)</span></button>
            <button class="action-tile" id="qa-backup"><strong>${ICONS.shield} Backup & Restore</strong><span>Full JSON backup</span></button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${ICONS.history} Recent Activity</h3>
          <span class="text-xs text-muted">${state.history.length} events</span>
        </div>
        <div class="card-body">
          ${recentHistory.length ? `
            <div class="timeline">
              ${recentHistory.map((ev) => `
                <div class="timeline-item">
                  <div>${escapeHtml(ev.description)}</div>
                  <div class="timeline-time">${escapeHtml(formatDateTime(ev.timestamp))}</div>
                </div>
              `).join('')}
            </div>
          ` : '<div class="text-muted text-sm">No activity recorded yet.</div>'}
        </div>
      </div>
    </div>
  `;

  container.querySelector('#dash-add-voter').addEventListener('click', () => openVoterFormModal());
  container.querySelector('#dash-add-family').addEventListener('click', () => openFamilyFormModal());
  container.querySelector('#dash-export').addEventListener('click', () => navigate('reports'));
  container.querySelector('#kpi-voters').addEventListener('click', () => { state.voterFilters.flag = ''; navigate('voters'); });
  container.querySelector('#kpi-families').addEventListener('click', () => navigate('families'));
  container.querySelector('#kpi-unassigned').addEventListener('click', () => { state.voterFilters.flag = 'unassigned'; navigate('voters'); });
  container.querySelector('#kpi-incomplete').addEventListener('click', () => { state.voterFilters.flag = 'incomplete'; navigate('voters'); });
  container.querySelector('#alert-dupes')?.addEventListener('click', () => { state.voterFilters.flag = 'duplicate'; navigate('voters'); });
  container.querySelector('#alert-unassigned')?.addEventListener('click', () => { state.voterFilters.flag = 'unassigned'; navigate('voters'); });
  container.querySelector('#qa-voters').addEventListener('click', () => navigate('voters'));
  container.querySelector('#qa-families').addEventListener('click', () => navigate('families'));
  container.querySelector('#qa-merge').addEventListener('click', () => openMergeFamiliesModal());
  container.querySelector('#qa-import').addEventListener('click', () => navigate('import'));
  container.querySelector('#qa-bin').addEventListener('click', () => openRecycleBinModal());
  container.querySelector('#qa-backup').addEventListener('click', () => { state.reportTab = 'backup'; navigate('reports'); });
}
