const baseRenderCanvas = fabric.StaticCanvas.prototype.renderCanvas;
fabric.StaticCanvas.prototype.renderCanvas = function (ctx, objects) {
    this.__inRender = true;
    this.__ix = null;
    try {
        return baseRenderCanvas.call(this, ctx, objects);
    } finally {
        this.__inRender = false;
        this.__ix = null;
    }
};

const baseObjRender = fabric.Object.prototype.render;
fabric.Object.prototype.render = function (ctx) {
    if (this.fillSpec || this.strokeSpec) ensurePaints(this);

    const c = this.canvas;
    if (!c || this.__proxy || (this.group && this.group.type !== 'activeSelection')) return baseObjRender.call(this, ctx);
    if (c.__solo) return renderSolo(c, this, ctx);
    if (!this.gid && !this.isMask && !(this.masks && this.masks.length) && !imgFill(this))
        return baseObjRender.call(this, ctx);

    RS.w = ctx.canvas.width;
    RS.h = ctx.canvas.height;
    renderIn(c, this, ctx, ctx.getTransform(), null, 0);
};
