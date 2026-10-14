const PANEL_DEF = { lw: 240, rw: 300, dh: 160 };
const PANEL_LIM = { lw: [180, 480], rw: [220, 480], dh: [70, 600] };

function setPanelSize(k, v, save) {
    const px = Math.round(clamp(v, PANEL_LIM[k][0], PANEL_LIM[k][1]));
    $('app').style.setProperty('--' + k, px + 'px');
    if (save) savePrefs({ [k]: px });
    return px;
}

/** Drag handles between the side panels and the canvas, and between the design list and the item list. */
function bindResize() {
    const p = loadPrefs();
    Object.keys(PANEL_DEF).forEach(k => setPanelSize(k, Number.isFinite(p[k]) ? p[k] : PANEL_DEF[k]));

    const app = $('app');
    const cur = k => parseFloat(getComputedStyle(app).getPropertyValue('--' + k)) || PANEL_DEF[k];
    const drag = (id, k, axis, dir) => {
        const h = $(id);
        h.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            e.preventDefault();
            h.setPointerCapture(e.pointerId);
            h.classList.add('on');
            document.body.classList.add('resizing');
            document.body.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize';

            const start = axis === 'x' ? e.clientX : e.clientY, v0 = cur(k);
            const move = ev => setPanelSize(k, v0 + dir * ((axis === 'x' ? ev.clientX : ev.clientY) - start));
            const up = ev => {
                h.releasePointerCapture(ev.pointerId);
                h.classList.remove('on');
                document.body.classList.remove('resizing');
                document.body.style.cursor = '';
                h.removeEventListener('pointermove', move);
                h.removeEventListener('pointerup', up);
                h.removeEventListener('pointercancel', up);
                setPanelSize(k, cur(k), true);
            };
            h.addEventListener('pointermove', move);
            h.addEventListener('pointerup', up);
            h.addEventListener('pointercancel', up);
        });
        h.addEventListener('dblclick', () => setPanelSize(k, PANEL_DEF[k], true));
    };

    drag('rsL', 'lw', 'x', 1);
    drag('rsR', 'rw', 'x', -1);
    drag('rsD', 'dh', 'y', 1);
}
