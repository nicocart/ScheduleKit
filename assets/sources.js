(() => {
    'use strict';
    const box = document.querySelector('.sk-source');
    if (!box) return;
    const form = box.closest('form');
    const field = name => form.elements.namedItem(name);
    const type = field('source_type');
    const id = field('source_id');
    const slot = field('type').value === 'sk_slot';
    const address = field(slot ? 'target' : 'link');
    const query = box.querySelector('#sk-query');
    const list = box.querySelector('#sk-results');
    const status = box.querySelector('[role=status]');
    const scope = field('scope');
    const labels = window.skSources;
    let timer, request, index = -1, writing = false;

    function setAddress(value) {
        writing = true;
        address.value = value;
        address.dispatchEvent(new Event('input', {bubbles: true}));
        writing = false;
    }
    function layout(reset) {
        const custom = type.value === 'custom';
        const home = type.value === 'home';
        query.parentElement.hidden = home || custom;
        query.disabled = home || custom;
        query.required = slot && !query.disabled;
        box.querySelector('.sk-address').hidden = slot && !custom;
        address.required = slot && custom;
        if (scope) {
            const shared = labels.shared.includes(type.value);
            const option = scope.querySelector('[value=instances]');
            option.disabled = option.hidden = !shared;
            if (reset) scope.value = shared ? 'instances' : 'single';
            document.querySelector('#sk-scope-hint').textContent = scope.selectedOptions[0].textContent;
            document.querySelector('#sk-more').hidden = scope.value !== 'multi';
        }
    }
    function close() {
        clearTimeout(timer);
        request?.abort();
        list.hidden = true;
        query.setAttribute('aria-expanded', 'false');
        query.removeAttribute('aria-activedescendant');
        status.textContent = '';
        index = -1;
    }
    function select(item) {
        close();
        id.value = item.id;
        query.value = item.title;
        query.setCustomValidity('');
        setAddress(item.url);
    }
    async function search() {
        const controller = new AbortController();
        request = controller;
        status.textContent = labels.loading;
        const body = new URLSearchParams({
            action: 'schedulekit_search', _wpnonce: field('_wpnonce').value,
            type: field('type').value, source_type: type.value, q: query.value.trim()
        });
        try {
            const response = await fetch(window.ajaxurl, {method:'POST', body, signal:controller.signal});
            const result = await response.json();
            if (controller.signal.aborted) return;
            if (!result.success) throw Error();
            list.replaceChildren();
            for (const item of result.data) {
                const option = document.createElement('div');
                option.id = 'sk-result-' + item.id;
                option.setAttribute('role','option');
                option.textContent = item.title + ' · #' + item.id;
                const path = document.createElement('small');
                path.textContent = item.url;
                option.append(path);
                option.onmousedown = event => event.preventDefault();
                option.onclick = () => select(item);
                list.append(option);
            }
            status.textContent = list.childElementCount ? '' : labels.empty;
            list.hidden = !list.childElementCount;
            query.setAttribute('aria-expanded', String(!list.hidden));
        } catch {
            if (!controller.signal.aborted) status.textContent = labels.error;
        }
    }
    type.onchange = () => {
        select({id:0, title:'', url:type.value === 'home' ? labels.home : ''});
        layout(true);
        if (type.value === 'custom') address.focus();
        else if (!query.disabled) query.focus();
    };
    if (scope) scope.addEventListener('change', () => layout(false));
    if (!slot) address.addEventListener('input', () => {
        if (writing) return;
        close();
        type.value = 'custom';
        id.value = 0;
        query.value = '';
        query.setCustomValidity('');
        layout(false);
    });
    query.onfocus = () => { query.select(); timer = setTimeout(search, 180); };
    query.onblur = close;
    query.oninput = () => {
        close();
        id.value = 0;
        setAddress('');
        query.setCustomValidity(query.value.trim() ? labels.choose : '');
        timer = setTimeout(search, 240);
    };
    query.onkeydown = event => {
        if (event.key === 'Escape') close();
        if (event.key === 'Enter') {
            event.preventDefault();
            if (!list.hidden) list.children[Math.max(0,index)].click();
        }
        if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        if (list.hidden) { close(); search(); return; }
        const count = list.childElementCount;
        index = event.key === 'ArrowDown' ? (index + 1) % count : (index <= 0 ? count - 1 : index - 1);
        const current = list.children[index];
        for (const option of list.children) option.setAttribute('aria-selected',String(option === current));
        query.setAttribute('aria-activedescendant',current.id);
        current.scrollIntoView({block:'nearest'});
    };
    layout(false);
})();
