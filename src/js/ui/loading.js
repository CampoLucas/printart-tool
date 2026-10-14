function setLoading(on) {
    const a = $('app');
    a.classList.toggle('loading', on);
    a.setAttribute('aria-busy', String(on));
}

let stageTimer = 0;
/** Shows the canvas placeholder, but only if the work takes longer than 150 ms. */
function setStageLoading(on) {
    clearTimeout(stageTimer);
    const w = $('wrap');
    if (on) stageTimer = setTimeout(() => w.classList.add('loading'), 150);
    else w.classList.remove('loading');
}

async function withStageLoading(fn) {
    setStageLoading(true);
    try {
        return await fn();
    } finally {
        setStageLoading(false);
    }
}
