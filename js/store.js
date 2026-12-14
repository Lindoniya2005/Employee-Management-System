/*
 * store.js – state, reducer, selectors, validation and CSV helpers.
 *
 * State management follows the ideas from React's "Managing State" guide
 * (https://react.dev/learn/managing-state), using plain JavaScript:
 *  1. One state object is the single source of truth.
 *  2. State only changes through dispatch(action) -> reducer(state, action),
 *     and the reducer never mutates – it always returns a new object.
 *  3. No redundant state: KPIs, the filtered list, department counts and
 *     pagination are *derived* from state on every render, never stored.
 *  4. No duplicated state: the modal stores an employee *id*, not a copy
 *     of the employee, so it can never go out of sync with the list.
 */

const STORAGE_KEY = 'staffdesk.employees.v1';
const THEME_KEY = 'staffdesk.theme';
const PAGE_SIZE = 8;

/* ---------- Persistence ---------- */
function loadEmployees() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved)) return saved;
  } catch (e) { /* ignore broken or blocked storage */ }
  return SAMPLE_EMPLOYEES.map(e => ({ ...e }));
}

function saveEmployees(employees) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(employees)); } catch (e) { /* storage full or blocked */ }
}

const DOCS_KEY = 'staffdesk.documents.v1';
const VIEWS = ['dashboard', 'employees', 'documents'];

function loadDocuments() {
  try {
    const saved = JSON.parse(localStorage.getItem(DOCS_KEY));
    if (Array.isArray(saved)) return saved;
  } catch (e) { /* ignore */ }
  return [];
}

function saveDocuments(docs) {
  try { localStorage.setItem(DOCS_KEY, JSON.stringify(docs)); } catch (e) { /* ignore */ }
}

function viewFromHash() {
  const v = location.hash.replace('#', '');
  return VIEWS.includes(v) ? v : 'dashboard';
}

function loadTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === 'dark' || t === 'light') return t;
  } catch (e) { /* ignore */ }
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function saveTheme(theme) {
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* ignore */ }
}

/* ---------- Initial state ---------- */
function createInitialState() {
  return {
    view: viewFromHash(),  // 'dashboard' | 'employees' | 'documents' (kept in sync with the URL hash)
    employees: loadEmployees(),
    documents: loadDocuments(), // metadata only – file contents live in IndexedDB (files.js)
    docQuery: '',
    docCategory: 'All',
    docEmployee: 'All',
    query: '',
    department: 'All',
    status: 'All',
    sort: { key: 'name', dir: 'asc' },
    page: 1,
    selected: [],          // ids of checked rows
    modal: null,           // { type: 'add' } | { type: 'edit' | 'view', id } | { type: 'delete', ids }
    lastDeleted: null,     // [{ employee, index }] kept for "Undo"
    theme: loadTheme()
  };
}

