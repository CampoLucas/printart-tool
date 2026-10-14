function renderDesigns() {
    const ul = $('designs');
    ul.textContent = '';

    app.designs.forEach((d, i) => {
        const li = document.createElement('li');
        li.className = 'item' + (d === app.cur ? ' on' : '');
        if (!d.renaming) li.dataset.si = i;
        li.title = 'Drag to reorder (or Alt+↑ / Alt+↓)';

        if (d.renaming) {
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.value = d.name;
            inp.maxLength = 60;
            inp.setAttribute('aria-label', 'Design name');
            let done = false;
            const finish = ok => {
                if (done) return;
                done = true;
                if (ok && inp.value.trim()) d.name = inp.value.trim();
                d.renaming = false;
                scheduleSave();
                renderDesigns();
            };
            inp.onkeydown = e => {
                if (e.key === 'Enter') finish(true);
                if (e.key === 'Escape') finish(false);
                e.stopPropagation();
            };
            inp.onblur = () => finish(true);
            inp.onclick = e => e.stopPropagation();
            li.appendChild(inp);
            setTimeout(() => { inp.focus(); inp.select(); }, 0);
        } else {
            const nm = document.createElement('span');
            nm.className = 'nm';
            nm.textContent = d.name;
            nm.ondblclick = e => { e.stopPropagation(); d.renaming = true; renderDesigns(); };
            li.appendChild(nm);

            const ren = document.createElement('button');
            ren.className = 'ib';
            ren.innerHTML = icon('edit');
            ren.title = 'Rename';
            ren.setAttribute('aria-label', 'Rename ' + d.name);
            ren.onclick = e => { e.stopPropagation(); d.renaming = true; renderDesigns(); };

            const del = document.createElement('button');
            if (d.confirm) {
                del.className = 'btn';
                del.textContent = 'Delete?';
            } else {
                del.className = 'ib';
                del.innerHTML = icon('trash');
            }
            del.title = d.confirm ? 'Click again to delete' : 'Delete design';
            del.setAttribute('aria-label', 'Delete ' + d.name);
            del.onclick = e => {
                e.stopPropagation();
                if (!d.confirm) {
                    d.confirm = true;
                    renderDesigns();
                    setTimeout(() => { d.confirm = false; renderDesigns(); }, 3000);
                    return;
                }
                removeDesign(d);
            };
            li.append(ren, del);
        }

        li.onclick = () => { if (d !== app.cur) withStageLoading(() => openDesign(d)); };
        ul.appendChild(li);
    });

    makeSortable(ul, (from, to) => {
        const [d] = app.designs.splice(from, 1);
        app.designs.splice(to, 0, d);
        renderDesigns();
        scheduleSave();
    });
}
