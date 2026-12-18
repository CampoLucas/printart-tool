const hasSel = () => !!(app.cv && app.cv.getActiveObject() && !isProxy(app.cv.getActiveObject()));
const selOk = () => { const e = selEntity(); return !!e && !entLocked(e); };
const soon = label => ({ label, soon: true });
const toggleInput = id => () => $(id).click();
const checked = id => () => $(id).checked;

function themeMode() {
    return loadPrefs().theme || 'dark';
}

function setThemeMode(m) {
    applyTheme(m);
    savePrefs({ theme: m });
    syncThemeButton();
    drawBack();
    drawGuides();
    if (app.cv) app.cv.requestRenderAll();
}

function syncThemeButton() {
    const light = isLight();
    setIcon($('themeBtn'), light ? 'moon' : 'sun');
    $('themeBtn').title = light ? 'Switch to dark theme' : 'Switch to light theme';
}

function selectAll() {
    const c = app.cv;
    exitGroup(true);
    selectLeaves(c.getObjects().filter(o => o.name !== '__bg' && !isProxy(o) && o.selectable !== false));
}

function deselect() {
    app.cv.discardActiveObject();
    onSel();
    app.cv.requestRenderAll();
}

function toggleSelLock() {
    const e = selEntity();
    if (!e) return;

    if (isNode(e)) setNodeLock(e, !e.locked);
    else setLock(e, !e.locked);

    app.cv.requestRenderAll();
    queueCommit();
    refreshProps();
}

function toggleSelHide() {
    const e = selEntity();
    if (!e) return;

    e.visible = e.visible === false;
    if (e.visible === false) app.cv.discardActiveObject();
    applyFlags();

    app.cv.requestRenderAll();
    queueCommit();
    onSel();
}

