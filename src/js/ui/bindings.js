function bind(id, evt, fn) {
    $(id).addEventListener(evt, fn);
}

/** Copies the settings inputs (snapping, grid, align target, export bleed) into app.settings. */
function readSettings() {
    const s = app.settings;
    s.snapItems = $('snapObj').checked;
    s.snapGrid = $('snapGrid').checked;
    s.grid = $('gGrid').checked;
    s.gridSize = Math.max(0.5, getLen($('gridSize'), s.gridSize));
    s.alignTo = $('alignTo').value;
    s.exportBleed = $('expBleed').checked;
}

function bindUI() {
    const cv = app.cv;
    segmentizeAll();
    buildCanvasFields($('cnFields'), 'cn', false);

    bind('toolSelect', 'click', selectTool);
    bind('toolPen', 'click', () => setTool('pen'));
    bind('toolPencil', 'click', () => setTool('pencil'));
    bind('toolNode', 'click', () => setTool('node'));
    bind('nodeDone', 'click', () => setTool('select'));
    bind('addPoly', 'click', () => addShape('polygon'));
    bind('undo', 'click', undo);
    bind('redo', 'click', redo);
    bind('newDesign', 'click', openNewDesign);
    bind('dupDesign', 'click', duplicateDesign);
    bind('addText', 'click', addText);
    bind('addRect', 'click', () => addShape('rect'));
    bind('addEllipse', 'click', () => addShape('ellipse'));
    bind('addTri', 'click', () => addShape('tri'));
    bind('addStar', 'click', () => addShape('star'));
    bind('addLaurel', 'click', () => addShape('laurel'));
    bind('addSparkle', 'click', () => addShape('sparkle'));
    bind('addGlow', 'click', addGlow);
    bind('addImage', 'click', () => $('imgFile').click());
    bind('imgFile', 'change', async e => { await addFiles([...e.target.files]); e.target.value = ''; });

    canvasFieldIds('cn').forEach(id => bind(id, 'change', geometryChanged));
    bind('sideAdd', 'click', addSideUI);
    bind('sideRename', 'click', () => editSideName(app.cur.opts.side));
    bind('sideRemove', 'click', removeSideUI);

    bind('bgOn', 'change', () => {
        setBg($('bgOn').checked, paintField('bgColor').value());
        cv.requestRenderAll();
        queueCommit();
    });
    ['bgColor', 'tFill', 'tStroke', 'sFill', 'sStroke', 'oC', 'glColor'].forEach(paintField);
    bind('gSafe', 'change', () => { app.guides.safe = $('gSafe').checked; drawGuides(); });
    bind('gBleed', 'change', () => { app.guides.bleed = $('gBleed').checked; drawGuides(); });
    bind('gMock', 'change', () => { app.guides.mock = $('gMock').checked; app.ppm = null; applyView(); });
    readSettings();
    ['gGrid', 'gridSize', 'snapObj', 'snapGrid', 'alignTo', 'expBleed'].forEach(id => bind(id, 'input', () => {
        readSettings();
        drawGuides();
    }));

    bind('zIn', 'click', () => zoomTo(app.v.ppm * 1.25));
    bind('zPct', 'change', () => zoomTo(clamp(num($('zPct'), 100), 1, 6000) / 100 * (96 / 25.4)));
    bind('zOut', 'click', () => zoomTo(app.v.ppm / 1.25));
    bind('zFit', 'click', fitView);
    bind('z100', 'click', () => zoomTo(96 / 25.4));

    const len = (id, def) => getLen($(id), def, null, true);
    bind('pX', 'change', () => withSel(o => {
        const g = geo(app.cur), r = o.getBoundingRect(true, true);
        o.left += (len('pX', 0) + g.cw / 2) * K - (r.left + r.width / 2);
    }));
    bind('pY', 'change', () => withSel(o => {
        const g = geo(app.cur), r = o.getBoundingRect(true, true);
        o.top += (len('pY', 0) + g.ch / 2) * K - (r.top + r.height / 2);
    }));
    bind('pW', 'change', () => withSel(o => setBoxSize(o, Math.max(0.5, len('pW', 1)), null, $('pRatio').checked)));
    bind('pH', 'change', () => withSel(o => setBoxSize(o, null, Math.max(0.5, len('pH', 1)), $('pRatio').checked)));
    bind('pRot', 'change', () => withSel(o => o.rotate(num($('pRot'), 0))));
    bind('pOp', 'input', () => withSel((o, e) => {
        if (isNode(e)) e.opacity = $('pOp').value / 100;
        else o.set('opacity', $('pOp').value / 100);
    }, { refresh: false, delay: 300 }));
    bind('pXlock', 'change', () => setTransformLock($('pXlock').checked));
    bind('newGroupBtn', 'click', newEmptyGroup);
    bind('grpBtn', 'click', groupSelection);
    bind('ungrpBtn', 'click', ungroupSelection);
    bind('enterExit', 'click', () => exitGroup(true));
    bind('fH', 'click', () => withSel(o => o.toggle('flipX')));
    bind('fV', 'click', () => withSel(o => o.toggle('flipY')));
    [['aL', 'left'], ['aC', 'center'], ['aR', 'right'], ['aT', 'top'], ['aM', 'middle'], ['aB', 'bottom']]
        .forEach(([id, kind]) => bind(id, 'click', () => alignSel(kind)));
    bind('unlockBtn', 'click', () => {
        const e = selEntity();
        if (!e) return;

        const up = ancestors(cv, e).filter(n => n.locked);
        if (e.locked) {
            if (isNode(e)) setNodeLock(e, false);
            else setLock(e, false);
        } else if (up.length) setNodeLock(up[up.length - 1], false);

        cv.requestRenderAll();
        queueCommit();
        refreshProps();
    });
    bind('oFront', 'click', () => reorder('front'));
    bind('oUp', 'click', () => reorder('up'));
    bind('oDown', 'click', () => reorder('down'));
    bind('oBack', 'click', () => reorder('back'));
    bind('oDup', 'click', duplicateSelected);
    bind('oDel', 'click', deleteSelected);
    bind('imgBarDone', 'click', () => exitImageEdit());

    const fontSel = $('tFont');
    FONTS.forEach(f => {
        const op = document.createElement('option');
        op.value = f;
        op.textContent = f;
        op.style.fontFamily = `"${f}"`;
        fontSel.appendChild(op);
    });
    bind('tFont', 'change', async () => {
        const f = $('tFont').value;
        await ensureFonts([f]);
        withSel(o => { o.set('fontFamily', f); o.initDimensions(); });
    });
    bind('tSize', 'change', () => withSel(o => {
        o.set('fontSize', pt2px(Math.max(2, num($('tSize'), 12))) / (o.scaleY || 1));
        o.initDimensions();
    }));
    bind('tStrokeW', 'change', () => withSel(o => o.set('strokeWidth', Math.max(0, len('tStrokeW', 0)) * K)));
    document.querySelectorAll('#tAlign button').forEach(b => b.addEventListener('click', () => withSel(o => {
        o.set('textAlign', b.dataset.a);
        o.initDimensions();
    })));
    bind('sStrokeW', 'change', () => withSel(o => o.set('strokeWidth', Math.max(0, len('sStrokeW', 0)) * K)));
    bind('sRadius', 'change', () => withSel(o => { if (o.type === 'rect') setRectRadius(o, len('sRadius', 0)); }));
    const shapeSetting = (key, id, lo, hi) => bind(id, 'change', () => withSel(o => {
        if (o.type !== 'polygon' || !o.shapeKind) return;
        o[key] = clamp(Math.round(num($(id), o[key])), lo, hi);
        rebuildShape(o);
    }));
    shapeSetting('sides', 'sSides', 3, 24);
    shapeSetting('starPoints', 'sStarPts', 3, 30);
    shapeSetting('starInner', 'sStarIn', 5, 95);
    bind('sEditPts', 'click', () => setTool('node'));
    bind('sToPath', 'click', convertSelectedToPath);

    let raf = 0;
    const live = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; refreshProps(); }); };
    const sel = onSel;
    cv.on({
        'selection:created': sel,
        'selection:updated': sel,
        'selection:cleared': sel,
        'mouse:dblclick': onDblClick,
        'mouse:down': e => {
            if (!e.target && app.enter && e.e && e.e.button === 0 && !e.e.shiftKey && !space) exitGroup(true);
        },
        'object:added': () => queueCommit(),
        'object:removed': () => queueCommit(),
        'text:changed': () => queueCommit(250),
        'before:transform': e => {
            const t = e.transform && e.transform.target;
            app.frameTrack = t && !isProxy(t) ? trackFrames(cv, t) : null;
        },
        'object:moving': e => {
            if (isProxy(e.target)) return;
            if (!e.e || !e.e.altKey) snapMove(e.target);
            else app.snap = { x: [], y: [] };
            if (app.frameTrack) app.frameTrack();
            drawGuides();
            live();
        },
        'mouse:up': () => {
            if (app.snap.x.length || app.snap.y.length) {
                app.snap = { x: [], y: [] };
                drawGuides();
            }
        },
        'object:scaling': () => { if (app.frameTrack) app.frameTrack(); live(); },
        'object:rotating': () => { if (app.frameTrack) app.frameTrack(); live(); },
        'object:skewing': () => { if (app.frameTrack) app.frameTrack(); },
        'object:modified': e => {
            if (app.frameTrack) { app.frameTrack(); app.frameTrack = null; }
            const t = e.target;
            if (t.type === 'curved-text') normalizeCurved(t);
            else if (isText(t) && (t.scaleX !== 1 || t.scaleY !== 1) && t.scaleY) {
                const sy = t.scaleY;
                t.set({ fontSize: t.fontSize * sy, strokeWidth: (t.strokeWidth || 0) * sy, scaleX: t.scaleX / sy, scaleY: 1 });
                t.initDimensions();
                t.setCoords();
            }
            queueCommit();
        }
    });

    let space = false, panning = null, panFrame = 0;
    const setSpace = on => {
        space = on;
        app.spaceHeld = on;
        cv.defaultCursor = on ? 'grab' : toolCursor();
        cv.hoverCursor = on ? 'grab' : 'move';
        cv.setCursor(cv.defaultCursor);
    };
    document.addEventListener('keyup', e => { if (e.code === 'Space' && space) setSpace(false); });
    window.addEventListener('blur', () => { if (space) setSpace(false); });

    document.addEventListener('keydown', e => {
        const act = cv.getActiveObject();
        if (e.target.matches('input, select, textarea') || (act && act.isEditing)) return;

        if (e.code === 'Space') {
            if (e.target.matches('button')) return;
            e.preventDefault();
            if (!space) setSpace(true);
            return;
        }

        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
        else if (mod && key === 'y') { e.preventDefault(); redo(); }
        else if (mod && key === 'd') { e.preventDefault(); duplicateSelected(); }
        else if (mod && key === 'g') { e.preventDefault(); e.shiftKey ? ungroupSelection() : groupSelection(); }
        else if (key === 'escape') {
            if (app.imgEdit) exitImageEdit();
            else if (app.enter) exitGroup(false);
            else if (app.levels.length) withStageLoading(exitMask);
        }
        else if (key === 'delete' || key === 'backspace') { e.preventDefault(); deleteSelected(); }
        else if (act && key.startsWith('arrow') && !act.locked && !act.lockMovementX) {
            e.preventDefault();
            const s = nudgeMM(e.shiftKey) * K;
            const frames = isProxy(act) ? () => {} : trackFrames(cv, act);
            if (key === 'arrowleft') act.left -= s;
            if (key === 'arrowright') act.left += s;
            if (key === 'arrowup') act.top -= s;
            if (key === 'arrowdown') act.top += s;
            act.setCoords();
            frames();
            if (isProxy(act)) syncFromProxy();

            cv.requestRenderAll();
            queueCommit();
            refreshProps();
        }
    });

    const wrap = $('wrap'), drop = $('drop');
    let depth = 0;
    const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; drop.classList.add('on'); } });
    window.addEventListener('dragleave', e => {
        if (hasFiles(e) && --depth <= 0) {
            depth = 0;
            drop.classList.remove('on');
        }
    });
    window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', e => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth = 0;
        drop.classList.remove('on');
        addFiles([...e.dataTransfer.files]);
    });

    wrap.addEventListener('wheel', e => {
        e.preventDefault();
        const r = wrap.getBoundingClientRect();
        const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
        zoomTo(app.v.ppm * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    wrap.addEventListener('mousedown', e => {
        if (e.button !== 1 && !(e.button === 0 && space)) return;
        e.preventDefault();
        e.stopPropagation();
        app.ppm = app.v.ppm;
        panning = { x: e.clientX, y: e.clientY, px: app.pan.x, py: app.pan.y };
        cv.setCursor('grabbing');
    }, true);
    window.addEventListener('mousemove', e => {
        if (!panning) return;
        app.pan = { x: panning.px + e.clientX - panning.x, y: panning.py + e.clientY - panning.y };
        if (!panFrame) panFrame = requestAnimationFrame(() => { panFrame = 0; applyView(); });
    });
    window.addEventListener('mouseup', () => {
        if (!panning) return;
        panning = null;
        cv.setCursor(space ? 'grab' : 'default');
    });

    let last = '';
    new ResizeObserver(() => {
        const k = wrap.clientWidth + 'x' + wrap.clientHeight;
        if (k !== last) { last = k; applyView(); }
    }).observe(wrap);
}
