app.maskLib = { global: {} };

const libLocal = () => (app.cur ? (app.cur.maskLib || (app.cur.maskLib = {})) : {});

function cleanLibRec(r) {
    if (!r || typeof r !== 'object' || !r.id || !r.content || !Array.isArray(r.rel) || r.rel.length !== 6) return null;

    const out = {
        id: String(r.id), name: String(r.name || 'Mask').slice(0, 60), content: asScene(r.content), rel: r.rel.map(Number),
        order: Number(r.order) || 0
    };
    if (r.src && mat6(r.srcRel)) {
        out.src = String(r.src);
        out.srcRel = mat6(r.srcRel);
        out.useMasks = r.useMasks !== false;
    }

    return out;
}

function cleanLib(lib) {
    const out = {};
    Object.values(lib && typeof lib === 'object' ? lib : {}).forEach(r => {
        const c = cleanLibRec(r);
        if (c) out[c.id] = c;
    });
    return out;
}

function libFind(id) {
    if (!id) return null;

    const l = libLocal()[id];
    if (l) return { rec: l, scope: 'local' };

    const g = app.maskLib.global[id];
    return g ? { rec: g, scope: 'global' } : null;
}

function libAll() {
    return [
        ...Object.values(libLocal()).map(rec => ({ rec, scope: 'local' })),
        ...Object.values(app.maskLib.global).map(rec => ({ rec, scope: 'global' }))
    ];
}

/** True when a linked mask with this id exists in the global library or in any open design. */
function libKnown(id) {
    return !!app.maskLib.global[id] || app.designs.some(d => d.maskLib && d.maskLib[id]);
}

function contentImages(content, out = {}) {
    walkContent(content, o => { if (o.type === 'image' && o.imgId && app.imgs[o.imgId]) out[o.imgId] = app.imgs[o.imgId]; });
    return out;
}

async function globalPut(rec) {
    try {
        await idb('readwrite', s => s.put({ ...rec, imgs: contentImages(rec.content) }), 'masks');
    } catch (e) {
        toast('Could not save the global mask in this browser.', true);
    }
}

async function globalDel(id) {
    try { await idb('readwrite', s => s.delete(id), 'masks'); } catch (e) {}
}

async function loadGlobalMasks() {
    try {
        const list = await idb('readonly', s => s.getAll(), 'masks');
        (list || []).slice().sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)).forEach(r => {
            Object.entries(r.imgs || {}).forEach(([id, url]) => {
                if (!app.imgs[id] && typeof url === 'string' && url.startsWith('data:image/')) app.imgs[id] = url;
            });
            const c = cleanLibRec(r);
            if (c) app.maskLib.global[c.id] = c;
        });
    } catch (e) {}
}

/** Rebuilds a library (local or global) in the given order of records. */
async function setLibOrder(scope, recs) {
    const map = {};
    recs.forEach((r, i) => { r.order = i; map[r.id] = r; });

    if (scope === 'global') {
        app.maskLib.global = map;
        for (const r of recs) await globalPut(r);
    } else if (app.cur) {
        app.cur.maskLib = map;
        scheduleSave();
    }
}

async function libReorder(scope, from, to) {
    const recs = libAll().filter(x => x.scope === scope).map(x => x.rec);
    if (from < 0 || from >= recs.length) return;

    recs.splice(clamp(to, 0, recs.length - 1), 0, recs.splice(from, 1)[0]);
    await setLibOrder(scope, recs);
}

/** Moves a linked mask to the other library (this design ↔ all designs) at position to. */
async function libTransfer(fromScope, from, toScope, to) {
    if (fromScope === toScope) {
        await libReorder(toScope, from, to);
        return;
    }

    const rec = libAll().filter(x => x.scope === fromScope).map(x => x.rec)[from];
    if (!rec) return;

    await libSave(rec, toScope);
    const recs = libAll().filter(x => x.scope === toScope && x.rec !== rec).map(x => x.rec);
    recs.splice(clamp(to, 0, recs.length), 0, rec);
    await setLibOrder(toScope, recs);
}

