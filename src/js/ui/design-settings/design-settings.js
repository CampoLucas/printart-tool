/** Design settings dialog: the unit (and DPI for px) the open design's sizes are shown in. */
function openDesignSettings() {
    if (app.levels.length) return;
    flushCommit();

    const o = app.cur.opts;
    writeUnitFields('ds', o);
    syncDesignSettingsInfo();

    const dlg = $('dsetDlg');
    dlg.returnValue = '';
    dlg.onclose = () => {
        if (dlg.returnValue !== 'ok') return;
        setDesignUnit($('dsUnit').value, num($('dsDpi'), o.dpi));
    };
    dlg.showModal();
}

/** Size of the design in the unit picked in the dialog, as a hint. */
function syncDesignSettingsInfo() {
    const d = app.cur.opts;
    const o = cleanOpts({ ...d, unit: $('dsUnit').value, dpi: num($('dsDpi'), d.dpi) });
    $('dsDpiL').hidden = o.unit !== 'px';
    $('dsetInfo').textContent = `This design: ${sizeLabel(o)}.`;
}

function setDesignUnit(unit, dpi) {
    const o = app.cur.opts;
    if (o.unit === unit && o.dpi === dpi) return;

    o.unit = unit;
    o.dpi = dpi;
    sanitizeOpts(app.cur);

    syncOptUI();
    refreshProps();
    applyView();
    refreshExpInfo();
    queueCommit();
}

function bindDesignSettings() {
    $('dsetUnits').innerHTML = unitFieldsHTML('ds');
    bind('dsUnit', 'change', syncDesignSettingsInfo);
    bind('dsDpi', 'input', syncDesignSettingsInfo);
}
