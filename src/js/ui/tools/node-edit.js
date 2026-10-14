/**
 * Edit points tool: works on the selected drawn shape. Points are keyed "sub-path:node"; handles are
 * shown for the selected points. drag holds the sub-paths as they were when the drag started.
 */
const ne = { sel: new Set(), drag: null, for: null };

const nodeKey = (si, ni) => si + ':' + ni;
const cloneSubs = subs => JSON.parse(JSON.stringify(subs));

/** The drawn shape being edited: the selected vector-path, unless it is locked. */
function nodeTarget() {
    const o = app.cv && app.cv.getActiveObject();
    const ok = o && o.type === 'vector-path' && !entLocked(o) && !xformLocked(o) && app.cv.getObjects().includes(o);
    const t = ok ? o : null;
    if (t !== ne.for) {
        ne.for = t;
        ne.sel = new Set();
    }
    return t;
}

/** Path-space point → scene, and scene → path space, for item o. */
function pathToScene(o) {
    const M = o.calcTransformMatrix(), po = o.pathOffset;
    return (x, y) => fabric.util.transformPoint(new fabric.Point(x - po.x, y - po.y), M);
}

function sceneToPath(o) {
    const I = minv(o.calcTransformMatrix()), po = o.pathOffset;
    return p => {
        const q = fabric.util.transformPoint(new fabric.Point(p.x, p.y), I);
        return { x: q.x + po.x, y: q.y + po.y };
    };
}

/** Path-space point → client (screen) pixels. */
function pathToClient(o) {
    const toScene = pathToScene(o), r = $('wrap').getBoundingClientRect(), v = app.v;
    return (x, y) => {
        const s = toScene(x, y);
        return { x: r.left + app.pan.x + (v.ox + s.x / K) * v.ppm, y: r.top + app.pan.y + (v.oy + s.y / K) * v.ppm };
    };
}

/** What is under the mouse: a handle of a selected point, a point, or nothing. */
function nodeHit(o, e) {
    const cl = pathToClient(o), near = (x, y) => {
        const q = cl(x, y);
        return Math.hypot(q.x - e.clientX, q.y - e.clientY) <= 7;
    };

    for (const key of ne.sel) {
        const [si, ni] = key.split(':').map(Number);
        const n = o.subpaths[si] && o.subpaths[si].nodes[ni];
        if (!n) continue;
        if (hasHandle(n, 'out') && near(n.ox, n.oy)) return { kind: 'handle', si, ni, side: 'o' };
        if (hasHandle(n, 'in') && near(n.ix, n.iy)) return { kind: 'handle', si, ni, side: 'i' };
    }
    for (let si = 0; si < o.subpaths.length; si++) {
        const ns = o.subpaths[si].nodes;
        for (let ni = ns.length - 1; ni >= 0; ni--) if (near(ns[ni].x, ns[ni].y)) return { kind: 'anchor', si, ni };
    }
    return null;
}

/** Segment under the mouse (within 7 screen px): { si, a, b, t } with node indexes a → b. */
function segmentHit(o, e) {
    const toPath = sceneToPath(o), p = toPath(scenePoint(e)), cl = pathToClient(o);
    let best = null;

    o.subpaths.forEach((sp, si) => forEachSegment(sp, (a, b, i) => {
        const { t } = nearestOnSegment(a, b, p), q = segmentPoint(a, b, t), c = cl(q.x, q.y);
        const d = Math.hypot(c.x - e.clientX, c.y - e.clientY);
        if (d <= 7 && (!best || d < best.d)) best = { si, a: i, b: (i + 1) % sp.nodes.length, t, d };
    }));
    return best;
}

function applySubs(o, subs) {
    o.setSubpaths(subs);
    app.cv.requestRenderAll();
    drawGuides();
}

function finishNodeChange() {
    queueCommit();
    refreshProps();
}

