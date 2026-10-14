const TOOL_BUTTONS = { select: 'toolSelect', pen: 'toolPen', pencil: 'toolPencil', node: 'toolNode' };

/** Switches the canvas tool. Drawing tools take over the mouse on the canvas; Select gives it back. */
function setTool(t) {
    if (app.tool === 'pen' && t !== 'pen') finishPen(false);
    if (app.tool === 'node' && t !== 'node') {
        ne.sel = new Set();
        ne.drag = null;
    }
    app.tool = t;

    const cv = app.cv, drawing = t !== 'select';
    cv.selection = !drawing;
    cv.skipTargetFind = drawing;
    cv.defaultCursor = toolCursor();
    cv.setCursor(cv.defaultCursor);

    Object.entries(TOOL_BUTTONS).forEach(([k, id]) => $(id).setAttribute('aria-pressed', String(k === t)));
    $('pencilBar').hidden = t !== 'pencil';
    $('nodeBar').hidden = t !== 'node';
    cv.requestRenderAll();
    drawGuides();
}

function toolCursor() {
    return { select: 'default', node: 'default' }[app.tool] || 'crosshair';
}

/** Scene point (canvas pixels at 300 DPI) under a mouse event on the stage. */
function scenePoint(e) {
    const r = $('wrap').getBoundingClientRect(), v = app.v;
    return {
        x: ((e.clientX - r.left - app.pan.x) / v.ppm - v.ox) * K,
        y: ((e.clientY - r.top - app.pan.y) / v.ppm - v.oy) * K
    };
}

/** Canvas pixels covered by one screen pixel at the current zoom. */
function screenPx() {
    return K / app.v.ppm;
}
