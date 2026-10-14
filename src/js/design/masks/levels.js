const topLevel = () => app.levels[app.levels.length - 1] || null;

/** Where mask edits keep their undo history: one per mask, shared by uses of the same linked mask. */
const histKey = en => en.link || en.id;

function copyMaskHist(en, newId) {
    if (!en || en.link) return;
    const h = app.maskHist[en.id];
    if (h) app.maskHist[newId] = { hist: h.hist.slice(), hi: h.hi };
}

/**
 * Snapshot of the canvas in the space of the current level: the design's own coordinates on the
 * main canvas, the mask's own coordinates inside a mask.
 */
function levelString() {
    const L = topLevel();
    if (!L) return snapshot();

    const c = app.cv, wi = minv(L.W);
    c.getObjects().forEach(ensurePaints);
    const j = c.toJSON(EXTRA_PROPS);
    const live = c.getObjects().filter(o => !o.excludeFromExport);
    const toLevel = list => (list || []).map(m => (m && m.world ? { ...m, world: mmul(wi, m.world) } : m));

    j.objects.forEach((o, i) => {
        if (o.imgId) o.src = 'img:' + o.imgId;
        if (o.masks) o.masks = toLevel(o.masks);
        const k = live[i];
        if (!k) return;
        const d = fabric.util.qrDecompose(mmul(wi, k.calcTransformMatrix()));
        Object.assign(o, {
            originX: 'center', originY: 'center', left: d.translateX, top: d.translateY,
            angle: d.angle, scaleX: d.scaleX, scaleY: d.scaleY, skewX: d.skewX, skewY: 0, flipX: false, flipY: false
        });
    });
    const groups = Object.values(groupsOf(c)).map(n => ({ ...n, frame: n.frame ? mmul(wi, n.frame) : null, masks: toLevel(n.masks) }));

    return JSON.stringify({ type: 'scene', bg: L.bg || 0, objects: j.objects, groups });
}

/** Places a freshly loaded mask scene onto the canvas by the level's matrix W. */
function applyLevelTransform(c, W) {
    c.getObjects().forEach(o => {
        const d = fabric.util.qrDecompose(mmul(W, o.calcTransformMatrix()));
        o.set({
            originX: 'center', originY: 'center', left: d.translateX, top: d.translateY,
            angle: d.angle, scaleX: d.scaleX, scaleY: d.scaleY, skewX: d.skewX, skewY: 0, flipX: false, flipY: false
        });
        o.setCoords();
    });
    Object.values(groupsOf(c)).forEach(n => { if (n.frame) n.frame = mmul(W, n.frame); });

    const toCanvas = m => { if (m && m.world) m.world = mmul(W, m.world); };
    c.getObjects().forEach(o => (o.masks || []).forEach(toCanvas));
    Object.values(groupsOf(c)).forEach(n => (n.masks || []).forEach(toCanvas));
}

/** Keeps the design up to date with the current level: the design side itself, or every parent of a mask. */
function storeLevel(s) {
    if (!app.levels.length) {
        app.cur.sides[sideKey()] = sideString(s);
        return;
    }

    let content = JSON.parse(s);
    for (let k = app.levels.length - 1; k >= 0; k--) {
        const L = app.levels[k];
        const parent = JSON.parse(L.snap);
        forEachEntry(parent, en => {
            if (en.id === L.entryId || (L.link && en.link === L.link)) en.content = content;
        });

        if (L.link) {
            const f = libFind(L.link);
            if (f) {
                f.rec.content = content;
                if (f.scope === 'global') {
                    clearTimeout(L.libTimer);
                    L.libTimer = setTimeout(() => globalPut(f.rec), 600);
                }
            }
        }

        L.snap = JSON.stringify(parent);
        content = parent.type === 'scene'
            ? { type: 'scene', bg: parent.bg || 0, objects: parent.objects, groups: parent.groups || [] }
            : parent;
    }

    app.cur.sides[sideKey()] = sideString(app.levels[0].snap);
}

