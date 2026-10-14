function fileName(ext) {
    const d = app.cur;
    const slugOf = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const slug = slugOf(d.name) || 'design';
    const side = d.opts.sides.length > 1 ? '-' + (slugOf(sideName(d)) || d.opts.side) : '';
    return `${slug}${side}.${ext}`;
}

function cutLineSvg() {
    const g = geo(app.cur);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(g.w)}mm" height="${fmt(g.h)}mm" viewBox="0 0 ${fmt(g.w)} ${fmt(g.h)}"><path id="CutContour" d="${shapeD(0, 0, g.w, g.h, g.shape, 1)}" fill="none" stroke="#ff00ff" stroke-width="0.1"/></svg>`;
}
