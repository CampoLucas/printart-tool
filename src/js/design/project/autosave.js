let dbP = null;
function openDb() {
    if (!dbP) dbP = new Promise((res, rej) => {
        const r = indexedDB.open(APP.id, 3);
        r.onupgradeneeded = () => {
            const db = r.result;
            if (!db.objectStoreNames.contains('autosave')) db.createObjectStore('autosave');
            if (!db.objectStoreNames.contains('masks')) db.createObjectStore('masks', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('presets')) db.createObjectStore('presets', { keyPath: 'id' });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    }).catch(e => { dbP = null; throw e; });
    return dbP;
}

async function idb(mode, fn, store = 'autosave') {
    const db = await openDb();
    return new Promise((res, rej) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        tx.oncomplete = () => res(req.result);
        tx.onerror = tx.onabort = () => rej(tx.error);
    });
}

let saveState = '';
function setSaveState(s) {
    const was = saveState;
    saveState = s;
    showSaveState(s, was);
}

let saveTimer = 0, saveSeq = 0;
function scheduleSave() {
    clearTimeout(saveTimer);
    if (saveState !== 'error') setSaveState('saving');
    saveTimer = setTimeout(saveLocal, 700);
}

async function saveLocal() {
    const n = ++saveSeq;
    try {
        await idb('readwrite', s => s.put(bundle(), 'session'));
        if (n === saveSeq) setSaveState('saved');
        return true;
    } catch (e) {
        if (n === saveSeq) setSaveState('error');
        return false;
    }
}

async function loadLocal() {
    let b = null;
    try { b = await idb('readonly', s => s.get('session')); } catch (e) {}
    if (!b) return null;

    try {
        const list = ingest(b);
        return list.find(d => d.id === b.currentId) || list[0] || null;
    } catch (e) {
        return null;
    }
}
