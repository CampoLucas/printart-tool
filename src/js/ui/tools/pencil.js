/** Pencil tool: the stroke being drawn (scene points) and the smoothness setting. */
const pencil = { pts: null, smooth: 'medium' };

/** How far (screen px) the smoothed shape may stray from the stroke, per smoothness. */
const PENCIL_TOL = { low: 1.5, medium: 3, high: 6 };

/** Turns the stroke into a drawn shape: simplified, smoothed, closed when it ends near its start. */
function finishPencil() {
    const pts = pencil.pts;
    pencil.pts = null;
    drawGuides();
    if (!pts || pts.length < 2) return;

    const px = screenPx(), first = pts[0], last = pts[pts.length - 1];
    const closed = pts.length > 3 && Math.hypot(last.x - first.x, last.y - first.y) <= 8 * px;
    let keep = simplifyPoints(pts, PENCIL_TOL[pencil.smooth] * px);
    if (closed && keep.length > 2) keep = keep.slice(0, -1);
    if (keep.length < 2 || (closed && keep.length < 3)) return;

    addPath([{ nodes: fitSmooth(keep, closed), closed }]);
}

function drawPencilPreview(x, v) {
    if (app.tool !== 'pencil' || !pencil.pts) return;

    const k = v.ppm;
    x.save();
    x.strokeStyle = css('--accent');
    x.lineWidth = 1.5;
    x.lineJoin = 'round';
    x.beginPath();
    pencil.pts.forEach((p, i) => {
        const q = { x: (v.ox + p.x / K) * k, y: (v.oy + p.y / K) * k };
        if (i) x.lineTo(q.x, q.y); else x.moveTo(q.x, q.y);
    });
    x.stroke();
    x.restore();
}

function bindPencil() {
    $('wrap').addEventListener('mousedown', e => {
        if (app.tool !== 'pencil' || e.button !== 0 || app.spaceHeld) return;
        e.preventDefault();
        e.stopPropagation();
        pencil.pts = [scenePoint(e)];
    }, true);

    window.addEventListener('mousemove', e => {
        if (!pencil.pts) return;
        const p = scenePoint(e), last = pencil.pts[pencil.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5 * screenPx()) return;
        pencil.pts.push(p);
        drawGuides();
    });

    window.addEventListener('mouseup', () => { if (pencil.pts) finishPencil(); });

    bind('pencilSmooth', 'change', () => { pencil.smooth = $('pencilSmooth').value; });
}
