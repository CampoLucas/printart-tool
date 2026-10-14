/** Physical size for export texts: in the design's unit, or mm when the design is measured in px. */
function physSize(mm) {
    const o = curUnit().unit === 'px' ? { unit: 'mm', dpi: 300 } : curUnit();
    return `${fmtLen(mm.w, o)} × ${fmtLen(mm.h, o)} ${o.unit}`;
}

function refreshExpInfo() {
    if (!app.cur) return;

    const g = geo(app.cur);
    const r = exportRegion(exportOpts(), app.exp.dpi);
    const bits = [physSize(r.mm), `${r.pw} × ${r.ph} px at ${fmt(app.exp.dpi)} DPI`];
    $('expInfo').textContent = bits.join(' · ') + (app.cur.opts.sides.length > 1
        ? `. Exports the ${sideName(app.cur)} side only.`
        : '. Guides are never exported.');
    if (g.diecut) $('expInfo').textContent += ' The white border is part of the file.';
}

let xTok = 0;
async function updateExportStatus() {
    const tok = ++xTok;
    const kind = $('xFmt').value;
    const vector = kind === 'svg' || kind === 'pdf';
    const opts = exportOpts();
    const r = vector ? exportRegion(opts, opts.dpi) : exportRegion(opts);
    const ul = $('xWarn');
    const show = (lines, cls) => {
        ul.textContent = '';
        lines.forEach(([t, c]) => {
            const li = document.createElement('li');
            li.textContent = t;
            if (c) li.className = c;
            ul.appendChild(li);
        });
    };

    const low = lowResWarnings(opts, vector).map(t => [t]);
    if (r.pw * r.ph > LIM.okArea) {
        show([['Checking what this browser can render…', 'note'], ...low]);
        $('xGo').disabled = true;
        await new Promise(res => setTimeout(res, 300));
        if (tok !== xTok) return;
    }

    const st = await sizeStatus(kind, opts);
    if (tok !== xTok) return;
    app.expStatus = st;

    let est = null;
    try { est = await estimateBytes(kind, st, opts); } catch (e) { est = null; }
    if (tok !== xTok) return;

    const stretched = Math.abs(opts.dpi - opts.dpiY) > 0.01 && !vector;
    $('xSizeInfo').textContent = `${st.pw} × ${st.ph} px · ${physSize(st.r.mm)}\n${stretched ? `${fmt(opts.dpi)} × ${fmt(opts.dpiY)} DPI (stretched)` : `${fmt(opts.dpi)} DPI`} · ${est == null ? 'estimating file size…' : `file size ≈ ${fmtBytes(est)}`}`;
    show([...st.notes.map(t => [t, st.blocked ? 'bad' : 'note']), ...low]);
    $('xGo').disabled = st.blocked;
}

function refreshExportDialog(src) {
    const x = app.exp;
    $('xTestOut').textContent = '';
    const kind = $('xFmt').value;
    const vector = kind === 'svg' || kind === 'pdf';
    x.kind = kind;
    x.q = +$('xQ').value;
    x.text = $('xText').value;
    x.jbg = $('xJbg').value;

    const mm = exportRegion(exportOpts(), x.dpi).mm;
    if (src === 'dpi') {
        const v = parseFloat($('xDpi').value);
        if (v > 0) { x.dpi = v; x.dpiY = v; }
    } else if (src === 'w') {
        const v = parseFloat($('xW').value);
        if (v >= 1) { x.dpi = v / (mm.w / 25.4); if (x.link) x.dpiY = x.dpi; }
    } else if (src === 'h') {
        const v = parseFloat($('xH').value);
        if (v >= 1) { x.dpiY = v / (mm.h / 25.4); if (x.link) x.dpi = x.dpiY; }
    } else if (src === 'link') {
        x.link = $('xLink').checked;
        if (x.link) x.dpiY = x.dpi;
    }
    if (vector) x.dpiY = x.dpi;

    const r = exportRegion(exportOpts());
    if (src !== 'dpi') $('xDpi').value = fmt(x.dpi);
    if (src !== 'w') $('xW').value = r.pw;
    if (src !== 'h') $('xH').value = r.ph;
    $('xLink').checked = x.link;
    $('xLink').disabled = vector;
    $('xSizeRow').hidden = vector;
    $('xJbgL').hidden = kind !== 'jpg';
    $('xQv').textContent = x.q;
    $('xQL').hidden = kind !== 'jpg';
    $('xTextL').hidden = kind !== 'svg';
    $('xBleedL').hidden = !(geo(app.cur).bleed > 0);
    x.pdfMasks = $('xPdfMask').checked;
    $('xPdfMaskL').hidden = kind !== 'pdf';
    $('xGo').textContent = `Export ${kind.toUpperCase()}`;

    let info;
    if (kind === 'png' || kind === 'jpg') {
        info = kind === 'png'
            ? 'PNG is lossless. Everything is drawn at this exact pixel size, not scaled afterwards.'
            : 'JPG has no transparency. Transparent and semi-transparent areas are flattened onto the background color above.';
    } else {
        info = 'Shapes and gradients stay vector. Bitmaps, outlines and borders are drawn at this DPI.';
        if (kind === 'svg') info += x.text === 'live'
            ? ' Text stays live text, so the printer needs the font installed.'
            : ' Text is embedded as images.';
        else info += ' Text is placed as images because PDF cannot embed the web fonts.';
    }
    $('xInfo').textContent = info;

    refreshExpInfo();
    updateExportStatus();
}

function openExport(kind) {
    flushCommit();
    $('xFmt').value = kind;
    $('xQ').value = app.exp.q;
    $('xText').value = app.exp.text;
    $('xJbg').value = app.exp.jbg;
    $('xLink').checked = app.exp.link;
    $('xBleed').checked = $('expBleed').checked;
    if (app.cur.opts.unit === 'px') app.exp.dpi = app.exp.dpiY = app.cur.opts.dpi;
    app.expSample = null;

    refreshExportDialog();
    $('expDlg').showModal();
    buildExportSample().then(() => { if ($('expDlg').open) updateExportStatus(); }).catch(() => {});
}

function bindExportDialog() {
    ['xFmt', 'xQ', 'xText', 'xJbg', 'xPdfMask'].forEach(id => bind(id, 'input', () => refreshExportDialog()));
    bind('xDpi', 'input', () => refreshExportDialog('dpi'));
    bind('xW', 'input', () => refreshExportDialog('w'));
    bind('xH', 'input', () => refreshExportDialog('h'));
    bind('xLink', 'change', () => refreshExportDialog('link'));
    document.querySelectorAll('#xPresets [data-dpi]').forEach(b => b.addEventListener('click', () => {
        app.exp.dpi = app.exp.dpiY = +b.dataset.dpi;
        refreshExportDialog();
    }));
    bind('xBleed', 'change', () => {
        $('expBleed').checked = $('xBleed').checked;
        app.settings.exportBleed = $('xBleed').checked;
        refreshExpInfo();
        refreshExportDialog();
    });
    bind('xCancel', 'click', () => $('expDlg').close());
    bind('xTest', 'click', testExport);
    bind('xGo', 'click', () => {
        if (app.expStatus && app.expStatus.blocked) return;
        $('expDlg').close();
        refreshExpInfo();
        doExport($('xFmt').value);
    });
}
