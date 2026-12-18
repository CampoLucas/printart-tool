const PAINT_CFG = {
    tFill: {
        fb: '#000000', image: true, key: 'fill',
        apply: p => withSel(o => setObjPaint(o, 'fill', p), { refresh: false, delay: 400 })
    },
    tStroke: {
        fb: '#ffffff', key: 'stroke',
        apply: p => withSel(o => setObjPaint(o, 'stroke', p), { refresh: false, delay: 400 })
    },
    sFill: {
        fb: '#000000', image: true, key: 'fill',
        apply: p => withSel(o => setObjPaint(o, 'fill', p), { refresh: false, delay: 400 })
    },
    sStroke: {
        fb: '#17181b', key: 'stroke',
        apply: p => withSel(o => setObjPaint(o, 'stroke', p), { refresh: false, delay: 400 })
    },
    glColor: {
        fb: '#ffd75e', solid: true, key: 'fill',
        apply: p => withSel(o => setObjPaint(o, 'fill', p), { refresh: false, delay: 400 })
    },
    oC: { fb: '#ffffff', apply: p => setOutline({ color: p }) },
    bgColor: {
        fb: '#ffffff',
        apply: p => {
            $('bgOn').checked = true;
            setBg(true, p);
            app.cv.requestRenderAll();
            queueCommit(400);
        }
    }
};

const paintFields = {};

const grayHex = v => { const h = hex2(clamp(v || 0, 0, 1) * 255); return '#' + h + h + h; };

/** A paint turned into grays of the same brightness (masks only use black, white and grays). */
function grayPaint(p) {
    if (typeof p === 'string') {
        const pc = parseColor(p);
        return pc ? solidStr(grayHex(luma(pc.rgb)), pc.a) : p;
    }
    if (isGrad(p)) return { ...p, stops: p.stops.map(t => ({ ...t, c: grayHex(luma(t.c)) })) };
    return p;
}

const GRAD_SPACE_OPTS = '<option value="rgb">RGB</option><option value="hsv">HSV</option><option value="hsl">HSL</option>';
const GRAD_EASE_OPTS = '<option value="linear">Linear</option><option value="inout">Ease</option><option value="in">Ease in</option>' +
    '<option value="out">Ease out</option><option value="bspline">B-Spline</option><option value="cardinal">Cardinal</option>' +
    '<option value="constant">Constant</option>';
const GRAD_HUE_OPTS = '<option value="near">Near</option><option value="far">Far</option><option value="cw">Clockwise</option>' +
    '<option value="ccw">Counter-clockwise</option>';

function mkEl(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
}

/**
 * Turns a plain color input into a paint field: Solid, Linear or Radial, with alpha, hex entry and
 * a stop editor for gradients.
 */
