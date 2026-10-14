function enterIds() {
    const c = app.cv, out = new Set();
    if (!app.enter || !groupsOf(c)[app.enter]) return out;

    out.add(app.enter);
    ancestors(c, groupsOf(c)[app.enter]).forEach(n => out.add(n.id));
    return out;
}

function unitOf(o) {
    const c = app.cv, chain = enterIds();
    const anc = ancestors(c, o);
    for (let i = anc.length - 1; i >= 0; i--) if (!chain.has(anc[i].id)) return anc[i];
    return o;
}

function selUnits() {
    const act = app.cv.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o));
    return [...new Set(act.map(unitOf))];
}

function selEntity() {
    const c = app.cv, a = c.getActiveObject();
    if (!a || isProxy(a)) return null;

    if (a.type !== 'activeSelection') {
        if (a.name === '__bg') return null;
        const u = unitOf(a);
        return isNode(u) && leavesOf(c, u).length === 1 ? u : a;
    }

    const objs = a.getObjects();
    const units = [...new Set(objs.map(unitOf))];
    if (units.length === 1 && isNode(units[0]) && leavesOf(c, units[0]).length === objs.length) return units[0];

    return null;
}

function fixEnter(act) {
    if (!app.enter) return;

    const c = app.cv, G = groupsOf(c);
    let e = app.enter;
    while (e && !act.every(o => ancestors(c, o).some(n => n.id === e))) e = G[e] ? G[e].gid : null;
    app.enter = e || null;
}

function normalizeSelection() {
    const c = app.cv;
    if (app.normalizing || !c) return;

    const act = c.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o));
    if (!act.length) return;

    fixEnter(act);

    const want = new Set();
    [...new Set(act.map(unitOf))].forEach(u => entLeaves(c, u).forEach(o => want.add(o)));
    if (want.size !== act.length || !act.every(o => want.has(o))) {
        const list = c._objects.filter(o => want.has(o));
        app.normalizing = true;
        try {
            c.discardActiveObject();
            c.setActiveObject(list.length === 1 ? list[0] : new fabric.ActiveSelection(list, { canvas: c }));
        } finally {
            app.normalizing = false;
        }
    }

    const a = c.getActiveObject();
    if (a && a.type === 'activeSelection') {
        const lock = a.getObjects().some(o => isLockedEff(o) || xformLocked(o));
        a.set({
            lockMovementX: lock, lockMovementY: lock, lockRotation: lock,
            lockScalingX: lock, lockScalingY: lock, hasControls: !lock
        });
    }
}

function onSel() {
    if (app.imgEdit && !app.normalizing && app.cv.getActiveObject() !== app.imgEdit.proxy) exitImageEdit(false);
    normalizeSelection();
    applyFlags();
    updateEnterBar();
    refreshItemList();
    refreshProps();
}

function selectLeaves(list) {
    const c = app.cv;

    app.normalizing = true;
    try {
        c.discardActiveObject();
        const arr = c._objects.filter(o => list.includes(o));
        if (arr.length) c.setActiveObject(arr.length === 1 ? arr[0] : new fabric.ActiveSelection(arr, { canvas: c }));
    } finally {
        app.normalizing = false;
    }

    onSel();
    c.requestRenderAll();
}

/**
 * Selects several items and groups at once. Work happens inside their closest common group, so
 * items from different places can be picked together.
 */
function selectEntities(list) {
    const c = app.cv;
    list = [...new Set(list)].filter(Boolean);

    if (list.length === 1) {
        selectEntity(list[0]);
        return;
    }
    if (!list.length) {
        c.discardActiveObject();
        onSel();
        c.requestRenderAll();
        return;
    }

    const path = [...ancestors(c, list[0]).map(n => n.id), null];
    app.enter = path.find(id => id === null || list.every(e => ancestors(c, e).some(n => n.id === id))) || null;
    selectLeaves(list.flatMap(e => entLeaves(c, e)));
}

function selectEntity(e) {
    const c = app.cv;
    app.enter = e.gid || null;
    selectLeaves(entLeaves(c, e));
}

function exitGroup(all) {
    const c = app.cv, G = groupsOf(c);
    const cur = app.enter && G[app.enter];
    if (!cur) return false;

    app.enter = all ? null : cur.gid || null;
    updateEnterBar();

    const act = c.getActiveObjects();
    if (act.length) selectLeaves(act);
    else { refreshItemList(); refreshProps(); }

    return true;
}

function pickLeaf(e) {
    const c = app.cv;
    const t = e.target;
    if (t && t.type !== 'activeSelection') return t;
    return c._searchPossibleTargets(c._objects.filter(o => o.evented), c.getPointer(e.e, true)) || null;
}

function onDblClick(e) {
    const leaf = pickLeaf(e);
    if (!leaf || isProxy(leaf) || leaf.name === '__bg') return;

    const u = unitOf(leaf);
    if (isNode(u)) {
        app.enter = u.id;
        selectLeaves(entLeaves(app.cv, unitOf(leaf)));
        return;
    }

    if (imgFill(leaf)) enterImageEdit(leaf);
    else if (leaf.type === 'vector-path') setTool('node');
}
