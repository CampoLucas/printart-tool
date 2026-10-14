const STRIP_PROPS = [
    'gid', 'masks', 'isMask', 'maskId', 'maskRef', 'maskInvert', 'linkId', 'locked', 'selectable', 'evented',
    'lockMovementX', 'lockMovementY', 'lockRotation', 'lockScalingX', 'lockScalingY'
];

/** Visits a JSON object, its children and the content of every mask inside it, at any depth. */
function walkContent(j, fn) {
    if (!j) return;
    fn(j);
    (j.objects || []).forEach(o => walkContent(o, fn));
    (j.masks || []).forEach(m => walkContent(m && m.content, fn));
    (j.groups || []).forEach(g => (g.masks || []).forEach(m => walkContent(m && m.content, fn)));
}

/** Image sources of a scene's own items (not of masks inside it, which resolve when they are built). */
function resolveSceneImages(j) {
    const walk = o => {
        if (o.type === 'image' && o.imgId && String(o.src).startsWith('img:')) o.src = app.imgs[o.imgId] || '';
        (o.objects || []).forEach(walk);
    };
    (j.objects || []).forEach(walk);
    return j;
}

/** Calls fn(entry) for every mask entry stored in a side's JSON (items and groups). */
function forEachEntry(side, fn) {
    if (!side) return;
    (side.objects || []).forEach(o => (o.masks || []).forEach(fn));
    (side.groups || []).forEach(g => (g.masks || []).forEach(fn));
}

function entityMasks(c) {
    const out = [];
    const add = e => (e.masks || []).forEach(en => out.push({ e, en }));
    c.getObjects().forEach(o => { if (!o.__proxy && o.name !== '__bg') add(o); });
    Object.values(groupsOf(c)).forEach(add);
    return out;
}

/** Mask content is stored with a neutral transform; its placement lives in the entry's rel matrix. */
function neutralContent(j) {
    STRIP_PROPS.forEach(k => { delete j[k]; });
    Object.assign(j, {
        left: 0, top: 0, originX: 'center', originY: 'center',
        angle: 0, scaleX: 1, scaleY: 1, flipX: false, flipY: false, skewX: 0, skewY: 0, visible: true
    });

    walkContent(j, o => {
        if (o !== j) STRIP_PROPS.forEach(k => { delete o[k]; });
        if (o.type === 'image' && typeof o.src === 'string' && !o.src.startsWith('img:')) neutralImage(o);
    });

    return j;
}

function placeHelper(o, m) {
    const d = fabric.util.qrDecompose(m);
    o.set({
        originX: 'center', originY: 'center', left: d.translateX, top: d.translateY,
        angle: d.angle, scaleX: d.scaleX, scaleY: d.scaleY, skewX: d.skewX, skewY: 0, flipX: false, flipY: false
    });
}

function prepHelper(o) {
    noCache(o);
    o.__maskHelper = true;
    return o;
}

/** Loads a mask scene into a hidden canvas, with its groups and its own masks (built the same way). */
async function buildMaskScene(content) {
    const j = resolveSceneImages(JSON.parse(JSON.stringify(asScene(content))));
    migrateSnap(j);

    const sub = new fabric.StaticCanvas(null, {
        width: 1, height: 1, renderOnAddRemove: false, enableRetinaScaling: false, skipOffscreen: false
    });
    sub.__bg = clamp(Number(content && content.bg) || 0, 0, 1);
    await new Promise(res => sub.loadFromJSON({ objects: j.objects }, res));
    loadGroups(sub, j);

    sub.__mh = new Map();
    await migrateMaskItems(sub);
    await materializeMasks(sub);
    await preloadFills(sub);
    await ensureFonts(fontsIn(sub.getObjects()));

    sub.getObjects().forEach(o => {
        if (isText(o)) o.initDimensions();
        noCache(o);
        ensurePaints(o);
        o.setCoords();
    });

    return sub;
}

/**
 * Returns the drawable mask of one entry, placed on its item. A mask made of one plain item is that
 * item; anything richer (several items, groups, masks inside) is a scene drawn by drawScene().
 * The first call builds it in the background and returns null; the canvas redraws once it is ready.
 */
