const ICONS = {
    select: '<path d="M5 3l10 7-4.5 1.2L13 16l-2 1-2.4-4.6L5 15z"/>',
    text: '<path d="M5 5h10M10 5v11M7.5 16h5"/>',
    pen: '<path d="M10 2.5l4.5 6-2 7.5h-5l-2-7.5zM10 2.5v6.5M7.5 16h5v1.5h-5z"/><circle cx="10" cy="10" r="1.2"/>',
    pencil: '<path d="M4 16l1-4L14 3l3 3-9 9zM12 5l3 3M4 16l3-1"/>',
    node: '<path d="M4 15C6 6 14 14 16 5"/><rect x="2.5" y="13.5" width="3" height="3"/><rect x="14.5" y="3.5" width="3" height="3"/><path d="M5.5 9.5l5-2"/><circle cx="11.5" cy="7" r="1"/>',
    polygon: '<path d="M10 3l6.5 4.7-2.5 7.8H6l-2.5-7.8z"/>',
    rect: '<rect x="3.5" y="4.5" width="13" height="11" rx="1"/>',
    ellipse: '<ellipse cx="10" cy="10" rx="6.5" ry="5.5"/>',
    tri: '<path d="M10 3.5l7 12.5H3z"/>',
    star: '<path d="M10 3l2.1 4.4 4.8.6-3.5 3.3.9 4.7L10 13.8 5.7 16l.9-4.7L3.1 8l4.8-.6z"/>',
    laurel: '<path d="M8.5 16.5A7 7 0 0 1 5 4.5M11.5 16.5A7 7 0 0 0 15 4.5"/><path d="M5.2 13.5c-2 .2-3-1.2-3-2.6 1.6 0 2.8 1 3 2.6zM3.9 9.3C2.4 8.6 2.3 6.8 3 5.9c1.2.8 1.6 2.1.9 3.4zM14.8 13.5c2 .2 3-1.2 3-2.6-1.6 0-2.8 1-3 2.6zM16.1 9.3c1.5-.7 1.6-2.5.9-3.4-1.2.8-1.6 2.1-.9 3.4z"/>',
    sparkle: '<path d="M10 2.5c.6 4.2 3.3 6.9 7.5 7.5-4.2.6-6.9 3.3-7.5 7.5-.6-4.2-3.3-6.9-7.5-7.5 4.2-.6 6.9-3.3 7.5-7.5z"/>',
    glow: '<circle cx="10" cy="10" r="2.5"/><path d="M10 2.5v2.5M10 15v2.5M2.5 10H5M15 10h2.5M4.7 4.7l1.8 1.8M13.5 13.5l1.8 1.8M4.7 15.3l1.8-1.8M13.5 6.5l1.8-1.8"/><circle cx="10" cy="10" r="5" stroke-dasharray="1 2"/>',
    image: '<rect x="3" y="4" width="14" height="12" rx="1"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="M17 13l-4-4-7 7"/>',
    mask: '<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5a6.5 6.5 0 0 1 0 13z" fill="currentColor"/>',
    link: '<path d="M8.5 11.5l3-3M7 9.5l-1.5 1.5a2.5 2.5 0 0 0 3.5 3.5L10.5 13M13 10.5l1.5-1.5a2.5 2.5 0 0 0-3.5-3.5L9.5 7"/>',
    unlink: '<path d="M7 9.5l-1.5 1.5a2.5 2.5 0 0 0 3.5 3.5L10.5 13M13 10.5l1.5-1.5a2.5 2.5 0 0 0-3.5-3.5L9.5 7M4 4l12 12"/>',
    globe: '<circle cx="10" cy="10" r="7"/><path d="M3 10h14M10 3c2.6 2.4 2.6 11.6 0 14M10 3c-2.6 2.4-2.6 11.6 0 14"/>',
    ref: '<circle cx="10" cy="10" r="4.5"/><circle cx="10" cy="10" r="1" fill="currentColor"/><path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3"/>',
    unref: '<circle cx="10" cy="10" r="4.5"/><path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4 16L16 4"/>',
    eye: '<path d="M2.5 10S5.5 4.5 10 4.5 17.5 10 17.5 10 14.5 15.5 10 15.5 2.5 10 2.5 10z"/><circle cx="10" cy="10" r="2.3"/>',
    eyeoff: '<path d="M2.5 10S5.5 4.5 10 4.5 17.5 10 17.5 10 14.5 15.5 10 15.5 2.5 10 2.5 10zM4 4l12 12"/>',
    lock: '<rect x="5" y="9" width="10" height="8" rx="1.5"/><path d="M7 9V7a3 3 0 0 1 6 0v2"/>',
    unlock: '<rect x="5" y="9" width="10" height="8" rx="1.5"/><path d="M7 9V7a3 3 0 0 1 5.8-1"/>',
    chevr: '<path d="M8 5l5 5-5 5"/>',
    chevd: '<path d="M5 8l5 5 5-5"/>',
    chevl: '<path d="M12 5l-5 5 5 5"/>',
    gear: '<circle cx="10" cy="10" r="2.5"/><path d="M8.6 2.5h2.8l.4 2.1 1.5.9 2-.8 1.4 2.4-1.6 1.4v1.8l1.6 1.4-1.4 2.4-2-.8-1.5.9-.4 2.1H8.6l-.4-2.1-1.5-.9-2 .8-1.4-2.4 1.6-1.4V9.1L3.3 7.7l1.4-2.4 2 .8 1.5-.9z"/>',
    plus: '<path d="M10 4v12M4 10h12"/>',
    minus: '<path d="M4 10h12"/>',
    trash: '<path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10"/>',
    dup: '<rect x="7" y="7" width="9" height="9" rx="1"/><path d="M13 4H5a1 1 0 0 0-1 1v8"/>',
    undo: '<path d="M8 5L4 8.5 8 12M4 8.5h7.5a4.5 4.5 0 0 1 0 9H9"/>',
    redo: '<path d="M12 5l4 3.5-4 3.5M16 8.5H8.5a4.5 4.5 0 0 0 0 9H11"/>',
    group: '<path d="M3 6V3h3M14 3h3v3M17 14v3h-3M6 17H3v-3"/><rect x="6.5" y="6.5" width="7" height="7" rx="1"/>',
    ungroup: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="9.5" y="9.5" width="7" height="7" rx="1"/>',
    alignL: '<path d="M4 3v14M7 6h9v3H7zM7 11h5v3H7z"/>',
    alignC: '<path d="M10 3v14M5 6h10v3H5zM7 11h6v3H7z"/>',
    alignR: '<path d="M16 3v14M4 6h9v3H4zM8 11h5v3H8z"/>',
    alignT: '<path d="M3 4h14M6 7h3v9H6zM11 7h3v5h-3z"/>',
    alignM: '<path d="M3 10h14M6 5h3v10H6zM11 7h3v6h-3z"/>',
    alignB: '<path d="M3 16h14M6 4h3v9H6zM11 8h3v5h-3z"/>',
    flipH: '<path d="M10 3v14M8 6L3 14h5zM12 6l5 8h-5z"/>',
    flipV: '<path d="M3 10h14M6 8l8-5v5zM6 12l8 5v-5z"/>',
    front: '<path d="M10 15V5M6 9l4-4 4 4M5 3h10"/>',
    forward: '<path d="M10 15V6M6 10l4-4 4 4"/>',
    backward: '<path d="M10 5v9M6 10l4 4 4-4"/>',
    back: '<path d="M10 5v10M6 11l4 4 4-4M5 17h10"/>',
    sun: '<circle cx="10" cy="10" r="3.5"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4"/>',
    moon: '<path d="M16 12.5A6.5 6.5 0 1 1 7.5 4a5 5 0 0 0 8.5 8.5z"/>',
    fit: '<path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/>',
    edit: '<path d="M4 16l1-4 8.5-8.5 3 3L8 15z"/>',
    up: '<path d="M10 15V5M6 9l4-4 4 4"/>',
    down: '<path d="M10 5v10M6 11l4 4 4-4"/>',
    close: '<path d="M5 5l10 10M15 5L5 15"/>',
    check: '<path d="M4 10.5l4 4 8-9"/>',
    open: '<path d="M3 6V4.5a1 1 0 0 1 1-1h4l1.5 2H16a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    exp: '<path d="M10 13V3M6 7l4-4 4 4M4 13v4h12v-4"/>',
    info: '<circle cx="10" cy="10" r="7"/><path d="M10 9v5M10 6.5v.01"/>',
    move: '<path d="M10 2.5v15M2.5 10h15M7.5 5L10 2.5 12.5 5M7.5 15l2.5 2.5 2.5-2.5M5 7.5L2.5 10 5 12.5M15 7.5l2.5 2.5-2.5 2.5"/>',
    xlock: '<path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3"/><rect x="7" y="9.5" width="6" height="4.5" rx="1"/><path d="M8.3 9.5V8.3a1.7 1.7 0 0 1 3.4 0v1.2"/>'
};

/** Markup for one icon from the sprite. */
function icon(name) {
    return `<svg class="ic" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/** Sets a button's content to an icon, keeping its label for screen readers. */
function setIcon(el, name) {
    el.innerHTML = icon(name);
}

(() => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    svg.innerHTML = Object.entries(ICONS)
        .map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 20 20">${v}</symbol>`)
        .join('') +
        '<filter id="lumaAlpha" color-interpolation-filters="sRGB"><feColorMatrix type="luminanceToAlpha"/></filter>';
    document.body.prepend(svg);
})();
