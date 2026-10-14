/*
 * Drawn shapes are lists of sub-paths { nodes, closed }. A node is { x, y, ix, iy, ox, oy, s }: the
 * anchor, its in and out handles (equal to the anchor when it has none) and s = smooth (the handles
 * stay in line). Coordinates are in the item's path space: scene pixels at the time it was drawn.
 */

const vnode = (x, y) => ({ x, y, ix: x, iy: y, ox: x, oy: y, s: false });

function hasHandle(n, side) {
    return side === 'in' ? n.ix !== n.x || n.iy !== n.y : n.ox !== n.x || n.oy !== n.y;
}

/** Sub-paths with only finite numbers; empty sub-paths are dropped. */
function cleanSubpaths(list) {
    const f = v => (Number.isFinite(+v) ? +v : 0);
    return (Array.isArray(list) ? list : []).map(sp => ({
        closed: !!(sp && sp.closed),
        nodes: (sp && Array.isArray(sp.nodes) ? sp.nodes : []).map(n => {
            const x = f(n.x), y = f(n.y);
            return {
                x, y,
                ix: n.ix == null ? x : f(n.ix), iy: n.iy == null ? y : f(n.iy),
                ox: n.ox == null ? x : f(n.ox), oy: n.oy == null ? y : f(n.oy),
                s: !!n.s
            };
        })
    })).filter(sp => sp.nodes.length);
}

/** Calls fn(a, b) for every segment of a sub-path, including the closing one. */
function forEachSegment(sp, fn) {
    const ns = sp.nodes;
    for (let i = 1; i < ns.length; i++) fn(ns[i - 1], ns[i], i - 1);
    if (sp.closed && ns.length > 1) fn(ns[ns.length - 1], ns[0], ns.length - 1);
}

/** Fabric path commands (absolute M / L / C / Z) of sub-paths. */
function subpathsToPath(subs) {
    const out = [];
    subs.forEach(sp => {
        if (!sp.nodes.length) return;
        out.push(['M', sp.nodes[0].x, sp.nodes[0].y]);
        forEachSegment(sp, (a, b) => out.push(hasHandle(a, 'out') || hasHandle(b, 'in')
            ? ['C', a.ox, a.oy, b.ix, b.iy, b.x, b.y]
            : ['L', b.x, b.y]));
        if (sp.closed && sp.nodes.length > 1) out.push(['Z']);
    });
    return out.length ? out : [['M', 0, 0]];
}

/** Traces sub-paths on a 2D context; map(x, y) turns a path-space point into context coordinates. */
function traceSubpaths(ctx, subs, map) {
    subs.forEach(sp => {
        if (!sp.nodes.length) return;
        const p0 = map(sp.nodes[0].x, sp.nodes[0].y);
        ctx.moveTo(p0.x, p0.y);
        forEachSegment(sp, (a, b) => {
            const c1 = map(a.ox, a.oy), c2 = map(b.ix, b.iy), e = map(b.x, b.y);
            ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, e.x, e.y);
        });
        if (sp.closed) ctx.closePath();
    });
}

/** Point at t (0…1) on the segment a → b. */
function segmentPoint(a, b, t) {
    const u = 1 - t;
    const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
    return {
        x: k0 * a.x + k1 * a.ox + k2 * b.ix + k3 * b.x,
        y: k0 * a.y + k1 * a.oy + k2 * b.iy + k3 * b.y
    };
}

/** The t (0…1) of the point of segment a → b closest to p, and its distance. */
function nearestOnSegment(a, b, p) {
    let best = { t: 0, d: Infinity };
    const test = t => {
        const q = segmentPoint(a, b, t), d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best.d) best = { t, d };
    };
    for (let i = 0; i <= 64; i++) test(i / 64);
    for (let step = 1 / 128; step > 1e-5; step /= 2) {
        const t0 = best.t;
        test(clamp(t0 - step, 0, 1));
        test(clamp(t0 + step, 0, 1));
    }
    return best;
}

