function snapMove(o) {
    const cv = app.cv, g = geo(app.cur);
    const guides = app.settings.snapItems, grid = app.settings.snapGrid;
    app.snap = { x: [], y: [] };
    if (!guides && !grid) return;

    const thr = 7 / cv.getZoom();
    const r = o.getBoundingRect(true, true);
    const xs = [r.left, r.left + r.width / 2, r.left + r.width];
    const ys = [r.top, r.top + r.height / 2, r.top + r.height];

    const tx = [], ty = [];
    if (guides) {
        const l = g.margin * K, t = g.margin * K, rt = (g.margin + g.w) * K, b = (g.margin + g.h) * K;
        tx.push(l, (l + rt) / 2, rt);
        ty.push(t, (t + b) / 2, b);
        const mine = new Set(o.type === 'activeSelection' ? o.getObjects() : [o]);
        cv.getObjects().forEach(p => {
            if (p.name === '__bg' || p.visible === false || mine.has(p)) return;
            const q = p.getBoundingRect(true, true);
            tx.push(q.left, q.left + q.width / 2, q.left + q.width);
            ty.push(q.top, q.top + q.height / 2, q.top + q.height);
        });
    }

    const nearest = (vals, targets, limit) => {
        let best = null;
        vals.forEach(v => targets.forEach(t => {
            const d = t - v;
            if (Math.abs(d) <= limit && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t };
        }));
        return best;
    };
    const step = app.settings.gridSize * K;
    const onGrid = (vals, origin) => {
        let best = null;
        vals.forEach(v => {
            const t = origin + Math.round((v - origin) / step) * step;
            const d = t - v;
            if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, t };
        });
        return best;
    };

    let bx = guides ? nearest(xs, tx, thr) : null;
    let by = guides ? nearest(ys, ty, thr) : null;
    let lineX = !!bx, lineY = !!by;
    if (!bx && grid) bx = onGrid(xs, g.cw / 2 * K);
    if (!by && grid) by = onGrid(ys, g.ch / 2 * K);

    if (bx) { o.left += bx.d; if (lineX) app.snap.x.push(bx.t); }
    if (by) { o.top += by.d; if (lineY) app.snap.y.push(by.t); }
    if (bx || by) o.setCoords();
}
