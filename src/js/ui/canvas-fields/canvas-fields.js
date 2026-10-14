/** Unit select and DPI field (shown for px), ids p + 'Unit' / p + 'Dpi' / p + 'DpiL'. */
function unitFieldsHTML(p) {
    return `
        <div class="row">
            <label class="grow2">Unit
                <select id="${p}Unit" aria-label="Unit">
                    <option value="mm">Millimeters (mm)</option>
                    <option value="cm">Centimeters (cm)</option>
                    <option value="in">Inches (in)</option>
                    <option value="pt">Points (pt)</option>
                    <option value="px">Pixels (px)</option>
                </select>
            </label>
            <label id="${p}DpiL" title="Pixels per inch: how big a pixel is when printed"><span>DPI</span><input type="number" id="${p}Dpi" min="10" max="2400" step="1"></label>
        </div>`;
}

/**
 * Canvas settings form (size, shape, bleed, safe area, die-cut, mockup), shared by the canvas panel
 * and the New design dialog. Every field id starts with the prefix p; the root's id is p + 'Fields'.
 * Lengths are stored in mm and shown in the options' unit. With units, the form starts with the
 * Unit and DPI fields (the canvas panel has none: the design's unit is in Design settings).
 */
function buildCanvasFields(root, p, units) {
    const [lo, hi] = TRIM_LIMITS;
    root.classList.add('cfields');
    root.innerHTML = (units ? unitFieldsHTML(p) : '') + `
        <div class="row">
            <label><span>Width (<span class="unit">mm</span>)</span><input type="number" id="${p}W" data-len data-min="${lo}" data-max="${hi}"></label>
            <label><span>Height (<span class="unit">mm</span>)</span><input type="number" id="${p}H" data-len data-min="${lo}" data-max="${hi}"></label>
        </div>
        <div class="row">
            <label class="wide">Shape
                <select id="${p}Shape" aria-label="Shape">
                    <option value="rect">Rectangle</option>
                    <option value="rrect">Rounded</option>
                    <option value="ellipse">Ellipse</option>
                </select>
            </label>
        </div>
        <div class="row" id="${p}RadRow">
            <label><span>Corner radius (<span class="unit">mm</span>)</span><input type="number" id="${p}Radius" data-len data-min="0"></label>
        </div>
        <div class="row" id="${p}ClipRow">
            <label class="inline" title="Content outside the shape is hidden on the canvas and cut off at export"><input type="checkbox" id="${p}Clip"> Clip artwork to the shape</label>
        </div>
        <div class="row">
            <label id="${p}BleedL"><span>Bleed (<span class="unit">mm</span>)</span><input type="number" id="${p}Bleed" data-len data-min="0" data-max="10"></label>
            <label title="Distance from the trim line to the safe-area guide"><span>Safe area (<span class="unit">mm</span>)</span><input type="number" id="${p}Safe" data-len data-min="0"></label>
        </div>
        <div class="row">
            <label class="inline"><input type="checkbox" id="${p}Die"> Die-cut with white border</label>
        </div>
        <div class="row" id="${p}BorderRow">
            <label><span>Border (<span class="unit">mm</span>)</span><input type="number" id="${p}Border" data-len data-min="0.5" data-max="5"></label>
        </div>
        <div class="row">
            <label class="wide">Mockup
                <select id="${p}Mock" aria-label="Mockup">
                    <option value="none">None</option>
                    <option value="shirt">Shirt</option>
                    <option value="image">Image</option>
                </select>
            </label>
        </div>
        <div class="cfields" id="${p}ShirtRow">
            <div class="swatches" id="${p}Sw"></div>
            <div class="row">
                <label>Shirt color<input type="color" id="${p}Color"></label>
            </div>
        </div>
        <div class="cfields" id="${p}ImgRow">
            <div class="row mkimg">
                <button type="button" class="btn" id="${p}ImgBtn">Choose image…</button>
                <span class="note" id="${p}ImgName"></span>
                <input type="file" id="${p}ImgFile" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" hidden>
                <input type="hidden" id="${p}MkImg">
                <input type="hidden" id="${p}MkAr">
            </div>
            <div class="cfields" id="${p}MkPlace">
                <div class="row">
                    <label title="How wide the mockup image is, at the same scale as the canvas"><span>Mockup width (<span class="unit">mm</span>)</span><input type="number" id="${p}MkW" data-len data-min="10" data-max="10000"></label>
                </div>
                <div class="row">
                    <label title="Distance from the image's left edge to the canvas"><span>Canvas X (<span class="unit">mm</span>)</span><input type="number" id="${p}MkX" data-len data-min="-10000" data-max="10000"></label>
                    <label title="Distance from the image's top edge to the canvas"><span>Canvas Y (<span class="unit">mm</span>)</span><input type="number" id="${p}MkY" data-len data-min="-10000" data-max="10000"></label>
                </div>
            </div>
        </div>`;

    $(p + 'ImgBtn').onclick = () => $(p + 'ImgFile').click();
    $(p + 'ImgFile').onchange = async e => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;

        try {
            const url = await readFile(f, 'url');
            const im = await loadImageEl(url);
            const id = Object.keys(app.imgs).find(k => app.imgs[k] === url) || uid();
            app.imgs[id] = url;
            $(p + 'MkImg').value = id;
            $(p + 'MkAr').value = String(im.naturalHeight / im.naturalWidth);
            $(p + 'MkImg').dispatchEvent(new Event('change', { bubbles: true }));
        } catch (err) {
            toast('That image could not be loaded.', true);
        }
    };

    const sw = $(p + 'Sw');
    SHIRTS.forEach(([name, c]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sw';
        b.style.background = c;
        b.dataset.c = c;
        b.title = name;
        b.setAttribute('aria-label', name + ' shirt');
        b.onclick = () => {
            $(p + 'Color').value = c;
            $(p + 'Color').dispatchEvent(new Event('change', { bubbles: true }));
        };
        sw.appendChild(b);
    });

    segmentizeAll(root);
    prepareNumbers(root);
}

