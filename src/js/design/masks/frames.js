const mmul = (a, b) => fabric.util.multiplyTransformMatrices(a, b);
const minv = m => fabric.util.invertTransform(m);

/**
 * Frame of a single item: maps its own box (-0.5…0.5 on both axes) into the scene. Masks store
 * their placement relative to this frame, so they move, scale and rotate with the item. Text that
 * turns a scale into a larger font keeps the same frame because the box size is part of it.
 */
function leafFrame(o) {
    return mmul(o.calcTransformMatrix(), [Math.max(o.width || 0, 1e-6), 0, 0, Math.max(o.height || 0, 1e-6), 0, 0]);
}

/**
 * Box around items in canvas space. Corners come from each item's full transform, so items inside an
 * active selection (whose own coordinates are relative to the selection) are measured correctly.
 */
function boxFrame(objs) {
    const xs = [], ys = [];
    objs.forEach(o => {
        const m = o.calcTransformMatrix();
        const d = o._getNonTransformedDimensions();
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
            const p = fabric.util.transformPoint(new fabric.Point(sx * d.x / 2, sy * d.y / 2), m);
            xs.push(p.x);
            ys.push(p.y);
        });
    });

    const l = Math.min(...xs), t = Math.min(...ys), r = Math.max(...xs), b = Math.max(...ys);
    return [Math.max(r - l, 1e-6), 0, 0, Math.max(b - t, 1e-6), (l + r) / 2, (t + b) / 2];
}

/** A group has no transform of its own, so it keeps a frame that follows it when it is moved as a whole. */
function frameOf(c, e) {
    if (!isNode(e)) return leafFrame(e);

    if (!e.frame) {
        const ls = leavesOf(c, e);
        e.frame = ls.length ? boxFrame(ls) : [1, 0, 0, 1, 0, 0];
    }

    return e.frame;
}

function coveredNodes(c, objs) {
    const set = new Set(objs);
    return Object.values(groupsOf(c)).filter(n => {
        if (!n.frame) return false;
        const ls = leavesOf(c, n);
        return ls.length > 0 && ls.every(o => set.has(o));
    });
}

/**
 * Remembers the frames of the groups fully inside target (an item or an active selection) and
 * returns a function that moves them by however much target has been transformed since.
 */
function trackFrames(c, target) {
    if (!target) return () => {};

    const objs = target.type === 'activeSelection' ? target.getObjects() : [target];
    const nodes = coveredNodes(c, objs);
    if (!nodes.length) return () => {};

    const m0 = target.calcTransformMatrix();
    const f0 = nodes.map(n => n.frame.slice());

    return () => {
        const d = mmul(target.calcTransformMatrix(), minv(m0));
        nodes.forEach((n, i) => { n.frame = mmul(d, f0[i]); });
    };
}

function shiftFrames(c, objs, dx, dy) {
    coveredNodes(c, objs).forEach(n => { n.frame = mmul([1, 0, 0, 1, dx, dy], n.frame); });
}

/**
 * Copies mask entries from one frame to another so they keep the same place in the scene. With
 * live set, linked masks keep their placement, because it belongs to the library.
 */
function rebaseMasks(c, list, fromFrame, toFrame, live) {
    const k = mmul(minv(toFrame), fromFrame);
    return (list || []).filter(m => m.rel).map(m => ({
        ...m, id: uid(), rel: live && m.link ? m.rel.slice() : mmul(k, m.rel)
    }));
}
