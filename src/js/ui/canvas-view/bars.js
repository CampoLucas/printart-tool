function updateEnterBar() {
    const bar = $('enterBar');
    if (!bar) return;
    const g = app.enter && groupsOf(app.cv)[app.enter];
    bar.hidden = !g;
    if (g) $('enterName').textContent = g.name;
}

function syncImageBar() {
    $('imgBar').hidden = !app.imgEdit;
}