function maskHelper(c, e, en) {
    const map = c.__mh || (c.__mh = new Map());
    let h = map.get(en.id);

    if (!h || h.content !== en.content) {
        h = { content: en.content, obj: null };
        map.set(en.id, h);
        h.p = buildMaskScene(en.content).then(sub => {
            const objs = sub.getObjects();
            const plain = objs.length === 1 && !Object.keys(groupsOf(sub)).length &&
                !(objs[0].masks && objs[0].masks.length) && objs[0].visible !== false;
            if (plain) {
                h.obj = prepHelper(objs[0]);
                h.obj.__maskBg = sub.__bg;
                h.base = objs[0].calcTransformMatrix();
            } else {
                h.obj = { __scene: sub, __maskHelper: true, W: [1, 0, 0, 1, 0, 0] };
            }
            if (c.requestRenderAll) c.requestRenderAll();
        }).catch(() => { h.obj = null; });
    }
    if (!h.obj) return null;

    const W = entryMatrix(c, e, en);
    if (h.obj.__scene) h.obj.W = W;
    else placeHelper(h.obj, mmul(W, h.base));

    return h.obj;
}

async function materializeMasks(c) {
    const list = entityMasks(c).filter(x => x.en.content && x.en.rel);
    list.forEach(({ e, en }) => maskHelper(c, e, en));
    await Promise.all(list.map(({ en }) => c.__mh.get(en.id).p));
}

function newEntry(content, rel, name) {
    return { id: uid(), name: name || 'Mask', inv: false, hide: false, link: null, content: asScene(content), rel };
}

/** Gives every mask entry inside copied JSON a new id, so copies never share an undo history or helper. */
function renewMaskIds(j) {
    walkContent(j, o => (o.masks || []).forEach(m => { if (m) m.id = uid(); }));
    return j;
}

/** JSON of a live item with its transform written out in absolute terms (it may sit in a selection). */
function absoluteJSON(o, dx, dy) {
    const j = o.toObject(EXTRA_PROPS);
    const d = fabric.util.qrDecompose(o.calcTransformMatrix());
    Object.assign(j, {
        originX: 'center', originY: 'center', left: d.translateX - dx, top: d.translateY - dy,
        angle: d.angle, scaleX: d.scaleX, scaleY: d.scaleY, skewX: d.skewX, skewY: 0, flipX: false, flipY: false
    });
    if (o.imgId) { j.imgId = o.imgId; j.src = 'img:' + o.imgId; }

    return j;
}

/**
 * Takes a copy of an item or group as mask content: a scene with the item (or the group and all it
 * holds, including their own masks) around its center, plus where that center sits. Referenced masks
 * inside the copy become plain copies. For a referenced mask (ref set) the copy is always visible and
 * keeps its mask ids, so the same item gives the same content. noMasks leaves out the item's own masks.
 */
function captureContent(c, s, ref, noMasks) {
    const leaves = isNode(s) ? leavesOf(c, s).filter(o => !flowOf(c, o, s).hidden) : [s];
    const box = boxFrame(leaves.length ? leaves : [s]);
    const cx = box[4], cy = box[5];
    const shift = [1, 0, 0, 1, -cx, -cy];
    const nodes = isNode(s) ? Object.values(groupsOf(c)).filter(n => n === s || ancestors(c, n).includes(s)) : [];

    const objects = leaves.map(o => {
        const j = JSON.parse(JSON.stringify(absoluteJSON(o, cx, cy)));
        ['isMask', 'maskId', 'maskRef', 'maskInvert', 'locked', 'selectable', 'evented', 'lockTransform',
            'lockMovementX', 'lockMovementY', 'lockRotation', 'lockScalingX', 'lockScalingY'].forEach(k => { delete j[k]; });
        if (!isNode(s)) delete j.gid;
        if (ref && o === s) j.visible = true;
        if (o.type === 'image' && typeof j.src === 'string' && !j.src.startsWith('img:')) neutralImage(j);
        return j;
    });
    const groups = nodes.map(n => ({
        ...JSON.parse(JSON.stringify(n)),
        gid: n === s ? null : n.gid, isMask: false, maskId: null, locked: false, lockTransform: false,
        frame: n.frame ? mmul(shift, n.frame) : null,
        ...(ref && n === s ? { visible: true } : {})
    }));

    if (noMasks) {
        const root = isNode(s) ? groups.find(g => g.id === s.id) : objects[0];
        if (root) root.masks = [];
    }

    const plain = m => {
        if (!m) return;
        delete m.src;
        delete m.srcRel;
        if (m.world) m.world = mmul(shift, m.world);
    };
    objects.forEach(j => (j.masks || []).forEach(plain));
    groups.forEach(g => (g.masks || []).forEach(plain));

    const scene = { type: 'scene', objects, groups };
    const content = ref ? scene : renewMaskIds(scene);
    return { content, world: [1, 0, 0, 1, cx, cy], name: entName(s) };
}

