function zoomTo(ppm, cx, cy) {
    const v = app.v;
    const next = clamp(ppm, v.fit * 0.2, 60);
    if (cx == null) cx = v.w / 2;
    if (cy == null) cy = v.h / 2;

    const mx = (cx - app.pan.x) / v.ppm, my = (cy - app.pan.y) / v.ppm;
    app.ppm = next;
    app.pan = { x: cx - mx * next, y: cy - my * next };
    applyView();
}

function fitView() {
    app.ppm = null;
    applyView();
}
