/*
 * Laurel wreath geometry. Everything is in the item's path space, centered on the wreath center, with
 * baseR = wreath radius in px. Angles go around the wreath: 0 is the top, clockwise.
 */

const LAUREL_KEYS = [
    'baseR', 'branches', 'arcStart', 'arcEnd', 'stemBend', 'leaves',
    'leafSize', 'leafWidth', 'leafGrowth', 'leafAngle', 'stemWidth'
];

const ringPoint = (R, deg) => {
    const a = deg * Math.PI / 180;
    return { x: Math.sin(a) * R, y: -Math.cos(a) * R };
};

const angDiff = a => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Points along the stem from start to end: a circular arc through both ends. Bend 0 is a straight
 * line, 100 follows the wreath circle, more bows out further.
 */
function stemSamples(o) {
    let end = o.arcEnd;
    if (Math.abs(end - o.arcStart) < 5) end = o.arcStart - 5;
    const A = ringPoint(o.baseR, o.arcStart), B = ringPoint(o.baseR, end);
    const M = ringPoint(o.baseR, (o.arcStart + end) / 2);
    const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const c = Math.hypot(B.x - A.x, B.y - A.y);
    const nrm = { x: -(B.y - A.y) / c, y: (B.x - A.x) / c };
    const side = (M.x - mid.x) * nrm.x + (M.y - mid.y) * nrm.y;
    if (side < 0) { nrm.x = -nrm.x; nrm.y = -nrm.y; }
    const h = Math.abs(side) * o.stemBend / 100;
    const N = 160, pts = [];

    if (Math.abs(h) < 1e-3) {
        for (let i = 0; i <= N; i++) pts.push({ x: A.x + (B.x - A.x) * i / N, y: A.y + (B.y - A.y) * i / N });
        return pts;
    }

    const rho = (c * c / 4 + h * h) / (2 * h);
    const O = { x: mid.x + nrm.x * (h - rho), y: mid.y + nrm.y * (h - rho) };
    const top = { x: mid.x + nrm.x * h, y: mid.y + nrm.y * h };
    const r = Math.abs(rho);
    const a0 = Math.atan2(A.y - O.y, A.x - O.x);
    const sweep = 2 * angDiff(Math.atan2(top.y - O.y, top.x - O.x) - a0);
    for (let i = 0; i <= N; i++) {
        const a = a0 + sweep * i / N;
        pts.push({ x: O.x + Math.cos(a) * r, y: O.y + Math.sin(a) * r });
    }
    return pts;
}

/** Point and unit tangent at t (0…1 of the length) on a polyline. */
function polyAt(pts, lens, t) {
    const total = lens[lens.length - 1], d = clamp(t, 0, 1) * total;
    let i = 1;
    while (i < lens.length - 1 && lens[i] < d) i++;
    const a = pts[i - 1], b = pts[i], seg = lens[i] - lens[i - 1] || 1;
    const k = (d - lens[i - 1]) / seg, len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, tx: (b.x - a.x) / len, ty: (b.y - a.y) / len };
}

/** Leaf from base B along unit u, length L, width W: the path and its two halves split on the midrib. */
function leafParts(B, u, L, W) {
    const v = { x: -u.y, y: u.x }, k = W * 0.667;
    const at = (a, b) => [B.x + u.x * a + v.x * b, B.y + u.y * a + v.y * b];
    const tip = at(L, 0);
    const p1 = [...at(L * 0.15, k), ...at(L * 0.65, k), ...tip];
    const p2 = [...at(L * 0.65, -k), ...at(L * 0.15, -k), B.x, B.y];

    return {
        outline: [['M', B.x, B.y], ['C', ...p1], ['C', ...p2], ['Z']],
        halves: [
            { d: [['M', B.x, B.y], ['C', ...p1], ['Z']], n: v },
            { d: [['M', ...tip], ['C', ...p2], ['Z']], n: { x: -v.x, y: -v.y } }
        ]
    };
}

/** Closed outline of the stem: the polyline widened to w, narrowing to half of it at the end. */
function stemOutline(pts, w) {
    const left = [], right = [];
    pts.forEach((p, i) => {
        const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        const hw = w / 2 * (1 - 0.5 * i / (pts.length - 1));
        left.push([p.x + nx * hw, p.y + ny * hw]);
        right.push([p.x - nx * hw, p.y - ny * hw]);
    });
    let ring = left.concat(right.reverse());
    const area = ring.reduce((s, p, i) => {
        const q = ring[(i + 1) % ring.length];
        return s + p[0] * q[1] - q[0] * p[1];
    }, 0);
    if (area > 0) ring = ring.reverse();
    return ring.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]).concat([['Z']]);
}

/** Path commands of the wreath and its parts for metallic shading ({ d, n }: n = outward normal, null for the stem). */
function laurelGeometry(o) {
    const R = o.baseR;
    const base = stemSamples(o);
    const branches = o.branches === 1 ? [base] : [base, base.map(p => ({ x: -p.x, y: p.y }))];
    const n = clamp(Math.round(o.leaves), 1, 40);
    const g = 1 + o.leafGrowth / 100;
    const sizes = Array.from({ length: n + 1 }, (_, i) => R * o.leafSize / 100 * Math.pow(g, i));
    const starts = [0];
    for (let i = 1; i <= n; i++) starts.push(starts[i - 1] + sizes[i - 1]);
    const ang = o.leafAngle * Math.PI / 180;
    const path = [], parts = [];

    branches.forEach(pts => {
        const lens = [0];
        for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));

        if (o.stemWidth > 0) {
            const d = stemOutline(pts, R * o.stemWidth / 100);
            path.push(...d);
            parts.push({ d, n: null });
        }

        const leaf = (p, ux, uy, L) => {
            const lp = leafParts(p, { x: ux, y: uy }, L, L * o.leafWidth / 100);
            path.push(...lp.outline);
            parts.push(...lp.halves);
        };
        for (let i = 0; i < n; i++) {
            const p = polyAt(pts, lens, starts[i] / starts[n]);
            const c = Math.cos(ang), s = Math.sin(ang);
            leaf(p, p.tx * c - p.ty * s, p.ty * c + p.tx * s, sizes[i]);
            leaf(p, p.tx * c + p.ty * s, p.ty * c - p.tx * s, sizes[i]);
        }
        const tip = polyAt(pts, lens, 1);
        leaf(tip, tip.tx, tip.ty, sizes[n]);
    });

    return { path: path.length ? path : [['M', 0, 0]], parts };
}
