function maskButton(name, title, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ib sm';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = icon(name);
    b.onclick = ev => { ev.stopPropagation(); fn(); };
    return b;
}

function maskCheck(label, on, fn) {
    const l = document.createElement('label');
    l.className = 'check';
    l.innerHTML = `<input type="checkbox"> ${label}`;
    l.firstChild.checked = on;
    l.firstChild.onchange = () => fn(l.firstChild.checked);
    return l;
}

/** Icons for the kind of mask: regular, linked (this design or all designs), referenced. */
function maskIcons(en) {
    const f = en.link ? libFind(en.link) : null;
    const lk = en.link ? icon(f && f.scope === 'global' ? 'globe' : 'link') : '';
    const rf = en.src ? icon('ref') : '';
    return lk + rf || icon('mask');
}

function maskKind(en) {
    const f = en.link ? libFind(en.link) : null;
    const lk = f && f.scope === 'global' ? 'Linked mask (all designs)' : 'Linked mask';
    if (en.src) return en.link ? `${lk}, referenced` : 'Referenced mask';
    return en.link ? lk : 'Mask';
}

/** View option: mask previews show each mask as the masks below it modify it. */
const maskStackPref = () => loadPrefs().maskStack !== false;

function toggleMaskStack() {
    savePrefs({ maskStack: !maskStackPref() });
    refreshProps();
}

let stackTimer = 0;

/**
 * Row previews over the item's area: each mask combined with the active masks below it, by the item's
 * operation (Multiply or Chain), so the top row is the final mask. Waits for loading masks.
 */
function drawStackThumbs(e, rows, tries = 0) {
    clearTimeout(stackTimer);
    if (!rows.length || tries > 20) return;

    stackTimer = setTimeout(() => {
        if (selEntity() !== e) return;

        const c = app.cv;
        const ms = activeMasks(c, e);
        if (ms.length < rows.filter(r => !r.en.hide && r.en.content).length) drawStackThumbs(e, rows, tries + 1);
        if (!ms.length) return;

        const pts = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
            .map(([x, y]) => fabric.util.transformPoint(new fabric.Point(x, y), frameOf(c, e)));
        const l = Math.min(...pts.map(p => p.x)), t = Math.min(...pts.map(p => p.y));
        const bw = Math.max(Math.max(...pts.map(p => p.x)) - l, 1e-6), bh = Math.max(Math.max(...pts.map(p => p.y)) - t, 1e-6);

        const size = Math.round(36 * (window.devicePixelRatio || 1));
        const s = Math.min(size / bw, size / bh);
        const w = bw * s, h = bh * s, ox = (size - w) / 2, oy = (size - h) / 2;
        const vt = new DOMMatrix([s, 0, 0, s, ox - l * s, oy - t * s]);
        RS.w = RS.h = size;

        rows.forEach(({ pv, en }) => {
            const i = ms.findIndex(m => m.en === en);
            if (i < 0) return;

            const A = scr(0, 0);
            A.fillStyle = '#ffffff';
            A.fillRect(0, 0, size, size);
            A.setTransform(vt);
            applyMasks(c, A, ms.slice(i), vt, 0, e.maskOp === 'chain');

            pv.width = pv.height = size;
            const x = pv.getContext('2d');
            x.clearRect(0, 0, size, size);
            x.fillStyle = '#000000';
            x.fillRect(ox, oy, w, h);
            x.drawImage(A.canvas, ox, oy, w, h, ox, oy, w, h);
        });
    }, 150);
}

