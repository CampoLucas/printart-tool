const numDrag = { input: null, x0: 0, v0: 0, moved: false, id: null };

function numStep(el) {
    const s = parseFloat(el.dataset.step || el.getAttribute('step'));
    return Number.isFinite(s) && s > 0 ? s : 1;
}

function numSet(el, v) {
    const lo = el.min === '' ? -Infinity : +el.min;
    const hi = el.max === '' ? Infinity : +el.max;
    el.value = String(Math.round(clamp(v, lo, hi) * 1000) / 1000);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
}

function numFactor(e) {
    return e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
}

function prepareNumbers(root) {
    (root || document).querySelectorAll('input[type="number"]').forEach(el => {
        if (el.dataset.step) return;
        el.dataset.step = el.getAttribute('step') || '1';
        el.setAttribute('step', 'any');
    });
}

document.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;

    const lab = e.target.closest && e.target.closest('label');
    if (!lab || e.target.closest('input, select, button')) return;

    const el = lab.querySelector('input[type="number"]');
    if (!el || el.disabled) return;

    prepareNumbers(lab);
    const v = parseFloat(el.value);
    Object.assign(numDrag, {
        input: el, x0: e.clientX, v0: Number.isFinite(v) ? v : 0, moved: false, id: e.pointerId, lab
    });
    lab.setPointerCapture(e.pointerId);
});

document.addEventListener('pointermove', e => {
    const d = numDrag;
    if (!d.input || e.pointerId !== d.id) return;

    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < 3) return;

    if (!d.moved) { d.moved = true; document.body.classList.add('numdrag'); }
    numSet(d.input, d.v0 + dx * numStep(d.input) * 0.5 * numFactor(e));
});

function endNumDrag(e) {
    const d = numDrag;
    if (!d.input || e.pointerId !== d.id) return;

    if (d.moved) {
        const swallow = ev => { ev.preventDefault(); ev.stopPropagation(); };
        document.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => document.removeEventListener('click', swallow, true), 0);
        document.body.classList.remove('numdrag');
    }
    d.input = null;
}
document.addEventListener('pointerup', endNumDrag);
document.addEventListener('pointercancel', endNumDrag);

document.addEventListener('keydown', e => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.type !== 'number') return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;

    e.preventDefault();
    prepareNumbers(el.parentNode);
    const v = parseFloat(el.value);
    const dir = e.key === 'ArrowUp' ? 1 : -1;
    numSet(el, (Number.isFinite(v) ? v : 0) + dir * numStep(el) * numFactor(e));
});

document.addEventListener('DOMContentLoaded', () => prepareNumbers());