/** The item or group a referenced mask follows (groups by id, items by linkId). */
function findSource(c, id) {
    if (!id) return null;
    return groupsOf(c)[id] || c._objects.find(o => o.linkId === id && !isProxy(o) && o.name !== '__bg') || null;
}

/**
 * Where a mask entry is drawn: on its referenced item, at its fixed canvas place (lock transform), or
 * relative to the item it masks.
 */
function entryMatrix(c, e, en) {
    const s = en.src && en.srcRel ? findSource(c, en.src) : null;
    if (s) return mmul(frameOf(c, s), en.srcRel);
    if (en.lockTransform && en.world) return en.world;
    return mmul(frameOf(c, e), en.rel);
}

/**
 * Brings referenced masks up to date with their items: content, placement, and the local linked mask
 * they belong to. A reference whose item is gone (for example after ungrouping) becomes a plain copy.
 */
function syncReferences(c) {
    entityMasks(c).forEach(({ e, en }) => {
        if (!en.src) return;

        const s = findSource(c, en.src);
        if (!s) {
            if (!en.link) { en.src = null; en.srcRel = null; }
            return;
        }
        if (s === e) return;

        const cap = captureContent(c, s, true, en.useMasks === false);
        const next = asScene(cap.content);
        if (JSON.stringify(next) !== JSON.stringify(asScene(en.content))) en.content = next;
        en.srcRel = mmul(minv(frameOf(c, s)), cap.world);
        en.rel = mmul(minv(frameOf(c, e)), cap.world);

        if (!en.link) return;
        const f = libFind(en.link);
        if (f) {
            f.rec.content = en.content;
            f.rec.src = en.src;
            f.rec.srcRel = en.srcRel;
            f.rec.useMasks = en.useMasks !== false;
        } else {
            const rec = cleanLibRec({
                id: en.link, name: en.name, content: en.content, rel: en.rel, src: en.src, srcRel: en.srcRel, useMasks: en.useMasks
            });
            if (rec) libLocal()[rec.id] = rec;
        }
    });

    syncLinked(c);
}

function neutralImage(o) {
    let id = o.imgId && app.imgs[o.imgId] === o.src ? o.imgId : Object.keys(app.imgs).find(i => app.imgs[i] === o.src);
    if (!id) { id = uid(); app.imgs[id] = o.src; }
    o.imgId = id;
    o.src = 'img:' + id;
}

/**
 * Converts masks from older files, where a mask was its own item referenced by id, into modifiers
 * stored inside each item that used them. Shared masks become one copy per item. They keep the
 * alpha-only look they had before.
 */
async function migrateMaskItems(c) {
    const G = groupsOf(c);
    const ents = c.getObjects().filter(o => !o.__proxy && o.name !== '__bg').concat(Object.values(G));
    const olds = ents.filter(e => (e.masks || []).some(m => m && m.ref && !m.content));
    const sources = ents.filter(e => e.isMask);
    if (!olds.length && !sources.length) return false;

    const used = new Set();
    for (const e of olds) {
        const out = [];
        for (const m of e.masks) {
            if (m.content) {
                out.push(m);
                continue;
            }
            const s = srcOf(c, m.ref);
            if (!s || s === e) continue;

            used.add(s);
            const cap = await captureContent(c, s);
            const en = newEntry(cap.content, mmul(minv(frameOf(c, e)), cap.world), cap.name);
            out.push(cleanEntry({ ...en, mode: m.mode, inv: !!m.inv, hide: !!m.hide, alpha: true }));
        }
        e.masks = out;
    }

    sources.forEach(s => {
        if (!used.has(s)) {
            s.isMask = false;
            s.maskId = null;
            return;
        }
        if (isNode(s)) {
            leavesOf(c, s).slice().forEach(o => c.remove(o));
            Object.values(G).filter(n => n === s || ancestors(c, n).includes(s)).forEach(n => { delete G[n.id]; });
        } else {
            c.remove(s);
        }
    });

    c.__ix = null;
    return true;
}