function paintField(id) {
    if (paintFields[id]) return paintFields[id];

    const cfg = PAINT_CFG[id];
    const inp = $(id);
    const old = inp.closest('label');
    const row = old.closest('.row');
    const st = { paint: inp.value || cfg.fb, sel: 0, open: false, drag: false, plain: null, lastImg: null };

    const box = mkEl('div', 'pfl');
    if (old.firstChild && old.firstChild.nodeType === 3 && old.firstChild.textContent.trim()) {
        const t = mkEl('span');
        t.textContent = old.firstChild.textContent.trim();
        box.appendChild(t);
    }
    old.replaceWith(box);

    const wrap = mkEl('div', 'pf');
    const kind = mkEl('select', 'pk', '<option value="solid">Solid</option><option value="linear">Linear</option><option value="radial">Radial</option>');
    kind.setAttribute('aria-label', 'Paint type');
    kind.hidden = !!cfg.solid;
    const bar = mkEl('button', 'gbar');
    bar.type = 'button';
    bar.title = 'Edit gradient';
    wrap.append(kind, inp, bar);
    box.appendChild(wrap);

    const pa = mkEl('div', 'pa', `
        <input type="text" class="hx" spellcheck="false" maxlength="9" aria-label="Hex color">
        <label class="al" title="Alpha, 0 to 1">&alpha;<input type="number" class="an" min="0" max="1" step="0.05"></label>
        <input type="range" class="ar" min="0" max="1" step="0.01" aria-label="Alpha">
        <label class="gvl" title="Inside a mask: 0 is black (hide), 1 is white (show)">Value<input type="range" class="gv" min="0" max="1" step="0.01"></label>`);
    box.appendChild(pa);
    const hx = pa.querySelector('.hx'), an = pa.querySelector('.an'), ar = pa.querySelector('.ar'), gv = pa.querySelector('.gv');

    const ed = mkEl('div', 'gedit', `
        <div class="gtrack" title="Click to add a stop"><div class="gprev"></div></div>
        <div class="row">
            <label>Position %<input type="number" data-k="o" min="0" max="100" step="1"></label>
            <label>Color<input type="color" data-k="c"></label>
            <label style="flex:1.6 1 96px">Hex<input type="text" data-k="hex" spellcheck="false" maxlength="9"></label>
            <label class="grow gvl" title="Inside a mask: 0 is black (hide), 1 is white (show)">Value<input type="range" data-k="gv" min="0" max="1" step="0.01"></label>
        </div>
        <div class="row">
            <label class="grow">Alpha<input type="number" data-k="a" min="0" max="1" step="0.05"></label>
            <input type="range" data-k="ar" min="0" max="1" step="0.01" class="grow" aria-label="Stop alpha">
            <button type="button" class="btn sm" data-k="del">Remove stop</button>
        </div>
        <div class="row" title="How this stop blends into the next one. Same as gradient uses the settings below.">
            <label class="grow">Stop color mode<select data-k="sspace"><option value="">Same as gradient</option>${GRAD_SPACE_OPTS}</select></label>
            <label class="grow gse">Stop interpolation<select data-k="sease"><option value="">Same as gradient</option>${GRAD_EASE_OPTS}</select></label>
            <label class="grow gsh">Stop hue<select data-k="shue"><option value="">Same as gradient</option>${GRAD_HUE_OPTS}</select></label>
        </div>
        <div class="row">
            <label class="grow">Color mode<select data-k="space">${GRAD_SPACE_OPTS}</select></label>
            <label class="grow gge">Interpolation<select data-k="ease">${GRAD_EASE_OPTS}</select></label>
            <label class="grow ggh">Hue<select data-k="hue">${GRAD_HUE_OPTS}</select></label>
            <svg class="gcurve" viewBox="0 0 40 40" width="40" height="40" aria-label="Blend curve"><rect x="0.5" y="0.5" width="39" height="39" fill="none" stroke="currentColor" opacity=".25"/><path d="" fill="none" stroke="currentColor" stroke-width="2"/></svg>
        </div>
        <div class="row gl">
            <label>Angle (&deg;)<input type="number" data-k="angle" step="1"></label>
        </div>
        <div class="row gr">
            <label>Center X %<input type="number" data-k="cx" step="1"></label>
            <label>Center Y %<input type="number" data-k="cy" step="1"></label>
            <label>Radius %<input type="number" data-k="r" min="0.1" step="1"></label>
            <div class="gpos" role="group" aria-label="Center position" title="Move the center (on the canvas: drag the cross, double-click it to center, Shift snaps)">
                ${[0, 50, 100].map(y => [0, 50, 100].map(x => `<button type="button" data-pos="${x},${y}" aria-label="${x === 50 && y === 50 ? 'Center' : `${x}%, ${y}%`}"></button>`).join('')).join('')}
            </div>
        </div>`);
    ed.hidden = true;
    box.after(ed);

    let img = null;
    if (cfg.image) {
        kind.insertAdjacentHTML('beforeend', '<option value="image">Image</option>');
        img = mkEl('div', 'gedit pimg', `
            <div class="row"><button type="button" class="btn sm" data-i="pick">Choose image…</button><span class="grow pname"></span></div>
            <div class="row">
                <label class="grow">Fit<select data-i="fit"><option value="fill">Fill</option><option value="fit">Fit</option><option value="stretch">Stretch</option><option value="tile">Tile</option></select></label>
                <label class="grow">Alpha<input type="number" data-i="alpha" min="0" max="1" step="0.05"></label>
            </div>
            <div class="row"><button type="button" class="btn sm" data-i="edit">Edit image</button><button type="button" class="btn sm" data-i="reset">Reset</button></div>
            <input type="file" accept="image/*" hidden>`);
        img.hidden = true;
        ed.after(img);
        prepareNumbers(img);
    }
    prepareNumbers(box);
    prepareNumbers(ed);

    const track = ed.querySelector('.gtrack');
    const prev = ed.querySelector('.gprev');
    const q = k => ed.querySelector(`[data-k="${k}"]`);

    const push = () => {
        if (app.levels.length) {
            const g = grayPaint(st.paint);
            if (JSON.stringify(g) !== JSON.stringify(st.paint)) {
                st.paint = g;
                render();
            }
        }
        cfg.apply(cloneSpec(st.paint));
    };

    const solidUI = (skip) => {
        const c = parseColor(st.paint) || parseColor(cfg.fb);
        inp.value = c.rgb;
        if (skip !== 'hx') hx.value = hexOf(c.rgb, c.a);
        an.value = fmt(c.a);
        ar.value = c.a;
        gv.value = luma(c.rgb);
    };

    const fillFields = (skip) => {
        const s = st.paint, t = s.stops[st.sel];
        q('o').value = fmt(t.o);
        q('c').value = t.c;
        q('gv').value = luma(t.c);
        if (skip !== 'hex') q('hex').value = hexOf(t.c, t.a);
        q('a').value = fmt(t.a);
        q('ar').value = t.a;
        q('del').disabled = s.stops.length <= 2;

        const gm = segMode(s, {}), sm = segMode(s, t);
        q('space').value = gm.space;
        q('ease').value = gm.ease;
        q('hue').value = gm.hue;
        ed.querySelector('.gge').hidden = gm.space !== 'rgb';
        ed.querySelector('.ggh').hidden = gm.space === 'rgb';
        q('sspace').value = GRAD_SPACES.includes(t.space) ? t.space : '';
        q('sease').value = GRAD_EASES.includes(t.ease) ? t.ease : '';
        q('shue').value = GRAD_HUES.includes(t.hue) ? t.hue : '';
        ed.querySelector('.gse').hidden = sm.space !== 'rgb';
        ed.querySelector('.gsh').hidden = sm.space === 'rgb';
        ed.querySelector('.gcurve path').setAttribute('d', curvePath(gm.space === 'rgb' ? gm.ease : 'linear'));

        ed.querySelector('.gl').hidden = s.kind !== 'linear';
        ed.querySelector('.gr').hidden = s.kind !== 'radial';
        q('angle').value = fmt(s.angle || 0);
        q('cx').value = fmt(s.cx);
        q('cy').value = fmt(s.cy);
        ed.querySelectorAll('.gpos button').forEach(b => {
            const [x, y] = b.dataset.pos.split(',').map(Number);
            b.setAttribute('aria-pressed', String(Math.abs(s.cx - x) < 0.05 && Math.abs(s.cy - y) < 0.05));
        });
        q('r').value = fmt(s.r);
    };

    const paintBars = () => {
        prev.style.background = cssGrad(st.paint, true);
        bar.style.background = cssGrad(st.paint, false);
    };

    const markers = () => {
        track.querySelectorAll('.gm').forEach(m => m.remove());
        st.paint.stops.forEach((t, i) => {
            const m = mkEl('button', 'gm' + (i === st.sel ? ' sel' : ''));
            m.type = 'button';
            m.dataset.i = i;
            m.style.left = clamp(t.o, 0, 100) + '%';
            m.style.setProperty('--c', t.c);
            m.setAttribute('aria-label', `Color stop ${i + 1}. Delete removes it.`);
            if (i === st.sel && st.paint.stops.length > 2) {
                const x = mkEl('span', 'gx');
                x.textContent = '×';
                x.title = 'Remove this stop';
                m.appendChild(x);
            }
            track.appendChild(m);
        });
    };

    const im = img && {
        pick: img.querySelector('[data-i="pick"]'),
        fit: img.querySelector('[data-i="fit"]'),
        alpha: img.querySelector('[data-i="alpha"]'),
        edit: img.querySelector('[data-i="edit"]'),
        reset: img.querySelector('[data-i="reset"]'),
        name: img.querySelector('.pname'),
        file: img.querySelector('input[type="file"]')
    };

    const render = () => {
        const g = isGrad(st.paint), isI = isImg(st.paint);
        if (cfg.key) {
            if (g && st.open) app.gradEdit = { key: cfg.key, ed };
            else if (app.gradEdit && app.gradEdit.ed === ed) app.gradEdit = null;
            if (app.cv) drawGuides();
        }

        if (!isI) st.plain = cloneSpec(st.paint);
        kind.value = isI ? 'image' : g ? st.paint.kind : 'solid';
        inp.hidden = g || isI;
        bar.hidden = !g;
        pa.hidden = g || isI;
        if (img) {
            img.hidden = !isI;
            if (isI) {
                im.fit.value = st.paint.fit || 'fill';
                im.alpha.value = fmt(st.paint.alpha == null ? 1 : st.paint.alpha);
                im.name.textContent = st.paint.label || 'Image';
            }
        }

        if (!g) {
            if (!isI) solidUI();
            ed.hidden = true;
            return;
        }

        st.sel = clamp(st.sel, 0, st.paint.stops.length - 1);
        paintBars();
        ed.hidden = !st.open;
        if (!st.open) return;

        markers();
        fillFields();
    };

    const setSolid = (rgb, a, skip) => {
        st.paint = solidStr(rgb, a);
        solidUI(skip);
        push();
    };

    kind.addEventListener('change', () => {
        const k = kind.value;
        if (isImg(st.paint)) {
            st.lastImg = cloneSpec(st.paint);
            st.paint = cloneSpec(st.plain || cfg.fb);
        }

        if (k === 'image') {
            if (st.lastImg) {
                st.paint = cloneSpec(st.lastImg);
                render();
                push();
            } else {
                render();
                im.file.click();
            }
            return;
        }

        if (k === 'solid') {
            if (isGrad(st.paint)) st.paint = solidStr(st.paint.stops[0].c, st.paint.stops[0].a);
            st.open = false;
        } else if (!isGrad(st.paint)) {
            st.paint = defaultGrad(k, st.paint);
            st.sel = 0;
            st.open = true;
        } else {
            st.paint.kind = k;
            st.open = true;
        }

        render();
        push();
    });
    inp.addEventListener('input', () => setSolid(inp.value, parseColor(st.paint).a));
    hx.addEventListener('input', () => {
        const c = parseHexInput(hx.value);
        if (c) setSolid(c.rgb, c.a, 'hx');
    });
    hx.addEventListener('change', () => solidUI());
    an.addEventListener('input', () => {
        const v = parseFloat(an.value);
        if (Number.isFinite(v)) setSolid(parseColor(st.paint).rgb, clamp(v, 0, 1));
    });
    ar.addEventListener('input', () => setSolid(parseColor(st.paint).rgb, clamp(parseFloat(ar.value), 0, 1)));
    gv.addEventListener('input', () => setSolid(grayHex(parseFloat(gv.value)), parseColor(st.paint).a));
    bar.addEventListener('click', () => {
        st.open = !st.open;
        render();
    });
    ed.addEventListener('pointerdown', () => {
        if (cfg.key && isGrad(st.paint) && st.open && (!app.gradEdit || app.gradEdit.ed !== ed)) {
            app.gradEdit = { key: cfg.key, ed };
            drawGuides();
        }
    });
    ed.querySelectorAll('.gpos button').forEach(b => b.addEventListener('click', () => {
        if (!isGrad(st.paint)) return;
        const [x, y] = b.dataset.pos.split(',').map(Number);
        st.paint.cx = x;
        st.paint.cy = y;
        fillFields();
        paintBars();
        push();
        drawGuides();
    }));

    if (img) {
        im.pick.addEventListener('click', () => im.file.click());
        im.file.addEventListener('change', async () => {
            const f = im.file.files[0];
            im.file.value = '';
            if (!f) return;

            const url = await readFile(f, 'url');
            let id = Object.keys(app.imgs).find(i => app.imgs[i] === url);
            if (!id) { id = uid(); app.imgs[id] = url; }
            if (!(await loadImgEl(id))) {
                toast('That file could not be read as an image.', true);
                return;
            }

            const old = isImg(st.paint) ? st.paint : st.lastImg;
            st.paint = {
                kind: 'image', imgId: id,
                fit: old ? old.fit : 'fill', alpha: old ? old.alpha : 1,
                cx: 0, cy: 0, sx: 1, sy: 1, rot: 0,
                label: f.name.slice(0, 40)
            };
            render();
            push();
        });
        im.fit.addEventListener('change', () => {
            st.paint.fit = im.fit.value;
            resetImagePlacement(st.paint);
            push();
        });
        im.alpha.addEventListener('input', () => {
            const v = parseFloat(im.alpha.value);
            if (!Number.isFinite(v)) return;
            st.paint.alpha = clamp(v, 0, 1);
            push();
        });
        im.reset.addEventListener('click', () => {
            resetImagePlacement(st.paint);
            push();
        });
        im.edit.addEventListener('click', () => {
            const o = app.cv.getActiveObject();
            if (o && imgFill(o)) enterImageEdit(o);
        });
    }

    const posFromEvent = e => {
        const r = track.getBoundingClientRect();
        return clamp((e.clientX - r.left) / r.width * 100, 0, 100);
    };
    track.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !isGrad(st.paint)) return;

        const m = e.target.closest('.gm');
        if (m) {
            e.preventDefault();
            st.sel = +m.dataset.i;
            if (e.target.closest('.gx')) {
                removeStop();
                return;
            }
            st.drag = true;
            st.dropOff = false;
            track.setPointerCapture(e.pointerId);
            markers();
            fillFields();
            const sel = track.querySelector('.gm.sel');
            if (sel) sel.focus({ preventScroll: true });
            return;
        }

        const pos = Math.round(posFromEvent(e) * 10) / 10;
        const c = stopColorAt(st.paint, pos);
        st.paint.stops.push({ o: pos, c: c.c, a: c.a });
        st.sel = st.paint.stops.length - 1;
        markers();
        fillFields();
        paintBars();
        push();
    });
    track.addEventListener('pointermove', e => {
        if (!st.drag) return;

        const t = st.paint.stops[st.sel];
        const r = track.getBoundingClientRect();
        st.dropOff = st.paint.stops.length > 2 && (e.clientY - r.bottom > 24 || r.top - e.clientY > 24);
        t.o = Math.round(posFromEvent(e) * 10) / 10;
        const m = track.querySelector('.gm.sel');
        if (m) {
            m.style.left = t.o + '%';
            m.classList.toggle('off', st.dropOff);
        }

        q('o').value = fmt(t.o);
        paintBars();
        push();
    });
    const endDrag = () => {
        const drop = st.drag && st.dropOff;
        st.drag = false;
        st.dropOff = false;
        if (drop) removeStop();
    };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', () => { st.drag = false; st.dropOff = false; markers(); });
    track.addEventListener('keydown', e => {
        if (e.key !== 'Delete' && e.key !== 'Backspace') return;
        e.preventDefault();
        e.stopPropagation();
        removeStop();
    });

    const removeStop = () => {
        if (st.paint.stops.length <= 2) {
            toast('A gradient needs at least two stops.');
            return;
        }
        st.paint.stops.splice(st.sel, 1);
        st.sel = Math.max(0, st.sel - 1);
        render();
        push();
    };
    q('del').addEventListener('click', removeStop);
    q('hex').addEventListener('change', () => fillFields());

    ed.addEventListener('input', e => {
        const k = e.target.dataset && e.target.dataset.k;
        if (!k || k === 'del' || !isGrad(st.paint)) return;

        const t = st.paint.stops[st.sel];
        const mk = track.querySelector('.gm.sel');
        if (k === 'c') {
            t.c = e.target.value;
        } else if (k === 'gv') {
            t.c = grayHex(parseFloat(e.target.value));
        } else if (k === 'space' || k === 'ease' || k === 'hue') {
            st.paint[k] = e.target.value;
        } else if (k === 'sspace' || k === 'sease' || k === 'shue') {
            const p = k.slice(1);
            if (e.target.value) t[p] = e.target.value;
            else delete t[p];
        } else if (k === 'hex') {
            const c = parseHexInput(e.target.value);
            if (!c) return;
            t.c = c.rgb;
            t.a = c.a;
        } else {
            const v = parseFloat(e.target.value);
            if (!Number.isFinite(v)) return;
            if (k === 'o') t.o = clamp(v, 0, 100);
            else if (k === 'a' || k === 'ar') t.a = clamp(v, 0, 1);
            else if (k === 'r') st.paint.r = Math.max(v, 0.1);
            else st.paint[k] = v;
        }

        if (mk) {
            mk.style.left = clamp(t.o, 0, 100) + '%';
            mk.style.setProperty('--c', t.c);
        }
        fillFields(k === 'hex' ? 'hex' : undefined);
        paintBars();
        push();
    });

    const api = {
        value: () => cloneSpec(st.paint),
        setValue(p) {
            const next = cloneSpec(p == null ? cfg.fb : p);
            if (st.drag || JSON.stringify(next) === JSON.stringify(st.paint)) return;
            st.paint = next;
            render();
        }
    };
    paintFields[id] = api;
    render();

    return api;
}

function syncPaint(id, p) {
    paintField(id).setValue(p);
}