/**
 * Picture of canvas options o, drawn in mm: mockup (shirt or image), die-cut border, bleed, trim shape
 * and safe area, each with its guide color.
 */
function canvasPreview(o) {
    const g = geo({ opts: o }), box = mockupBox(o, g);
    const f = box ? mockupFrame(box, g) : { tw: g.cw, th: g.ch, ox: 0, oy: 0 };
    const ox = f.ox, oy = f.oy, W = f.tw, H = f.th;
    const pad = Math.max(W, H) * 0.05, m = g.margin, s = g.safe;
    const nss = 'vector-effect="non-scaling-stroke"';
    const parts = [];

    if (box && box.kind === 'shirt') {
        parts.push(`<path class="cpshirt" d="${SHIRT_FRONT}" transform="translate(${ox + box.x} ${oy + box.y}) scale(10)" fill="${o.mockup.color}" ${nss}/>`);
    } else if (box) {
        parts.push(`<image href="${app.imgs[o.mockup.img] || ''}" x="${ox + box.x}" y="${oy + box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="none"/>`);
    }
    if (g.diecut) {
        const out = g.shape.t === 'ellipse' ? g.shape : { t: 'rrect', r: (g.shape.r || 0) + g.border };
        parts.push(`<path class="cpdie" d="${shapeD(ox, oy, g.cw, g.ch, out, 1)}" ${nss}/>`);
    } else if (g.bleed > 0) {
        parts.push(`<rect class="cpbleed" x="${ox}" y="${oy}" width="${g.cw}" height="${g.ch}" ${nss}/>`);
    }
    parts.push(`<path class="cptrim${box ? ' open' : ''}" d="${shapeD(ox + m, oy + m, g.w, g.h, g.shape, 1)}" ${nss}/>`);
    if (s > 0 && 2 * s < Math.min(g.w, g.h)) {
        const d = shapeD(ox + m + s, oy + m + s, g.w - 2 * s, g.h - 2 * s, insetShape(g.shape, s), 1);
        parts.push(`<path class="cpsafe" d="${d}" ${nss}/>`);
    }

    return `<svg viewBox="${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${parts.join('')}</svg>`;
}

/** Legend entries for the guides a preview shows. */
function canvasLegend(o) {
    const g = geo({ opts: o });
    const items = [['trim', o.clip ? 'Trim (artwork is clipped)' : 'Trim']];
    if (g.diecut) items.push(['die', 'Die-cut border']);
    else if (g.bleed > 0) items.push(['bleed', 'Bleed']);
    if (g.safe > 0) items.push(['safe', 'Safe area']);
    return items.map(([k, t]) => `<span class="lg ${k}">${t}</span>`).join('');
}

/** Ids of the inputs that change the canvas (those the form has), for binding change events. */
function canvasFieldIds(p) {
    return ['Unit', 'Dpi', 'W', 'H', 'Shape', 'Radius', 'Clip', 'Bleed', 'Safe', 'Die', 'Border', 'Mock', 'Color',
        'MkImg', 'MkW', 'MkX', 'MkY']
        .map(k => p + k)
        .filter(id => $(id));
}