/** Alt-click on a point: corner ↔ smooth. */
function toggleNodeKind(o, si, ni) {
    const subs = cloneSubs(o.subpaths), sp = subs[si], n = sp.nodes[ni];
    if (hasHandle(n, 'in') || hasHandle(n, 'out')) cornerNode(n);
    else {
        const { prev, next } = neighbors(sp, ni);
        smoothNode(n, prev, next);
    }
    applySubs(o, subs);
    finishNodeChange();
}

/** Deletes the selected points; sub-paths left with one point go, and so does an empty shape. */
function deleteSelectedNodes(o) {
    const subs = cloneSubs(o.subpaths)
        .map((sp, si) => ({ ...sp, nodes: sp.nodes.filter((n, ni) => !ne.sel.has(nodeKey(si, ni))) }))
        .filter(sp => sp.nodes.length >= 2);
    ne.sel = new Set();

    if (!subs.length) {
        setTool('select');
        deleteSelected();
        return;
    }
    applySubs(o, subs);
    finishNodeChange();
}

/** Moves the selected points by a scene-space offset (arrow keys). */
function nudgeNodes(o, dx, dy) {
    const toPath = sceneToPath(o), a = toPath({ x: 0, y: 0 }), b = toPath({ x: dx, y: dy });
    const subs = cloneSubs(o.subpaths);
    moveNodes(subs, b.x - a.x, b.y - a.y);
    applySubs(o, subs);
    finishNodeChange();
}

function moveNodes(subs, dx, dy) {
    ne.sel.forEach(key => {
        const [si, ni] = key.split(':').map(Number);
        const n = subs[si] && subs[si].nodes[ni];
        if (!n) return;
        n.x += dx; n.y += dy;
        n.ix += dx; n.iy += dy;
        n.ox += dx; n.oy += dy;
    });
}

/** The topmost drawn shape under the mouse that can be edited. */
function pathUnder(e) {
    const s = scenePoint(e), p = new fabric.Point(s.x, s.y);
    return app.cv.getObjects().slice().reverse().find(o =>
        o.type === 'vector-path' && o.visible !== false && o.evented !== false && o.containsPoint(p, null, true)
    ) || null;
}

function drawNodeEdit(x, v) {
    if (app.tool !== 'node') return;
    const o = nodeTarget();
    if (!o) return;

    const k = v.ppm, toScene = pathToScene(o), accent = css('--accent');
    const map = (px, py) => {
        const s = toScene(px, py);
        return { x: (v.ox + s.x / K) * k, y: (v.oy + s.y / K) * k };
    };

    x.save();
    x.strokeStyle = accent;
    x.lineWidth = 1;
    x.beginPath();
    traceSubpaths(x, o.subpaths, map);
    x.stroke();

    ne.sel.forEach(key => {
        const [si, ni] = key.split(':').map(Number);
        const n = o.subpaths[si] && o.subpaths[si].nodes[ni];
        if (!n) return;
        const a = map(n.x, n.y);
        [['in', n.ix, n.iy], ['out', n.ox, n.oy]].forEach(([side, hx, hy]) => {
            if (!hasHandle(n, side)) return;
            const h = map(hx, hy);
            x.beginPath();
            x.moveTo(a.x, a.y);
            x.lineTo(h.x, h.y);
            x.stroke();
            x.beginPath();
            x.arc(h.x, h.y, 3.5, 0, Math.PI * 2);
            x.fillStyle = accent;
            x.fill();
        });
    });

    o.subpaths.forEach((sp, si) => sp.nodes.forEach((n, ni) => {
        const a = map(n.x, n.y), on = ne.sel.has(nodeKey(si, ni));
        x.fillStyle = on ? accent : '#ffffff';
        x.lineWidth = 1.5;
        x.beginPath();
        x.rect(a.x - 4, a.y - 4, 8, 8);
        x.fill();
        x.stroke();
    }));
    x.restore();
}

