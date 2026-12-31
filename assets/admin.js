(() => {
    'use strict';
    const $ = selector => document.querySelector('.sk ' + selector);
    const form = $('form');
    if (!form) return;
    const field = name => form.elements.namedItem(name);
    const frame = $('iframe');
    const status = $('#sk-status');
    const sim = $('#sk-sim');
    const labels = window.skLabels;
    const api = window.ScheduleKit;
    const picker = $('#sk-picker');
    const button = (id, fn) => $('[data-do="' + id + '"]').addEventListener('click', fn);
    let url, view;

    function openPage() {
        let target;
        try { target = new URL(field('target').value, location.href); }
        catch { status.textContent = labels.page; return; }
        if (target.origin !== location.origin || /\/wp-(admin|login\.php)(\/|$)/i.test(target.pathname)) {
            status.textContent = labels.page;
            return;
        }
        url = target.href;
        frame.src = url;
    }

    const widths = {desktop: 1366, tablet: 900, mobile: 390};
    function viewport(key) {
        frame.style.width = widths[key] + 'px';
        for (const id in widths) $('[data-do="' + id + '"]').setAttribute('aria-pressed', String(key === id));
    }
    for (const key in widths) button(key, () => viewport(key));
    viewport(widths[field('device')?.value] ? field('device').value : 'desktop');

    for (const box of form.querySelectorAll('[data-field="image"]')) {
        const img = box.querySelector('.sk-media');
        const id = box.querySelector('input');
        const warning = box.querySelector('.sk-warning');
        box.querySelector('[data-do=media]').onclick = () => {
            const library = wp.media({title: labels.select, library: {type: 'image'}, multiple: false});
            library.on('select', () => {
                const media = library.state().get('selection').first().toJSON();
                id.value = media.id;
                img.src = media.sizes?.medium?.url || media.url;
                img.hidden = false;
                const {width, height} = box.parentElement.dataset;
                warning.textContent = +width && (+width !== media.width || +height !== media.height) ? labels.size : '';
            });
            library.open();
        };
        box.querySelector('[data-do=remove]').onclick = () => {
            id.value = '';
            img.hidden = true;
            img.removeAttribute('src');
            warning.textContent = '';
        };
    }

    if (sim) {
        const editor = !!field('start');
        function conflict() {
            for (const row of form.querySelectorAll('.sk-row')) {
                const enabled = row.querySelector('input').checked;
                row.querySelector('.sk-asset').hidden = !enabled;
                const names = JSON.parse(row.dataset.others)
                    .filter(([start, end]) => start < field('end').value && field('start').value < end)
                    .map(item => item[2]);
                row.querySelector('.sk-warning').textContent = enabled && names.length ? labels.overlap + ' · ' + names.join('、') : '';
            }
        }
        form.addEventListener('change', conflict);
        conflict();
        let token = 0;
        function exit() {
            ++token;
            view?.destroy();
            view = null;
            url = null;
            frame.removeAttribute('src');
            sim.classList.remove('sk-full');
            if (editor) sim.hidden = true;
            status.textContent = '';
            $('#sk-report').replaceChildren();
        }
        button('exit', exit);
        async function simulate() {
            if (!url || !frame.contentDocument?.body) return;
            const seq = ++token;
            const body = new FormData(form);
            body.set('action', 'schedulekit_preview');
            const report = $('#sk-report');
            report.replaceChildren();
            view?.destroy();
            const messages = new Map();
            view = api.renderer(frame.contentDocument, (slot, state) => {
                messages.set(slot.selector, slot.selector + ' · ' + labels[state]);
                report.textContent = [...messages.values()].join('　');
            });
            status.textContent = '…';
            try {
                const response = await fetch(window.ajaxurl, {method: 'POST', body});
                const result = await response.json();
                if (seq !== token) return;
                if (!result.success) {
                    status.textContent = result.data || labels.error;
                    return;
                }
                status.textContent = field('at').value.replace('T', ' ') + ' · ' + (result.data.names.join('、') || labels.none);
                view.update(result.data.slots);
            } catch {
                if (seq === token) status.textContent = labels.error;
            }
        }
        frame.onload = () => {
            if (!url) return;
            if (!frame.contentDocument?.body) status.textContent = labels.page;
            else simulate();
        };
        function begin() {
            sim.hidden = false;
            sim.classList.add('sk-full');
            openPage();
        }
        function phase(which) {
            const key = which === 'after' ? 'end' : 'start';
            const value = editor ? field(key).value : field('id').selectedOptions[0].dataset[key];
            if (!value) return;
            const date = new Date(value + 'Z');
            if (which === 'before') date.setUTCMinutes(date.getUTCMinutes() - 1);
            field('at').value = date.toISOString().slice(0, 19);
            if (url) simulate();
        }
        button('simulate', begin);
        for (const key of ['before', 'during', 'after']) button(key, () => phase(key));
        if (editor) button('preview', () => {
            if (!form.reportValidity()) return;
            phase('during');
            begin();
        });
        else {
            field('id').onchange = () => phase('during');
            form.onsubmit = event => { event.preventDefault(); begin(); };
        }
        return;
    }

    if (!picker) return;
    const controls = $('#sk-controls');
    const selector = field('selector');
    const verified = field('verified');
    const info = $('#sk-info');
    const detail = $('#sk-detail');
    const fields = [...form.querySelectorAll('[name="fields[]"]')];
    const existing = Number(field('id').value);
    let doc, hovered, selected, overlay, interacting = false, branch;
    let parts = {};
    const original = {selector: selector.value, tag: field('tag').value, kind: field('kind').value, fields: fields.map(box => box.checked)};

    function unique(el, css) {
        const nodes = doc.querySelectorAll(css);
        return nodes.length === 1 && nodes[0] === el;
    }
    const transient = /^(?:active|current|is-|has-|lazy|loaded|animated|swiper-|slick-|wd-active|menu-item-\d+$|post-\d+$|wp-image-|elementor-(?:widget|element$)|[a-f0-9]{12,}|\d)/i;
    function candidates(el) {
        const list = [];
        if (el.id && !transient.test(el.id)) list.push('#' + CSS.escape(el.id));
        for (const name of ['data-slot', 'data-schedulekit', 'data-testid', 'data-banner']) {
            if (el.getAttribute(name)) list.push('[' + name + '="' + CSS.escape(el.getAttribute(name)) + '"]');
        }
        const classes = [...el.classList];
        const elementor = classes.find(c => /^elementor-element-[a-z0-9]+$/i.test(c));
        if (elementor) list.push('.' + CSS.escape(elementor));
        for (const c of classes) if (!transient.test(c)) list.push('.' + CSS.escape(c));
        return list;
    }
    function generate(el) {
        const list = candidates(el);
        const widget = el.closest('.elementor-element, [class*="elementor-element-"]');
        if (widget) {
            const explicit = list.find(css => (css.startsWith('#') || css.startsWith('[')) && unique(el, css));
            if (explicit) return explicit;
            const id = [...widget.classList].find(c => /^elementor-element-[a-z0-9]+$/i.test(c));
            const anchor = id ? '.' + id : widget.dataset.id && '.elementor-element[data-id="' + CSS.escape(widget.dataset.id) + '"]';
            if (!anchor || !unique(widget, anchor)) return null;
            if (widget === el) return anchor;
            const parts = el.localName === 'img' ? ['img'] : [...list, el.localName];
            const part = parts.find(css => unique(el, anchor + ' ' + css));
            return part ? anchor + ' ' + part : null;
        }
        for (const css of list) if (unique(el, css)) return css;
        let path = '', structural = '';
        for (let node = el; node && node !== doc.body; node = node.parentElement) {
            const anchors = candidates(node.parentElement);
            for (const anchor of anchors) {
                for (const part of [node.localName, ...candidates(node)]) {
                    const css = anchor + ' > ' + part + path;
                    if (unique(el, css)) return css;
                }
            }
            const index = [...node.parentElement.children].indexOf(node) + 1;
            path = ' > ' + node.localName + path;
            structural = ' > ' + node.localName + ':nth-child(' + index + ')' + structural;
            const stable = anchors.find(anchor => unique(node.parentElement, anchor));
            if (stable) return stable + structural;
        }
        return 'body' + structural;
    }

    function sync() {
        $('#sk-more').hidden = field('scope').value !== 'multi';
        const kind = field('kind').value;
        const allowed = {text: !!parts.text, link: !!parts.link, visibility: true,
            image: kind === 'background' || (kind === 'image' && !!parts.img),
            position: kind === 'background', alt: kind === 'image' && !!parts.img};
        for (const box of fields) {
            box.disabled = !allowed[box.value];
            const area = $('[data-field="' + box.value + '"]');
            area.hidden = box.disabled || !box.checked;
        }
        $('.sk-asset').hidden = field('custom').value !== '1';
    }
    form.addEventListener('change', sync);
    sync();

    function highlight(el) {
        hovered = el;
        overlay.hidden = !el;
        if (!el) return;
        const r = el.getBoundingClientRect();
        Object.assign(overlay.style, {left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px'});
        info.textContent = '<' + el.localName + '> · ' + Math.round(r.width) + ' × ' + Math.round(r.height);
    }

    function clear() {
        selected = null;
        verified.value = '0';
        status.textContent = info.textContent = detail.textContent = $('#sk-weak').textContent = '';
        if (overlay) highlight(null);
    }

    function choose(el, auto = true) {
        if (!el || el === doc.body || !doc.body.contains(el) || el.closest('#wpadminbar,script,style,noscript,iframe')) return;
        if (auto) selector.value = generate(el) || '';
        if (!selector.value || !unique(el, selector.value)) {
            clear();
            status.textContent = labels.multiple;
            return;
        }
        const issue = api.bindingIssue(el, selector.value);
        if (issue) {
            clear();
            status.textContent = labels[issue];
            return;
        }
        selected = el;
        highlight(el);
        const r = el.getBoundingClientRect();
        parts = api.inspect(el);
        const bg = doc.defaultView.getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1];
        if (auto) {
            field('kind').value = bg ? 'background' : parts.img ? 'image' : 'element';
            if (!existing) {
                for (const box of fields) {
                    box.checked = box.value === 'link' && !!parts.link ||
                        box.value === 'image' && !!(bg || parts.img) ||
                        box.value === 'text' && !!parts.text && !bg && !parts.img;
                }
                if (!fields.some(box => box.checked)) fields.find(box => box.value === 'visibility').checked = true;
            }
        }
        const image = field('kind').value === 'image' ? parts.img?.currentSrc || parts.img?.src : bg;
        field('original_image').value = image || '';
        field('original_link').value = parts.link?.href || '';
        field('original_text').value = parts.text?.data.trim().slice(0, 300) || '';
        field('tag').value = el.localName;
        field('width').value = Math.round(r.width);
        field('height').value = Math.round(r.height);
        detail.textContent = [image, parts.link?.href, field('original_text').value].filter(Boolean).join(' · ');
        const weak = /:nth-|:first-|:last-|swiper|slick|active|lazyload/.test(selector.value) || !!el.closest('.swiper-slide-duplicate,.slick-cloned');
        $('#sk-weak').textContent = weak ? labels.weak : '';
        verified.value = '1';
        status.textContent = labels.ok + ' · ' + labels.matches + ' 1';
        sync();
    }

    function verify() {
        clear();
        if (!doc || !selector.value) return;
        let found;
        try { found = doc.querySelectorAll(selector.value); }
        catch { status.textContent = labels.invalid; return; }
        if (found.length !== 1) {
            status.textContent = (found.length ? labels.multiple : labels.missing) + ' · ' + labels.matches + ' ' + found.length;
            return;
        }
        const el = found[0];
        if (existing && selector.value === original.selector && original.tag !== el.localName) {
            status.textContent = labels.changed;
            return;
        }
        choose(el, false);
        if (selected && fields.some(box => box.checked && box.disabled)) {
            verified.value = '0';
            status.textContent = labels.changed;
        }
        if (selected) el.scrollIntoView({block: 'center'});
    }
    function mode(value) {
        interacting = value;
        $('[data-do=mode]').textContent = interacting ? labels.pick : labels.interact;
        if (overlay) highlight(interacting ? null : selected);
    }
    function open() {
        picker.hidden = false;
        picker.classList.add('sk-full');
        $('#sk-side').append(status, controls);
        if (!doc) openPage();
        else if (selected) highlight(selected);
    }
    button('open', open);
    button('exit', () => {
        picker.hidden = true;
        picker.classList.remove('sk-full');
        picker.before(status);
        picker.after(controls);
    });
    button('confirm', () => {
        if (verified.value === '1') $('[data-do=exit]').click();
        else verify();
    });
    button('mode', () => mode(!interacting));
    button('again', () => { clear(); mode(false); });
    button('cancel', () => {
        selector.value = original.selector;
        field('kind').value = original.kind;
        fields.forEach((box, i) => { box.checked = original.fields[i]; });
        verify();
    });
    button('parent', () => { if (selected) { branch = selected; choose(selected.parentElement); } });
    button('child', () => {
        if (selected) choose(branch?.parentElement === selected ? branch : selected.firstElementChild);
    });
    button('verify', () => { if (doc) verify(); else open(); });
    selector.oninput = clear;
    field('kind').onchange = () => { if (selected) choose(selected, false); };
    field('device').onchange = () => viewport(widths[field('device').value] ? field('device').value : 'desktop');
    field('target').oninput = () => { clear(); doc = null; url = null; };
    frame.onload = () => {
        if (!url) return;
        doc = frame.contentDocument;
        clear();
        if (!doc?.body || doc.location.pathname.replace(/\/$/, '') !== new URL(url).pathname.replace(/\/$/, '') || doc.location.search !== new URL(url).search) {
            doc = null;
            status.textContent = labels.page;
            return;
        }
        overlay = doc.createElement('div');
        overlay.style.cssText = 'position:fixed!important;pointer-events:none!important;z-index:2147483647!important;outline:2px solid #007cba!important;background:rgba(0,124,186,.13)!important';
        overlay.hidden = true;
        doc.documentElement.append(overlay);
        mode(false);
        doc.addEventListener('mousemove', event => {
            if (!interacting && !selected) highlight(event.target);
        }, true);
        doc.addEventListener('click', event => {
            if (interacting) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            choose(event.target);
        }, true);
        const reposition = () => { if (hovered && !interacting) highlight(hovered); };
        doc.addEventListener('scroll', reposition, true);
        doc.defaultView.addEventListener('resize', reposition);
        if (selector.value) verify();
    };
    form.addEventListener('submit', event => {
        if (!selected?.isConnected || !unique(selected, selector.value) || verified.value !== '1') {
            event.preventDefault();
            open();
            if (doc) verify();
        }
    });
    if (existing) open();
})();
