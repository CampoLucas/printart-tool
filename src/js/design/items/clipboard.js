/**
 * Copies the selected items and groups (with their masks) to an in-app clipboard. Positions are
 * kept in canvas space, so pasting into another design or into/out of a mask keeps them in place.
 */
function copySelection(cut) {
    const c = app.cv;
    const units = selUnits();
    if (!units.length) return false;

    const G = groupsOf(c);
    const nodes = Object.values(G).filter(n => units.some(u => n === u || (isNode(u) && ancestors(c, n).includes(u))));
    const ids = new Set(nodes.map(n => n.id));
    const leaves = c._objects.filter(o => units.some(u => entLeaves(c, u).includes(o)));

    const objects = leaves.map(o => {
        const j = absoluteJSON(o, 0, 0);
        if (!ids.has(j.gid)) j.gid = null;
        delete j.locked;
        return j;
    });
    const groups = nodes.map(n => ({ ...JSON.parse(JSON.stringify(n)), gid: ids.has(n.gid) ? n.gid : null, locked: false }));

    const imgs = {};
    const take = o => [o.imgId, o.fillSpec && o.fillSpec.imgId].forEach(i => { if (i && app.imgs[i]) imgs[i] = app.imgs[i]; });
    objects.concat(groups).forEach(j => walkContent(j, take));

    app.clip = { objects, groups, imgs };
    if (cut) deleteSelected();
    toast(`${cut ? 'Cut' : 'Copied'} ${units.length} item${units.length === 1 ? '' : 's'}.`);

    return true;
}

/** Pastes the clipboard above the selection (or on top), inside the group being worked in. */
async function pasteClipboard() {
    const clip = app.clip;
    if (!clip || !clip.objects.length && !clip.groups.length) return;

    const c = app.cv, G = groupsOf(c);
    Object.entries(clip.imgs || {}).forEach(([id, url]) => { if (!app.imgs[id]) app.imgs[id] = url; });

    const j = renewMaskIds(JSON.parse(JSON.stringify({ objects: clip.objects, groups: clip.groups })));
    const idMap = {};
    j.groups.forEach(g => { idMap[g.id] = uid(); });
    const parent = app.enter && G[app.enter] ? app.enter : null;
    j.groups.forEach(g => { g.id = idMap[g.id]; g.gid = g.gid ? idMap[g.gid] : parent; });
    j.objects.forEach(o => { o.gid = o.gid ? idMap[o.gid] : parent; });

    const linkMap = {};
    j.objects.forEach(o => {
        if (!o.linkId) return;
        linkMap[o.linkId] = uid();
        o.linkId = linkMap[o.linkId];
    });
    j.objects.forEach(o => { if (o.refId && linkMap[o.refId] && !findSource(c, o.refId)) o.refId = linkMap[o.refId]; });
    const fixSrc = m => {
        if (!m || !m.src) return;
        const id = linkMap[m.src] || idMap[m.src] || (findSource(c, m.src) ? m.src : null);
        if (id) {
            m.src = id;
        } else {
            m.src = null;
            m.srcRel = null;
        }
    };
    j.objects.forEach(o => (o.masks || []).forEach(fixSrc));
    j.groups.forEach(g => (g.masks || []).forEach(fixSrc));

    resolveSceneImages(j);
    await ensureFonts(fontsIn(j.objects));
    const objs = await new Promise(res => fabric.util.enlivenObjects(j.objects, res));

    const act = c.getActiveObjects();
    const after = act.length ? Math.max(...act.map(o => c._objects.indexOf(o))) + 1 : c._objects.length;
    c.discardActiveObject();

    j.groups.forEach(g => {
        const n = Object.assign(new GNode(g.id, g.name), g);
        n.masks = cleanEntries(n.masks);
        G[n.id] = n;
    });
    objs.forEach((o, i) => {
        o.masks = cleanEntries(o.masks);
        if (isText(o)) o.initDimensions();
        c.insertAt(o, after + i, false);
    });

    cleanScene();
    applyFlags();
    if (objs.length) selectLeaves(objs);
    else refreshItemList();
    c.requestRenderAll();
    queueCommit();
}
