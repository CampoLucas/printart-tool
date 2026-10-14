const SELECT_VALUE = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');

/**
 * Shows a select with 2 to 4 options as a segmented control. The select stays in the page (hidden)
 * so code can keep reading and setting its value; the buttons follow it.
 */
function segmentize(sel) {
    if (sel.__seg || sel.options.length < 2 || sel.options.length > 4) return;

    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.setAttribute('role', 'group');
    if (sel.getAttribute('aria-label')) seg.setAttribute('aria-label', sel.getAttribute('aria-label'));

    [...sel.options].forEach(op => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = op.textContent;
        b.dataset.v = op.value;
        if (op.title) b.title = op.title;
        b.onclick = () => {
            if (sel.disabled || SELECT_VALUE.get.call(sel) === op.value) return;
            sel.value = op.value;
            sel.dispatchEvent(new Event('input', { bubbles: true }));
            sel.dispatchEvent(new Event('change', { bubbles: true }));
        };
        seg.appendChild(b);
    });

    const sync = () => {
        const v = SELECT_VALUE.get.call(sel);
        seg.querySelectorAll('button').forEach(b => {
            b.setAttribute('aria-pressed', String(b.dataset.v === v));
            b.disabled = sel.disabled;
        });
    };
    Object.defineProperty(sel, 'value', {
        get() { return SELECT_VALUE.get.call(this); },
        set(v) { SELECT_VALUE.set.call(this, v); sync(); },
        configurable: true
    });
    new MutationObserver(sync).observe(sel, { attributes: true, attributeFilter: ['disabled'] });
    sel.addEventListener('change', sync);

    sel.hidden = true;
    sel.__seg = seg;
    sel.after(seg);
    sync();
}

function segmentizeAll(root) {
    (root || document).querySelectorAll('select').forEach(segmentize);
}

let sortDrag = null;

function clearDropMarks() {
    document.querySelectorAll('.dragging, .over-top, .over-bottom, .over-into')
        .forEach(n => n.classList.remove('dragging', 'over-top', 'over-bottom', 'over-into'));
}

/**
 * Lets the rows of a list be reordered by drag and drop, or with Alt+↑ / Alt+↓ on a focused row.
 * Rows need data-si (their index). onMove(from, to) gets the new index of the moved row. Lists with
 * the same group accept rows from each other through onTransfer(from, to, sourceList).
 */
function makeSortable(ul, onMove, opts = {}) {
    const rows = () => [...ul.children].filter(li => li.dataset.si != null);
    const target = (li, ev) => {
        const r = li.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
    };
    const accepts = () => sortDrag && (sortDrag.ul === ul || (opts.group && sortDrag.group === opts.group));
    const finish = (to) => {
        const d = sortDrag;
        sortDrag = null;
        clearDropMarks();
        if (!d) return;
        if (d.ul === ul) {
            let t = to;
            if (d.from < t) t--;
            if (t !== d.from) onMove(d.from, t);
        } else if (opts.onTransfer) {
            opts.onTransfer(d.from, to, d.ul);
        }
    };

    rows().forEach(li => {
        li.draggable = true;
        if (li.tabIndex < 0) li.tabIndex = 0;

        li.addEventListener('dragstart', ev => {
            sortDrag = { ul, li, from: +li.dataset.si, group: opts.group || null };
            ev.dataTransfer.effectAllowed = 'move';
            ev.dataTransfer.setData('text/plain', 'row');
            li.classList.add('dragging');
            ev.stopPropagation();
        });
        li.addEventListener('dragend', () => { sortDrag = null; clearDropMarks(); });
        li.addEventListener('dragover', ev => {
            if (!accepts() || sortDrag.li === li) return;
            ev.preventDefault();
            const above = target(li, ev);
            li.classList.toggle('over-top', above);
            li.classList.toggle('over-bottom', !above);
        });
        li.addEventListener('dragleave', () => li.classList.remove('over-top', 'over-bottom'));
        li.addEventListener('drop', ev => {
            if (!accepts()) return;
            ev.preventDefault();
            ev.stopPropagation();
            if (sortDrag.li === li) {
                finish(sortDrag.from);
                return;
            }
            finish(+li.dataset.si + (target(li, ev) ? 0 : 1));
        });

        li.addEventListener('keydown', ev => {
            if (!ev.altKey || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
            ev.preventDefault();
            ev.stopPropagation();

            const from = +li.dataset.si, to = from + (ev.key === 'ArrowUp' ? -1 : 1);
            if (to < 0 || to >= rows().length) return;

            onMove(from, to);
            requestAnimationFrame(() => {
                const n = [...ul.children].find(x => +x.dataset.si === to);
                if (n) n.focus();
            });
        });
    });

    if (opts.group && !ul.__sortList) {
        ul.__sortList = true;
        ul.addEventListener('dragover', ev => { if (accepts() && sortDrag.ul !== ul) ev.preventDefault(); });
        ul.addEventListener('drop', ev => {
            if (!accepts() || sortDrag.ul === ul) return;
            ev.preventDefault();
            finish(rows().length);
        });
    }
}
