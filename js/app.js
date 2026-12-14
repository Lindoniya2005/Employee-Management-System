/*
 * app.js – rendering and event handling.
 * The UI is a function of state: every change goes through dispatch(),
 * which runs the reducer, saves to storage and calls render().
 *
 * A few things are short-lived UI details rather than app data, so they are kept
 * outside the reducer (like a React component's local state): the upload queue,
 * image thumbnail URLs and the open preview URL.
 */

let state = createInitialState();
let renderedModal = null;   // modal object currently drawn in the <dialog>
let renderedModalDocs = null;
let toastTimer = null;
let uploadQueue = [];       // [{ key, file, error }]
let previewUrl = null;
const thumbCache = new Map(); // doc id -> object URL

const $ = sel => document.querySelector(sel);
const els = {
  kpis: $('#kpis'),
  body: $('#empBody'),
  empty: $('#emptyState'),
  pager: $('#pager'),
  info: $('#resultInfo'),
  search: $('#searchInput'),
  status: $('#statusFilter'),
  selectAll: $('#selectAll'),
  bulkBar: $('#bulkBar'),
  bulkCount: $('#bulkCount'),
  bars: $('#deptBars'),
  donut: $('#statusDonut'),
  modal: $('#modal'),
  toast: $('#toast'),
  themeToggle: $('#themeToggle'),
  // documents
  upEmployee: $('#upEmployee'),
  upCategory: $('#upCategory'),
  dropzone: $('#dropzone'),
  fileInput: $('#fileInput'),
  queue: $('#uploadQueue'),
  uploadBtn: $('#uploadBtn'),
  docGrid: $('#docGrid'),
  docSearch: $('#docSearch'),
  docEmployeeFilter: $('#docEmployeeFilter')
};

const VIEW_META = {
  dashboard: ['Dashboard', 'Overview of your team at a glance'],
  employees: ['Employees', 'Add, edit and manage employee records'],
  documents: ['Documents', 'Upload and manage employee documents']
};

function dispatch(action) {
  const prev = state;
  state = reducer(state, action);
  if (state.employees !== prev.employees) saveEmployees(state.employees);
  if (state.documents !== prev.documents) saveDocuments(state.documents);
  if (state.theme !== prev.theme) saveTheme(state.theme);
  render();
}

/* ---------- Formatting helpers ---------- */
const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const formatMoney = n => inr.format(Number(n) || 0);