function syncMaskPanel(e, multi) {
    const one = !multi && !!e;
    $('mkMulti').hidden = !(multi && selUnits().length >= 2);
    $('mkAdd').hidden = !one;
    $('mkOp').__seg.hidden = !one;
    if (one) $('mkOp').value = e.maskOp === 'chain' ? 'chain' : 'multiply';
    $('mkHint').textContent = '';

    const ul = $('mkList');
    ul.textContent = '';
    $('mkEmpty').hidden = !one || !!(e && e.masks && e.masks.length);
    if (!one) return;

    const list = entMasks(e);
    const done = () => { maskChanged(); refreshItemList(); refreshProps(); };
    const stack = maskStackPref();
    const rows = [];
    list.forEach((en, i) => {
        const li = document.createElement('li');
        li.className = 'mkrow' + (en.hide ? ' off' : '');
        li.dataset.si = i;
        li.title = 'Drag to reorder (or Alt+↑ / Alt+↓)';

        const top = document.createElement('div');
        top.className = 'mktop';
        const eye = maskButton(en.hide ? 'eyeoff' : 'eye', en.hide ? 'Turn this mask on' : 'Turn this mask off', () => { en.hide = !en.hide; done(); });
        const pv = document.createElement('canvas');
        pv.className = 'mkpv';
        if (stack && !en.hide) rows.push({ pv, en });
        else showMaskThumb(pv, en.content);
        const nm = document.createElement('span');
        nm.className = 'mkname';
        nm.innerHTML = maskIcons(en) + ' ';
        nm.appendChild(document.createTextNode(en.name || 'Mask'));
        const src = en.src ? findSource(app.cv, en.src) : null;
        nm.title = `${maskKind(en)}: ${en.name}. ` +
            (src ? `It follows ${entName(src)}. ` : '') +
            (en.link ? 'Editing it changes every item that uses it. ' : '') + 'Double-click to rename.';
        nm.ondblclick = ev => { ev.stopPropagation(); renameMaskRow(nm, en); };
        const edit = en.src
            ? maskButton('unref', 'Stop following the item: this becomes a regular copy of it', () => { unreferenceMask(e, en); refreshItemList(); refreshProps(); })
            : maskButton('edit', 'Open this mask to edit its shapes, colors and masks', () => openMask(e, en));
        const dup = maskButton('dup', 'Duplicate this mask', () => { duplicateMask(e, en.id); refreshItemList(); refreshProps(); });
        const link = en.link
            ? maskButton('unlink', 'Unlink: make this a regular mask', () => { unlinkMask(en); done(); })
            : maskButton('link', 'Save as linked mask', () => openLinkSave(e, en));
        const rm = maskButton('trash', 'Remove this mask', () => {
            removeMask(e, en.id);
            refreshItemList();
            refreshProps();
        });
        top.append(eye, pv, nm, edit, dup, link, rm);

        const bot = document.createElement('div');
        bot.className = 'mkbot';
        const inv = maskCheck('Invert', !!en.inv, v => { en.inv = v; done(); });
        inv.title = 'Swap what this mask shows and hides';
        const al = maskCheck('Use alpha', !!en.alpha, v => { en.alpha = v; done(); });
        al.title = 'Use only the transparency of the mask (for example the outline of an image), not its brightness';
        const third = en.src
            ? maskCheck('Use masks', en.useMasks !== false, v => { setRefUseMasks(e, en, v); refreshItemList(); refreshProps(); })
            : maskCheck('Lock transform', !!en.lockTransform, v => { setMaskLock(e, en, v); refreshItemList(); refreshProps(); });
        third.title = en.src
            ? 'On: the referenced item with its own masks applied. Off: the item without its masks'
            : 'Keep the mask in place on the canvas when the item moves, scales or rotates';
        bot.append(inv, al, third);

        li.append(top, bot);
        ul.appendChild(li);
    });

    makeSortable(ul, (from, to) => { moveMaskTo(e, from, to); refreshItemList(); refreshProps(); });
    if (list.length > 1) {
        $('mkHint').textContent = e.maskOp === 'chain'
            ? 'Chain: from the bottom up, each mask decides where the mask above it acts. The top mask acts on the item.'
            : 'With several masks, the item shows only where every mask is white.';
    }

    drawStackThumbs(e, rows);
}

function renameMaskRow(span, en) {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = en.name || 'Mask';
    inp.maxLength = 60;
    span.replaceWith(inp);
    inp.focus();
    inp.select();

    let done = false;
    const finish = async ok => {
        if (done) return;
        done = true;
        const v = inp.value.trim();
        if (ok && v) {
            if (en.link) await libRename(en.link, v);
            en.name = v.slice(0, 60);
            queueCommit();
        }
        refreshItemList();
        refreshProps();
    };

    inp.onkeydown = k => {
        k.stopPropagation();
        if (k.key === 'Enter') finish(true);
        if (k.key === 'Escape') finish(false);
    };
    inp.onblur = () => finish(true);
    inp.onclick = k => k.stopPropagation();
}

