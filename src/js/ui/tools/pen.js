/**
 * Pen tool state: the points placed so far, the point being dragged out (its handles), the cursor for
 * the rubber band, and the design and mask level the path was started in.
 */
const pen = { nodes: [], drag: null, cursor: null, owner: null };

const penOwner = () => app.cur && app.cur.id + ':' + app.cur.opts.side + ':' + app.levels.length;

/** Ends the path being drawn: closed or open; fewer than two points (or another canvas) adds nothing. */
function finishPen(closed) {
    const ns = pen.nodes, same = pen.owner === penOwner();
    pen.nodes = [];
    pen.drag = null;
    pen.cursor = null;
    pen.owner = null;

    if (ns.length >= 2 && same) addPath([{ nodes: ns, closed }]);
    drawGuides();
}

function drawPenPreview(x, v) {
    if (app.tool !== 'pen' || !pen.nodes.length) return;
    if (pen.owner !== penOwner()) {
        pen.nodes = [];
        return;
    }

    const k = v.ppm, ns = pen.nodes, last = ns[ns.length - 1];
    const map = (px, py) => ({ x: (v.ox + px / K) * k, y: (v.oy + py / K) * k });
    const accent = css('--accent');

    x.save();
    x.strokeStyle = accent;
    x.lineWidth = 1.5;
    x.beginPath();
    traceSubpaths(x, [{ nodes: ns, closed: false }], map);
    x.stroke();

    if (pen.cursor && !pen.drag) {
        const a = map(last.x, last.y), c1 = map(last.ox, last.oy), e = map(pen.cursor.x, pen.cursor.y);
        x.setLineDash([4, 4]);
        x.beginPath();
        x.moveTo(a.x, a.y);
        x.bezierCurveTo(c1.x, c1.y, e.x, e.y, e.x, e.y);
        x.stroke();
        x.setLineDash([]);
    }

    x.lineWidth = 1;
    [last].forEach(n => ['i', 'o'].forEach(s => {
        if (!hasHandle(n, s === 'i' ? 'in' : 'out')) return;
        const a = map(n.x, n.y), h = map(n[s + 'x'], n[s + 'y']);
        x.beginPath();
        x.moveTo(a.x, a.y);
        x.lineTo(h.x, h.y);
        x.stroke();
        x.beginPath();
        x.arc(h.x, h.y, 3.5, 0, Math.PI * 2);
        x.fillStyle = accent;
        x.fill();
    }));

    ns.forEach((n, i) => {
        const a = map(n.x, n.y), r = i === 0 ? 5 : 4;
        x.fillStyle = i === ns.length - 1 ? accent : '#ffffff';
        x.strokeStyle = accent;
        x.lineWidth = 1.5;
        x.beginPath();
        x.rect(a.x - r, a.y - r, r * 2, r * 2);
        x.fill();
        x.stroke();
    });
    x.restore();
}

function bindPen() {
    const wrap = $('wrap');

    wrap.addEventListener('mousedown', e => {
        if (app.tool !== 'pen' || e.button !== 0 || app.spaceHeld) return;
        e.preventDefault();
        e.stopPropagation();

        if (pen.owner !== penOwner()) {
            pen.nodes = [];
            pen.owner = penOwner();
        }
        const ns = pen.nodes;
        let p = scenePoint(e);
        if (ns.length >= 2 && Math.hypot(p.x - ns[0].x, p.y - ns[0].y) <= 8 * screenPx()) {
            finishPen(true);
            return;
        }
        if (e.shiftKey && ns.length) p = snap45(ns[ns.length - 1], p);

        const n = vnode(p.x, p.y);
        ns.push(n);
        pen.drag = { n, x0: e.clientX, y0: e.clientY, moved: false };
        drawGuides();
    }, true);

    window.addEventListener('mousemove', e => {
        if (app.tool !== 'pen' || !pen.nodes.length) return;

        const d = pen.drag;
        if (d) {
            if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
            d.moved = true;
            let q = scenePoint(e);
            if (e.shiftKey) q = snap45(d.n, q);
            d.n.ox = q.x;
            d.n.oy = q.y;
            if (!e.altKey) {
                d.n.ix = 2 * d.n.x - q.x;
                d.n.iy = 2 * d.n.y - q.y;
            }
            d.n.s = !e.altKey;
        } else {
            const last = pen.nodes[pen.nodes.length - 1];
            pen.cursor = e.shiftKey ? snap45(last, scenePoint(e)) : scenePoint(e);
        }
        drawGuides();
    });

    window.addEventListener('mouseup', () => { pen.drag = null; });

    window.addEventListener('keydown', e => {
        if (app.tool !== 'pen' || !pen.nodes.length || typing(e)) return;

        if (e.key === 'Enter' || e.key === 'Escape') finishPen(false);
        else if (e.key === 'Backspace' || e.key === 'Delete') pen.nodes.pop();
        else return;

        e.preventDefault();
        e.stopImmediatePropagation();
        drawGuides();
    }, true);
}