const MENUS = [
    ['File', [
        { label: 'New design…', key: 'Ctrl+Alt+N', run: () => openNewDesign() },
        { label: 'Open design…', key: 'Ctrl+O', run: () => $('projFile').click() },
        { label: 'Save design', key: 'Ctrl+S', run: () => saveDesign() },
        { label: 'Duplicate design', run: () => duplicateDesign() },
        soon('Recent'),
        '-',
        { label: 'Import image…', key: 'Ctrl+I', run: () => $('imgFile').click() },
        { label: 'Export', sub: [
            { label: 'PNG…', run: () => openExport('png') },
            { label: 'JPG…', run: () => openExport('jpg') },
            { label: 'SVG…', run: () => openExport('svg') },
            { label: 'PDF…', run: () => openExport('pdf') },
            '-',
            { label: 'Cut line (SVG)', run: () => exportCutLine(), on: () => !$('cutLine').disabled }
        ] }
    ]],
    ['Edit', [
        { label: 'Undo', key: 'Ctrl+Z', run: () => undo(), on: () => app.hi > 0 },
        { label: 'Redo', key: 'Ctrl+Shift+Z', run: () => redo(), on: () => app.hi < app.hist.length - 1 },
        '-',
        { label: 'Cut', key: 'Ctrl+X', run: () => copySelection(true), on: hasSel },
        { label: 'Copy', key: 'Ctrl+C', run: () => copySelection(false), on: hasSel },
        { label: 'Paste', key: 'Ctrl+V', run: () => pasteClipboard(), on: () => !!app.clip },
        { label: 'Duplicate', key: 'Ctrl+D', run: () => duplicateSelected(), on: hasSel },
        { label: 'Delete', key: 'Del', run: () => deleteSelected(), on: hasSel },
        '-',
        { label: 'Design settings…', run: () => openDesignSettings(), on: () => !app.levels.length },
        soon('Preferences…')
    ]],
    ['Design', [
        { label: 'Side', on: () => app.cur.opts.sides.length > 1, subFn: () => app.cur.opts.sides.map(s => ({
            label: s.name, run: () => withStageLoading(() => setSide(s.id)), check: () => app.cur.opts.side === s.id
        })) },
        { label: 'Add side', run: () => addSideUI(), on: () => app.cur.opts.sides.length < MAX_SIDES },
        '-',
        { label: 'Background fill', run: toggleInput('bgOn'), check: checked('bgOn') },
        { label: 'Canvas size…', run: () => openCanvasSize(), on: () => !app.levels.length },
        { label: 'Design size…', run: () => openDesignSize(), on: () => !app.levels.length }
    ]],
    ['Layer', [
        { label: 'Pen', key: 'P', run: () => setTool('pen'), check: () => app.tool === 'pen' },
        { label: 'Pencil', key: 'N', run: () => setTool('pencil'), check: () => app.tool === 'pencil' },
        { label: 'Edit points', key: 'A', run: () => setTool('node'), check: () => app.tool === 'node' },
        { label: 'Convert to path', run: () => convertSelectedToPath(), on: () => canConvertToPath(app.cv.getActiveObject()) },
        '-',
        { label: 'Add text', key: 'T', run: () => addText() },
        { label: 'Add shape', sub: [
            { label: 'Rectangle', key: 'R', run: () => addShape('rect') },
            { label: 'Ellipse', key: 'E', run: () => addShape('ellipse') },
            { label: 'Triangle', run: () => addShape('tri') },
            { label: 'Polygon', run: () => addShape('polygon') },
            { label: 'Star', run: () => addShape('star') },
            { label: 'Laurel wreath', run: () => addShape('laurel') },
            { label: 'Sparkle', run: () => addShape('sparkle') }
        ] },
        { label: 'Add glow', run: () => addGlow() },
        { label: 'Import image…', run: () => $('imgFile').click() },
        { label: 'Replace image…', run: () => $('imgReplaceFile').click(), on: () => !!replaceTarget() },
        { label: 'New group', run: () => newEmptyGroup() },
        '-',
        { label: 'Group', key: 'Ctrl+G', run: () => groupSelection(), on: hasSel },
        { label: 'Ungroup', key: 'Ctrl+Shift+G', run: () => ungroupSelection(), on: () => isNode(selEntity()) },
        { label: 'Arrange', on: selOk, sub: [
            { label: 'Bring to front', run: () => reorder('front') },
            { label: 'Bring forward', run: () => reorder('up') },
            { label: 'Send backward', run: () => reorder('down') },
            { label: 'Send to back', run: () => reorder('back') }
        ] },
        { label: 'Add mask', on: selOk, subFn: () => addMaskMenu(selEntity()) },
        { label: 'Mask with top item', run: () => maskWithTop().then(() => { refreshItemList(); refreshProps(); }), on: () => selUnits().length >= 2 },
        '-',
        { label: 'Lock', run: toggleSelLock, on: () => !!selEntity(), check: () => !!(selEntity() && selEntity().locked) },
        {
            label: 'Lock transform', run: () => setTransformLock(!selUnits().every(xformLocked)), on: hasSel,
            check: () => hasSel() && selUnits().every(xformLocked)
        },
        { label: 'Hide', run: toggleSelHide, on: () => !!selEntity() }
    ]],
    ['Select', [
        { label: 'Select all', key: 'Ctrl+A', run: selectAll },
        { label: 'Deselect', key: 'Ctrl+Shift+A', run: deselect, on: hasSel },
        soon('Invert selection'),
        soon('Select by type')
    ]],
    ['View', [
        { label: 'Zoom in', key: 'Ctrl+=', run: () => zoomTo(app.v.ppm * 1.25) },
        { label: 'Zoom out', key: 'Ctrl+-', run: () => zoomTo(app.v.ppm / 1.25) },
        { label: 'Fit', key: 'Ctrl+0', run: fitView },
        { label: 'Actual size', key: 'Ctrl+1', run: () => zoomTo(96 / 25.4) },
        '-',
        { label: 'Safe area', run: toggleInput('gSafe'), check: checked('gSafe') },
        { label: 'Bleed & trim', run: toggleInput('gBleed'), check: checked('gBleed'), on: () => !$('gBleedL').hidden },
        { label: 'Mockup', run: toggleInput('gMock'), check: checked('gMock'), on: () => app.cur.opts.mockup.kind !== 'none' },
        { label: 'Grid', key: "Ctrl+'", run: toggleInput('gGrid'), check: checked('gGrid') },
        { label: 'Snap to items', run: toggleInput('snapObj'), check: checked('snapObj') },
        { label: 'Snap to grid', run: toggleInput('snapGrid'), check: checked('snapGrid') },
        { label: 'Show masks below in mask previews', run: () => toggleMaskStack(), check: maskStackPref },
        soon('Rulers'),
        '-',
        { label: 'Theme', sub: [
            { label: 'Dark', run: () => setThemeMode('dark'), check: () => themeMode() === 'dark' },
            { label: 'Light', run: () => setThemeMode('light'), check: () => themeMode() === 'light' },
            { label: 'System', run: () => setThemeMode('system'), check: () => themeMode() === 'system' }
        ] }
    ]],
    ['Help', [
        { label: 'Keyboard shortcuts', key: '?', run: () => openHelp() },
        { label: 'About ' + APP.name, run: () => openAbout() }
    ]]
];

