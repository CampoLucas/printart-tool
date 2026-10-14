/** Print-area limits (mm), the same for every canvas. */
function trimLimits() {
    return { w: TRIM_LIMITS, h: TRIM_LIMITS };
}

/** Writes a print-area size (mm) into the design's options, within the limits. */
function setTrimSize(d, w, h) {
    d.opts.w = Math.round(w * 100) / 100;
    d.opts.h = Math.round(h * 100) / 100;
    sanitizeOpts(d);
}

const mapPoint = (M, p) => {
    const q = fabric.util.transformPoint(new fabric.Point(p.x, p.y), M);
    return { x: q.x, y: q.y };
};

/**
 * Moves and scales one item by the canvas-space matrix M (scale and translation only). Unrotated,
 * right-angled or uniformly scaled items keep their flips; others are re-decomposed.
 */
function transformItem(o, M) {
    const sx = M[0], sy = M[3];
    const a = ((o.angle % 180) + 180) % 180;
    const p = fabric.util.transformPoint(o.getCenterPoint(), M);

    if (!o.skewX && !o.skewY && (Math.abs(sx - sy) < 1e-9 || a === 0 || a === 90)) {
        const swap = a === 90;
        o.set({ scaleX: o.scaleX * (swap ? sy : sx), scaleY: o.scaleY * (swap ? sx : sy) });
        o.setPositionByOrigin(p, 'center', 'center');
    } else {
        fabric.util.addTransformToObject(o, M);
    }

    o.setCoords();
}

/** Curved text keeps its own layout: its curve center, end points and sizes are mapped instead. */
function transformCurved(o, M, k, scale) {
    const C = o.mode === 'arc' && !o.follow ? o._curveCenter() : null;

    if (scale) {
        o.fontSize *= k;
        o.strokeWidth = (o.strokeWidth || 0) * k;
        o.pad = Math.round((o.pad || 0) * k * 1000) / 1000;
        o.bend = (o.bend || 0) * k;
    }
    if (o.mode === 'points' && o.p1 && o.p2) {
        o.p1 = mapPoint(M, o.p1);
        o.p2 = mapPoint(M, o.p2);
    } else if (C) {
        o._target = mapPoint(M, C);
    }

    o.initDimensions();
    o.setCoords();
    o.dirty = true;
}

/**
 * Applies a change of the print area (matrix M, in canvas pixels) to everything placed in canvas
 * space on c: items, group frames and locked masks. k scales strokes, fonts and outlines.
 */
function transformScene(c, M, k) {
    const scale = Math.abs(M[0] - 1) > 1e-9 || Math.abs(M[3] - 1) > 1e-9;
    const curved = [];

    c.getObjects().forEach(o => {
        if (o.name === '__bg' || isProxy(o)) return;
        if (o.type === 'curved-text') {
            curved.push(o);
            return;
        }

        transformItem(o, M);
        if (!scale) return;

        if (o.strokeUniform && o.strokeWidth) o.strokeWidth *= k;
        if (o.outline && o.outline.w) o.outline = { ...o.outline, w: Math.round(o.outline.w * k * 1000) / 1000 };
        if (isText(o) && o.scaleY > 0 && Math.abs(o.scaleY - 1) > 1e-9) {
            const s = o.scaleY;
            o.set({ fontSize: o.fontSize * s, strokeWidth: (o.strokeWidth || 0) * s, scaleX: o.scaleX / s, scaleY: 1 });
            o.initDimensions();
            o.setCoords();
        }
        o.dirty = true;
    });

    curved.forEach(o => transformCurved(o, M, k, scale));
    Object.values(groupsOf(c)).forEach(n => { if (n.frame) n.frame = mmul(M, n.frame); });
    entityMasks(c).forEach(({ en }) => { if (en.world) en.world = mmul(M, en.world); });
}

/** Applies fn to every side that is not open: each is loaded into a hidden canvas and saved back. */
async function editOtherSides(fn) {
    const d = app.cur;

    for (const key of otherSides(d)) {
        if (!d.sides[key]) continue;

        const sc = new fabric.StaticCanvas(null, {
            width: 1, height: 1, renderOnAddRemove: false, enableRetinaScaling: false
        });
        try {
            const data = resolveSnap(d.sides[key]);
            await ensureFonts(fontsIn(data.objects));
            const { groups, ...scene } = data;
            await new Promise(res => sc.loadFromJSON(scene, res));
            loadGroups(sc, data);
            sc.getObjects().forEach(o => { if (isText(o)) o.initDimensions(); });

            fn(sc);
            d.sides[key] = sceneString(sc);
        } finally {
            sc.dispose();
        }
    }
}

/**
 * Canvas size: changes the print area to w × h mm. Items keep their size; the anchor (ax, ay from 0 to
 * 1, 0.5 = center) is the point of the print area that stays in place.
 */
async function resizeCanvas(w, h, ax, ay) {
    const d = app.cur, g0 = geo(d);
    setTrimSize(d, w, h);
    const g1 = geo(d);

    const M = [
        1, 0, 0, 1,
        (g1.margin + ax * g1.w - g0.margin - ax * g0.w) * K,
        (g1.margin + ay * g1.h - g0.margin - ay * g0.h) * K
    ];
    transformScene(app.cv, M, 1);
    await editOtherSides(c => transformScene(c, M, 1));

    return g1;
}

/** Design size: scales the print area to w × h mm and every item with it, from its top-left corner. */
async function scaleDesign(w, h) {
    const d = app.cur, g0 = geo(d);
    const rad0 = d.opts.radius;
    setTrimSize(d, w, h);
    const g1 = geo(d);

    const sx = g1.w / g0.w, sy = g1.h / g0.h;
    if (d.opts.shape === 'rrect') {
        d.opts.radius = Math.round(rad0 * Math.min(sx, sy) * 100) / 100;
        sanitizeOpts(d);
    }
    const M = [sx, 0, 0, sy, (g1.margin - g0.margin * sx) * K, (g1.margin - g0.margin * sy) * K];
    const k = Math.sqrt(sx * sy);
    transformScene(app.cv, M, k);
    await editOtherSides(c => transformScene(c, M, k));

    return g1;
}
