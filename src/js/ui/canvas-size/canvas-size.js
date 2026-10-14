let canvasAnchor = [0.5, 0.5];

function limitText(lim) {
    const u = curUnit().unit;
    return `Limits: ${fmtLen(lim.w[0], curUnit())}–${fmtLen(lim.w[1], curUnit())} × ` +
        `${fmtLen(lim.h[0], curUnit())}–${fmtLen(lim.h[1], curUnit())} ${u}. Sizes outside them are clamped.`;
}

function setSizeFields(wId, hId, g, lim) {
    setLen($(wId), g.w);
    setLen($(hId), g.h);
    $(wId).dataset.min = lim.w[0];
    $(wId).dataset.max = lim.w[1];
    $(hId).dataset.min = lim.h[0];
    $(hId).dataset.max = lim.h[1];
    syncUnits($(wId).closest('dialog'));
}

function renderAnchor() {
    const box = $('cvAnchor');
    box.textContent = '';
    [0, 0.5, 1].forEach(y => [0, 0.5, 1].forEach(x => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `Anchor ${['top', 'middle', 'bottom'][y * 2]} ${['left', 'center', 'right'][x * 2]}`);
        b.setAttribute('aria-pressed', String(canvasAnchor[0] === x && canvasAnchor[1] === y));
        b.onclick = () => {
            canvasAnchor = [x, y];
            renderAnchor();
        };
        box.appendChild(b);
    }));
}

/** Runs a size change, then refreshes the options, background, view and export info. */
async function applySize(fn) {
    if (app.imgEdit) exitImageEdit(false);
    app.cv.discardActiveObject();

    await withStageLoading(fn);

    syncOptUI();
    syncBg();
    refreshCurves();
    app.ppm = null;
    applyView();
    refreshExpInfo();

    app.cv.requestRenderAll();
    queueCommit();
    onSel();
}

function openCanvasSize() {
    if (app.levels.length) return;
    flushCommit();

    const g = geo(app.cur);
    setSizeFields('cvW', 'cvH', g, trimLimits(app.cur));
    $('cvLimits').textContent = limitText(trimLimits(app.cur));
    renderAnchor();

    const dlg = $('canvasDlg');
    dlg.returnValue = '';
    dlg.onclose = () => {
        if (dlg.returnValue !== 'ok') return;
        applySize(() => resizeCanvas(getLen($('cvW'), g.w), getLen($('cvH'), g.h), canvasAnchor[0], canvasAnchor[1]));
    };
    dlg.showModal();
}

function openDesignSize() {
    if (app.levels.length) return;
    flushCommit();

    const g = geo(app.cur);
    const ratio = g.h / g.w;
    setSizeFields('dsW', 'dsH', g, trimLimits(app.cur));
    $('dsLimits').textContent = limitText(trimLimits(app.cur));
    let w = g.w, h = g.h;
    $('dsW').oninput = () => {
        w = getLen($('dsW'), g.w, null, true);
        if ($('dsLock').checked) setLen($('dsH'), h = w * ratio);
    };
    $('dsH').oninput = () => {
        h = getLen($('dsH'), g.h, null, true);
        if ($('dsLock').checked) setLen($('dsW'), w = h / ratio);
    };

    const dlg = $('designDlg');
    dlg.returnValue = '';
    dlg.onclose = () => {
        if (dlg.returnValue !== 'ok') return;
        applySize(() => scaleDesign(w, h));
    };
    dlg.showModal();
}
