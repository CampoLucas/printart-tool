/*
 * Shapes with settings: polygons (shapeKind 'polygon', sides) and stars (shapeKind 'star', starPoints,
 * starInner = inner radius in % of the outer one) are Fabric polygons whose points are rebuilt from
 * their settings. Stars made before the settings existed have no shapeKind and stay plain polygons.
 */

/** Points of a polygon or star with outer radius R, centered on 0, the first point at the top. */
function shapePoints(kind, R, o) {
    const pts = [];
    if (kind === 'star') {
        const n = o.starPoints, r = R * o.starInner / 100;
        for (let i = 0; i < n * 2; i++) {
            const a = -Math.PI / 2 + i * Math.PI / n, d = i % 2 ? r : R;
            pts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d });
        }
    } else {
        for (let i = 0; i < o.sides; i++) {
            const a = -Math.PI / 2 + i * 2 * Math.PI / o.sides;
            pts.push({ x: Math.cos(a) * R, y: Math.sin(a) * R });
        }
    }
    return pts;
}

/** Rebuilds a polygon or star from its settings, keeping its center, outer radius and transform. */
function rebuildShape(o) {
    if (o.type !== 'polygon' || !o.shapeKind) return;
    const R = Math.max(...o.points.map(p => Math.hypot(p.x, p.y)), 1);
    reshapeInPlace(o, () => { o.points = shapePoints(o.shapeKind, R, o); });
}

/** Corner radius (mm on the canvas) of a rectangle, from its rx and scale. */
function rectRadius(o) {
    return (o.rx || 0) * Math.min(Math.abs(o.scaleX), Math.abs(o.scaleY)) / K;
}

/** Sets a rectangle's corner radius (mm on the canvas), round even when the item is stretched. */
function setRectRadius(o, mm) {
    const r = Math.max(0, mm) * K;
    o.set({
        rx: Math.min(r / Math.abs(o.scaleX || 1), o.width / 2),
        ry: Math.min(r / Math.abs(o.scaleY || 1), o.height / 2)
    });
}
