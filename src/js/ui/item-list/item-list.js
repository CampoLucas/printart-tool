function startRename(span, e) {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = entName(e).replace(/^"|"$/g, '');
    input.maxLength = 60;
    span.replaceWith(input);
    input.focus();
    input.select();

    let done = false;
    const finish = ok => {
        if (done) return;
        done = true;
        const v = input.value.trim();
        if (ok) {
            if (!isNode(e) && isText(e)) {
                e.customName = !!v;
                e.name = v ? v.slice(0, 60) : 'Text';
            } else if (v) {
                e.name = v.slice(0, 60);
            }
            queueCommit();
        }
        refreshItemList();
        refreshProps();
    };

    input.addEventListener('keydown', k => {
        k.stopPropagation();
        if (k.key === 'Enter') finish(true);
        else if (k.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', k => k.stopPropagation());
}

function dropZone(li, ev, node) {
    const r = li.getBoundingClientRect();
    const y = (ev.clientY - r.top) / r.height;
    if (node && y > 0.25 && y < 0.75) return 'into';
    return y < 0.5 ? 'above' : 'below';
}

function rowButton(name, title, fn) {
    const b = document.createElement('button');
    b.className = 'ib';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = icon(name);
    b.onclick = ev => { ev.stopPropagation(); fn(); };
    return b;
}

function maskChip(e, en) {
    const ch = document.createElement('span');
    ch.className = 'chip' + (en.hide ? ' off' : '') + (en.link || en.src ? ' linked' : '');
    ch.innerHTML = maskIcons(en);
    ch.title = `${maskKind(en)}: ${en.name || 'Mask'}${en.inv ? ' (inverted)' : ''}. Click to select the item, click again to open the mask. Drag onto another item to copy it there.`;
    ch.draggable = true;

    ch.ondragstart = ev => {
        ev.stopPropagation();
        app.dragMask = { e, en };
        ev.dataTransfer.effectAllowed = 'copy';
        ev.dataTransfer.setData('text/plain', 'mask');
    };
    ch.ondragend = () => { app.dragMask = null; clearDropMarks(); };
    ch.onclick = ev => {
        ev.stopPropagation();
        if (selEntity() === e) {
            openMask(e, en);
            return;
        }
        selectEntity(e);
        const panel = $('maskPanel');
        if (panel) panel.scrollIntoView({ block: 'nearest' });
    };

    return ch;
}

/** Click on a row: select it; Ctrl/Cmd adds or removes it; Shift selects the range from the last click. */
function rowClick(e, ev) {
    const c = app.cv;
    const empty = isNode(e) && !leavesOf(c, e).length;

    if (empty && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
        c.discardActiveObject();
        app.enter = e.id;
        app.listAnchor = e;
        updateEnterBar();
        onSel();
        c.requestRenderAll();
        return;
    }

    if (ev.shiftKey && app.listAnchor && (app.listOrder || []).includes(app.listAnchor)) {
        const order = app.listOrder, a = order.indexOf(app.listAnchor), b = order.indexOf(e);
        const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
        selectEntities(range.filter(x => !range.some(y => y !== x && isNode(y) && ancestors(c, x).includes(y))));
        return;
    }

    if (ev.ctrlKey || ev.metaKey) {
        const units = selUnits();
        const next = units.includes(e) ? units.filter(u => u !== e) : units.concat(e);
        app.listAnchor = e;
        selectEntities(next);
        return;
    }

    app.listAnchor = e;
    if (selEntity() === e && (app.enter || null) === (e.gid || null)) return;
    selectEntity(e);
}

function rowMenu(e, ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (!selUnits().includes(e) && !(isNode(e) && !leavesOf(app.cv, e).length)) selectEntity(e);

    const many = selUnits().length > 1;
    const node = isNode(e);
    const nm = ev.currentTarget.querySelector('.nm');
    openPopupMenu({ x: ev.clientX, y: ev.clientY }, [
        { label: 'Rename', run: () => { if (nm) startRename(nm, e); }, on: () => !entLocked(e) && !many },
        { label: 'Duplicate', key: 'Ctrl+D', run: () => duplicateSelected(), on: () => hasSel() },
        { label: 'Delete', key: 'Del', run: () => (many ? deleteSelected() : deleteEntity(e)), on: () => !entLocked(e) },
        '-',
        { label: 'Copy', key: 'Ctrl+C', run: () => copySelection(false), on: () => hasSel() },
        { label: 'Cut', key: 'Ctrl+X', run: () => copySelection(true), on: () => hasSel() },
        { label: 'Paste', key: 'Ctrl+V', run: () => pasteClipboard(), on: () => !!app.clip },
        '-',
        { label: 'Group', key: 'Ctrl+G', run: () => groupSelection(), on: () => hasSel() },
        { label: 'Ungroup', key: 'Ctrl+Shift+G', run: () => ungroupSelection(), on: () => node && !!leavesOf(app.cv, e).length },
        { label: 'New group', run: () => newEmptyGroup() },
        '-',
        { label: e.locked ? 'Unlock' : 'Lock', run: () => { if (node) setNodeLock(e, !e.locked); else setLock(e, !e.locked); app.cv.requestRenderAll(); queueCommit(); refreshProps(); } },
        { label: 'Lock transform', check: () => !!e.lockTransform, run: () => setTransformLock(!e.lockTransform, many ? null : [e]) },
        { label: e.visible === false ? 'Show' : 'Hide', run: () => { e.visible = e.visible === false; applyFlags(); app.cv.requestRenderAll(); queueCommit(); onSel(); } },
        { label: 'Add mask', on: () => !many && !entLocked(e), subFn: () => addMaskMenu(e) }
    ]);
}

function entRow(e, depth, units, active) {
    const c = app.cv;
    const node = isNode(e);
    const li = document.createElement('li');
    const empty = node && !leavesOf(c, e).length;
    const on = units.includes(e) || (!node && active.includes(e) && !units.some(u => isNode(u) && ancestors(c, e).includes(u)));
    li.className = 'item' + (on ? ' on' : '') + (empty && app.enter === e.id ? ' on' : '');
    li.style.paddingLeft = 4 + depth * 14 + 'px';
    li.tabIndex = 0;
    li.__ent = e;

    const parts = [];
    if (node) {
        parts.push(rowButton(e.open ? 'chevd' : 'chevr', e.open ? 'Collapse group' : 'Expand group', () => {
            e.open = !e.open;
            refreshItemList();
            queueCommit();
        }));
    }
    parts.push(rowButton(e.visible === false ? 'eyeoff' : 'eye', e.visible === false ? 'Show item' : 'Hide item', () => {
        e.visible = e.visible === false;
        applyFlags();
        c.requestRenderAll();
        queueCommit();
        onSel();
    }));

    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = node ? 'GRP' : itemTag(e);
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = entName(e) + (empty ? ' (empty)' : '');
    nm.title = 'Double-click to rename';
    nm.ondblclick = ev => { ev.stopPropagation(); if (!entLocked(e)) startRename(nm, e); };
    parts.push(tag, nm);
    entMasks(e).forEach(en => { if (en.content) parts.push(maskChip(e, en)); });

    const xb = rowButton(e.lockTransform ? 'xlock' : 'move', e.lockTransform ? 'Unlock transform' : 'Lock transform (no moving, scaling or rotating)', () => {
        setTransformLock(!e.lockTransform, [e]);
    });
    xb.setAttribute('aria-pressed', String(!!e.lockTransform));
    parts.push(xb);
    parts.push(rowButton(e.locked ? 'lock' : 'unlock', e.locked ? 'Unlock item' : 'Lock item', () => {
        if (node) setNodeLock(e, !e.locked);
        else setLock(e, !e.locked);
        c.requestRenderAll();
        queueCommit();
    }));
    li.append(...parts);

    li.draggable = true;
    li.ondragstart = ev => {
        app.dragObj = e;
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', 'item');
        li.classList.add('dragging');
    };
    li.ondragend = () => { app.dragObj = null; clearDropMarks(); };
    li.ondragover = ev => {
        if (app.dragMask) {
            if (app.dragMask.e === e || entLocked(e)) return;
            ev.preventDefault();
            li.classList.add('over-into');
            return;
        }
        if (!app.dragObj || app.dragObj === e) return;
        ev.preventDefault();
        const z = dropZone(li, ev, node);
        li.classList.toggle('over-top', z === 'above');
        li.classList.toggle('over-bottom', z === 'below');
        li.classList.toggle('over-into', z === 'into');
    };
    li.ondragleave = () => li.classList.remove('over-top', 'over-bottom', 'over-into');
    li.ondrop = ev => {
        ev.preventDefault();
        if (app.dragMask) {
            const m = app.dragMask;
            app.dragMask = null;
            clearDropMarks();
            copyMaskTo(e, m.en);
            selectEntity(e);
            toast(`Copied the mask to ${entName(e)}.`);
            return;
        }
        const d = app.dragObj;
        if (d && d !== e) dropItem(d, e, dropZone(li, ev, node));
    };

    li.onclick = ev => rowClick(e, ev);
    li.oncontextmenu = ev => rowMenu(e, ev);
    li.onkeydown = ev => {
        if (ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
            ev.preventDefault();
            ev.stopPropagation();
            if (selEntity() !== e) selectEntity(e);
            app.listFocus = e;
            reorder(ev.key === 'ArrowUp' ? 'up' : 'down');
        } else if (ev.key === 'Enter') {
            ev.preventDefault();
            rowClick(e, ev);
        }
    };

    return [li];
}

function refreshItemList() {
    const c = app.cv, ul = $('items');
    ul.textContent = '';
    const lists = sceneTree(c);
    const top = lists[''] || [];
    app.listOrder = [];

    if (!top.length) {
        const li = document.createElement('li');
        li.className = 'empty';
        li.textContent = 'No items yet. Use the toolbar to add text, a shape or an image.';
        ul.appendChild(li);
        return;
    }

    const active = c.getActiveObjects();
    const units = selUnits();
    const walk = (list, depth) => {
        list.slice().reverse().forEach(e => {
            app.listOrder.push(e);
            entRow(e, depth, units, active).forEach(li => ul.appendChild(li));
            if (isNode(e) && e.open) walk(lists[e.id] || [], depth + 1);
        });
    };
    walk(top, 0);

    if (app.listFocus) {
        const li = [...ul.children].find(x => x.__ent === app.listFocus);
        app.listFocus = null;
        if (li) li.focus();
    }
}