/** Shows the unit of o in the Unit and DPI fields (when the form has them). */
function writeUnitFields(p, o) {
    if (!$(p + 'Unit')) return;
    $(p + 'Unit').value = o.unit;
    $(p + 'Dpi').value = fmt(o.dpi);
    $(p + 'DpiL').hidden = o.unit !== 'px';
}

function writeCanvasFields(p, o) {
    writeUnitFields(p, o);
    setLen($(p + 'W'), o.w, o);
    setLen($(p + 'H'), o.h, o);
    $(p + 'Shape').value = o.shape;
    setLen($(p + 'Radius'), o.radius, o);
    $(p + 'Radius').dataset.max = Math.min(o.w, o.h) / 2;
    $(p + 'Clip').checked = o.clip;
    setLen($(p + 'Bleed'), o.bleed, o);
    setLen($(p + 'Safe'), o.safe, o);
    $(p + 'Die').checked = o.diecut;
    setLen($(p + 'Border'), o.border, o);
    $(p + 'Mock').value = o.mockup.kind;
    $(p + 'Color').value = o.mockup.color;
    $(p + 'MkImg').value = o.mockup.img;
    $(p + 'MkAr').value = String(o.mockup.ar);
    setLen($(p + 'MkW'), o.mockup.w, o);
    setLen($(p + 'MkX'), o.mockup.x, o);
    setLen($(p + 'MkY'), o.mockup.y, o);

    syncUnits($(p + 'Fields'), o);
    $(p + 'RadRow').hidden = o.shape !== 'rrect';
    $(p + 'BleedL').hidden = o.diecut;
    $(p + 'BorderRow').hidden = !o.diecut;
    $(p + 'ShirtRow').hidden = o.mockup.kind !== 'shirt';
    const img = !!(o.mockup.img && app.imgs[o.mockup.img]);
    $(p + 'ImgRow').hidden = o.mockup.kind !== 'image';
    $(p + 'MkPlace').hidden = !img;
    $(p + 'ImgBtn').textContent = img ? 'Change image…' : 'Choose image…';
    $(p + 'ImgName').textContent = img ? '' : 'Pick a photo of the product, for example a mug or a tote bag.';

    const c = o.mockup.color.toLowerCase();
    $(p + 'Sw').querySelectorAll('.sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === c)));
}

/**
 * Reads the form into the canvas options o (not cleaned: call cleanOpts or sanitizeOpts after).
 * Lengths are read in the unit the form was showing. In px, a new DPI keeps the pixel sizes.
 * Without Unit and DPI fields, the unit stays as it is.
 */
function readCanvasFields(p, o) {
    const unit = $(p + 'Unit') ? $(p + 'Unit').value : o.unit;
    const dpi = $(p + 'Dpi') ? num($(p + 'Dpi'), o.dpi) : o.dpi;
    const keepPx = o.unit === 'px' && unit === 'px' && dpi > 0 && dpi !== o.dpi;
    const u = { unit: o.unit, dpi: keepPx ? dpi : o.dpi };
    const len = (k, def) => getLen($(p + k), def, u, keepPx);

    o.w = len('W', o.w);
    o.h = len('H', o.h);
    const shape = $(p + 'Shape').value;
    o.radius = len('Radius', o.radius);
    if (shape === 'rrect' && o.shape !== 'rrect' && !o.radius) o.radius = Math.round(Math.min(o.w, o.h) * 0.1 * 2) / 2;
    o.shape = shape;
    o.clip = $(p + 'Clip').checked;
    o.bleed = len('Bleed', o.bleed);
    o.safe = len('Safe', o.safe);
    o.diecut = $(p + 'Die').checked;
    o.border = len('Border', o.border);

    const m = o.mockup, img = $(p + 'MkImg').value;
    m.kind = $(p + 'Mock').value;
    m.color = $(p + 'Color').value;
    m.w = len('MkW', m.w);
    m.x = len('MkX', m.x);
    m.y = len('MkY', m.y);
    if (img && img !== m.img) placeMockup(o, img, parseFloat($(p + 'MkAr').value) || 1);

    o.unit = unit;
    o.dpi = dpi;
    return o;
}

/**
 * Starts a new image mockup: the image is 2.5 times as wide as the canvas, with the canvas in its
 * middle (a little above center, where a print usually sits on a product photo).
 */
function placeMockup(o, img, ar) {
    const g = geo({ opts: o }), m = o.mockup;
    m.img = img;
    m.ar = ar;
    m.w = Math.round(g.cw * 2.5 * 100) / 100;
    m.x = Math.round((m.w - g.cw) / 2 * 100) / 100;
    m.y = Math.round(Math.max(0, (m.w * ar - g.ch) * 0.4) * 100) / 100;
}
