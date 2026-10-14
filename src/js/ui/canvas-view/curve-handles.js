function curveHandles(o) {
    const out = [];
    if (!o._pts) return out;

    if (o.mode === 'points' && o.p1 && o.p2) {
        const c = Math.hypot(o.p2.x - o.p1.x, o.p2.y - o.p1.y) || 1;
        const nx = (o.p2.y - o.p1.y) / c, ny = -(o.p2.x - o.p1.x) / c;
        out.push({ id: 'p1', p: o.p1, drag: true, kind: 'end' }, { id: 'p2', p: o.p2, drag: true, kind: 'end' });
        out.push({
            id: 'mid',
            p: { x: (o.p1.x + o.p2.x) / 2 + nx * o.bend, y: (o.p1.y + o.p2.y) / 2 + ny * o.bend },
            drag: true,
            kind: 'bend'
        });
    }

    const ctr = o._curveCenter();
    if (ctr) out.push({
        id: 'ctr', p: ctr, drag: o.mode === 'points' || (o.mode === 'arc' && !o.follow), kind: 'center'
    });

    return out;
}

function activeCurved() {
    const o = app.cv && app.cv.getActiveObject();
    return o && o.type === 'curved-text' && !o.locked ? o : null;
}

function drawCurveHandles(x, v) {
    const o = activeCurved();
    if (!o) return;

    const k = v.ppm;
    const toOv = p => ({ x: v.ox * k + p.x / K * k, y: v.oy * k + p.y / K * k });
    x.save();
    x.lineWidth = 1;
    x.setLineDash([4, 4]);
    x.strokeStyle = css('--accent');
    x.beginPath();
    o._pts.forEach((p, i) => {
        const q = toOv(o._toScene(p));
        if (i) x.lineTo(q.x, q.y); else x.moveTo(q.x, q.y);
    });
    x.stroke();

    const hs = curveHandles(o);
    const mid = hs.find(h => h.id === 'mid'), ctr = hs.find(h => h.id === 'ctr');
    if (ctr && mid) {
        const a = toOv(ctr.p), b = toOv(mid.p);
        x.globalAlpha = 0.5;
        x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
        x.globalAlpha = 1;
    }

    x.setLineDash([]);
    hs.forEach(h => {
        const q = toOv(h.p);
        x.globalAlpha = h.drag ? 1 : 0.45;
        x.fillStyle = h.kind === 'bend' ? css('--accent') : '#ffffff';
        x.strokeStyle = css('--accent');
        x.lineWidth = 2;
        x.beginPath();
        if (h.kind === 'bend') {
            x.moveTo(q.x, q.y - 7); x.lineTo(q.x + 7, q.y); x.lineTo(q.x, q.y + 7); x.lineTo(q.x - 7, q.y); x.closePath();
        } else if (h.kind === 'center') {
            x.arc(q.x, q.y, 6, 0, Math.PI * 2);
            x.moveTo(q.x - 10, q.y); x.lineTo(q.x + 10, q.y);
            x.moveTo(q.x, q.y - 10); x.lineTo(q.x, q.y + 10);
        } else {
            x.arc(q.x, q.y, 6, 0, Math.PI * 2);
        }
        x.fill();
        x.stroke();
    });

    x.restore();
}

function applyCurveHandle(o, id, p) {
    if (id === 'p1' || id === 'p2') {
        o.set(id, { x: p.x, y: p.y });
    } else if (id === 'mid') {
        const c = Math.hypot(o.p2.x - o.p1.x, o.p2.y - o.p1.y) || 1;
        const nx = (o.p2.y - o.p1.y) / c, ny = -(o.p2.x - o.p1.x) / c;
        const s = (p.x - (o.p1.x + o.p2.x) / 2) * nx + (p.y - (o.p1.y + o.p2.y) / 2) * ny;
        o.set('bend', clamp(s, -4 * c, 4 * c));
    } else {
        o.setCurveCenter(new fabric.Point(p.x, p.y));
    }

    o.setCoords();
    app.cv.requestRenderAll();
    refreshProps();
}
