const UI_KEY = 'printart.ui.v1';

function loadPrefs() {
    try {
        const p = JSON.parse(localStorage.getItem(UI_KEY) || '{}');
        return p && typeof p === 'object' ? p : {};
    } catch (e) {
        return {};
    }
}

function savePrefs(patch) {
    const p = Object.assign(loadPrefs(), patch);
    try { localStorage.setItem(UI_KEY, JSON.stringify(p)); } catch (e) {}
    return p;
}

/** Applies 'dark', 'light' or 'system' to the page. Dark is the default. */
function applyTheme(mode) {
    const m = ['dark', 'light', 'system'].includes(mode) ? mode : 'dark';
    if (m === 'dark') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', m);
    return m;
}

function isLight() {
    const t = document.documentElement.getAttribute('data-theme');
    return t === 'light' || (t === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
}

applyTheme(loadPrefs().theme);