/** A linked mask that goes to all designs stops following its item: it and its uses become copies. */
function dropLibReference(rec) {
    if (!rec.src) return;

    const uses = entityMasks(app.cv).filter(x => x.en.link === rec.id);
    if (uses.length) rec.rel = uses[0].en.rel.slice();
    delete rec.src;
    delete rec.srcRel;
    uses.forEach(({ en }) => { en.src = null; en.srcRel = null; });

    queueCommit();
}

async function libSave(rec, scope) {
    if (scope === 'global') {
        dropLibReference(rec);
        delete libLocal()[rec.id];
        app.maskLib.global[rec.id] = rec;
        await globalPut(rec);
    } else {
        if (app.maskLib.global[rec.id]) {
            delete app.maskLib.global[rec.id];
            await globalDel(rec.id);
        }
        libLocal()[rec.id] = rec;
    }

    scheduleSave();
}

async function libRename(id, name) {
    const f = libFind(id);
    if (!f) return;

    f.rec.name = String(name).slice(0, 60);
    entityMasks(app.cv).forEach(({ en }) => { if (en.link === id) en.name = f.rec.name; });
    if (f.scope === 'global') await globalPut(f.rec);

    queueCommit();
}

async function libDelete(id) {
    const f = libFind(id);
    if (!f) return;

    if (f.scope === 'global') {
        delete app.maskLib.global[id];
        await globalDel(id);
    } else {
        delete libLocal()[id];
    }
    entityMasks(app.cv).forEach(({ en }) => { if (en.link === id) en.link = null; });

    queueCommit();
}

/** Brings every linked entry on the canvas up to date with its library mask. */
function syncLinked(c) {
    let changed = false;

    entityMasks(c).forEach(({ en }) => {
        if (!en.link) return;
        const f = libFind(en.link);
        if (!f) return;

        const r = f.rec;
        const moved = r.src ? en.srcRel !== r.srcRel : en.rel.some((v, i) => v !== r.rel[i]);
        const masksDiffer = !!r.src && (en.useMasks !== false) !== (r.useMasks !== false);
        if (en.content !== r.content || moved || masksDiffer || en.name !== r.name || (en.src || null) !== (r.src || null)) {
            en.content = r.content;
            en.name = r.name;
            if (r.src) {
                en.src = r.src;
                en.srcRel = r.srcRel;
                en.useMasks = r.useMasks !== false;
            } else {
                en.src = null;
                en.srcRel = null;
                en.rel = r.rel.slice();
            }
            changed = true;
        }
    });

    return changed;
}

/** After a linked entry was edited, stores its shape and placement in the library and updates the other uses. */
let pushTimer = 0;
function pushLinked(en) {
    const f = libFind(en.link);
    if (!f) return;

    f.rec.content = en.content;
    f.rec.rel = en.rel.slice();
    syncLinked(app.cv);
    app.cv.requestRenderAll();

    if (f.scope === 'global') {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(() => globalPut(f.rec), 400);
    }
}

/** Unlinks every entry in a design's saved sides that points to one of the given ids. */
function unlinkInDesign(d, ids) {
    Object.keys(d.sides).forEach(k => {
        if (!d.sides[k]) return;
        const side = JSON.parse(d.sides[k]);
        let hit = false;
        forEachEntry(side, en => { if (en.link && ids.has(en.link)) { en.link = null; hit = true; } });
        if (hit) d.sides[k] = JSON.stringify(side);
    });
}

/**
 * Applies the user's choice after opening a design with linked masks: kept masks join the design's
 * own library (or stay linked to a global mask that already exists here), the rest become regular.
 */
function applyLinkedImport(d, list, keep) {
    d.maskLib = d.maskLib || {};
    const drop = new Set();

    list.forEach(m => {
        if (!keep.has(m.id)) {
            drop.add(m.id);
            return;
        }
        if (app.maskLib.global[m.id]) return;

        const other = app.designs.find(x => x !== d && x.maskLib && x.maskLib[m.id]);
        const rec = cleanLibRec(other ? other.maskLib[m.id] : m);
        if (rec) d.maskLib[rec.id] = JSON.parse(JSON.stringify(rec));
    });

    if (drop.size) unlinkInDesign(d, drop);
}
