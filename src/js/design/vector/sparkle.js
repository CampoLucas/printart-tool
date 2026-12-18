/*
 * Sparkle geometry, in the item's path space centered on 0 with baseR = length of the long rays in px.
 * The first ray points up.
 */

const SPARKLE_KEYS = ['baseR', 'rays', 'rayThin', 'rayCurve', 'rayShort'];

/** Path commands of the sparkle and its facets for metallic shading (two per ray). */
function sparkleGeometry(o) {
    const n = clamp(Math.round(o.rays), 3, 16), R = o.baseR;
    const r = R * clamp(o.rayThin, 1, 90) / 100;
    const f = clamp(o.rayCurve, 0, 100) / 100 * 0.9;
    const pt = (a, d) => ({ x: Math.cos(a) * d, y: Math.sin(a) * d });
    const tips = [], vals = [];
    for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + i * 2 * Math.PI / n;
        tips.push(pt(a, i % 2 ? R * clamp(o.rayShort, 5, 100) / 100 : R));
        vals.push(pt(a + Math.PI / n, r));
    }

    const side = (p, q) => {
        const c1 = { x: p.x + (q.x - p.x) / 3, y: p.y + (q.y - p.y) / 3 };
        const c2 = { x: p.x + (q.x - p.x) * 2 / 3, y: p.y + (q.y - p.y) * 2 / 3 };
        return ['C', c1.x * (1 - f), c1.y * (1 - f), c2.x * (1 - f), c2.y * (1 - f), q.x, q.y];
    };

    const path = [['M', vals[n - 1].x, vals[n - 1].y]];
    const parts = [];
    tips.forEach((t, i) => {
        const before = vals[(i + n - 1) % n], after = vals[i];
        const len = Math.hypot(t.x, t.y) || 1, dx = t.x / len, dy = t.y / len;
        path.push(side(before, t), side(t, after));
        parts.push(
            { d: [['M', 0, 0], ['L', before.x, before.y], side(before, t), ['Z']], n: { x: dy, y: -dx } },
            { d: [['M', 0, 0], ['L', t.x, t.y], side(t, after), ['Z']], n: { x: -dy, y: dx } }
        );
    });
    path.push(['Z']);

    return { path, parts };
}
