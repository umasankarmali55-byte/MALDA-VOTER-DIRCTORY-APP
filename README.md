# MALDA VOTER DIRECTORY — Advanced Offline PWA (v2.0.0)

A complete, 100% offline-first Progressive Web App (PWA) for managing **Booth 96 — Village Malda (Wards 2, 3 & 4)** voter records and families. Zero external runtime CDN dependencies, zero mandatory login, zero cloud uploads — all data stays safely on your device inside **IndexedDB**.

---

## Key Features

- **100% Offline & Installable PWA** — Caches all HTML, CSS, JavaScript, icons, and seed data locally with a Service Worker. Install on Android smartphones, tablets, and Windows 11 computers.
- **Preloaded Real Dataset** — Includes all **1,013 voters** across **296 families** (293 unique Ward + House households) from Booth 96, Village Malda (Wards 2, 3 & 4).
- **Dashboard & Live Analytics** — Total voters, families, male/female/other breakdown, households, booths, wards, average family size, unassigned voters, incomplete records, and interactive SVG charts.
- **Complete Voter Directory** — Table & card views, instant global & local search with highlighting, sorting (serial no, name, age, house no), filtering (gender, ward, booth, family, unassigned, duplicate EPIC, incomplete, Form 16, no EPIC, has mobile), multi-select, bulk edit, bulk delete, Recycle Bin with Restore & Undo.
- **Advanced Family Management**:
  - Add, edit, and delete families (with explicit choice to **retain** or delete members).
  - Add voter to family, move member between families, change family head, view family history.
  - **Two distinct actions**: *Remove from Family* (keeps voter in directory as unassigned) vs *Delete Voter* (moves to Recycle Bin).
  - **Split Family**: Move selected members into a new family with a new Family ID and house number while keeping remaining members and preserving official serial numbers.
  - **Merge Families**: Combine two families safely without losing records or changing serial numbers.
- **Offline Import Wizard** — Import `.csv`, `.xlsx` (Excel), `.json` backups (plain or AES-256 encrypted), and pasted PDF voter roll text lines with preview, column mapping, validation, duplicate detection, and summary.
- **Offline Export, PDF & Print Center**:
  - Genuine multi-sheet Excel (`.xlsx`) export (zero external libraries).
  - UTF-8 BOM CSV (`.csv`) export.
  - Genuine PDF 1.4 report generation (A4 Portrait & Landscape, repeated table headers, page numbers `Page X of Y`, family-wise grouped PDF, gender statistics PDF).
  - Print-friendly A4 layouts for all families, selected families, ward-wise, booth-wise, or filtered voters.
  - **10 Analytical Reports**, each exportable to Excel, CSV, and PDF.
- **Backup & Data Safety** — Full JSON backup download/restore with validation, optional **password-protected AES-256-GCM encrypted backup**, automatic local snapshots in IndexedDB, and multi-confirmation reset controls.
- **Modern UI/UX** — Professional blue & white palette, Light & Dark modes, desktop sidebar navigation, mobile bottom navigation bar.

---

## How to Run & Install

> **Note:** Service Workers & IndexedDB PWA install require serving over `http://localhost` or `https://` (not double-clicking `file://`).

### Option 1: Run Locally with Node / Python
In this project folder, run any simple static server, for example:
```bash
npx serve .
```
or
```bash
python -m http.server 8080
```
Then open `http://localhost:8080` in Chrome or Edge.

### Option 2: Deploy to Cloudflare Workers / Pages / GitHub Pages
Upload the entire folder contents (`index.html`, `manifest.json`, `service-worker.js`, `css/`, `js/`, `icons/`) as static assets.

### Install on Android (Chrome)
1. Open the hosted URL in Chrome on your phone.
2. Tap the **⋮** menu (top right) → **Install app** (or **Add to Home screen**).
3. Launch **Malda Voters** from your home screen — it works **100% offline**!

### Install on Windows 11 (Edge / Chrome)
1. Open the URL in Microsoft Edge or Google Chrome.
2. Click the **Install** icon in the address bar (or Settings → *Install App Now*).
3. It installs as a standalone desktop app with offline support.

---

## Important Data Safety Tips

- All records are stored locally in your browser's **IndexedDB** database.
- Clearing browser/site data can erase locally stored records.
- Go to **Export & Reports → Backup & Restore** regularly to download a full `.json` (or password-encrypted) backup file.

---

## Project Structure

- `index.html` — Main HTML5 application shell
- `manifest.json` — Web App Manifest for Android & Windows install
- `service-worker.js` — Offline-first cache-all Service Worker
- `css/` — `variables.css`, `layout.css`, `components.css`, `print.css`
- `js/` — `app.js`, `db.js`, `state.js`, `utils.js`, `seed-data.js`, `crypto-backup.js`, `csv-engine.js`, `xlsx-engine.js`, `pdf-engine.js`, `charts.js`, `modals.js`
- `js/views/` — `dashboard.js`, `voters.js`, `families.js`, `import-view.js`, `export-reports.js`, `settings.js`
- `icons/` — `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`