/**
 * Splits segment a → b at t (de Casteljau): shortens the handles of a and b and returns the new
 * smooth node between them. The shape doesn't change.
 */
function splitSegment(a, b, t) {
    const lerp = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    const p0 = { x: a.x, y: a.y }, p1 = { x: a.ox, y: a.oy }, p2 = { x: b.ix, y: b.iy }, p3 = { x: b.x, y: b.y };
    const p01 = lerp(p0, p1), p12 = lerp(p1, p2), p23 = lerp(p2, p3);
    const p012 = lerp(p01, p12), p123 = lerp(p12, p23), m = lerp(p012, p123);
    const straight = !hasHandle(a, 'out') && !hasHandle(b, 'in');

    a.ox = p01.x; a.oy = p01.y;
    b.ix = p23.x; b.iy = p23.y;
    const n = vnode(m.x, m.y);
    if (!straight) Object.assign(n, { ix: p012.x, iy: p012.y, ox: p123.x, oy: p123.y, s: true });
    return n;
}

/** Turns a node smooth: handles along the line between its neighbors, a third of the way to each. */
function smoothNode(n, prev, next) {
    const dx = (next ? next.x : n.x) - (prev ? prev.x : n.x), dy = (next ? next.y : n.y) - (prev ? prev.y : n.y);
    const len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const li = prev ? Math.hypot(n.x - prev.x, n.y - prev.y) / 3 : 0;
    const lo = next ? Math.hypot(next.x - n.x, next.y - n.y) / 3 : 0;
    Object.assign(n, { ix: n.x - ux * li, iy: n.y - uy * li, ox: n.x + ux * lo, oy: n.y + uy * lo, s: true });
}

/** Turns a node into a corner without handles. */
function cornerNode(n) {
    Object.assign(n, { ix: n.x, iy: n.y, ox: n.x, oy: n.y, s: false });
}

/** Neighbors of node i in a sub-path (wrapping when it is closed). */
function neighbors(sp, i) {
    const ns = sp.nodes, last = ns.length - 1;
    return {
        prev: i > 0 ? ns[i - 1] : sp.closed ? ns[last] : null,
        next: i < last ? ns[i + 1] : sp.closed ? ns[0] : null
    };
}

function distToLine(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Keeps the points that matter (Ramer–Douglas–Peucker): none dropped is further than tol from the result. */
function simplifyPoints(pts, tol) {
    if (pts.length < 3) return pts.slice();

    const keep = pts.map((p, i) => i === 0 || i === pts.length - 1);
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
        const [a, b] = stack.pop();
        let md = 0, mi = -1;
        for (let i = a + 1; i < b; i++) {
            const d = distToLine(pts[i], pts[a], pts[b]);
            if (d > md) { md = d; mi = i; }
        }
        if (md > tol) {
            keep[mi] = true;
            stack.push([a, mi], [mi, b]);
        }
    }
    return pts.filter((p, i) => keep[i]);
}

/** Smooth nodes through points: each point's handles follow the line between its neighbors (Catmull-Rom). */
function fitSmooth(pts, closed) {
    const n = pts.length;
    return pts.map((p, i) => {
        const prev = pts[i > 0 ? i - 1 : closed ? n - 1 : i];
        const next = pts[i < n - 1 ? i + 1 : closed ? 0 : i];
        const tx = (next.x - prev.x) / 6, ty = (next.y - prev.y) / 6;
        return { x: p.x, y: p.y, ix: p.x - tx, iy: p.y - ty, ox: p.x + tx, oy: p.y + ty, s: true };
    });
}

/** p moved onto the nearest 45° direction from o (Shift while drawing). */
function snap45(o, p) {
    const dx = p.x - o.x, dy = p.y - o.y, r = Math.hypot(dx, dy);
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return { x: o.x + Math.cos(a) * r, y: o.y + Math.sin(a) * r };
}