/* ---------- Reducer (pure: no DOM, no storage) ---------- */
function reducer(state, action) {
  switch (action.type) {
    case 'setView':
      return VIEWS.includes(action.view) ? { ...state, view: action.view, selected: [] } : state;

    /* --- documents --- */
    case 'addDocuments':
      return { ...state, documents: [...action.docs, ...state.documents] };

    case 'deleteDocument':
      return { ...state, documents: state.documents.filter(d => d.id !== action.id), modal: null };

    case 'docSearch':
      return { ...state, docQuery: action.query };

    case 'setDocCategory':
      return { ...state, docCategory: action.category };

    case 'setDocEmployee':
      return { ...state, docEmployee: action.employeeId };

    /* --- employees --- */
    case 'search':
      return { ...state, query: action.query, page: 1, selected: [] };

    case 'setDepartment':
      return { ...state, department: action.department, page: 1, selected: [] };

    case 'setStatus':
      return { ...state, status: action.status, page: 1, selected: [] };

    case 'clearFilters':
      return { ...state, query: '', department: 'All', status: 'All', page: 1, selected: [] };

    case 'sort': {
      const same = state.sort.key === action.key;
      const dir = same && state.sort.dir === 'asc' ? 'desc' : 'asc';
      return { ...state, sort: { key: action.key, dir }, page: 1 };
    }

    case 'setPage':
      return { ...state, page: action.page };

    case 'toggleSelect': {
      const has = state.selected.includes(action.id);
      return {
        ...state,
        selected: has ? state.selected.filter(id => id !== action.id) : [...state.selected, action.id]
      };
    }

    case 'selectMany': {
      const set = new Set(state.selected);
      action.ids.forEach(id => (action.checked ? set.add(id) : set.delete(id)));
      return { ...state, selected: [...set] };
    }

    case 'clearSelection':
      return { ...state, selected: [] };

    case 'openModal':
      return { ...state, modal: action.modal };

    case 'closeModal':
      return { ...state, modal: null };

    case 'add':
      return {
        ...state,
        employees: [...state.employees, { ...action.employee, id: nextId(state.employees) }],
        modal: null
      };

    case 'update':
      return {
        ...state,
        employees: state.employees.map(e => (e.id === action.employee.id ? { ...e, ...action.employee } : e)),
        modal: null
      };

    case 'delete': {
      const ids = new Set(action.ids);
      const removed = [];
      state.employees.forEach((employee, index) => {
        if (ids.has(employee.id)) removed.push({ employee, index });
      });
      return {
        ...state,
        employees: state.employees.filter(e => !ids.has(e.id)),
        selected: state.selected.filter(id => !ids.has(id)),
        lastDeleted: removed,
        modal: null
      };
    }

    case 'undoDelete': {
      if (!state.lastDeleted) return state;
      const employees = [...state.employees];
      // Put each employee back at its old position (ascending order keeps indexes correct)
      state.lastDeleted.forEach(({ employee, index }) => employees.splice(index, 0, employee));
      return { ...state, employees, lastDeleted: null };
    }

    case 'reset':
      return {
        ...state,
        employees: SAMPLE_EMPLOYEES.map(e => ({ ...e })),
        query: '', department: 'All', status: 'All', page: 1, selected: [], lastDeleted: null, modal: null
      };

    case 'toggleTheme':
      return { ...state, theme: state.theme === 'dark' ? 'light' : 'dark' };

    default:
      return state;
  }
}

function nextId(employees) {
  const max = employees.reduce((m, e) => {
    const n = parseInt(String(e.id).replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 1000);
  return 'EMP-' + (max + 1);
}

/* ---------- Selectors (derived data, computed on every render) ---------- */
const fullName = e => `${e.firstName} ${e.lastName}`.trim();

function matchesQuery(e, q) {
  if (!q) return true;
  const hay = [e.id, fullName(e), e.email, e.phone, e.role, e.department, e.location, e.status]
    .join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(word => hay.includes(word));
}

function getVisibleEmployees(state) {
  const { key, dir } = state.sort;
  const factor = dir === 'asc' ? 1 : -1;
  const value = e => (key === 'name' ? fullName(e) : e[key]);

  return state.employees
    .filter(e => state.department === 'All' || e.department === state.department)
    .filter(e => state.status === 'All' || e.status === state.status)
    .filter(e => matchesQuery(e, state.query.trim()))
    .sort((a, b) => {
      const va = value(a), vb = value(b);
      const cmp = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb));
      return cmp * factor;
    });
}

function paginate(list, page) {
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), totalPages);
  const start = (current - 1) * PAGE_SIZE;
  return { rows: list.slice(start, start + PAGE_SIZE), page: current, totalPages, start };
}

function getDepartmentCounts(employees) {
  const counts = { All: employees.length };
  DEPARTMENTS.forEach(d => (counts[d] = 0));
  employees.forEach(e => (counts[e.department] = (counts[e.department] || 0) + 1));
  return counts;
}

// KPIs follow the department tag, so clicking "Engineering" shows Engineering's numbers
function getKpis(state) {
  const list = state.employees.filter(e => state.department === 'All' || e.department === state.department);
  const total = list.length;
  const active = list.filter(e => e.status === 'Active').length;
  const onLeave = list.filter(e => e.status === 'On Leave').length;
  const payroll = list.reduce((sum, e) => sum + (Number(e.salary) || 0), 0);
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const newHires = list.filter(e => new Date(e.joinDate) >= ninetyDaysAgo).length;
  const tenures = list.map(e => (Date.now() - new Date(e.joinDate)) / (365.25 * 864e5)).filter(n => n >= 0);
  return {
    total,
    active,
    activePct: total ? Math.round((active / total) * 100) : 0,
    onLeave,
    avgSalary: total ? payroll / total : 0,
    payroll,
    newHires,
    avgTenure: tenures.length ? tenures.reduce((a, b) => a + b, 0) / tenures.length : 0
  };
}

