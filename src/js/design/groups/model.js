/**
 * A group in the item tree. Its items stay on the canvas in one block and point to the group
 * through their gid.
 */
class GNode {
    constructor(id, name) {
        this.id = id;
        this.name = name || 'Group';
        this.gid = null;
        this.visible = true;
        this.locked = false;
        this.lockTransform = false;
        this.open = true;
        this.opacity = 1;
        this.masks = [];
        this.isMask = false;
        this.maskId = null;
        this.maskOp = 'multiply';
    }
}

const MASK_MODES = ['intersect', 'add', 'subtract'];
const isNode = e => e instanceof GNode;
const isProxy = o => !!o && !!o.__proxy;
const groupsOf = c => c.groups || (c.groups = {});
const imgFill = o => !!o && !!o.fillSpec && o.fillSpec.kind === 'image';
/** Mask content is a small scene (items and groups in the mask's own space). Older files stored one item. */
const asScene = c => (c && c.type === 'scene'
    ? {
        type: 'scene', bg: clamp(Number(c.bg) || 0, 0, 1),
        objects: Array.isArray(c.objects) ? c.objects : [], groups: Array.isArray(c.groups) ? c.groups : []
    }
    : { type: 'scene', bg: 0, objects: c ? [c] : [], groups: [] });

const mat6 = v => (Array.isArray(v) && v.length === 6 ? v.map(Number) : null);

/**
 * One mask entry. Masks are black and white (white shows the item), or with alpha set only their
 * transparency counts (an image's outline). Several masks combine by the item's maskOp (multiply or
 * chain); invert flips one. src points to the item a referenced mask follows; with lockTransform the
 * mask keeps its place on the canvas (world). Older files: Subtract becomes inverted, Add becomes normal.
 */
const cleanEntry = m => {
    if (m.ref && !m.content) return { ref: m.ref, mode: m.mode, inv: !!m.inv, hide: !!m.hide };
    if (!m.content || !Array.isArray(m.rel) || m.rel.length !== 6) return null;
    const world = m.lockTransform ? mat6(m.world) : null;
    return {
        id: m.id ? String(m.id) : uid(), name: String(m.name || 'Mask').slice(0, 60),
        inv: !!m.inv !== (m.mode === 'subtract'), hide: !!m.hide, alpha: !!m.alpha,
        link: m.link ? String(m.link) : null, content: asScene(m.content), rel: m.rel.map(Number),
        lockTransform: !!world, world,
        src: m.src ? String(m.src) : null, srcRel: m.src ? mat6(m.srcRel) : null, useMasks: m.useMasks !== false
    };
};
const cleanEntries = list => (Array.isArray(list) ? list.filter(Boolean).map(cleanEntry).filter(Boolean) : []);

function loadGroups(c, data) {
    const G = {};
    (data.groups || []).forEach(g => {
        const n = Object.assign(new GNode(g.id, g.name), g);
        n.masks = cleanEntries(n.masks);
        G[n.id] = n;
    });
    c.groups = G;
}

function migrateSnap(j) {
    const byMask = {};
    (j.objects || []).forEach(o => { if (o.isMask && o.maskId) byMask[o.maskId] = o; });

    (j.objects || []).forEach(o => {
        const list = cleanEntries(o.masks);
        if (o.maskRef) list.push({
            ref: o.maskRef,
            mode: 'intersect',
            inv: !!(byMask[o.maskRef] && byMask[o.maskRef].maskInvert),
            hide: false
        });
        o.masks = list;
        delete o.maskRef;
        delete o.maskInvert;
    });

    j.groups = Array.isArray(j.groups) ? j.groups : [];
    return j;
}

function sceneIndex(c) {
    if (c.__ix) return c.__ix;

    const G = groupsOf(c);
    const kids = {}, src = {};
    c._objects.forEach(o => {
        if (o.isMask && o.maskId) src[o.maskId] = o;
        for (let g = o.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) (kids[g] || (kids[g] = [])).push(o);
    });
    Object.values(G).forEach(n => { if (n.isMask && n.maskId) src[n.maskId] = n; });

    const ix = { kids, src };
    if (c.__inRender) c.__ix = ix;
    return ix;
}

const leavesOf = (c, n) => sceneIndex(c).kids[n.id] || [];
const srcOf = (c, id) => sceneIndex(c).src[id] || null;
const entLeaves = (c, e) => (isNode(e) ? leavesOf(c, e) : [e]);

function ancestors(c, e) {
    const G = groupsOf(c), out = [];
    for (let g = e.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) out.push(G[g]);
    return out;
}

function activeMasks(c, e) {
    if (!e.masks || !e.masks.length || e.__maskHelper) return [];

    const out = [];
    e.masks.forEach(en => {
        if (en.hide || !en.content) return;
        const s = maskHelper(c, e, en);
        if (s) out.push({ en, s });
    });

    return out;
}

const hasEffect = (c, n) => !!n.isMask || (n.opacity != null && n.opacity < 1) || activeMasks(c, n).length > 0;

function flowOf(c, o, root) {
    const chain = ancestors(c, o);
    let end = chain.length;
    if (root) {
        const i = chain.indexOf(root);
        if (i >= 0) end = i;
    }

    for (let i = end - 1; i >= 0; i--) {
        if (chain[i].visible === false) return { hidden: true };
        if (hasEffect(c, chain[i])) return { node: chain[i] };
    }

    return {};
}

function isUsed(c, e) {
    if (!e.maskId) return false;
    const hit = x => (x.masks || []).some(m => m.ref === e.maskId);
    return c._objects.some(hit) || Object.values(groupsOf(c)).some(hit);
}

const entName = e => (isNode(e) ? e.name : itemName(e));
const entMasks = e => e.masks || (e.masks = []);

function entZ(c, e) {
    const l = entLeaves(c, e);
    return l.length ? Math.max(...l.map(o => c._objects.indexOf(o))) : -1;
}

const isLockedEff = o => !!o.locked || ancestors(app.cv, o).some(n => n.locked);
/** Move, scale and rotate are blocked (the item's own flag or a parent group's); other edits still work. */
const xformLocked = e => !!e.lockTransform || ancestors(app.cv, e).some(n => n.lockTransform);
const entLocked = e => (isNode(e) ? !!e.locked || ancestors(app.cv, e).some(n => n.locked) : isLockedEff(e));
