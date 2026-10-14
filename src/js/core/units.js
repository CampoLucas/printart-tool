/** Display units. Lengths are always stored in mm; px depends on the canvas DPI. */
const UNITS = {
    mm: { mm: 1, dec: 2 },
    cm: { mm: 10, dec: 3 },
    in: { mm: 25.4, dec: 3 },
    pt: { mm: 25.4 / 72, dec: 2 },
    px: { mm: 0, dec: 0 }
};

/** Millimeters in one unit of the canvas options o. */
function unitMM(o) {
    return o.unit === 'px' ? 25.4 / o.dpi : UNITS[o.unit].mm;
}

function toUnit(mm, o) {
    return mm / unitMM(o);
}

function fromUnit(v, o) {
    return v * unitMM(o);
}

function fmtLen(mm, o) {
    const k = 10 ** UNITS[o.unit].dec;
    return String(Math.round(toUnit(mm, o) * k) / k);
}

function sizeLabel(o) {
    return `${fmtLen(o.w, o)} × ${fmtLen(o.h, o)} ${o.unit}`;
}
