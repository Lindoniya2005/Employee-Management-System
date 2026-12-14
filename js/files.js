/*
 * files.js – stores uploaded document files in the browser.
 *
 * File *contents* go into IndexedDB (it can hold binary files and much more
 * data than localStorage). Only the small metadata (name, size, type,
 * employee, category) is kept in the app state / localStorage.
 * If IndexedDB is not available, files are kept in memory for this visit.
 */
const FileStore = (() => {
  const DB_NAME = 'staffdesk-files';
  const STORE = 'files';
  const memory = new Map();
  let dbPromise = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error('IndexedDB not supported')); return; }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }).catch(() => null); // null = fall back to memory
    }
    return dbPromise;
  }

  function done(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function store(mode) {
    const db = await open();
    return db ? db.transaction(STORE, mode).objectStore(STORE) : null;
  }

  return {
    async put(id, blob) {
      const s = await store('readwrite');
      if (!s) { memory.set(id, blob); return; }
      await done(s.put(blob, id));
    },
    async get(id) {
      const s = await store('readonly');
      return s ? done(s.get(id)) : memory.get(id);
    },
    async remove(id) {
      const s = await store('readwrite');
      if (!s) { memory.delete(id); return; }
      await done(s.delete(id));
    },
    async isPersistent() {
      return (await open()) !== null;
    }
  };
})();

/* ---------- File helpers ---------- */
function fileExtension(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (bytes / 1024 ** i).toFixed(i ? 1 : 0).replace(/\.0$/, '') + ' ' + units[i];
}

// Returns an error message, or '' when the file is OK
function checkFile(file) {
  const ext = fileExtension(file.name);
  if (!ALLOWED_EXTENSIONS.includes(ext)) return `.${ext || '?'} files are not allowed`;
  if (file.size === 0) return 'File is empty';
  if (file.size > MAX_FILE_SIZE) return `Too large (max ${formatBytes(MAX_FILE_SIZE)})`;
  return '';
}

function fileKind(ext) {
  if (ext === 'pdf') return { icon: 'fa-file-pdf', color: '#e11d48', label: 'PDF' };
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return { icon: 'fa-file-image', color: '#0d9488', label: 'Image' };
  if (['doc', 'docx'].includes(ext)) return { icon: 'fa-file-word', color: '#2563eb', label: 'Word' };
  if (['xls', 'xlsx', 'csv'].includes(ext)) return { icon: 'fa-file-excel', color: '#16a34a', label: 'Spreadsheet' };
  if (ext === 'txt') return { icon: 'fa-file-lines', color: '#64748b', label: 'Text' };
  return { icon: 'fa-file', color: '#64748b', label: 'File' };
}

const isImageExt = ext => ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);

let docIdCounter = 0;
function newDocId() {
  docIdCounter++;
  return 'DOC-' + Date.now().toString(36).toUpperCase() + docIdCounter + Math.random().toString(36).slice(2, 6).toUpperCase();
}