function formatCompactMoney(n) {
  if (n >= 1e7) return '₹' + (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr';
  if (n >= 1e5) return '₹' + (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' L';
  return formatMoney(n);
}

function formatDate(iso) {
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return isNaN(d) ? '—' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function tenure(iso) {
  const start = new Date(iso + 'T00:00:00');
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months--;
  if (months < 1) return 'Less than a month';
  const y = Math.floor(months / 12), m = months % 12;
  return [y && `${y} yr${y > 1 ? 's' : ''}`, m && `${m} mo`].filter(Boolean).join(' ');
}

const isNewHire = iso => (Date.now() - new Date(iso + 'T00:00:00')) / 864e5 <= 90;

const DEPT_COLORS = {
  Engineering: '#6366f1', Design: '#ec4899', Marketing: '#f97316', Sales: '#22c55e',
  HR: '#06b6d4', Finance: '#eab308', Operations: '#a855f7'
};
const STATUS_COLORS = { Active: '#22c55e', 'On Leave': '#f59e0b', Inactive: '#94a3b8' };
const CAT_COLORS = {
  Resume: '#6366f1', 'ID Proof': '#0ea5e9', 'Offer Letter': '#22c55e', Contract: '#f97316',
  Certificate: '#eab308', Payslip: '#ec4899', Other: '#64748b'
};

function avatarHTML(e, size = '') {
  if (!e) return `<span class="avatar ${size} ghost"><i class="fa-solid fa-user"></i></span>`;
  const initials = (e.firstName[0] || '') + (e.lastName[0] || '');
  let hash = 0;
  for (const ch of fullName(e)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return `<span class="avatar ${size}" style="--h:${hash % 360}">${escapeHTML(initials.toUpperCase())}</span>`;
}

const statusClass = s => 'status-' + s.toLowerCase().replace(/\s+/g, '-');
const findEmployee = id => state.employees.find(e => e.id === id);
const findDoc = id => state.documents.find(d => d.id === id);
const ownerName = doc => { const e = findEmployee(doc.employeeId); return e ? fullName(e) : 'Unassigned'; };

function highlight(text, query = state.query) {
  const words = query.trim().split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return escapeHTML(text);
  // split() with a capture group puts the matches at odd indexes
  return String(text).split(new RegExp(`(${words.join('|')})`, 'gi'))
    .map((part, i) => (i % 2 ? `<mark>${escapeHTML(part)}</mark>` : escapeHTML(part)))
    .join('');
}

/* =========================================================
   Render
   ========================================================= */
function render() {
  document.documentElement.dataset.theme = state.theme;
  els.themeToggle.innerHTML = `<i class="fa-solid fa-${state.theme === 'dark' ? 'sun' : 'moon'}"></i>`;

  // Views and navigation
  document.querySelectorAll('.view').forEach(v => (v.hidden = v.id !== 'view-' + state.view));
  document.querySelectorAll('.nav-link').forEach(a => {
    const active = a.dataset.view === state.view;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const [title, sub] = VIEW_META[state.view];
  $('#pageTitle').textContent = title;
  $('#pageSub').textContent = sub;
  document.title = `${title} · StaffDesk`;
  $('#navEmpCount').textContent = state.employees.length;
  $('#navDocCount').textContent = state.documents.length || '';

  renderTags();
  if (state.view === 'dashboard') renderDashboard();
  if (state.view === 'employees') renderEmployees();
  if (state.view === 'documents') renderDocuments();

  const docsChangedUnderView = state.modal?.type === 'view' && state.documents !== renderedModalDocs;
  if (state.modal !== renderedModal || docsChangedUnderView) renderModal(state.modal !== renderedModal);
}

function renderTags() {
  const counts = getDepartmentCounts(state.employees);
  const html = ['All', ...DEPARTMENTS].map(d => `
    <button type="button" class="tag ${state.department === d ? 'active' : ''}" data-dept="${d}"
      aria-pressed="${state.department === d}" style="--dot:${DEPT_COLORS[d] || 'var(--primary)'}">
      ${d !== 'All' ? '<span class="dot"></span>' : '<i class="fa-solid fa-layer-group"></i>'}
      ${d === 'All' ? 'All Departments' : d}
      <span class="count">${counts[d] || 0}</span>
    </button>`).join('');
  document.querySelectorAll('[data-dept-tags]').forEach(el => (el.innerHTML = html));
}

/* ---------- Dashboard ---------- */
function renderDashboard() {
  const now = new Date();
  const hour = now.getHours();
  $('#bannerGreeting').textContent = hour < 12 ? 'Good morning!' : hour < 17 ? 'Good afternoon!' : 'Good evening!';
  $('#bannerDate').textContent = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const all = getKpis({ ...state, department: 'All' });
  const depts = new Set(state.employees.map(e => e.department)).size;
  $('#bannerSummary').textContent =
    `You're managing ${all.total} employee${all.total === 1 ? '' : 's'} across ${depts} department${depts === 1 ? '' : 's'}. ` +
    (all.newHires ? `${all.newHires} joined in the last 90 days.` : 'No new hires in the last 90 days.');
  $('#bannerActive').textContent = all.active;
  $('#bannerDocs').textContent = state.documents.length;

  renderKpis();
  renderBars();
  renderDonut();
  renderRecentHires();
  renderRecentDocs();
}

function renderKpis() {
  const k = getKpis(state);
  const scope = state.department === 'All' ? 'All departments' : state.department;
  const cards = [
    { icon: 'fa-users', tone: 'indigo', label: 'Total Employees', value: k.total, note: scope },
    { icon: 'fa-user-check', tone: 'green', label: 'Active', value: k.active, note: `${k.activePct}% of team`, meter: k.activePct },
    { icon: 'fa-umbrella-beach', tone: 'amber', label: 'On Leave', value: k.onLeave, note: k.onLeave === 1 ? '1 person away' : `${k.onLeave} people away` },
    { icon: 'fa-indian-rupee-sign', tone: 'pink', label: 'Avg. Salary', value: formatCompactMoney(k.avgSalary), note: `Payroll ${formatCompactMoney(k.payroll)} / yr` },
    { icon: 'fa-user-plus', tone: 'cyan', label: 'New Hires', value: k.newHires, note: 'Joined in last 90 days' },
    { icon: 'fa-hourglass-half', tone: 'violet', label: 'Avg. Tenure', value: `${k.avgTenure.toFixed(1)} yrs`, note: 'Time with company' }
  ];
  els.kpis.innerHTML = cards.map(c => `
    <article class="kpi tone-${c.tone}">
      <div class="kpi-top">
        <span class="kpi-icon"><i class="fa-solid ${c.icon}"></i></span>
        <p class="kpi-label">${c.label}</p>
      </div>
      <p class="kpi-value">${c.value}</p>
      <p class="kpi-note">${escapeHTML(c.note)}</p>
      ${c.meter !== undefined ? `<div class="meter" role="presentation"><span style="width:${c.meter}%"></span></div>` : ''}
    </article>`).join('');
}

function renderBars() {
  const counts = getDepartmentCounts(state.employees);
  const max = Math.max(1, ...DEPARTMENTS.map(d => counts[d]));
  const total = state.employees.length || 1;
  els.bars.innerHTML = DEPARTMENTS.map(d => `
    <button type="button" class="bar-row ${state.department === d ? 'active' : ''}" data-dept="${d}" title="Show ${d} employees">
      <span class="bar-label"><span class="dot" style="--dot:${DEPT_COLORS[d]}"></span>${d}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${(counts[d] / max) * 100}%;--dot:${DEPT_COLORS[d]}"></span></span>
      <span class="bar-value">${counts[d]} <small>${Math.round((counts[d] / total) * 100)}%</small></span>
    </button>`).join('');
}

function renderDonut() {
  const data = getStatusCounts(state);
  const total = data.reduce((s, d) => s + d.count, 0);
  $('#donutScope').textContent = state.department === 'All' ? 'All departments' : state.department;
  let acc = 0;
  const stops = data.map(d => {
    const start = total ? (acc / total) * 360 : 0;
    acc += d.count;
    const end = total ? (acc / total) * 360 : 0;
    return `${STATUS_COLORS[d.status]} ${start}deg ${end}deg`;
  });
  const bg = total ? `conic-gradient(${stops.join(',')})` : 'var(--surface-2)';
  els.donut.innerHTML = `
    <div class="donut" style="background:${bg}" role="img"
      aria-label="${data.map(d => `${d.count} ${d.status}`).join(', ')}">
      <div class="donut-hole"><strong>${total}</strong><span>Employees</span></div>
    </div>
    <ul class="legend">
      ${data.map(d => `
        <li>
          <span class="dot" style="--dot:${STATUS_COLORS[d.status]}"></span>
          <span>${d.status}</span>
          <strong>${d.count}</strong>
          <small>${total ? Math.round((d.count / total) * 100) : 0}%</small>
        </li>`).join('')}
    </ul>`;
}

function renderRecentHires() {
  const list = getRecentHires(state);
  $('#recentHires').innerHTML = list.length ? list.map(e => `
    <li>
      <button type="button" class="mini-item" data-emp-id="${e.id}">
        ${avatarHTML(e)}
        <span class="mini-main"><strong>${escapeHTML(fullName(e))}</strong><small>${escapeHTML(e.role)} · ${escapeHTML(e.department)}</small></span>
        <span class="mini-side">${isNewHire(e.joinDate) ? '<span class="pill-new">New</span>' : ''}<small>${formatDate(e.joinDate)}</small></span>
      </button>
    </li>`).join('') : '<li class="mini-empty">No employees yet</li>';
}

function docIconHTML(doc, size = '') {
  const k = fileKind(doc.ext);
  return `<span class="file-icon ${size}" style="--c:${k.color}"><i class="fa-solid ${k.icon}"></i></span>`;
}

function renderRecentDocs() {
  const list = state.documents.slice().sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).slice(0, 5);
  $('#recentDocs').innerHTML = list.length ? list.map(d => `
    <li>
      <button type="button" class="mini-item" data-doc-open="${d.id}">
        ${docIconHTML(d)}
        <span class="mini-main"><strong>${escapeHTML(d.name)}</strong><small>${escapeHTML(ownerName(d))} · ${escapeHTML(d.category)}</small></span>
        <span class="mini-side"><small>${formatBytes(d.size)}</small><small>${formatDate(d.uploadedAt)}</small></span>
      </button>
    </li>`).join('') : `
    <li class="mini-empty">
      <i class="fa-solid fa-cloud-arrow-up"></i>
      <span>No documents uploaded yet.</span>
      <a href="#documents" class="link-btn">Upload the first one</a>
    </li>`;
}

/* ---------- Employees ---------- */
function renderEmployees() {
  const visible = getVisibleEmployees(state);
  const pg = paginate(visible, state.page);
  renderTable(pg);
  renderPager(pg, visible.length);
  renderBulkBar();
  if (els.search.value !== state.query) els.search.value = state.query;
  els.status.value = state.status;
  els.info.textContent = visible.length
    ? `Showing ${pg.start + 1}–${pg.start + pg.rows.length} of ${visible.length} employee${visible.length === 1 ? '' : 's'}`
      + (state.department !== 'All' ? ` in ${state.department}` : '')
    : 'No matching employees';
}

function renderTable(pg) {
  els.empty.hidden = pg.rows.length > 0;
  const docCount = new Map();
  state.documents.forEach(d => docCount.set(d.employeeId, (docCount.get(d.employeeId) || 0) + 1));

  els.body.innerHTML = pg.rows.map(e => {
    const checked = state.selected.includes(e.id);
    const docs = docCount.get(e.id) || 0;
    return `
    <tr data-id="${e.id}" class="${checked ? 'selected' : ''}">
      <td class="col-check"><input type="checkbox" data-select="${e.id}" ${checked ? 'checked' : ''} aria-label="Select ${escapeHTML(fullName(e))}" /></td>
      <td data-label="Employee">
        <div class="person">
          ${avatarHTML(e)}
          <div>
            <strong>${highlight(fullName(e))}</strong>
            ${docs ? `<span class="doc-chip" title="${docs} document${docs === 1 ? '' : 's'}"><i class="fa-solid fa-paperclip"></i>${docs}</span>` : ''}
            <span class="sub">${highlight(e.email)}</span>
          </div>
        </div>
      </td>
      <td data-label="Department"><span class="dept" style="--dot:${DEPT_COLORS[e.department] || '#64748b'}"><span class="dot"></span>${escapeHTML(e.department)}</span></td>
      <td data-label="Role">${highlight(e.role)}<span class="sub">${highlight(e.id)}</span></td>
      <td data-label="Status"><span class="badge ${statusClass(e.status)}">${escapeHTML(e.status)}</span></td>
      <td data-label="Salary" class="num">${formatMoney(e.salary)}</td>
      <td data-label="Joined">${formatDate(e.joinDate)}</td>
      <td class="col-actions">
        <div class="row-actions">
          <button type="button" class="icon-btn" data-action="view" title="View details" aria-label="View ${escapeHTML(fullName(e))}"><i class="fa-solid fa-eye"></i></button>
          <button type="button" class="icon-btn" data-action="edit" title="Edit" aria-label="Edit ${escapeHTML(fullName(e))}"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="icon-btn danger" data-action="delete" title="Delete" aria-label="Delete ${escapeHTML(fullName(e))}"><i class="fa-solid fa-trash"></i></button>
        </div>
      </td>
    </tr>`;
  }).join('');

  const pageIds = pg.rows.map(e => e.id);
  const selectedOnPage = pageIds.filter(id => state.selected.includes(id)).length;
  els.selectAll.checked = pageIds.length > 0 && selectedOnPage === pageIds.length;
  els.selectAll.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length;
  els.selectAll.disabled = pageIds.length === 0;

  document.querySelectorAll('.sort').forEach(btn => {
    const active = btn.dataset.sort === state.sort.key;
    btn.classList.toggle('active', active);
    btn.querySelector('i').className = 'fa-solid ' + (active ? (state.sort.dir === 'asc' ? 'fa-arrow-up' : 'fa-arrow-down') : 'fa-sort');
    btn.closest('th').setAttribute('aria-sort', active ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  });
}

function renderPager(pg, total) {
  if (total <= PAGE_SIZE) { els.pager.innerHTML = ''; return; }
  const btn = (page, label, opts = {}) =>
    `<button type="button" class="page-btn ${opts.active ? 'active' : ''}" data-page="${page}" ${opts.disabled ? 'disabled' : ''}
      ${opts.aria ? `aria-label="${opts.aria}"` : ''} ${opts.active ? 'aria-current="page"' : ''}>${label}</button>`;
  let html = btn(pg.page - 1, '<i class="fa-solid fa-chevron-left"></i>', { disabled: pg.page === 1, aria: 'Previous page' });
  for (let p = 1; p <= pg.totalPages; p++) html += btn(p, p, { active: p === pg.page });
  html += btn(pg.page + 1, '<i class="fa-solid fa-chevron-right"></i>', { disabled: pg.page === pg.totalPages, aria: 'Next page' });
  els.pager.innerHTML = html;
}

function renderBulkBar() {
  const n = state.selected.length;
  els.bulkBar.hidden = n === 0;
  els.bulkCount.textContent = `${n} employee${n === 1 ? '' : 's'} selected`;
}

/* ---------- Documents ---------- */
let employeesInSelects = null;

function employeeOptions() {
  return state.employees.slice().sort((a, b) => fullName(a).localeCompare(fullName(b)))
    .map(e => `<option value="${e.id}">${escapeHTML(fullName(e))} · ${escapeHTML(e.department)}</option>`).join('');
}

function renderDocuments() {
  // Rebuild the employee dropdowns only when the employee list changes (keeps the user's choice)
  if (employeesInSelects !== state.employees) {
    employeesInSelects = state.employees;
    const keepUp = els.upEmployee.value;
    els.upEmployee.innerHTML = `<option value="" disabled>Select employee</option>` + employeeOptions();
    els.upEmployee.value = findEmployee(keepUp) ? keepUp : '';
    els.docEmployeeFilter.innerHTML = `<option value="All">All employees</option>` + employeeOptions();
  }
  els.docEmployeeFilter.value = findEmployee(state.docEmployee) ? state.docEmployee : 'All';
  if (els.docSearch.value !== state.docQuery) els.docSearch.value = state.docQuery;

  renderQueue();
  renderStorage();

  // Category tags
  const counts = getDocumentCounts(state);
  $('#docCatTags').innerHTML = ['All', ...DOC_CATEGORIES].map(c => `
    <button type="button" class="tag ${state.docCategory === c ? 'active' : ''}" data-doc-cat="${c}"
      aria-pressed="${state.docCategory === c}" style="--dot:${CAT_COLORS[c] || 'var(--primary)'}">
      ${c === 'All' ? '<i class="fa-solid fa-folder"></i>' : '<span class="dot"></span>'}
      ${c === 'All' ? 'All Types' : c}
      <span class="count">${counts[c] || 0}</span>
    </button>`).join('');

  // Grid
  const docs = getVisibleDocuments(state);
  const totalSize = docs.reduce((s, d) => s + d.size, 0);
  $('#docInfo').textContent = docs.length ? `${docs.length} document${docs.length === 1 ? '' : 's'} · ${formatBytes(totalSize)}` : 'No matching documents';
  const empty = $('#docEmpty');
  empty.hidden = docs.length > 0;
  if (!docs.length) {
    const none = state.documents.length === 0;
    $('#docEmptyTitle').textContent = none ? 'No documents yet' : 'No documents match';
    $('#docEmptyText').textContent = none
      ? 'Upload a resume, ID proof or contract using the form above.'
      : 'Try another search, type or employee.';
  }

  els.docGrid.innerHTML = docs.map(d => {
    const k = fileKind(d.ext);
    const emp = findEmployee(d.employeeId);
    const thumb = isImageExt(d.ext)
      ? `<img alt="" data-thumb="${d.id}" ${thumbCache.has(d.id) ? `src="${thumbCache.get(d.id)}"` : ''} />`
      : `<i class="fa-solid ${k.icon}"></i>`;
    return `
    <article class="doc-card" data-doc-id="${d.id}">
      <button type="button" class="doc-thumb" data-doc-action="preview" style="--c:${k.color}" aria-label="Preview ${escapeHTML(d.name)}">
        ${thumb}
        <span class="ext-badge">${escapeHTML((d.ext || 'file').toUpperCase())}</span>
      </button>
      <div class="doc-body">
        <p class="doc-name" title="${escapeHTML(d.name)}">${highlight(d.name, state.docQuery)}</p>
        <p class="doc-meta">
          <span class="cat-badge" style="--dot:${CAT_COLORS[d.category] || '#64748b'}">${escapeHTML(d.category)}</span>
          <span>${formatBytes(d.size)}</span>
        </p>
        <div class="doc-owner">
          ${avatarHTML(emp, 'xs')}
          <span>${highlight(emp ? fullName(emp) : 'Unassigned', state.docQuery)}</span>
          <small>${formatDate(d.uploadedAt)}</small>
        </div>
      </div>
      <div class="doc-actions">
        <button type="button" class="icon-btn" data-doc-action="preview" title="Preview"><i class="fa-solid fa-eye"></i></button>
        <button type="button" class="icon-btn" data-doc-action="download" title="Download"><i class="fa-solid fa-download"></i></button>
        <button type="button" class="icon-btn danger" data-doc-action="delete" title="Delete"><i class="fa-solid fa-trash"></i></button>
      </div>
    </article>`;
  }).join('');
  loadThumbs();
}

async function loadThumbs() {
  const imgs = [...els.docGrid.querySelectorAll('img[data-thumb]:not([src])')];
  for (const img of imgs) {
    const id = img.dataset.thumb;
    try {
      const blob = await FileStore.get(id);
      if (!blob) continue;
      if (!thumbCache.has(id)) thumbCache.set(id, URL.createObjectURL(blob));
      img.src = thumbCache.get(id);
    } catch (e) { /* leave placeholder */ }
  }
}

function renderQueue() {
  const valid = uploadQueue.filter(q => !q.error);
  els.queue.innerHTML = uploadQueue.map(q => {
    const ext = fileExtension(q.file.name);
    return `
    <li class="queue-item ${q.error ? 'bad' : ''}">
      ${docIconHTML({ ext }, 'sm')}
      <span class="q-main"><strong title="${escapeHTML(q.file.name)}">${escapeHTML(q.file.name)}</strong>
        <small>${formatBytes(q.file.size)} · ${q.error ? `<span class="q-error"><i class="fa-solid fa-circle-exclamation"></i> ${escapeHTML(q.error)}</span>` : '<span class="q-ok"><i class="fa-solid fa-circle-check"></i> Ready</span>'}</small>
      </span>
      <button type="button" class="icon-btn" data-remove-queue="${q.key}" aria-label="Remove ${escapeHTML(q.file.name)}"><i class="fa-solid fa-xmark"></i></button>
    </li>`;
  }).join('');
  $('#clearQueue').hidden = uploadQueue.length === 0;
  $('#uploadBtnText').textContent = valid.length ? `Upload ${valid.length} file${valid.length === 1 ? '' : 's'}` : 'Upload';
  els.uploadBtn.disabled = !valid.length || !els.upEmployee.value;
}

let persistent = true;
FileStore.isPersistent().then(p => { persistent = p; if (state.view === 'documents') renderStorage(); });

function renderStorage() {
  const docs = state.documents;
  const total = docs.reduce((s, d) => s + d.size, 0);
  const withDocs = new Set(docs.map(d => d.employeeId).filter(id => findEmployee(id))).size;
  const coverage = state.employees.length ? Math.round((withDocs / state.employees.length) * 100) : 0;
  const kinds = {};
  docs.forEach(d => { const k = fileKind(d.ext); kinds[k.label] = kinds[k.label] || { ...k, count: 0, size: 0 }; kinds[k.label].count++; kinds[k.label].size += d.size; });
  const kindList = Object.values(kinds).sort((a, b) => b.size - a.size);

  $('#storageInfo').innerHTML = `
    <div class="storage-stats">
      <div><strong>${docs.length}</strong><span>Files</span></div>
      <div><strong>${formatBytes(total)}</strong><span>Used</span></div>
      <div><strong>${coverage}%</strong><span>Coverage</span></div>
    </div>
    <div class="coverage">
      <div class="coverage-head"><span>Employees with documents</span><strong>${withDocs} / ${state.employees.length}</strong></div>
      <div class="meter big"><span style="width:${coverage}%"></span></div>
    </div>
    <ul class="kind-list">
      ${kindList.length ? kindList.map(k => `
        <li><span class="file-icon sm" style="--c:${k.color}"><i class="fa-solid ${k.icon}"></i></span>
          <span>${k.label}</span><small>${k.count} · ${formatBytes(k.size)}</small></li>`).join('')
        : '<li class="muted">Uploaded file types will appear here.</li>'}
    </ul>
    <p class="storage-note ${persistent ? '' : 'warn'}">
      <i class="fa-solid ${persistent ? 'fa-shield-halved' : 'fa-triangle-exclamation'}"></i>
      ${persistent
        ? 'Files are stored privately in this browser (IndexedDB) and stay after a refresh.'
        : 'This browser blocks file storage, so uploads will be lost when you close the page.'}
    </p>`;
}

function addToQueue(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  files.forEach(file => uploadQueue.push({ key: Math.random().toString(36).slice(2), file, error: checkFile(file) }));
  renderQueue();
}

async function uploadFiles(files, employeeId, category) {
  const docs = [];
  let failed = 0;
  for (const file of files) {
    const id = newDocId();
    try {
      await FileStore.put(id, file);
      docs.push({
        id, employeeId, category,
        name: file.name,
        ext: fileExtension(file.name),
        mime: file.type || '',
        size: file.size,
        uploadedAt: new Date().toISOString()
      });
    } catch (e) { failed++; }
  }
  if (docs.length) dispatch({ type: 'addDocuments', docs });
  return { saved: docs.length, failed };
}

function uploadToast({ saved, failed }, employeeId) {
  const emp = findEmployee(employeeId);
  if (saved) showToast(`<i class="fa-solid fa-circle-check"></i> Uploaded ${saved} document${saved === 1 ? '' : 's'}${emp ? ` for ${escapeHTML(fullName(emp))}` : ''}`);
  if (failed) showToast(`<i class="fa-solid fa-triangle-exclamation"></i> ${failed} file${failed === 1 ? '' : 's'} could not be saved (storage may be full)`);
}

/* =========================================================
   Modal
   ========================================================= */
function revokePreview() {
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
}

function renderModal(isNew = true) {
  renderedModal = state.modal;
  renderedModalDocs = state.documents;
  revokePreview();
  const m = state.modal;
  if (!m) {
    if (els.modal.open) els.modal.close();
    return;
  }
  els.modal.classList.toggle('wide', m.type === 'doc');
  if (m.type === 'add' || m.type === 'edit') els.modal.innerHTML = formHTML(m.type === 'edit' ? findEmployee(m.id) : null);
  else if (m.type === 'view') els.modal.innerHTML = viewHTML(findEmployee(m.id));
  else if (m.type === 'delete') els.modal.innerHTML = deleteHTML(m.ids.map(findEmployee).filter(Boolean));
  else if (m.type === 'doc') { els.modal.innerHTML = docPreviewHTML(findDoc(m.id)); loadPreview(findDoc(m.id), m); }
  else if (m.type === 'deleteDoc') els.modal.innerHTML = deleteDocHTML(findDoc(m.id));

  if (!els.modal.open) els.modal.showModal();
  if (isNew) {
    const first = els.modal.querySelector('[autofocus]') || els.modal.querySelector('input, button');
    if (first) first.focus();
  }
}

function modalHead(title, icon, back) {
  return `
    <div class="modal-head">
      ${back ? `<button type="button" class="icon-btn" data-back aria-label="Back"><i class="fa-solid fa-arrow-left"></i></button>` : ''}
      <h2 id="modalTitle"><span class="modal-icon"><i class="fa-solid ${icon}"></i></span> ${title}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
    </div>`;
}

function field(name, label, input, full = false) {
  return `
    <div class="field ${full ? 'full' : ''}">
      <label for="f-${name}">${label}</label>
      ${input}
      <p class="error" id="err-${name}" aria-live="polite"></p>
    </div>`;
}

function formHTML(emp) {
  const e = emp || { firstName: '', lastName: '', email: '', phone: '', department: '', role: '', status: 'Active', salary: '', joinDate: todayISO(), location: '' };
  const v = k => escapeHTML(e[k]);
  const options = (list, current, placeholder) =>
    (placeholder ? `<option value="" disabled ${current ? '' : 'selected'}>${placeholder}</option>` : '') +
    list.map(o => `<option ${o === current ? 'selected' : ''}>${o}</option>`).join('');

  return `
    <form class="modal-body" id="empForm" novalidate>
      ${modalHead(emp ? 'Edit Employee' : 'Add Employee', emp ? 'fa-user-pen' : 'fa-user-plus')}
      ${emp ? `<p class="muted">Employee ID: <strong>${v('id')}</strong></p>` : '<p class="muted">Fields marked * are required.</p>'}
      <div class="form-grid">
        ${field('firstName', 'First name *', `<input id="f-firstName" name="firstName" value="${v('firstName')}" maxlength="40" autocomplete="given-name" autofocus />`)}
        ${field('lastName', 'Last name *', `<input id="f-lastName" name="lastName" value="${v('lastName')}" maxlength="40" autocomplete="family-name" />`)}
        ${field('email', 'Work email *', `<input id="f-email" name="email" type="email" value="${v('email')}" autocomplete="email" />`)}
        ${field('phone', 'Phone *', `<input id="f-phone" name="phone" type="tel" value="${v('phone')}" placeholder="+91 98765 43210" autocomplete="tel" />`)}
        ${field('department', 'Department *', `<select id="f-department" name="department">${options(DEPARTMENTS, e.department, 'Select department')}</select>`)}
        ${field('role', 'Job title *', `<input id="f-role" name="role" value="${v('role')}" maxlength="60" />`)}
        ${field('status', 'Status *', `<select id="f-status" name="status">${options(STATUSES, e.status)}</select>`)}
        ${field('salary', 'Annual salary (₹) *', `<input id="f-salary" name="salary" type="number" min="1" step="1000" value="${v('salary')}" inputmode="numeric" />`)}
        ${field('joinDate', 'Join date *', `<input id="f-joinDate" name="joinDate" type="date" value="${v('joinDate')}" max="${todayISO()}" />`)}
        ${field('location', 'Location', `<input id="f-location" name="location" value="${v('location')}" maxlength="40" />`)}
      </div>
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="submit" class="btn btn-primary"><i class="fa-solid fa-check"></i> ${emp ? 'Save Changes' : 'Add Employee'}</button>
      </div>
    </form>`;
}

function viewHTML(e) {
  if (!e) return `<div class="modal-body">${modalHead('Employee not found', 'fa-circle-exclamation')}</div>`;
  const row = (icon, label, value) => `<div class="detail"><i class="fa-solid ${icon}"></i><div><span>${label}</span><strong>${value}</strong></div></div>`;
  const docs = docsForEmployee(state, e.id);
  return `
    <div class="modal-body">
      ${modalHead('Employee Details', 'fa-id-card')}
      <div class="profile" style="--dot:${DEPT_COLORS[e.department] || 'var(--primary)'}">
        ${avatarHTML(e, 'lg')}
        <div>
          <h3>${escapeHTML(fullName(e))}</h3>
          <p>${escapeHTML(e.role)} · ${escapeHTML(e.department)}</p>
          <span class="badge ${statusClass(e.status)}">${escapeHTML(e.status)}</span>
        </div>
      </div>
      <div class="details">
        ${row('fa-hashtag', 'Employee ID', escapeHTML(e.id))}
        ${row('fa-envelope', 'Email', `<a href="mailto:${escapeHTML(e.email)}">${escapeHTML(e.email)}</a>`)}
        ${row('fa-phone', 'Phone', `<a href="tel:${escapeHTML(e.phone.replace(/[^\d+]/g, ''))}">${escapeHTML(e.phone)}</a>`)}
        ${row('fa-location-dot', 'Location', escapeHTML(e.location || '—'))}
        ${row('fa-indian-rupee-sign', 'Annual salary', formatMoney(e.salary))}
        ${row('fa-calendar-day', 'Joined', `${formatDate(e.joinDate)} <small>(${tenure(e.joinDate)})</small>`)}
      </div>

      <div class="doc-section">
        <div class="doc-section-head">
          <h4><i class="fa-solid fa-folder-open"></i> Documents <span class="count-pill">${docs.length}</span></h4>
          <div class="inline-upload">
            <select id="inlineCat" aria-label="Document type">${DOC_CATEGORIES.map(c => `<option>${c}</option>`).join('')}</select>
            <label class="btn btn-primary btn-sm" for="inlineFile"><i class="fa-solid fa-upload"></i> Upload</label>
            <input type="file" id="inlineFile" multiple class="sr-only" />
          </div>
        </div>
        ${docs.length ? `<ul class="mini-list compact">${docs.map(d => `
          <li class="mini-item static" data-doc-id="${d.id}">
            ${docIconHTML(d, 'sm')}
            <span class="mini-main"><strong title="${escapeHTML(d.name)}">${escapeHTML(d.name)}</strong><small>${escapeHTML(d.category)} · ${formatBytes(d.size)} · ${formatDate(d.uploadedAt)}</small></span>
            <span class="mini-actions">
              <button type="button" class="icon-btn" data-doc-action="preview" title="Preview"><i class="fa-solid fa-eye"></i></button>
              <button type="button" class="icon-btn" data-doc-action="download" title="Download"><i class="fa-solid fa-download"></i></button>
              <button type="button" class="icon-btn danger" data-doc-action="delete" title="Delete"><i class="fa-solid fa-trash"></i></button>
            </span>
          </li>`).join('')}</ul>`
        : `<p class="doc-section-empty">No documents yet. Choose a type and click <strong>Upload</strong> (PDF, images, Word, Excel or TXT, max ${formatBytes(MAX_FILE_SIZE)}).</p>`}
      </div>

      <div class="modal-foot">
        <button type="button" class="btn btn-danger-soft" data-modal-action="delete"><i class="fa-solid fa-trash"></i> Delete</button>
        <button type="button" class="btn btn-primary" data-modal-action="edit"><i class="fa-solid fa-pen"></i> Edit</button>
      </div>
    </div>`;
}

function deleteHTML(list) {
  const names = list.slice(0, 5).map(e => `<li>${escapeHTML(fullName(e))} <span class="muted">(${escapeHTML(e.id)})</span></li>`).join('');
  const more = list.length > 5 ? `<li class="muted">…and ${list.length - 5} more</li>` : '';
  const ids = new Set(list.map(e => e.id));
  const docCount = state.documents.filter(d => ids.has(d.employeeId)).length;
  return `
    <div class="modal-body narrow">
      ${modalHead(list.length === 1 ? 'Delete employee?' : `Delete ${list.length} employees?`, 'fa-triangle-exclamation')}
      <p>This removes the following record${list.length === 1 ? '' : 's'}. You can undo right after.</p>
      <ul class="delete-list">${names}${more}</ul>
      ${docCount ? `<p class="muted small-note"><i class="fa-solid fa-circle-info"></i> ${docCount} document${docCount === 1 ? '' : 's'} will stay in the library as "Unassigned".</p>` : ''}
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-close autofocus>Cancel</button>
        <button type="button" class="btn btn-danger" data-modal-action="confirm-delete"><i class="fa-solid fa-trash"></i> Delete</button>
      </div>
    </div>`;
}

function docPreviewHTML(d) {
  if (!d) return `<div class="modal-body">${modalHead('Document not found', 'fa-circle-exclamation', state.modal?.back)}</div>`;
  return `
    <div class="modal-body">
      ${modalHead(escapeHTML(d.name), fileKind(d.ext).icon, state.modal.back)}
      <p class="muted preview-meta">
        <span class="cat-badge" style="--dot:${CAT_COLORS[d.category] || '#64748b'}">${escapeHTML(d.category)}</span>
        ${escapeHTML(ownerName(d))} · ${formatBytes(d.size)} · Uploaded ${formatDate(d.uploadedAt)}
      </p>
      <div class="preview-box" id="docPreview"><div class="spinner" aria-label="Loading preview"></div></div>
      <div class="modal-foot">
        <button type="button" class="btn btn-danger-soft" data-modal-action="delete-doc"><i class="fa-solid fa-trash"></i> Delete</button>
        <button type="button" class="btn btn-primary" data-modal-action="download-doc"><i class="fa-solid fa-download"></i> Download</button>
      </div>
    </div>`;
}

async function loadPreview(doc, modalRef) {
  if (!doc) return;
  let blob = null;
  try { blob = await FileStore.get(doc.id); } catch (e) { /* handled below */ }
  const box = els.modal.querySelector('#docPreview');
  if (state.modal !== modalRef || !box) return; // user moved on
  if (!blob) {
    box.innerHTML = `<div class="no-preview"><i class="fa-solid fa-file-circle-xmark"></i><p>The file could not be found in this browser's storage.</p></div>`;
    return;
  }
  if (isImageExt(doc.ext)) {
    previewUrl = URL.createObjectURL(blob);
    box.innerHTML = `<img src="${previewUrl}" alt="${escapeHTML(doc.name)}" />`;
  } else if (doc.ext === 'pdf') {
    previewUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    box.innerHTML = `<iframe src="${previewUrl}" title="${escapeHTML(doc.name)}"></iframe>`;
    box.insertAdjacentHTML('afterend', `<p class="preview-hint">PDF not showing (some phones can't display it here)?
      <a href="${previewUrl}" target="_blank" rel="noopener">Open in a new tab</a> or download it.</p>`);
  } else if (doc.ext === 'txt' || doc.ext === 'csv') {
    const text = await blob.text();
    box.innerHTML = `<pre>${escapeHTML(text.slice(0, 20000))}${text.length > 20000 ? '\n…' : ''}</pre>`;
  } else {
    const k = fileKind(doc.ext);
    box.innerHTML = `<div class="no-preview"><span class="file-icon lg" style="--c:${k.color}"><i class="fa-solid ${k.icon}"></i></span>
      <p>${k.label} files can't be previewed in the browser.<br />Download it to open in its app.</p></div>`;
  }
}

function deleteDocHTML(d) {
  if (!d) return `<div class="modal-body narrow">${modalHead('Document not found', 'fa-circle-exclamation')}</div>`;
  return `
    <div class="modal-body narrow">
      ${modalHead('Delete document?', 'fa-triangle-exclamation', state.modal.back)}
      <p><strong>${escapeHTML(d.name)}</strong> (${escapeHTML(d.category)}, ${escapeHTML(ownerName(d))}) will be permanently removed from this browser.</p>
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-back-or-close autofocus>Cancel</button>
        <button type="button" class="btn btn-danger" data-modal-action="confirm-delete-doc"><i class="fa-solid fa-trash"></i> Delete</button>
      </div>
    </div>`;
}

function submitForm(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  Object.keys(data).forEach(k => (data[k] = String(data[k]).trim().replace(/\s+/g, ' ')));
  data.department = data.department || '';
  const editingId = state.modal.type === 'edit' ? state.modal.id : null;
  const errors = validateEmployee(data, state.employees, editingId);

  form.querySelectorAll('.error').forEach(p => (p.textContent = ''));
  form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
  const keys = Object.keys(errors);
  if (keys.length) {
    keys.forEach(k => {
      const p = form.querySelector(`#err-${k}`);
      const input = form.querySelector(`#f-${k}`);
      if (p) p.textContent = errors[k];
      if (input) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', `err-${k}`); }
    });
    form.querySelector(`#f-${keys[0]}`).focus();
    return;
  }

  const employee = { ...data, salary: Math.round(Number(data.salary)) };
  if (editingId) {
    dispatch({ type: 'update', employee: { ...employee, id: editingId } });
    showToast(`<i class="fa-solid fa-circle-check"></i> Saved changes to ${escapeHTML(fullName(employee))}`);
  } else {
    dispatch({ type: 'add', employee });
    showToast(`<i class="fa-solid fa-circle-check"></i> ${escapeHTML(fullName(employee))} was added`);
  }
}

/* ---------- Toast & downloads ---------- */
function showToast(html, withUndo = false) {
  clearTimeout(toastTimer);
  els.toast.innerHTML = `<span>${html}</span>${withUndo ? '<button type="button" id="undoBtn">Undo</button>' : ''}`;
  els.toast.hidden = false;
  toastTimer = setTimeout(() => (els.toast.hidden = true), withUndo ? 6000 : 3000);
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCSV(list, label) {
  if (!list.length) { showToast('<i class="fa-solid fa-circle-info"></i> Nothing to export'); return; }
  saveBlob(new Blob(['﻿' + toCSV(list)], { type: 'text/csv;charset=utf-8' }), `employees-${label}-${todayISO()}.csv`);
  showToast(`<i class="fa-solid fa-file-csv"></i> Exported ${list.length} employee${list.length === 1 ? '' : 's'} to CSV`);
}

async function downloadDoc(id) {
  const doc = findDoc(id);
  if (!doc) return;
  try {
    const blob = await FileStore.get(id);
    if (!blob) throw new Error('missing');
    saveBlob(blob, doc.name);
  } catch (e) {
    showToast('<i class="fa-solid fa-triangle-exclamation"></i> File not found in this browser');
  }
}

function deleteDocNow(id) {
  const doc = findDoc(id);
  const back = state.modal?.back;
  dispatch({ type: 'deleteDocument', id });
  FileStore.remove(id).catch(() => {});
  if (thumbCache.has(id)) { URL.revokeObjectURL(thumbCache.get(id)); thumbCache.delete(id); }
  if (back && findEmployee(back)) dispatch({ type: 'openModal', modal: { type: 'view', id: back } });
  if (doc) showToast(`<i class="fa-solid fa-trash"></i> Deleted ${escapeHTML(doc.name)}`);
}

// Document buttons can live in the library grid or in the employee modal
function handleDocAction(action, id, back) {
  if (action === 'preview') dispatch({ type: 'openModal', modal: { type: 'doc', id, back } });
  if (action === 'download') downloadDoc(id);
  if (action === 'delete') dispatch({ type: 'openModal', modal: { type: 'deleteDoc', id, back } });
}

/* =========================================================
   Events
   ========================================================= */
window.addEventListener('hashchange', () => {
  dispatch({ type: 'setView', view: viewFromHash() });
  window.scrollTo({ top: 0 });
});

$('#addBtn').addEventListener('click', () => dispatch({ type: 'openModal', modal: { type: 'add' } }));
document.querySelector('[data-quick="add"]').addEventListener('click', () => dispatch({ type: 'openModal', modal: { type: 'add' } }));
els.themeToggle.addEventListener('click', () => dispatch({ type: 'toggleTheme' }));
els.search.addEventListener('input', e => dispatch({ type: 'search', query: e.target.value }));
els.status.addEventListener('change', e => dispatch({ type: 'setStatus', status: e.target.value }));
$('#clearFilters').addEventListener('click', () => dispatch({ type: 'clearFilters' }));

$('#exportBtn').addEventListener('click', () => {
  const label = state.department === 'All' ? 'all' : state.department.toLowerCase();
  downloadCSV(getVisibleEmployees(state), label);
});
$('#bulkExport').addEventListener('click', () => {
  const ids = new Set(state.selected);
  downloadCSV(getVisibleEmployees(state).filter(e => ids.has(e.id)), 'selected');
});
$('#bulkDelete').addEventListener('click', () =>
  dispatch({ type: 'openModal', modal: { type: 'delete', ids: [...state.selected] } }));
$('#bulkClear').addEventListener('click', () => dispatch({ type: 'clearSelection' }));

$('#resetData').addEventListener('click', () => {
  dispatch({ type: 'reset' });
  showToast('<i class="fa-solid fa-rotate-left"></i> Demo data restored');
});

// Department tags (dashboard + employees) and headcount bars
document.addEventListener('click', e => {
  const tag = e.target.closest('[data-dept-tags] [data-dept]');
  if (tag) { dispatch({ type: 'setDepartment', department: tag.dataset.dept }); return; }
  const bar = e.target.closest('#deptBars [data-dept]');
  if (bar) { dispatch({ type: 'setDepartment', department: bar.dataset.dept }); location.hash = '#employees'; return; }
  const emp = e.target.closest('[data-emp-id]');
  if (emp) { dispatch({ type: 'openModal', modal: { type: 'view', id: emp.dataset.empId } }); return; }
  const doc = e.target.closest('[data-doc-open]');
  if (doc) dispatch({ type: 'openModal', modal: { type: 'doc', id: doc.dataset.docOpen } });
});

document.querySelectorAll('.sort').forEach(btn =>
  btn.addEventListener('click', () => dispatch({ type: 'sort', key: btn.dataset.sort })));

els.selectAll.addEventListener('change', e => {
  const pg = paginate(getVisibleEmployees(state), state.page);
  dispatch({ type: 'selectMany', ids: pg.rows.map(r => r.id), checked: e.target.checked });
});

els.body.addEventListener('click', e => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const id = tr.dataset.id;
  if (e.target.matches('[data-select]')) { dispatch({ type: 'toggleSelect', id }); return; }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'delete') dispatch({ type: 'openModal', modal: { type: 'delete', ids: [id] } });
  else if (action === 'edit') dispatch({ type: 'openModal', modal: { type: 'edit', id } });
  else if (!e.target.closest('td.col-check, a')) dispatch({ type: 'openModal', modal: { type: 'view', id } });
});

els.pager.addEventListener('click', e => {
  const btn = e.target.closest('[data-page]');
  if (btn && !btn.disabled) dispatch({ type: 'setPage', page: Number(btn.dataset.page) });
});

/* ----- Documents view ----- */
els.upCategory.innerHTML = DOC_CATEGORIES.map(c => `<option>${c}</option>`).join('');
$('#dzHint').textContent = `PDF, images, Word, Excel, CSV or TXT · max ${formatBytes(MAX_FILE_SIZE)} each`;
els.fileInput.accept = ALLOWED_EXTENSIONS.map(x => '.' + x).join(',');

els.fileInput.addEventListener('change', e => { addToQueue(e.target.files); e.target.value = ''; });
els.upEmployee.addEventListener('change', renderQueue);

['dragenter', 'dragover'].forEach(type => els.dropzone.addEventListener(type, e => {
  e.preventDefault();
  els.dropzone.classList.add('dragging');
}));
['dragleave', 'drop'].forEach(type => els.dropzone.addEventListener(type, e => {
  e.preventDefault();
  if (type === 'dragleave' && els.dropzone.contains(e.relatedTarget)) return;
  els.dropzone.classList.remove('dragging');
}));
els.dropzone.addEventListener('drop', e => addToQueue(e.dataTransfer.files));
// Stop the browser from opening a file dropped outside the drop zone
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

els.queue.addEventListener('click', e => {
  const btn = e.target.closest('[data-remove-queue]');
  if (!btn) return;
  uploadQueue = uploadQueue.filter(q => q.key !== btn.dataset.removeQueue);
  renderQueue();
});
$('#clearQueue').addEventListener('click', () => { uploadQueue = []; renderQueue(); });

$('#uploadForm').addEventListener('submit', async e => {
  e.preventDefault();
  const employeeId = els.upEmployee.value;
  const valid = uploadQueue.filter(q => !q.error);
  if (!employeeId) { showToast('<i class="fa-solid fa-circle-info"></i> Choose an employee first'); els.upEmployee.focus(); return; }
  if (!valid.length) return;
  els.uploadBtn.disabled = true;
  els.uploadBtn.classList.add('loading');
  const result = await uploadFiles(valid.map(q => q.file), employeeId, els.upCategory.value);
  els.uploadBtn.classList.remove('loading');
  uploadQueue = [];
  renderQueue();
  uploadToast(result, employeeId);
});

els.docSearch.addEventListener('input', e => dispatch({ type: 'docSearch', query: e.target.value }));
els.docEmployeeFilter.addEventListener('change', e => dispatch({ type: 'setDocEmployee', employeeId: e.target.value }));
$('#docCatTags').addEventListener('click', e => {
  const btn = e.target.closest('[data-doc-cat]');
  if (btn) dispatch({ type: 'setDocCategory', category: btn.dataset.docCat });
});
els.docGrid.addEventListener('click', e => {
  const btn = e.target.closest('[data-doc-action]');
  const card = e.target.closest('[data-doc-id]');
  if (btn && card) handleDocAction(btn.dataset.docAction, card.dataset.docId);
});

/* ----- Modal ----- */
function closeOrBack() {
  const back = state.modal?.back;
  if (back && findEmployee(back)) dispatch({ type: 'openModal', modal: { type: 'view', id: back } });
  else dispatch({ type: 'closeModal' });
}

els.modal.addEventListener('click', e => {
  if (e.target === els.modal || e.target.closest('[data-close]')) { dispatch({ type: 'closeModal' }); return; }
  if (e.target.closest('[data-back], [data-back-or-close]')) { closeOrBack(); return; }

  const m = state.modal;
  if (!m) return;

  const docBtn = e.target.closest('[data-doc-action]');
  if (docBtn) { handleDocAction(docBtn.dataset.docAction, docBtn.closest('[data-doc-id]').dataset.docId, m.id); return; }

  const action = e.target.closest('[data-modal-action]')?.dataset.modalAction;
  if (!action) return;
  if (action === 'edit') dispatch({ type: 'openModal', modal: { type: 'edit', id: m.id } });
  if (action === 'delete') dispatch({ type: 'openModal', modal: { type: 'delete', ids: [m.id] } });
  if (action === 'download-doc') downloadDoc(m.id);
  if (action === 'delete-doc') dispatch({ type: 'openModal', modal: { type: 'deleteDoc', id: m.id, back: m.back } });
  if (action === 'confirm-delete-doc') deleteDocNow(m.id);
  if (action === 'confirm-delete') {
    const count = m.ids.length;
    const name = count === 1 && findEmployee(m.ids[0]) ? fullName(findEmployee(m.ids[0])) : `${count} employees`;
    dispatch({ type: 'delete', ids: m.ids });
    showToast(`<i class="fa-solid fa-trash"></i> Deleted ${escapeHTML(name)}`, true);
  }
});

// Upload straight from the employee details modal
els.modal.addEventListener('change', async e => {
  if (e.target.id !== 'inlineFile' || state.modal?.type !== 'view') return;
  const employeeId = state.modal.id;
  const category = els.modal.querySelector('#inlineCat').value;
  const files = [...e.target.files];
  e.target.value = '';
  const bad = files.map(f => [f, checkFile(f)]).filter(([, err]) => err);
  if (bad.length) showToast(`<i class="fa-solid fa-triangle-exclamation"></i> ${escapeHTML(bad[0][0].name)}: ${escapeHTML(bad[0][1])}${bad.length > 1 ? ` (+${bad.length - 1} more skipped)` : ''}`);
  const ok = files.filter(f => !checkFile(f));
  if (ok.length) uploadToast(await uploadFiles(ok, employeeId, category), employeeId);
});

els.modal.addEventListener('cancel', e => { e.preventDefault(); dispatch({ type: 'closeModal' }); });
els.modal.addEventListener('submit', e => { e.preventDefault(); submitForm(e.target); });

els.toast.addEventListener('click', e => {
  if (e.target.id !== 'undoBtn') return;
  dispatch({ type: 'undoDelete' });
  showToast('<i class="fa-solid fa-rotate-left"></i> Delete undone');
});

// Keyboard shortcuts: "/" focuses search, "N" adds an employee
document.addEventListener('keydown', e => {
  if (state.modal || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === '/') {
    e.preventDefault();
    if (state.view === 'documents') els.docSearch.focus();
    else { if (state.view !== 'employees') location.hash = '#employees'; setTimeout(() => els.search.focus()); }
  }
  if (e.key && e.key.toLowerCase() === 'n') { e.preventDefault(); dispatch({ type: 'openModal', modal: { type: 'add' } }); }
});

render();