function bindNodeEdit() {
    const wrap = $('wrap');

    wrap.addEventListener('mousedown', e => {
        if (app.tool !== 'node' || e.button !== 0 || app.spaceHeld) return;
        e.preventDefault();
        e.stopPropagation();

        let o = nodeTarget();
        const h = o && nodeHit(o, e);
        if (!h) {
            const under = pathUnder(e);
            if (under && under !== o) {
                app.cv.setActiveObject(under);
                app.cv.requestRenderAll();
            } else if (!under) {
                ne.sel = new Set();
            }
            drawGuides();
            return;
        }

        const key = nodeKey(h.si, h.ni);
        if (h.kind === 'anchor') {
            if (e.altKey) {
                toggleNodeKind(o, h.si, h.ni);
                return;
            }
            if (e.shiftKey) {
                if (ne.sel.has(key)) ne.sel.delete(key);
                else ne.sel.add(key);
            } else if (!ne.sel.has(key)) {
                ne.sel = new Set([key]);
            }
        }

        ne.drag = { ...h, o, start: cloneSubs(o.subpaths), p0: sceneToPath(o)(scenePoint(e)), moved: false };
        drawGuides();
    }, true);

    wrap.addEventListener('dblclick', e => {
        if (app.tool !== 'node') return;
        e.preventDefault();
        e.stopPropagation();

        const o = nodeTarget();
        const hit = o && !nodeHit(o, e) && segmentHit(o, e);
        if (!hit) return;

        const subs = cloneSubs(o.subpaths), sp = subs[hit.si];
        const n = splitSegment(sp.nodes[hit.a], sp.nodes[hit.b], hit.t);
        sp.nodes.splice(hit.a + 1, 0, n);
        ne.sel = new Set([nodeKey(hit.si, hit.a + 1)]);
        applySubs(o, subs);
        finishNodeChange();
    }, true);

    window.addEventListener('mousemove', e => {
        const d = ne.drag;
        if (!d) return;

        const p = sceneToPath(d.o)(scenePoint(e));
        const subs = cloneSubs(d.start);
        if (d.kind === 'anchor') {
            moveNodes(subs, p.x - d.p0.x, p.y - d.p0.y);
        } else {
            const n = subs[d.si].nodes[d.ni], o2 = d.side === 'o' ? 'i' : 'o';
            n[d.side + 'x'] = p.x;
            n[d.side + 'y'] = p.y;
            if (e.altKey) {
                n.s = false;
            } else if (n.s) {
                const len = Math.hypot(n[o2 + 'x'] - n.x, n[o2 + 'y'] - n.y) || Math.hypot(p.x - n.x, p.y - n.y);
                const dl = Math.hypot(p.x - n.x, p.y - n.y) || 1;
                n[o2 + 'x'] = n.x - (p.x - n.x) / dl * len;
                n[o2 + 'y'] = n.y - (p.y - n.y) / dl * len;
            }
        }
        d.moved = true;
        applySubs(d.o, subs);
    });

    window.addEventListener('mouseup', () => {
        const d = ne.drag;
        ne.drag = null;
        if (d && d.moved) finishNodeChange();
    });

    window.addEventListener('keydown', e => {
        if (app.tool !== 'node' || typing(e)) return;
        const o = nodeTarget();

        if (e.key === 'Escape' || e.key === 'Enter') {
            setTool('select');
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && o && ne.sel.size) {
            deleteSelectedNodes(o);
        } else if (e.key.startsWith('Arrow') && o && ne.sel.size) {
            const s = nudgeMM(e.shiftKey) * K;
            nudgeNodes(o, { ArrowLeft: -s, ArrowRight: s }[e.key] || 0, { ArrowUp: -s, ArrowDown: s }[e.key] || 0);
        } else {
            return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
    }, true);

    app.cv.on('after:render', () => { if (app.tool === 'node') drawGuides(); });
}
