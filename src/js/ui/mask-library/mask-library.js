/** Draws a small preview of mask content onto a canvas. */
async function drawMaskPreview(cv, content) {
    const dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = Math.round(36 * dpr);

    const sub = await buildMaskScene(content);
    const x = cv.getContext('2d');
    x.fillStyle = grayOf(sub.__bg || 0);
    x.fillRect(0, 0, cv.width, cv.height);

    const objs = sub.getObjects();
    if (!objs.length) return;

    const b = boxFrame(objs);
    const k = (cv.width * 0.84) / Math.max(b[0], b[3]);
    const vt = new DOMMatrix([k, 0, 0, k, cv.width / 2 - k * b[4], cv.height / 2 - k * b[5]]);
    RS.w = cv.width;
    RS.h = cv.height;
    x.setTransform(vt);
    drawScene({ __scene: sub, W: [1, 0, 0, 1, 0, 0] }, x, vt, 0);

    x.setTransform(1, 0, 0, 1, 0, 0);
    x.filter = 'grayscale(1)';
    x.drawImage(cv, 0, 0);
    x.filter = 'none';
}

const maskThumbs = new WeakMap();

/** Shows a mask preview on cv, rendering each mask content only once. */
function showMaskThumb(cv, content) {
    const dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = Math.round(36 * dpr);
    if (!content || typeof content !== 'object') return;

    let p = maskThumbs.get(content);
    if (!p) {
        const src = document.createElement('canvas');
        p = drawMaskPreview(src, content).then(() => src).catch(() => null);
        maskThumbs.set(content, p);
    }
    p.then(src => { if (src) cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height); });
}

function lmRow(rec, scope, i) {
    const row = document.createElement('li');
    row.className = 'lmrow';
    row.dataset.si = i;
    row.title = 'Drag to reorder, or into the other section to move it there';

    const pv = document.createElement('canvas');
    showMaskThumb(pv, rec.content);

    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = rec.name;
    nm.title = 'Double-click to rename';
    nm.ondblclick = () => {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = rec.name;
        inp.maxLength = 60;
        nm.replaceWith(inp);
        inp.focus();
        inp.select();
        let done = false;
        const finish = async ok => {
            if (done) return;
            done = true;
            if (ok && inp.value.trim()) await libRename(rec.id, inp.value.trim());
            renderLibPop();
            refreshItemList();
            refreshProps();
        };
        inp.onkeydown = e => {
            e.stopPropagation();
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
        };
        inp.onblur = () => finish(true);
    };

    const sel = selEntity();
    const apply = maskButton('plus', 'Add to the selected item', () => {
        const e = selEntity();
        if (!e || entLocked(e)) {
            toast('Select an item to add this mask to.', true);
            return;
        }
        addLinkedMask(e, rec.id);
        refreshItemList();
        refreshProps();
    });
    apply.disabled = !sel || entLocked(sel);

    const move = maskButton(scope === 'global' ? 'down' : 'up',
        scope === 'global' ? 'Keep only in this design' : 'Make available in all designs',
        async () => { await libSave(rec, scope === 'global' ? 'local' : 'global'); renderLibPop(); });
    const del = maskButton('trash', 'Delete this linked mask. Items using it keep a regular copy.', async () => {
        await libDelete(rec.id);
        renderLibPop();
        refreshItemList();
        refreshProps();
    });
    const edit = maskButton('edit', 'Edit this linked mask (changes every item that uses it)', () => {
        toggleLibPop(false);
        withStageLoading(() => enterLinkedMask(rec.id));
    });

    row.append(pv, nm, edit, apply, move, del);
    return row;
}

function renderLibPop() {
    const pop = $('lmPop');
    if (pop.hidden) return;

    pop.textContent = '';
    const head = document.createElement('div');
    head.className = 'row';
    head.innerHTML = '<b>Linked masks</b>';
    pop.appendChild(head);

    [['local', 'This design'], ['global', 'All designs']].forEach(([scope, title]) => {
        const h = document.createElement('h4');
        h.textContent = title;
        pop.appendChild(h);

        const list = libAll().filter(x => x.scope === scope);
        const ul = document.createElement('ul');
        ul.className = 'lmlist';
        ul.dataset.scope = scope;
        if (!list.length) {
            const p = document.createElement('li');
            p.className = 'note';
            p.textContent = scope === 'local'
                ? 'None yet. Use the link button on a mask to save it as a linked mask.'
                : 'None yet. Drag a linked mask here to reuse it in other designs.';
            ul.appendChild(p);
        }
        list.forEach(({ rec }, i) => ul.appendChild(lmRow(rec, scope, i)));
        pop.appendChild(ul);

        makeSortable(ul, async (from, to) => { await libReorder(scope, from, to); renderLibPop(); }, {
            group: 'linked-masks',
            onTransfer: async (from, to, src) => { await libTransfer(src.dataset.scope, from, scope, to); renderLibPop(); }
        });
    });
}

function toggleLibPop(force) {
    const pop = $('lmPop'), btn = $('maskLibBtn');
    const open = force == null ? pop.hidden : force;
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-pressed', String(open));
    if (open) renderLibPop();
}

function bindMaskLibUI() {
    bind('maskLibBtn', 'click', ev => { ev.stopPropagation(); toggleLibPop(); });
    $('lmPop').addEventListener('click', ev => ev.stopPropagation());
    document.addEventListener('click', () => { if (!$('lmPop').hidden) toggleLibPop(false); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('lmPop').hidden) toggleLibPop(false); });
}
