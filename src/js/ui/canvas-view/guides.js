function drawGrid(x, g, v) {
    const step = app.settings.gridSize;
    const k = v.ppm, X = v.ox * k, Y = v.oy * k, W = g.cw * k, H = g.ch * k;
    const px = step * k;
    if (px < 4) return;

    const cx = X + W / 2, cy = Y + H / 2;
    const nx = Math.floor(g.cw / 2 / step), ny = Math.floor(g.ch / 2 / step);
    const i0 = Math.max(-nx, Math.floor((-app.pan.x - cx) / px)),
        i1 = Math.min(nx, Math.ceil((v.w - app.pan.x - cx) / px));
    const j0 = Math.max(-ny, Math.floor((-app.pan.y - cy) / px)),
        j1 = Math.min(ny, Math.ceil((v.h - app.pan.y - cy) / px));

    x.save();
    x.beginPath();
    x.rect(X, Y, W, H);
    x.clip();
    x.strokeStyle = css('--muted');
    x.lineWidth = 1;

    const alpha = n => (n === 0 ? 0.75 : n % 5 === 0 ? 0.4 : 0.2);
    for (let i = i0; i <= i1; i++) {
        const lx = Math.round(cx + i * px) + 0.5;
        x.globalAlpha = alpha(i);
        x.beginPath();
        x.moveTo(lx, Y);
        x.lineTo(lx, Y + H);
        x.stroke();
    }
    for (let j = j0; j <= j1; j++) {
        const ly = Math.round(cy + j * px) + 0.5;
        x.globalAlpha = alpha(j);
        x.beginPath();
        x.moveTo(X, ly);
        x.lineTo(X + W, ly);
        x.stroke();
    }

    x.restore();
}

function drawSnap(x, g, v) {
    const s = app.snap;
    if (!s || (!s.x.length && !s.y.length)) return;

    const k = v.ppm, X = v.ox * k, Y = v.oy * k, W = g.cw * k, H = g.ch * k;
    x.save();
    x.strokeStyle = css('--accent');
    x.lineWidth = 1;
    x.setLineDash([]);

    s.x.forEach(c => {
        const lx = Math.round(X + c / K * k) + 0.5;
        x.beginPath();
        x.moveTo(lx, Y - 10);
        x.lineTo(lx, Y + H + 10);
        x.stroke();
    });
    s.y.forEach(c => {
        const ly = Math.round(Y + c / K * k) + 0.5;
        x.beginPath();
        x.moveTo(X - 10, ly);
        x.lineTo(X + W + 10, ly);
        x.stroke();
    });

    x.restore();
}
