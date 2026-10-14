function updateUndo() {
    $('undo').disabled = app.hi <= 0;
    $('redo').disabled = app.hi >= app.hist.length - 1;
}

function showSaveState(s, was) {
    const el = $('saveState');
    if (s === 'error' && was !== 'error') {
        toast('Autosave failed (browser storage is full or blocked). Use Save design to keep your work.', true);
    }

    el.dataset.s = s;
    el.textContent = { saving: 'Saving…', saved: 'Saved', error: 'Not saved' }[s];
    el.title = s === 'error' ? 'Browser storage is full or blocked. Use Save design to keep your work.' : 'Autosaved in this browser';
}
