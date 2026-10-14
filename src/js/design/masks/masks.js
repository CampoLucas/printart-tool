function maskChanged() {
    applyFlags();
    app.cv.requestRenderAll();
    queueCommit();
}

function entryOf(e, id) {
    return (e.masks || []).find(m => m.id === id) || null;
}

function pushEntry(e, en) {
    entMasks(e).push(en);
    maskHelper(app.cv, e, en);
    maskChanged();
    return en;
}

/** A white shape covering the item. White shows the item, so a new mask changes nothing until it is edited. */
function addShapeMask(e, kind) {
    const base = { fill: '#ffffff', strokeWidth: 0, left: 0, top: 0, originX: 'center', originY: 'center' };
    const content = kind === 'ellipse'
        ? { type: 'ellipse', rx: 50, ry: 50, ...base }
        : { type: 'rect', width: 100, height: 100, ...base };
    return pushEntry(e, newEntry(content, [0.01, 0, 0, 0.01, 0, 0], kind === 'ellipse' ? 'Ellipse mask' : 'Rectangle mask'));
}

/** Uniform scale that fits a w × h piece of content into fraction k of the item's box. */
function fitRel(c, e, w, h, k) {
    const f = frameOf(c, e);
    const fw = Math.hypot(f[0], f[1]), fh = Math.hypot(f[2], f[3]);
    const s = Math.min(fw * k / Math.max(w, 1e-6), fh * k / Math.max(h, 1e-6));
    return [s / fw, 0, 0, s / fh, 0, 0];
}

async function addTextMask(e) {
    await ensureFonts(['Bebas Neue']);

    const t = new fabric.IText('MASK', { fontFamily: 'Bebas Neue', fontSize: 100, fill: '#ffffff', originX: 'center', originY: 'center' });
    const content = neutralContent(t.toObject(EXTRA_PROPS));

    return pushEntry(e, newEntry(content, fitRel(app.cv, e, t.width, t.height, 0.8), 'Text mask'));
}