const SHORTCUTS = [
    ['Undo / redo', 'Ctrl+Z / Ctrl+Shift+Z'],
    ['Save / open design', 'Ctrl+S / Ctrl+O'],
    ['Import image', 'Ctrl+I'],
    ['Duplicate / delete', 'Ctrl+D / Del'],
    ['Copy / cut / paste', 'Ctrl+C / Ctrl+X / Ctrl+V'],
    ['Reorder a row in a list', 'Drag, or Alt+↑ / Alt+↓'],
    ['Add to / extend the list selection', 'Ctrl+click / Shift+click'],
    ['Group / ungroup', 'Ctrl+G / Ctrl+Shift+G'],
    ['Select all / deselect', 'Ctrl+A / Ctrl+Shift+A'],
    ['Add text / rectangle / ellipse', 'T / R / E'],
    ['Select tool, leave edit modes', 'V / Esc'],
    ['Pen: click for corners, drag for curves', 'P (Shift: 45°, Alt: one handle)'],
    ['Pen: close / finish / remove last point', 'Click first point / Enter or Esc / Backspace'],
    ['Pencil (end near the start to close)', 'N'],
    ['Edit points (double-click a drawn shape)', 'A'],
    ['Edit points: add / corner-smooth / delete', 'Double-click a line / Alt-click a point / Del'],
    ['Move selection', 'Arrows: one step of the unit (Shift: 4 steps)'],
    ['Zoom in / out / fit / 100%', 'Ctrl+= / Ctrl+- / Ctrl+0 / Ctrl+1'],
    ['Pan', 'Space + drag, or middle mouse'],
    ['Skip snapping', 'Hold Alt while dragging'],
    ['Open the menu bar', 'F10']
];

function openHelp() {
    const dl = $('helpKeys');
    dl.textContent = '';
    SHORTCUTS.forEach(([a, b]) => {
        const dt = document.createElement('dt');
        dt.textContent = a;
        const dd = document.createElement('dd');
        dd.textContent = b;
        dl.append(dt, dd);
    });
    $('helpDlg').showModal();
}

function openAbout() {
    $('aboutText').textContent = `${APP.name}: a print design tool for stickers, pins, t-shirts and other printed goods.`;
    $('aboutDlg').showModal();
}

let openTop = null;

function closeMenus() {
    document.querySelectorAll('.menu.popup').forEach(m => m.remove());
    if (openTop) {
        openTop.classList.remove('open');
        const m = openTop.querySelector(':scope > .menu');
        if (m) m.remove();
        openTop.firstChild.setAttribute('aria-expanded', 'false');
        openTop = null;
    }
}