function maskSourceItems(e) {
    const c = app.cv, lists = sceneTree(c);
    const out = [];
    const walk = (key, depth) => (lists[key] || []).slice().reverse().forEach(x => {
        if (x === e) return;
        out.push({ label: ' '.repeat(depth) + entName(x), run: () => addItemMask(e, x).then(() => refreshProps()) });
        if (isNode(x)) walk(x.id, depth + 1);
    });
    walk('', 0);
    return out;
}

/** Items a referenced mask can follow: not the item itself, what it holds, or the groups around it. */
function refSourceItems(e) {
    const c = app.cv, lists = sceneTree(c), up = new Set(ancestors(c, e));
    const out = [];
    const walk = (key, depth) => (lists[key] || []).slice().reverse().forEach(x => {
        if (x === e) return;
        if (!up.has(x)) out.push({ label: ' '.repeat(depth) + entName(x), run: () => { addRefMask(e, x); refreshItemList(); refreshProps(); } });
        if (isNode(x)) walk(x.id, depth + 1);
    });
    walk('', 0);
    return out;
}

function addMaskMenu(e) {
    const linked = libAll().map(({ rec, scope }) => ({
        label: `${rec.name}${scope === 'global' ? ' (all designs)' : ''}`,
        run: () => { addLinkedMask(e, rec.id); refreshItemList(); refreshProps(); }
    }));
    const after = p => Promise.resolve(p).then(() => { refreshItemList(); refreshProps(); });
    const items = maskSourceItems(e);
    const refs = refSourceItems(e);

    return [
        { label: 'Rectangle', icon: 'rect', run: () => after(addShapeMask(e, 'rect')) },
        { label: 'Ellipse', icon: 'ellipse', run: () => after(addShapeMask(e, 'ellipse')) },
        { label: 'Text', icon: 'text', run: () => after(addTextMask(e)) },
        { label: 'Image…', icon: 'image', run: () => pickMaskImage(e) },
        '-',
        { label: 'From item', icon: 'dup', sub: items, on: () => items.length > 0 },
        { label: 'Referenced item', icon: 'ref', sub: refs, on: () => refs.length > 0 },
        { label: 'From linked mask', icon: 'link', sub: linked, on: () => linked.length > 0 }
    ];
}

function pickMaskImage(e) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/svg+xml,image/webp';
    inp.onchange = async () => {
        const f = inp.files[0];
        if (!f) return;
        await addImageMask(e, f);
        refreshItemList();
        refreshProps();
    };
    inp.click();
}

function openAddMask(anchor) {
    const e = selEntity();
    if (!e || entLocked(e)) return;
    openPopupMenu(anchor, addMaskMenu(e));
}

function bindMaskUI() {
    bind('mkApply', 'click', () => maskWithTop().then(() => { refreshItemList(); refreshProps(); }));
    bind('mkAdd', 'click', ev => { ev.stopPropagation(); openAddMask($('mkAdd')); });
    bind('mkOp', 'change', () => {
        const e = selEntity();
        if (!e || entLocked(e)) return;
        e.maskOp = $('mkOp').value === 'chain' ? 'chain' : 'multiply';
        maskChanged();
        refreshProps();
    });
}

function openLinkSave(e, en) {
    const dlg = $('lmSaveDlg');
    $('lmName').value = en.name || 'Mask';
    $('lmScope').value = 'local';
    dlg.returnValue = '';

    dlg.onclose = async () => {
        if (dlg.returnValue !== 'ok') return;

        const name = $('lmName').value.trim() || 'Mask';
        const scope = $('lmScope').value;
        const rec = { id: uid(), name: name.slice(0, 60), content: en.content, rel: en.rel.slice() };
        if (en.src && scope === 'local') {
            rec.src = en.src;
            rec.srcRel = en.srcRel;
            rec.useMasks = en.useMasks !== false;
        } else if (en.src) {
            en.rel = mmul(minv(frameOf(app.cv, e)), entryMatrix(app.cv, e, en));
            rec.rel = en.rel.slice();
            en.src = null;
            en.srcRel = null;
        }
        await libSave(rec, scope);
        en.link = rec.id;
        en.name = rec.name;

        queueCommit();
        refreshItemList();
        refreshProps();
        toast(`Saved linked mask "${rec.name}".`);
    };

    dlg.showModal();
    $('lmName').select();
}
