async function duplicateSelected() {
    const c = app.cv;
    const act = c.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o) && !isLockedEff(o));
    if (!act.length) return;

    const units = [...new Set(act.map(unitOf))];
    const leaves = c._objects.filter(o => act.includes(o));
    c.discardActiveObject();

    const G = groupsOf(c);
    const inUnit = n => units.includes(n) || ancestors(c, n).some(a => units.includes(a));
    const nodes = Object.values(G).filter(inUnit);
    const idMap = {}, maskMap = {};
    nodes.forEach(n => { idMap[n.id] = uid(); if (n.maskId) maskMap[n.maskId] = uid(); });
    leaves.forEach(o => { if (o.maskId) maskMap[o.maskId] = uid(); });
    const linkMap = {};
    leaves.forEach(o => { if (o.linkId) linkMap[o.linkId] = uid(); });

    const remap = list => list.map(m => {
        if (!m.rel) return { ...m, ref: maskMap[m.ref] || m.ref };
        const id = uid();
        copyMaskHist(m, id);
        const src = m.src ? linkMap[m.src] || idMap[m.src] || m.src : m.src;
        return { ...m, id, rel: m.rel.slice(), world: m.world && m.world.slice(), src };
    });

    nodes.forEach(n => {
        const k = Object.assign(new GNode(idMap[n.id], n.name), n, { id: idMap[n.id] });
        k.gid = idMap[n.gid] || n.gid;
        k.maskId = n.maskId ? maskMap[n.maskId] : null;
        k.masks = remap(n.masks.map(m => ({ ...m })));
        if (n.frame) k.frame = n.frame.slice();
        G[k.id] = k;
    });

    const clones = await Promise.all(leaves.map(o => new Promise(res => o.clone(res, EXTRA_PROPS))));
    const after = new Map();
    units.forEach(u => {
        const ls = entLeaves(c, u);
        after.set(u, ls.length ? ls.reduce((a, o) => (c._objects.indexOf(o) > c._objects.indexOf(a) ? o : a)) : null);
    });

    clones.forEach((k, i) => {
        const o = leaves[i];
        k.name = o.name;
        k.gid = idMap[o.gid] || o.gid || null;
        if (o.linkId) k.linkId = linkMap[o.linkId];
        if (o.maskId) k.maskId = maskMap[o.maskId];
        k.masks = remap(entMasks(k));
        k.set({ left: o.left, top: o.top });

        const u = unitOf(o), anchor = after.get(u);
        const at = anchor ? c._objects.indexOf(anchor) + 1 : c._objects.length;
        c.insertAt(k, at, false);
        after.set(u, k);
    });

    cleanScene();
    selectLeaves(clones);
    c.requestRenderAll();
    queueCommit();
}

function deleteSelected() {
    const c = app.cv;
    const act = c.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o) && !isLockedEff(o));
    if (!act.length) return;

    const G = groupsOf(c);
    const nodes = selUnits().filter(u => isNode(u) && !entLocked(u));
    c.discardActiveObject();
    act.forEach(o => c.remove(o));
    const gone = Object.values(G).filter(n => nodes.some(u => n === u || ancestors(c, n).includes(u)));
    gone.forEach(n => { delete G[n.id]; });
    removeReferencesTo(c, refIdsOf(act, gone));
    if (app.enter && !G[app.enter]) app.enter = null;

    cleanScene();
    updateEnterBar();
    c.requestRenderAll();
    queueCommit();
}
