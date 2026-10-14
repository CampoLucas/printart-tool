function convertText(o, curved) {
    const cv = app.cv;

    const props = {};
    TEXT_COPY.forEach(k => { props[k] = o[k]; });
    const s = o.scaleY || 1;
    props.fontSize = o.fontSize * s;
    props.strokeWidth = (o.strokeWidth || 0) * s;

    const c = curved ? new fabric.CurvedText(o.text, props) : new fabric.IText(o.text, { ...props, textAlign: 'center' });
    const p = o.getCenterPoint();
    c.set({ originX: 'center', originY: 'center', left: p.x, top: p.y });
    c.masks = rebaseMasks(cv, o.masks, leafFrame(o), leafFrame(c), true);

    const idx = cv.getObjects().indexOf(o);
    cv.discardActiveObject();
    cv.remove(o);
    cv.insertAt(c, idx, false);
    c.setCoords();

    cv.setActiveObject(c);
    cv.requestRenderAll();
    queueCommit();
}

function normalizeCurved(t) {
    const sx = t.scaleX, sy = t.scaleY;
    if (sx === 1 && sy === 1) return;

    const s = Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy;
    const c = t.getCenterPoint();
    t.set({ fontSize: t.fontSize * s, strokeWidth: (t.strokeWidth || 0) * s, scaleX: 1, scaleY: 1 });
    t.setPositionByOrigin(c, 'center', 'center');
    t.setCoords();
}

function refreshCurves() {
    if (!app.cv) return;
    app.cv.getObjects().forEach(o => {
        if (o.type === 'curved-text') {
            o.initDimensions();
            o.setCoords();
        }
    });
    app.cv.requestRenderAll();
}

function arcParams(pm, C, total, dir) {
    const R = Math.max(Math.hypot(pm.x - C.x, pm.y - C.y), 1);
    const arc = clamp(total / R * 180 / Math.PI, 5, 360);
    const theta = Math.atan2(pm.x - C.x, -(pm.y - C.y)) * 180 / Math.PI;
    return { arc, start: (((theta - dir * arc / 2) % 360) + 360) % 360 };
}

function circumcenter(a, b, c) {
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 1e-6) return null;

    const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
    return {
        x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
        y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d
    };
}

function setCurveLocks(o) {
    const free = o.mode === 'arc' && !o.follow;
    const pts = o.mode === 'points';
    o.set({
        lockMovementX: !free && !pts, lockMovementY: !free && !pts,
        lockRotation: !free, lockScalingX: !free, lockScalingY: !free,
        hasControls: free
    });
}

const ellipseItems = () => userObjects().filter(o => o.type === 'ellipse' && !o.isMask);

function ensureLink(e) {
    if (!e.linkId) e.linkId = uid();
    return e.linkId;
}

/** Changes how a curved text is defined while keeping the glyphs where they currently are. */
function switchCurveMode(o, mode) {
    if (o.mode === mode) return true;

    normalizeCurved(o);
    const gm = o.sceneGeo();
    if (!gm) return false;

    const total = o._total;
    const mid = { x: (gm.p1.x + gm.p2.x) / 2, y: (gm.p1.y + gm.p2.y) / 2 };
    const chord = Math.hypot(gm.p2.x - gm.p1.x, gm.p2.y - gm.p1.y) || 1;
    const nrm = { x: (gm.p2.y - gm.p1.y) / chord, y: -(gm.p2.x - gm.p1.x) / chord };
    const readsClockwise = C => (gm.pm.x - C.x) * gm.tm.y - (gm.pm.y - C.y) * gm.tm.x >= 0;

    if (mode === 'points') {
        o.p1 = gm.p1;
        o.p2 = gm.p2;
        o.bend = (gm.pm.x - mid.x) * nrm.x + (gm.pm.y - mid.y) * nrm.y;
        o.follow = false;
        o.mode = 'points';
    } else if (mode === 'arc') {
        const C = circumcenter(gm.p1, gm.pm, gm.p2) || { x: gm.pm.x - nrm.x * total * 12, y: gm.pm.y - nrm.y * total * 12 };
        const dir = readsClockwise(C) ? 1 : -1;
        const p = arcParams(gm.pm, C, total, dir);
        o.mode = 'arc';
        o.follow = false;
        o.dir = dir === 1 ? 'out' : 'in';
        o.arc = p.arc;
        o.startAngle = p.start;
        o._target = new fabric.Point(C.x, C.y);
    } else {
        const list = ellipseItems();
        if (!list.length) {
            toast('Add an ellipse item first.', true);
            return false;
        }

        const cur = list.find(e => e.linkId && e.linkId === o.refId);
        const E = cur || list.reduce((best, e) => {
            const d = Math.hypot(e.getCenterPoint().x - gm.pm.x, e.getCenterPoint().y - gm.pm.y);
            return !best || d < best.d ? { e, d } : best;
        }, null).e;

        const m = E.calcTransformMatrix();
        const rx = Math.max(E.rx * Math.hypot(m[0], m[1]), 1), ry = Math.max(E.ry * Math.hypot(m[2], m[3]), 1);
        const ang = Math.atan2(m[1], m[0]);
        const dx = gm.pm.x - m[4], dy = gm.pm.y - m[5];
        const lx = dx * Math.cos(ang) + dy * Math.sin(ang), ly = -dx * Math.sin(ang) + dy * Math.cos(ang);
        const dir = readsClockwise({ x: m[4], y: m[5] }) ? 1 : -1;
        const perim = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
        const arc = clamp(total / perim * 360, 5, 360);
        const phi = Math.atan2(lx, -ly) * 180 / Math.PI;
        const gap = Math.abs((Math.hypot(lx / rx, ly / ry) - 1) * (rx + ry) / 2) / K;

        o.mode = 'ellipse';
        o.follow = false;
        o.refId = ensureLink(E);
        o.dir = dir === 1 ? 'out' : 'in';
        o.pad = Math.round(clamp(gap, 0, 30) * 1000) / 1000;
        o.arc = arc;
        o.startAngle = (((phi - dir * arc / 2) % 360) + 360) % 360;
    }

    o.initDimensions();
    setCurveLocks(o);
    o.setCoords();
    return true;
}
