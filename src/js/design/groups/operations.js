function newGroupName() {
    const used = Object.values(groupsOf(app.cv)).map(n => n.name);
    let i = 1;
    while (used.includes('Group ' + i)) i++;
    return 'Group ' + i;
}

/** An empty group inside the group being worked in (or at the top level). It becomes the open group. */
function newEmptyGroup() {
    const c = app.cv, G = groupsOf(c);

    const n = new GNode(uid(), newGroupName());
    n.gid = app.enter && G[app.enter] ? app.enter : null;
    G[n.id] = n;

    c.discardActiveObject();
    app.enter = n.id;

    updateEnterBar();
    queueCommit();
    refreshItemList();
    refreshProps();

    return n;
}

/** Deletes one item or group with everything inside it (used by the item list's menu). */
function deleteEntity(e) {
    const c = app.cv, G = groupsOf(c);
    if (!e || entLocked(e)) return;

    c.discardActiveObject();
    const leaves = entLeaves(c, e).slice();
    const gone = isNode(e) ? Object.values(G).filter(n => n === e || ancestors(c, n).includes(e)) : [];
    leaves.forEach(o => c.remove(o));
    removeReferencesTo(c, refIdsOf(leaves, gone));
    if (isNode(e)) {
        gone.forEach(n => { delete G[n.id]; });
        if (app.enter && !G[app.enter]) app.enter = null;
        updateEnterBar();
    }

    cleanScene();
    c.requestRenderAll();
    queueCommit();
    onSel();
}

function moveEntity(src, tgt, pos) {
    const c = app.cv, objs = c._objects;
    const block = entLeaves(c, src).slice();
    const set = new Set(block);
    src.gid = pos === 'into' ? tgt.id : tgt.gid || null;

    const rest = objs.filter(o => !set.has(o));
    const tl = entLeaves(c, tgt).filter(o => !set.has(o));
    let idx;
    if (pos === 'into') idx = tl.length ? rest.indexOf(tl[tl.length - 1]) + 1 : rest.length;
    else if (pos === 'above') idx = rest.indexOf(tl[tl.length - 1]) + 1;
    else idx = rest.indexOf(tl[0]);
    if (idx < 0) idx = rest.length;

    objs.splice(0, objs.length, ...rest.slice(0, idx), ...block, ...rest.slice(idx));
}

async function guarded(fn) {
    const prev = levelString();
    fn();

    const bad = findCycle(app.cv);
    if (!bad) return true;

    await restore(prev);
    toast('That would make a circular mask. An item cannot depend on a mask that depends on it, directly or through a group.', true);
    return false;
}

async function dropItem(src, tgt, pos) {
    const c = app.cv;
    if (src === tgt) return;

    const into = pos === 'into' ? tgt : null;
    const probe = into || tgt;
    if (isNode(src) && (probe === src || ancestors(c, probe).includes(src))) return;

    const ok = await guarded(() => moveEntity(src, tgt, pos));
    if (!ok) return;

    cleanScene();
    applyFlags();
    c.requestRenderAll();
    queueCommit();
}

function groupSelection() {
    const c = app.cv;
    const units = selUnits().filter(u => !entLocked(u));
    if (!units.length) {
        toast('Select items to group.', true);
        return;
    }
    if (units.length === 1 && isNode(units[0])) {
        toast('Select two or more items, or one item, to put in a new group.', true);
        return;
    }

    const parents = new Set(units.map(u => u.gid || null));
    if (parents.size > 1) {
        toast('Select items that are in the same group to group them together.', true);
        return;
    }

    const n = new GNode(uid(), newGroupName());
    n.gid = [...parents][0];

    const leaves = c._objects.filter(o => units.some(u => entLeaves(c, u).includes(o)));
    const set = new Set(leaves);
    const hi = Math.max(...leaves.map(o => c._objects.indexOf(o)));
    const rest = c._objects.filter(o => !set.has(o));
    const idx = rest.filter(o => c._objects.indexOf(o) < hi).length;
    c._objects.splice(0, c._objects.length, ...rest.slice(0, idx), ...leaves, ...rest.slice(idx));

    groupsOf(c)[n.id] = n;
    units.forEach(u => { u.gid = n.id; });

    cleanScene();
    selectEntity(n);
    queueCommit();
}

function ungroupSelection() {
    const c = app.cv, e = selEntity();
    if (!e || !isNode(e)) {
        toast('Select a group to ungroup.', true);
        return;
    }
    if (entLocked(e)) return;

    const G = groupsOf(c);
    const kids = [];
    c._objects.forEach(o => { if (o.gid === e.id) kids.push(o); });
    Object.values(G).forEach(n => { if (n.gid === e.id) kids.push(n); });

    const lost = e.isMask && isUsed(c, e);
    const from = e.masks && e.masks.length ? frameOf(c, e) : null;
    kids.forEach(k => {
        k.gid = e.gid || null;
        k.opacity = (k.opacity == null ? 1 : k.opacity) * (e.opacity == null ? 1 : e.opacity);
        if (from) entMasks(k).push(...rebaseMasks(c, e.masks, from, frameOf(c, k), true));
    });

    delete G[e.id];
    if (lost) toast(`${e.name} was a mask. The items it masked are now released.`, true);

    const sel = kids.filter(k => !isNode(k));
    cleanScene();
    const flat = kids.flatMap(k => entLeaves(c, k));
    app.enter = e.gid || null;

    selectLeaves(flat.length ? flat : sel);
    c.requestRenderAll();
    queueCommit();
}

function reorder(kind) {
    const c = app.cv, e = selEntity();
    if (!e || entLocked(e)) return;

    const list = sceneTree(c)[e.gid || ''] || [];
    const i = list.indexOf(e);
    let tgt, pos;
    if (i < 0) return;

    if (kind === 'front' || kind === 'up') {
        if (i === list.length - 1) return;
        tgt = kind === 'front' ? list[list.length - 1] : list[i + 1];
        pos = 'above';
    } else {
        if (i === 0) return;
        tgt = kind === 'back' ? list[0] : list[i - 1];
        pos = 'below';
    }

    moveEntity(e, tgt, pos);
    cleanScene();
    c.requestRenderAll();
    queueCommit();
}

function setNodeLock(n, b) {
    n.locked = b;
    applyFlags();
    const a = app.cv.getActiveObject();
    if (a && a.type === 'activeSelection') normalizeSelection();
}
