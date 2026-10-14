function readOpts() {
    readCanvasFields('cn', app.cur.opts);
    sanitizeOpts(app.cur);
}

function syncOptUI() {
    const d = app.cur, o = d.opts, g = geo(d);

    writeCanvasFields('cn', o);
    syncUnits($('app'), o);
    setLen($('gridSize'), app.settings.gridSize, o);
    renderSides();

    $('gMockL').hidden = o.mockup.kind === 'none';
    $('gBleedL').hidden = !(g.bleed > 0) && !g.diecut;
    $('expBleedL').hidden = !(g.bleed > 0);
    $('cutLine').disabled = g.diecut;

    syncBgUI();
}

function syncBgUI() {
    const b = getBg();
    $('bgOn').checked = !!b;
    if (b) syncPaint('bgColor', paintOf(b, 'fill', '#ffffff'));
}

/** Side switch of the canvas panel: one button per side; double-click a side to rename it. */
function renderSides() {
    const d = app.cur, o = d.opts, seg = $('sideSeg');
    seg.textContent = '';
    o.sides.forEach(s => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = s.name;
        b.title = 'Double-click to rename';
        b.setAttribute('aria-pressed', String(s.id === o.side));
        b.onclick = () => withStageLoading(() => setSide(s.id));
        b.ondblclick = () => editSideName(s.id);
        seg.appendChild(b);
    });

    $('sideRemove').disabled = o.sides.length < 2;
    $('sideAdd').disabled = o.sides.length >= MAX_SIDES;
}

/** Turns a side button into a text field; Enter or leaving it renames the side, Esc cancels. */
function editSideName(id) {
    const d = app.cur, i = d.opts.sides.findIndex(s => s.id === id);
    const b = $('sideSeg').children[i];
    if (!b) return;

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.maxLength = 40;
    inp.value = d.opts.sides[i].name;
    inp.setAttribute('aria-label', 'Side name');
    let done = false;
    const finish = ok => {
        if (done) return;
        done = true;
        if (ok && renameSide(d, id, inp.value)) {
            refreshExpInfo();
            queueCommit();
        }
        renderSides();
    };
    inp.onkeydown = e => {
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
        e.stopPropagation();
    };
    inp.onblur = () => finish(true);

    b.replaceWith(inp);
    inp.focus();
    inp.select();
}

async function addSideUI() {
    if (app.levels.length) await exitAllMasks();
    flushCommit();

    const id = insertSide(app.cur);
    if (!id) {
        toast(`A canvas can have at most ${MAX_SIDES} sides.`, true);
        return;
    }
    await withStageLoading(() => setSide(id));
    editSideName(id);
}

/** Removes the open side: opens a neighbor first, so the removal is one undo step there. */
async function removeSideUI() {
    const d = app.cur, o = d.opts;
    if (o.sides.length < 2) return;

    const i = o.sides.findIndex(s => s.id === o.side), gone = o.sides[i];
    await withStageLoading(() => setSide(o.sides[i ? i - 1 : 1].id));
    if (!deleteSide(d, gone.id)) return;

    syncOptUI();
    refreshExpInfo();
    queueCommit();
    toast(`Removed the side "${gone.name}". Undo brings it back.`);
}

function geometryChanged() {
    const view = () => JSON.stringify(geo(app.cur)) + JSON.stringify(mockupBox(app.cur.opts, geo(app.cur)));
    const before = view();

    readOpts();
    syncOptUI();
    syncBg();
    refreshCurves();

    if (view() !== before) app.ppm = null;
    applyView();
    refreshExpInfo();
    queueCommit();
}

async function setSide(s) {
    if (app.levels.length) await exitAllMasks();
    flushCommit();
    if (app.cur.opts.side === s || !app.cur.opts.sides.some(x => x.id === s)) return;

    app.cur.opts.side = s;
    syncOptUI();
    await restore(app.cur.sides[sideKey()]);
    resetHistory();
    applyView();
    refreshExpInfo();
    scheduleSave();
}