/** Builds one menu list. Items: { label, key, run, on, check, sub, subFn, soon, icon } or '-'. */
function buildMenu(items) {
    const ul = document.createElement('ul');
    ul.className = 'menu';
    ul.setAttribute('role', 'menu');

    items.forEach(it => {
        const li = document.createElement('li');
        if (it === '-') {
            li.className = 'sep';
            li.setAttribute('role', 'separator');
            ul.appendChild(li);
            return;
        }

        li.setAttribute('role', 'none');
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', it.check ? 'menuitemcheckbox' : 'menuitem');
        const on = !it.soon && (!it.on || it.on());
        b.disabled = !on;
        const ck = it.check ? it.check() : false;
        if (it.check) b.setAttribute('aria-checked', String(ck));
        b.innerHTML = `<span class="ck">${ck ? icon('check') : it.icon ? icon(it.icon) : ''}</span><span class="lb"></span>` +
            (it.soon ? '<span class="soon">Soon</span>' : '') +
            (it.key ? `<span class="kb">${it.key}</span>` : '') +
            (it.sub || it.subFn ? icon('chevr') : '');
        b.querySelector('.lb').textContent = it.label;
        if (it.soon) b.title = 'Coming soon';

        const sub = it.sub || it.subFn;
        if (sub) {
            b.setAttribute('aria-haspopup', 'menu');
            const open = () => {
                if (b.disabled) return;
                li.parentNode.querySelectorAll(':scope > li.open').forEach(x => { if (x !== li) { x.classList.remove('open'); const m = x.querySelector('.menu'); if (m) m.remove(); } });
                if (li.classList.contains('open')) return;
                li.classList.add('open');
                const m = buildMenu(it.subFn ? it.subFn() : it.sub);
                li.appendChild(m);
                fitMenu(m);
            };
            b.onmouseenter = open;
            b.onclick = ev => { ev.stopPropagation(); open(); const f = li.querySelector('.menu button:not(:disabled)'); if (f) f.focus(); };
            b.__open = open;
        } else {
            b.onmouseenter = () => {
                li.parentNode.querySelectorAll(':scope > li.open').forEach(x => { x.classList.remove('open'); const m = x.querySelector('.menu'); if (m) m.remove(); });
            };
            b.onclick = ev => {
                ev.stopPropagation();
                closeMenus();
                if (it.run) it.run();
            };
        }

        li.appendChild(b);
        ul.appendChild(li);
    });

    ul.addEventListener('keydown', menuKeys);
    return ul;
}

function fitMenu(m) {
    const r = m.getBoundingClientRect();
    if (r.right > window.innerWidth - 4) {
        if (m.parentNode.closest('.menu')) { m.style.left = 'auto'; m.style.right = '100%'; }
        else { m.style.left = 'auto'; m.style.right = '0'; }
    }
    if (r.bottom > window.innerHeight - 4) m.style.top = Math.max(4 - r.top, window.innerHeight - 4 - r.bottom) + 'px';
}

function menuKeys(e) {
    const ul = e.currentTarget;
    const items = [...ul.querySelectorAll(':scope > li > button:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    if (i < 0 && !['Escape'].includes(e.key)) return;

    if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'ArrowRight' && items[i].__open) {
        e.preventDefault(); e.stopPropagation();
        items[i].__open();
        const f = items[i].parentNode.querySelector('.menu button:not(:disabled)');
        if (f) f.focus();
    } else if (e.key === 'ArrowLeft' && ul.parentNode.closest('.menu')) {
        e.preventDefault(); e.stopPropagation();
        const li = ul.parentNode;
        li.classList.remove('open');
        li.querySelector('button').focus();
        ul.remove();
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && openTop) {
        e.preventDefault(); e.stopPropagation();
        const tops = [...$('menubar').children];
        const n = tops[(tops.indexOf(openTop) + (e.key === 'ArrowRight' ? 1 : -1) + tops.length) % tops.length];
        openTopMenu(n, true);
    } else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        const top = openTop;
        closeMenus();
        if (top) top.firstChild.focus();
    }
}

function openTopMenu(mb, focus) {
    if (openTop === mb) return;
    closeMenus();

    openTop = mb;
    mb.classList.add('open');
    const old = mb.querySelector('.menu');
    if (old) old.remove();
    const m = buildMenu(mb.__items);
    mb.appendChild(m);
    mb.firstChild.setAttribute('aria-expanded', 'true');

    if (focus) {
        const f = m.querySelector('button:not(:disabled)');
        if (f) f.focus();
    }
}

