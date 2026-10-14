/** Step of length inputs (arrow keys, label scrubbing) in each unit. */
const UNIT_STEP = { mm: 0.5, cm: 0.05, in: 0.01, pt: 1, px: 1 };

/** Canvas options whose unit the side panel and dialogs show: the open design's. */
function curUnit() {
    return app.cur ? app.cur.opts : { unit: 'mm', dpi: 300 };
}

/** Writes a length in mm into an input, in the unit of o (default: the open design). */
function setLen(el, mm, o) {
    el.value = fmtLen(mm, o || curUnit());
    el.dataset.shown = el.value;
}

/**
 * Reads a length input as mm; def when it is empty, not a number, or still shows the rounded value
 * setLen wrote (so untouched fields keep their exact size). force reads it anyway.
 */
function getLen(el, def, o, force) {
    const v = parseFloat(el.value);
    if (!Number.isFinite(v)) return def;
    if (!force && def !== undefined && el.value === el.dataset.shown) return def;
    return fromUnit(v, o || curUnit());
}

/** Nudge distance (mm) for the arrow keys: one unit step, ×4 with Shift. */
function nudgeMM(big) {
    const o = curUnit();
    return fromUnit(UNIT_STEP[o.unit], o) * (big ? 4 : 1);
}

/**
 * Shows the unit of o in every `.unit` label under root, and converts the limits (data-min /
 * data-max, in mm) and step of its length inputs (data-len).
 */
function syncUnits(root, o) {
    o = o || curUnit();
    const k = 10 ** UNITS[o.unit].dec;
    const conv = v => (v === undefined || v === '' ? '' : String(Math.round(toUnit(+v, o) * k) / k));

    root.querySelectorAll('.unit').forEach(s => { s.textContent = o.unit; });
    root.querySelectorAll('input[data-len]').forEach(el => {
        el.min = conv(el.dataset.min);
        el.max = conv(el.dataset.max);
        el.dataset.step = String(UNIT_STEP[o.unit]);
        el.setAttribute('step', 'any');
    });
}
