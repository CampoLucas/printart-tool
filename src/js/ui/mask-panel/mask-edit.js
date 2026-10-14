/**
 * Picture of the current level (and the levels below it), drawn dimmed behind a mask while it is
 * being edited. Rendered once, in design pixels.
 */
function captureBackdrop() {
    const c = app.cv, g = geo(app.cur);
    const w = g.cw * K, h = g.ch * K;
    const m = Math.min(1, 2400 / Math.max(w, h));

    const img = document.createElement('canvas');
    img.width = Math.max(1, Math.round(w * m));
    img.height = Math.max(1, Math.round(h * m));
    const x = img.getContext('2d');

    const prev = topLevel() && topLevel().backdrop;
    if (prev) x.drawImage(prev, 0, 0, img.width, img.height);

    try {
        const z = c.getZoom(), vp = c.viewportTransform;
        const art = c.toCanvasElement(m / z, { left: vp[4], top: vp[5], width: w * z, height: h * z });
        x.drawImage(art, 0, 0, img.width, img.height);
    } catch (e) {}

    return img;
}

function renderCrumbs() {
    const nav = $('crumbs');
    nav.textContent = '';
    nav.hidden = !app.levels.length;
    if (!app.levels.length) return;

    const names = ['Canvas', ...app.levels.map(L => L.name)];
    names.forEach((name, i) => {
        if (i) {
            const sep = document.createElement('span');
            sep.className = 'sep';
            sep.innerHTML = icon('chevr');
            nav.appendChild(sep);
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'crumb';
        b.textContent = name;
        if (i === names.length - 1) {
            b.setAttribute('aria-current', 'page');
            b.disabled = true;
        } else {
            b.title = i ? `Back to ${name}` : 'Back to the canvas';
            b.onclick = () => withStageLoading(() => exitMasksTo(i));
        }
        nav.appendChild(b);
    });

    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'btn primary';
    done.textContent = 'Done';
    done.title = 'Close this mask (Esc)';
    done.onclick = () => withStageLoading(exitMask);
    nav.appendChild(done);
}

/** Updates the page after entering or leaving a mask level. */
function levelChanged() {
    const n = app.levels.length;
    $('app').classList.toggle('in-mask', n > 0);

    const at = $('alignTo');
    if (n && at.value === 'area') at.value = 'item';
    if (!n && at.value === 'item') at.value = 'area';
    readSettings();

    renderCrumbs();
    syncImageBar();
    syncMaskBgUI();
    applyView();
    refreshItemList();
    refreshProps();
    updateUndo();
}

function syncMaskBgUI() {
    const L = topLevel();
    if (!L) return;

    if (document.activeElement !== $('mkBg')) $('mkBg').value = L.bg || 0;
    if (document.activeElement !== $('mkBgN')) $('mkBgN').value = fmt(L.bg || 0);

    const hidden = L.hideBg === true, eye = $('mkBgEye');
    setIcon(eye, hidden ? 'eyeoff' : 'eye');
    eye.setAttribute('aria-pressed', String(hidden));
    eye.title = hidden ? 'Show the mask background' : 'Hide the background to see what is behind the mask (view only)';
}

function bindMaskBgUI() {
    const set = v => { setMaskBg(v); syncMaskBgUI(); drawBack(); };
    bind('mkBg', 'input', () => set(parseFloat($('mkBg').value)));
    bind('mkBgN', 'change', () => set(num($('mkBgN'), 0)));
    bind('mkBgEye', 'click', () => {
        const L = topLevel();
        if (!L) return;
        L.hideBg = !L.hideBg;
        syncMaskBgUI();
        drawBack();
    });
}

/** Opens a mask for editing, with the canvas placeholder if it takes a moment. */
function openMask(e, en) {
    return withStageLoading(() => enterMask(e, en));
}