function findOwner(c, entryId) {
    return entityMasks(c).find(x => x.en.id === entryId) || null;
}

/** Box of the masked item on the canvas while its mask is open (for alignment and the outline). */
function levelItemBox() {
    const L = topLevel();
    if (!L) return null;

    const pts = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
        .map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), L.frame));
    return {
        pts,
        l: Math.min(...pts.map(p => p.x)), t: Math.min(...pts.map(p => p.y)),
        r: Math.max(...pts.map(p => p.x)), b: Math.max(...pts.map(p => p.y))
    };
}

/** Opens one mask of an item as its own canvas level, on top of the current one. */
async function enterMask(e, en) {
    if (!e || !en || entLocked(e) || en.src) return;
    await openLevel(frameOf(app.cv, e).slice(), en, entryMatrix(app.cv, e, en));
}

/**
 * Opens a linked mask from the library: on an item of this design that uses it, or else on its
 * own, sized to the print area. Edits go to the library and to every item that uses it.
 */
async function enterLinkedMask(libId) {
    const f = libFind(libId);
    if (!f) return;
    if (f.rec.src) {
        toast('This linked mask follows an item. Edit that item on the canvas instead.', true);
        return;
    }

    const own =entityMasks(app.cv).find(x => x.en.link === libId && !entLocked(x.e));
    if (own) {
        await enterMask(own.e, own.en);
        return;
    }

    const g = geo(app.cur);
    const frame = [g.w * K, 0, 0, g.h * K, (g.margin + g.w / 2) * K, (g.margin + g.h / 2) * K];
    await openLevel(frame, { id: null, link: libId, name: f.rec.name, content: f.rec.content, rel: f.rec.rel });
}

async function openLevel(frame, en, W) {
    flushCommit();
    if (app.imgEdit) exitImageEdit(false);

    const backdrop = captureBackdrop();
    const snap = levelString();
    app.levels.push({
        snap, hist: app.hist, hi: app.hi, enter: app.enter, entryId: en.id, link: en.link || null,
        key: histKey(en), name: en.name || 'Mask', W: W || mmul(frame, en.rel), frame, backdrop,
        bg: asScene(en.content).bg
    });
    app.enter = null;

    const S = JSON.stringify(asScene(en.content));
    const mh = app.maskHist[histKey(en)];
    if (mh && mh.hist.length) {
        app.hist = mh.hist.slice();
        app.hi = clamp(mh.hi, 0, app.hist.length - 1);
        if (app.hist[app.hi] !== S) {
            app.hist = app.hist.slice(0, app.hi + 1);
            app.hist.push(S);
            app.hi = app.hist.length - 1;
        }
    } else {
        app.hist = [S];
        app.hi = 0;
    }

    await restore(S);
    updateUndo();
    levelChanged();
}

/** Leaves the current mask level: its scene goes back into the mask (one undo step in the parent). */
async function exitMask() {
    const L = topLevel();
    if (!L) return;

    flushCommit();
    if (app.imgEdit) exitImageEdit(false);
    storeLevel(levelString());
    app.maskHist[L.key] = { hist: app.hist, hi: app.hi };

    app.levels.pop();
    app.hist = L.hist;
    app.hi = L.hi;
    app.enter = L.enter;
    await restore(L.snap);
    commit();

    const own = findOwner(app.cv, L.entryId);
    if (own) selectEntity(own.e);
    levelChanged();
}

async function exitMasksTo(depth) {
    while (app.levels.length > depth) await exitMask();
}

const exitAllMasks = () => exitMasksTo(0);

/** Value (0 black … 1 white) of the open mask where it has no shapes. */
function setMaskBg(v) {
    const L = topLevel();
    if (!L) return;
    L.bg = clamp(Number(v) || 0, 0, 1);
    queueCommit(150);
}
