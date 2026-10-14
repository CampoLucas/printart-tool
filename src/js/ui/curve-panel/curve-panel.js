function syncCurvePanel(o) {
    const g = geo(app.cur);
    const mode = o.mode || 'arc';
    const pinOk = g.clip && g.shape.t === 'ellipse';

    $('cMode').value = mode;
    $('cArc').value = fmt(o.arc);
    $('cStart').value = fmt(o.startAngle);
    $('cDir').value = o.dir;
    $('cFollow').checked = !!o.follow;
    setLen($('cPad'), o.pad || 0);
    setLen($('cBend'), (o.bend || 0) / K);
    $('cmRef').hidden = mode !== 'ellipse';
    $('cmArc').hidden = mode === 'points';
    $('cmDir').hidden = mode === 'points';
    $('cmPts').hidden = mode !== 'points';
    $('cFollowRow').hidden = mode !== 'arc' || !pinOk;
    $('cPadRow').hidden = !(mode === 'ellipse' || (mode === 'arc' && o.follow));

    const sel = $('cRef');
    if (document.activeElement !== sel) {
        sel.textContent = '';
        ellipseItems().forEach(e => {
            const op = document.createElement('option');
            op.value = ensureLink(e);
            op.textContent = itemName(e);
            sel.appendChild(op);
        });
        if (o.refId && !ellipseItems().some(e => e.linkId === o.refId)) {
            const op = document.createElement('option');
            op.value = o.refId;
            op.textContent = '(ellipse missing)';
            sel.appendChild(op);
        }
        sel.value = o.refId || '';
    }

    const c = o._curveCenter();
    const editable = mode === 'points' ? !!c : mode === 'arc' && !o.follow;
    $('cCx').disabled = !editable;
    $('cCy').disabled = !editable;
    if (c) {
        setLen($('cCx'), c.x / K - g.cw / 2);
        setLen($('cCy'), c.y / K - g.ch / 2);
    } else {
        $('cCx').value = '';
        $('cCy').value = '';
    }

    $('cHint').textContent = mode === 'points'
        ? 'Drag the two end points, the diamond for the bend, or the center cross. The text is spaced to fit between the points.'
        : mode === 'ellipse'
            ? 'Linked to the ellipse item: the center follows it and cannot be edited. Use Unlink to edit the arc by hand.'
            : o.follow
                ? 'The center is the pin center. Turn off Follow pin edge to move it.'
                : 'Drag the center cross to change the arc. The text stays where it is.';
    drawGuides();
}

function bindCurveUI() {
    const cv = app.cv, wrap = $('wrap');
    const toScene = e => {
        const r = wrap.getBoundingClientRect(), v = app.v;
        return {
            x: ((e.clientX - r.left - app.pan.x) / v.ppm - v.ox) * K,
            y: ((e.clientY - r.top - app.pan.y) / v.ppm - v.oy) * K
        };
    };

    let drag = null;
    wrap.addEventListener('mousedown', e => {
        const o = activeCurved();
        if (!o || e.button !== 0) return;

        const r = wrap.getBoundingClientRect(), v = app.v;
        const mx = e.clientX - r.left - app.pan.x, my = e.clientY - r.top - app.pan.y;
        const hit = curveHandles(o)
            .filter(h => h.drag)
            .find(h => Math.hypot(v.ox * v.ppm + h.p.x / K * v.ppm - mx, v.oy * v.ppm + h.p.y / K * v.ppm - my) <= 10);
        if (!hit) return;

        e.preventDefault();
        e.stopPropagation();
        drag = { o, id: hit.id };
    }, true);
    window.addEventListener('mousemove', e => {
        if (drag) applyCurveHandle(drag.o, drag.id, toScene(e));
    });
    window.addEventListener('mouseup', () => {
        if (!drag) return;
        drag = null;
        queueCommit();
    });

    cv.on('after:render', () => { if (activeCurved()) drawGuides(); });
    cv.on('object:moving', e => {
        const t = e.target;
        if (t.type === 'curved-text') t.syncPoints();
    });
    cv.on('object:modified', e => {
        cv.getActiveObjects().forEach(o => { if (o.type === 'curved-text') o.syncPoints(); });
    });
    ['object:moving', 'object:scaling', 'object:rotating'].forEach(n => cv.on(n, e => {
        if (e.target.type === 'ellipse') refreshCurves();
    }));
}