async function addImageMask(e, file) {
    const url = await readFile(file, 'url');
    let id = Object.keys(app.imgs).find(i => app.imgs[i] === url);
    if (!id) { id = uid(); app.imgs[id] = url; }

    const el = await loadImgEl(id);
    if (!el) {
        toast('That file could not be read as an image.', true);
        return null;
    }

    const content = {
        type: 'image', src: 'img:' + id, imgId: id, width: el.naturalWidth, height: el.naturalHeight,
        left: 0, top: 0, originX: 'center', originY: 'center'
    };

    return pushEntry(e, newEntry(content, fitRel(app.cv, e, el.naturalWidth, el.naturalHeight, 1), file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image mask'));
}

/** Uses a copy of another item as a mask, at the place where that item is now. The item itself stays. */
async function addItemMask(e, s) {
    const cap = await captureContent(app.cv, s);
    return pushEntry(e, newEntry(cap.content, mmul(minv(frameOf(app.cv, e)), cap.world), cap.name));
}

/** A mask that follows another item: it shows that item's current shape and moves with it. */
function addRefMask(e, s) {
    const c = app.cv;
    const src = isNode(s) ? s.id : ensureLink(s);
    const cap = captureContent(c, s, true);

    const en = newEntry(cap.content, mmul(minv(frameOf(c, e)), cap.world), `${cap.name} (reference)`.slice(0, 60));
    en.src = src;
    en.srcRel = mmul(minv(frameOf(c, s)), cap.world);

    return pushEntry(e, en);
}

/** Turns a referenced mask into a plain copy of its item, where it shows now. For a linked one, every use. */
function unreferenceMask(e, en) {
    const c = app.cv;
    en.rel = mmul(minv(frameOf(c, e)), entryMatrix(c, e, en));

    const f = en.link ? libFind(en.link) : null;
    if (f && f.rec.src) {
        delete f.rec.src;
        delete f.rec.srcRel;
        f.rec.rel = en.rel.slice();
    }
    entityMasks(c).forEach(({ en: x }) => {
        if (x === en || (en.link && x.link === en.link)) {
            x.src = null;
            x.srcRel = null;
        }
    });

    syncLinked(c);
    maskChanged();
}

/**
 * Use masks (referenced masks): on, the mask is the item with its own masks; off, without them.
 * A linked referenced mask changes for every item that uses it.
 */
function setRefUseMasks(e, en, on) {
    const c = app.cv;
    const f = en.link ? libFind(en.link) : null;
    if (f && f.rec.src) f.rec.useMasks = !!on;
    entityMasks(c).forEach(({ en: x }) => {
        if (x === en || (en.link && x.link === en.link)) x.useMasks = !!on;
    });

    maskChanged();
}

/** Lock transform: the mask keeps its place on the canvas while the item moves, scales or rotates. */
function setMaskLock(e, en, on) {
    const c = app.cv;
    if (on) {
        en.world = entryMatrix(c, e, en);
    } else if (en.world && !en.link) {
        en.rel = mmul(minv(frameOf(c, e)), en.world);
    }
    en.lockTransform = !!on;
    if (!on) en.world = null;

    maskChanged();
}

/** Ids that referenced masks use for these items and groups. */
function refIdsOf(leaves, nodes) {
    const ids = new Set(nodes.map(n => n.id));
    leaves.forEach(o => { if (o.linkId) ids.add(o.linkId); });
    return ids;
}

/** Deleting an item also deletes the masks that reference it, and local linked masks made from it. */
function removeReferencesTo(c, ids) {
    if (!ids.size) return;

    const lib = libLocal();
    const dead = new Set(Object.values(lib).filter(r => r.src && ids.has(r.src)).map(r => r.id));
    dead.forEach(id => { delete lib[id]; });

    const kill = m => (m.src && ids.has(m.src)) || (m.link && dead.has(m.link));
    c._objects.forEach(o => { if (o.masks && o.masks.some(kill)) o.masks = o.masks.filter(m => !kill(m)); });
    Object.values(groupsOf(c)).forEach(n => { if (n.masks && n.masks.some(kill)) n.masks = n.masks.filter(m => !kill(m)); });
}

function addLinkedMask(e, libId) {
    const f = libFind(libId);
    if (!f) return null;
    const en = newEntry(f.rec.content, f.rec.rel.slice(), f.rec.name);
    en.link = libId;
    return pushEntry(e, en);
}

/** The top selected item becomes a mask of every other selected item, then it is removed. */
async function maskWithTop() {
    const c = app.cv;
    const units = selUnits().filter(u => !entLocked(u));
    if (units.length < 2) {
        toast('Select at least two items. The top one becomes the mask.', true);
        return;
    }

    units.sort((a, b) => entZ(c, a) - entZ(c, b));
    const top = units.pop();
    const cap = await captureContent(c, top);

    c.discardActiveObject();
    units.forEach(u => entMasks(u).push(newEntry(cap.content, mmul(minv(frameOf(c, u)), cap.world), cap.name)));

    const gone = entLeaves(c, top).slice();
    if (isNode(top)) {
        const G = groupsOf(c);
        Object.values(G).filter(n => n === top || ancestors(c, n).includes(top)).forEach(n => { delete G[n.id]; });
    }
    gone.forEach(o => c.remove(o));

    cleanScene();
    selectEntity(units[0]);
    maskChanged();
}

function removeMask(e, id) {
    e.masks = (e.masks || []).filter(m => m.id !== id);
    maskChanged();
}

function moveMaskTo(e, from, to) {
    const list = entMasks(e);
    if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
    maskChanged();
}

/** A copy of an entry with a new id and its own copy of the undo history. Linked masks stay linked. */
function copyEntry(en, name) {
    const id = uid();
    copyMaskHist(en, id);
    return { ...en, id, name: name || en.name, rel: en.rel.slice() };
}

function duplicateMask(e, id) {
    const list = entMasks(e), i = list.findIndex(m => m.id === id);
    if (i < 0) return;

    const src = list[i];
    list.splice(i + 1, 0, copyEntry(src, src.link ? src.name : `${src.name || 'Mask'} copy`.slice(0, 60)));
    maskChanged();
}

/** Copies a mask onto another item, at the same place relative to that item. */
function copyMaskTo(target, en) {
    if (!target || !en || entLocked(target)) return;
    entMasks(target).push(copyEntry(en));
    maskChanged();
}

function unlinkMask(en) {
    en.link = null;
    queueCommit();
}