function getStatusCounts(state) {
  const list = state.employees.filter(e => state.department === 'All' || e.department === state.department);
  return STATUSES.map(s => ({ status: s, count: list.filter(e => e.status === s).length }));
}

function getRecentHires(state, n = 5) {
  return state.employees
    .filter(e => state.department === 'All' || e.department === state.department)
    .slice()
    .sort((a, b) => b.joinDate.localeCompare(a.joinDate))
    .slice(0, n);
}

/* Documents (newest first). Employee names are looked up, not copied. */
function getVisibleDocuments(state) {
  const byId = new Map(state.employees.map(e => [e.id, e]));
  const words = state.docQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return state.documents
    .filter(d => state.docCategory === 'All' || d.category === state.docCategory)
    .filter(d => state.docEmployee === 'All' || d.employeeId === state.docEmployee)
    .filter(d => {
      if (!words.length) return true;
      const emp = byId.get(d.employeeId);
      const hay = [d.name, d.category, emp ? fullName(emp) : '', d.employeeId].join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    })
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

function getDocumentCounts(state) {
  const counts = { All: state.documents.length };
  DOC_CATEGORIES.forEach(c => (counts[c] = 0));
  state.documents.forEach(d => (counts[d.category] = (counts[d.category] || 0) + 1));
  return counts;
}

const docsForEmployee = (state, id) =>
  state.documents.filter(d => d.employeeId === id).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

/* ---------- Validation ---------- */
function todayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function validateEmployee(data, employees, editingId) {
  const errors = {};
  const nameRe = /^[A-Za-z][A-Za-z .'-]{0,39}$/;

  if (!data.firstName) errors.firstName = 'First name is required.';
  else if (!nameRe.test(data.firstName)) errors.firstName = 'Use letters only (max 40).';

  if (!data.lastName) errors.lastName = 'Last name is required.';
  else if (!nameRe.test(data.lastName)) errors.lastName = 'Use letters only (max 40).';

  if (!data.email) errors.email = 'Email is required.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) errors.email = 'Enter a valid email address.';
  else if (employees.some(e => e.id !== editingId && e.email.toLowerCase() === data.email.toLowerCase()))
    errors.email = 'Another employee already uses this email.';

  const digits = data.phone.replace(/\D/g, '');
  if (!data.phone) errors.phone = 'Phone is required.';
  else if (!/^[+\d\s()-]+$/.test(data.phone) || digits.length < 7 || digits.length > 15)
    errors.phone = 'Enter 7–15 digits (spaces, +, -, () allowed).';

  if (!DEPARTMENTS.includes(data.department)) errors.department = 'Choose a department.';
  if (!data.role) errors.role = 'Job title is required.';
  if (!STATUSES.includes(data.status)) errors.status = 'Choose a status.';

  if (data.salary === '' || data.salary === null) errors.salary = 'Salary is required.';
  else if (!Number.isFinite(Number(data.salary)) || Number(data.salary) <= 0) errors.salary = 'Salary must be a positive number.';
  else if (Number(data.salary) > 100000000) errors.salary = 'Salary looks too high.';

  if (!data.joinDate) errors.joinDate = 'Join date is required.';
  else if (data.joinDate > todayISO()) errors.joinDate = 'Join date cannot be in the future.';

  return errors;
}

/* ---------- CSV export ---------- */
const CSV_COLUMNS = [
  ['ID', e => e.id],
  ['First Name', e => e.firstName],
  ['Last Name', e => e.lastName],
  ['Email', e => e.email],
  ['Phone', e => e.phone],
  ['Department', e => e.department],
  ['Job Title', e => e.role],
  ['Status', e => e.status],
  ['Annual Salary (INR)', e => e.salary],
  ['Join Date', e => e.joinDate],
  ['Location', e => e.location || '']
];

function csvCell(value) {
  let s = String(value ?? '');
  // Stop spreadsheet apps from running text that looks like a formula.
  // Excel also treats a leading "+" (e.g. "+91 98765 43210") as a formula, so it is escaped too.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCSV(employees) {
  const header = CSV_COLUMNS.map(([title]) => csvCell(title)).join(',');
  const lines = employees.map(e => CSV_COLUMNS.map(([, get]) => csvCell(get(e))).join(','));
  return [header, ...lines].join('\r\n');
}
