const needsDirect = o => !!(o.outline && o.outline.on && o.outline.w > 0) || o.imageSmoothing === false;

const baseImageRender = fabric.Image.prototype._render;
fabric.Image.prototype._render = function (ctx) {
    const ol = this.outline;
    if (ol && ol.on && ol.w > 0 && this._element) {
        const m = ctx.getTransform();
        const dsx = Math.hypot(m.a, m.b), dsy = Math.hypot(m.c, m.d);
        const sm = this.calcTransformMatrix();
        const sceneScale = Math.hypot(sm[0], sm[1]) || 1;
        if (this.canvas && this.canvas.__tile) {
            drawOutlineDevice(this, ctx, ol.w * K * dsx / sceneScale);
        } else {
            const b = buildOutline(this, dsx, dsy, ol.w * K * dsx / sceneScale);
            if (b) ctx.drawImage(b.canvas, b.x, b.y, b.w, b.h);
        }
    }

    ctx.imageSmoothingEnabled = this.imageSmoothing !== false;
    ctx.imageSmoothingQuality = 'high';
    baseImageRender.call(this, ctx);
};

const baseShouldCache = fabric.Image.prototype.shouldCache;
fabric.Image.prototype.shouldCache = function () {
    if (needsDirect(this)) {
        this.ownCaching = false;
        return false;
    }
    return baseShouldCache.call(this);
};
