function sceneJSON(c) {
    c.getObjects().forEach(ensurePaints);
    const j = c.toJSON(EXTRA_PROPS);
    j.objects.forEach(o => { if (o.imgId) o.src = 'img:' + o.imgId; });
    j.groups = Object.values(groupsOf(c)).map(n => ({ ...n }));
    return j;
}

/** A canvas (items and groups) as a design side string. */
function sceneString(c) {
    return JSON.stringify(sceneJSON(c));
}

/**
 * Main-canvas history entry: the side plus the design options and the other sides, so undo also
 * covers size, option and side changes. The design part never goes into the saved side.
 */
function snapshot() {
    const d = app.cur;
    const j = sceneJSON(app.cv);
    const others = Object.fromEntries(otherSides(d).map(id => [id, d.sides[id] || null]));
    j.design = { opts: d.opts, others };
    return JSON.stringify(j);
}

/** A history entry without its design part, as stored in the design side. */
function sideString(s) {
    if (!s || s.indexOf('"design"') < 0) return s;
    const j = JSON.parse(s);
    delete j.design;
    return JSON.stringify(j);
}

function resolveSnap(str) {
    const j = JSON.parse(str);
    j.objects.forEach(o => {
        if (o.imgId && String(o.src).startsWith('img:')) o.src = app.imgs[o.imgId] || '';
    });
    return migrateSnap(j);
}

function internSide(obj) {
    const seen = {};
    Object.keys(app.imgs).forEach(id => { seen[app.imgs[id]] = id; });

    (obj.objects || []).forEach(o => {
        if (o.type === 'image' && typeof o.src === 'string' && o.src.startsWith('data:')) {
            let id = o.imgId && app.imgs[o.imgId] === o.src ? o.imgId : seen[o.src];
            if (!id) { id = uid(); app.imgs[id] = o.src; seen[o.src] = id; }
            o.imgId = id;
            o.src = 'img:' + id;
        }
    });

    return obj;
}
