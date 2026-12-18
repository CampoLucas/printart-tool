function syncExtraProps(o) {
    const curved = o.type === 'curved-text';

    if (isText(o)) {
        if (document.activeElement !== $('tText')) $('tText').value = o.text || '';
        $('cOn').checked = curved;
        $('curvePanel').hidden = !curved;
        $('tAlign').hidden = curved;
        if (curved) syncCurvePanel(o);
    }

    if (o.type === 'image') {
        const ol = o.outline || {};
        $('oOn').checked = !!ol.on;
        setLen($('oW'), ol.w == null ? 1 : ol.w);
        syncPaint('oC', ol.color || '#ffffff');
        $('oR').value = ol.round === false ? 'sharp' : 'round';
        $('iSmooth').checked = o.imageSmoothing !== false;
        $('oRow').hidden = !ol.on;
    }
}

function setOutline(patch) {
    withSel(o => {
        o.outline = { on: false, w: 1, color: '#ffffff', round: true, ...(o.outline || {}), ...patch };
    }, { delay: 150, refresh: patch.color === undefined });
}

function bindExtraUI() {
    const len = (id, def) => getLen($(id), def, null, true);
    bind('tText', 'input', () => withSel(o => o.set('text', $('tText').value), { refresh: false, delay: 300 }));
    bind('cOn', 'change', () => {
        const o = app.cv.getActiveObject();
        if (!o || !isText(o) || o.locked) return;
        convertText(o, $('cOn').checked);
    });

    const curve = patch => withSel(o => {
        if (o.type !== 'curved-text') return;
        o.set(patch());
        setCurveLocks(o);
    });
    bind('cMode', 'change', () => withSel(o => {
        if (o.type !== 'curved-text') return;
        if (!switchCurveMode(o, $('cMode').value)) $('cMode').value = o.mode;
    }));
    bind('cRef', 'change', () => curve(() => ({ refId: $('cRef').value })));
    bind('cUnlink', 'click', () => withSel(o => {
        if (o.type === 'curved-text') switchCurveMode(o, 'arc');
    }));
    bind('cBend', 'change', () => curve(() => ({ bend: len('cBend', 0) * K })));

    const center = () => withSel(o => {
        if (o.type !== 'curved-text') return;
        const g = geo(app.cur);
        o.setCurveCenter(new fabric.Point((len('cCx', 0) + g.cw / 2) * K, (len('cCy', 0) + g.ch / 2) * K));
    });
    bind('cCx', 'change', center);
    bind('cCy', 'change', center);
    bind('cArc', 'change', () => curve(() => ({ arc: clamp(num($('cArc'), 180), 5, 360) })));
    bind('cStart', 'change', () => curve(() => ({ startAngle: ((num($('cStart'), 0) % 360) + 360) % 360 })));
    bind('cDir', 'change', () => curve(() => ({ dir: $('cDir').value })));
    bind('cFollow', 'change', () => curve(() => ({ follow: $('cFollow').checked })));
    bind('cPad', 'change', () => curve(() => ({ pad: clamp(len('cPad', 0), 0, 30) })));

    bind('oOn', 'change', () => setOutline({ on: $('oOn').checked }));
    bind('oW', 'change', () => setOutline({ w: clamp(len('oW', 1), 0.1, 10) }));
    bind('oR', 'change', () => setOutline({ round: $('oR').value === 'round' }));
    bind('iSmooth', 'change', () => withSel(o => o.set('imageSmoothing', $('iSmooth').checked)));
    bind('iReplace', 'click', () => { if (replaceTarget()) $('imgReplaceFile').click(); });
    bind('imgReplaceFile', 'change', async e => {
        const f = e.target.files[0];
        const o = replaceTarget();
        e.target.value = '';
        if (!f || !o) return;

        try {
            if (await replaceImage(o, f)) refreshProps();
        } catch (err) {
            toast(`Could not replace the image with ${f.name}.`, true);
        }
    });
}

/** The selected image item when it can be replaced (one image, not locked). */
function replaceTarget() {
    const o = app.cv && app.cv.getActiveObject();
    return o && o.type === 'image' && !isLockedEff(o) ? o : null;
}