/** A dropdown of menu items next to any button (used by Add mask). */
function openPopupMenu(anchor, items) {
    closeMenus();

    const m = buildMenu(items);
    m.classList.add('popup');
    m.style.position = 'fixed';
    document.body.appendChild(m);

    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y - 4 };
    m.style.top = Math.max(4, Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 4)) + 'px';
    m.style.left = Math.max(4, Math.min(r.left, window.innerWidth - m.offsetWidth - 4)) + 'px';

    const f = m.querySelector('button:not(:disabled)');
    if (f) f.focus();
}

function bindMenuBar() {
    const bar = $('menubar');
    MENUS.forEach(([label, items]) => {
        const mb = document.createElement('div');
        mb.className = 'mb';
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.setAttribute('role', 'menuitem');
        b.setAttribute('aria-haspopup', 'menu');
        b.setAttribute('aria-expanded', 'false');
        mb.__items = items;

        b.onclick = ev => {
            ev.stopPropagation();
            if (openTop === mb) closeMenus();
            else openTopMenu(mb, ev.detail === 0);
        };
        b.onmouseenter = () => { if (openTop && openTop !== mb) openTopMenu(mb, false); };
        b.onkeydown = ev => {
            if (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openTopMenu(mb, true); }
            else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
                ev.preventDefault();
                const tops = [...bar.children];
                tops[(tops.indexOf(mb) + (ev.key === 'ArrowRight' ? 1 : -1) + tops.length) % tops.length].firstChild.focus();
            }
        };

        mb.appendChild(b);
        bar.appendChild(mb);
    });

    document.addEventListener('click', closeMenus);
    window.addEventListener('blur', closeMenus);
    window.addEventListener('resize', closeMenus);
    document.querySelectorAll('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
    bind('themeBtn', 'click', () => setThemeMode(isLight() ? 'dark' : 'light'));
    syncThemeButton();
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
        if (themeMode() === 'system') setThemeMode('system');
    });
    document.addEventListener('keydown', menuShortcuts);
}

function typing(e) {
    const act = app.cv && app.cv.getActiveObject();
    return e.target.matches('input, select, textarea') || (act && act.isEditing) || !!document.querySelector('dialog[open]');
}

/** Shortcuts added with the menu bar. Older ones (undo, duplicate, group…) are in bindUI(). */
function menuShortcuts(e) {
    if (e.key === 'F10') {
        e.preventDefault();
        openTopMenu($('menubar').firstChild, true);
        return;
    }
    if (typing(e)) return;

    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    const run = fn => { e.preventDefault(); fn(); };
    if (mod && !e.shiftKey && key === 's') run(saveDesign);
    else if (mod && key === 'o') run(() => $('projFile').click());
    else if (mod && key === 'i') run(() => $('imgFile').click());
    else if (mod && e.altKey && key === 'n') run(openNewDesign);
    else if (mod && !e.shiftKey && key === 'a') run(selectAll);
    else if (mod && key === 'c') run(() => copySelection(false));
    else if (mod && key === 'x') run(() => copySelection(true));
    else if (mod && key === 'v') run(pasteClipboard);
    else if (mod && e.shiftKey && key === 'a') run(deselect);
    else if (mod && (key === '=' || key === '+')) run(() => zoomTo(app.v.ppm * 1.25));
    else if (mod && key === '-') run(() => zoomTo(app.v.ppm / 1.25));
    else if (mod && key === '0') run(fitView);
    else if (mod && key === '1') run(() => zoomTo(96 / 25.4));
    else if (mod && key === "'") run(toggleInput('gGrid'));
    else if (mod || e.altKey) return;
    else if (key === 't') run(addText);
    else if (key === 'r') run(() => addShape('rect'));
    else if (key === 'e') run(() => addShape('ellipse'));
    else if (key === 'v') run(selectTool);
    else if (key === 'p') run(() => setTool('pen'));
    else if (key === 'n') run(() => setTool('pencil'));
    else if (key === 'a') run(() => setTool('node'));
    else if (key === '?') run(openHelp);
}

function selectTool() {
    if (app.imgEdit) exitImageEdit();
    toggleLibPop(false);
    setTool('select');
}
