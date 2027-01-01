(() => {
    'use strict';

    function onPage(slot, doc) {
        if (slot.scope === 'site' || slot.scope === 'instances') return true;
        if (!slot.urls) return doc.body.classList.contains(slot.scope === 'page' ? 'page' : 'single-' + slot.scope);
        const path = url => url.pathname.replace(/\/+$/, '');
        const here = new URL(doc.URL === 'about:srcdoc' ? doc.baseURI : doc.URL);
        return slot.urls.some(value => {
            const url = new URL(value, here);
            if (slot.scope === 'path') return (path(here) + '/').startsWith(path(url) + '/');
            if (path(url) !== path(here)) return false;
            for (const [key, val] of url.searchParams) {
                if (here.searchParams.get(key) !== val) return false;
            }
            return ['page_id', 'p', 'post_type', 'product', 's', 'cat', 'category_name', 'product_cat', 'cms_block', 'elementor_library']
                .every(k => here.searchParams.get(k) === url.searchParams.get(k));
        });
    }

    function one(root, selector) {
        if (root.matches(selector)) return root;
        const matches = root.querySelectorAll(selector);
        return matches.length === 1 ? matches[0] : null;
    }

    function sourceRoot(el, id) {
        const root = el.closest('[data-elementor-id]');
        return root?.dataset.elementorId === String(id) ? root : null;
    }

    // Only the picker-generated marquee selector may repeat across header layouts.
    function marqueeSource(selector) {
        return selector.match(/^\[data-elementor-id="(\d+)"\] \.elementor-element-[a-z0-9]+\.elementor-widget-wd_marquee \.wd-marquee$/i)?.[1];
    }

    function bindingIssue(el, selector, root = el.ownerDocument) {
        // RC2 stored generic classes without the original widget identity.
        if (/^\.(?:attachment-|size-|elementor-(?!element-))[\w-]+$/.test(selector) &&
            el.closest('.elementor-element, [class*="elementor-element-"]')) return 'rebind';
        const anchor = selector.match(/^(\.elementor-element-[a-z0-9]+|\.elementor-element\[data-id="[^"]+"\])\s/i);
        if (anchor && root.querySelectorAll(anchor[1]).length !== 1) return 'multiple';
    }

    function inspect(el) {
        if (el.matches('.elementor-widget-wd_marquee .wd-marquee')) {
            const tracks = el.querySelectorAll(':scope > .wd-marquee-content');
            if (tracks.length !== 2) return {ambiguous: true};
            const items = [...tracks].map(track => one(track, '.wd-marquee-item'));
            if (items.includes(null)) return {ambiguous: true};
            const [first, copy] = items.map(inspect);
            if (first.text?.data.trim() !== copy.text?.data.trim() || first.link?.href !== copy.link?.href) {
                return {ambiguous: true};
            }
            return {text:first.text, link:first.link, copyText:copy.text, copyLink:copy.link};
        }
        const link = el.closest('a') || one(el, 'a');
        const img = one(el, 'img');
        const texts = [];
        const walker = el.ownerDocument.createTreeWalker(el, 4);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.data.trim() && !node.parentElement.closest('script,style,svg,noscript,template,[aria-hidden="true"],.screen-reader-text')) {
                texts.push(node);
                if (texts.length > 1) break;
            }
        }
        return {link, img, text: texts.length === 1 ? texts[0] : null};
    }

    function replace(el, slot, parts, undo) {
        const {img, link, text} = parts;
        const a = slot.asset;
        function attr(node, key, value) {
            const original = node.getAttribute(key);
            const set = val => val == null ? node.removeAttribute(key) : node.setAttribute(key, val);
            set(value);
            undo.push(() => set(original));
        }
        function style(key, value) {
            const old = el.style.getPropertyValue(key);
            const priority = el.style.getPropertyPriority(key);
            el.style.setProperty(key, value, 'important');
            undo.push(() => el.style.setProperty(key, old, priority));
        }
        if (a.image && slot.kind === 'image') {
            const picture = img.closest('picture');
            if (picture) {
                for (const source of picture.querySelectorAll('source')) attr(source, 'srcset', null);
            }
            for (const key of ['data-src', 'data-srcset', 'data-lazy-src', 'data-lazy-srcset']) {
                if (img.hasAttribute(key)) attr(img, key, null);
            }
            attr(img, 'srcset', a.srcset || null);
            attr(img, 'src', a.image);
        } else if (a.image) {
            style('background-image', 'url("' + a.image.replace(/["\\\n\r]/g, encodeURIComponent) + '")');
        }
        if (a.position) style('background-position', a.position);
        if (a.alt) attr(img, 'alt', a.alt);
        if (a.text) {
            for (const node of [text, parts.copyText].filter(Boolean)) {
                const old = node.data;
                node.data = a.text;
                undo.push(() => { node.data = old; });
            }
        }
        if (a.link) {
            for (const anchor of [link, parts.copyLink].filter(Boolean)) {
                attr(anchor, 'href', a.link);
                attr(anchor, 'target', a.blank ? '_blank' : '_self');
                if (a.blank) attr(anchor, 'rel', ((anchor.getAttribute('rel') || '') + ' noopener').trim());
            }
        }
        if (a.visibility === 'hide') style('display', 'none');
        if (a.visibility === 'show') {
            attr(el, 'hidden', null);
            if (el.ownerDocument.defaultView.getComputedStyle(el).display === 'none') style('display', 'revert');
        }
    }

    function renderer(doc, report = () => {}) {
        const win = doc.defaultView;
        const active = new Map();
        let slots = [];
        let observer;
        let frame;
        function restore(el) {
            const entry = active.get(el);
            active.delete(el);
            for (const reset of entry.undo.reverse()) reset();
            if (entry.pending) report(entry.slot, 'missing');
        }
        function render() {
            const targets = new Map();
            const width = win.innerWidth;
            const device = width < 768 ? 'mobile' : width < 1025 ? 'tablet' : 'desktop';
            for (const slot of slots) {
                if (slot.device !== 'all' && slot.device !== device) continue;
                const sourceId = slot.scope === 'instances' ? slot.sourceId : marqueeSource(slot.selector);
                const roots = sourceId ? doc.querySelectorAll('[data-elementor-id="' + sourceId + '"]') : [doc];
                if (!roots.length) report(slot, 'missing');
                for (const root of roots) {
                    let matches;
                    try { matches = root.querySelectorAll(slot.selector); }
                    catch { report(slot, 'invalid'); break; }
                    if (matches.length !== 1) {
                        report(slot, matches.length ? 'multiple' : 'missing');
                        continue;
                    }
                    const el = matches[0];
                    if (root !== doc && sourceRoot(el, sourceId) !== root) {
                        report(slot, 'missing');
                        continue;
                    }
                    const issue = bindingIssue(el, slot.selector, root);
                    if (issue) {
                        report(slot, issue);
                        continue;
                    }
                    if (targets.has(el)) {
                        targets.set(el, null);
                        report(slot, 'multiple');
                    } else {
                        targets.set(el, slot);
                    }
                }
            }
            for (const [el, entry] of active) {
                if (JSON.stringify(targets.get(el)) !== entry.key ||
                    entry.nodes.some(node => !node.isConnected)) restore(el);
            }
            for (const [el, slot] of targets) {
                if (!slot || active.has(el)) continue;
                const parts = inspect(el);
                if (parts.ambiguous) {
                    report(slot, 'marqueeAmbiguous');
                    continue;
                }
                const a = slot.asset;
                if (el.localName !== slot.tag || (a.link && !parts.link) || (a.text && !parts.text) ||
                    ((a.alt || (a.image && slot.kind === 'image')) && !parts.img)) {
                    report(slot, 'changed');
                    continue;
                }
                const entry = {key: JSON.stringify(slot), slot, pending: !!a.image, undo: [], nodes: Object.values(parts).filter(Boolean)};
                active.set(el, entry);
                const apply = () => {
                    if (active.get(el) !== entry || !el.isConnected) return;
                    replace(el, slot, parts, entry.undo);
                    entry.pending = false;
                    report(slot, 'ok');
                };
                if (!a.image) {
                    apply();
                    continue;
                }
                // Commit the entire placement only after its replacement image is available.
                const probe = new win.Image();
                probe.onload = apply;
                probe.onerror = () => {
                    if (active.get(el) === entry) {
                        restore(el);
                        report(slot, 'failed');
                    }
                };
                if (slot.kind === 'image') {
                    const fail = () => {
                        if (active.get(el) === entry && entry.undo.length > 1) probe.onerror();
                    };
                    parts.img.addEventListener('error', fail);
                    entry.undo.push(() => parts.img.removeEventListener('error', fail));
                    probe.sizes = parts.img.sizes;
                    probe.srcset = a.srcset || '';
                }
                probe.src = a.image;
            }
        }
        function queue() {
            if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; render(); });
        }
        function update(data) {
            slots = data.filter(slot => onPage(slot, doc));
            observer?.disconnect();
            render();
            if (slots.length) {
                observer = new win.MutationObserver(changes => {
                    if (changes.some(change => [...change.addedNodes, ...change.removedNodes].some(node => node.nodeType === 1))) queue();
                });
                observer.observe(doc.body, {childList: true, subtree: true});
            }
        }
        win.addEventListener('resize', queue);
        return {update, elements(slot) {
            return [...active].filter(([, entry]) => entry.slot === slot && !entry.pending).map(([el]) => el);
        }, expire(time) {
            update(slots.filter(slot => !slot.until || slot.until > time));
        }, destroy() {
            update([]);
            win.cancelAnimationFrame(frame);
            win.removeEventListener('resize', queue);
        }};
    }

    window.ScheduleKit = {renderer, inspect, bindingIssue, sourceRoot, marqueeSource};
    if (!window.scheduleKitEndpoint || window.frameElement?.hasAttribute('data-sk-frame')) return;

    let view, timer, request, offset = 0, next, changed = false;
    const clock = () => (performance.now() + offset) / 1000;
    const ready = document.readyState === 'loading'
        ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, {once: true}))
        : Promise.resolve();

    function plan() {
        clearTimeout(timer);
        const delay = next ? Math.max(0, (next - clock()) * 1000) : Infinity;
        timer = setTimeout(() => {
            if (next && clock() >= next) {
                view?.expire(clock());
                next = null;
            }
            refresh();
        }, changed ? 0 : Math.min(Math.ceil(delay), 60000));
    }

    async function refresh() {
        if (request) return;
        changed = false;
        request = new AbortController();
        const timeout = setTimeout(() => request.abort(), 8000);
        try {
            const paint = window.scheduleKitFirst;
            delete window.scheduleKitFirst;
            let data, received;
            if (paint) {
                const early = await paint.request;
                if (!early) throw Error('Schedule unavailable');
                ({data, received} = early);
            } else {
                const response = await fetch(window.scheduleKitEndpoint, {
                    method: 'POST', credentials: 'omit', cache: 'no-store', signal: request.signal
                });
                if (!response.ok) throw Error(response.status);
                data = await response.json();
                received = performance.now();
            }
            if (!Array.isArray(data.slots) || !Number.isFinite(data.now)) throw Error('Invalid schedule');
            // The server timestamp is taken after WordPress boots, just before sending.
            offset = data.now * 1000 - received;
            await ready;
            if (changed) return;
            view ||= renderer(document, slot => paint?.release(slot.selector));
            next = data.next;
            view.update(data.slots.filter(slot => !slot.until || slot.until > clock()));
        } catch {
            next = null;
            view?.update([]);
        } finally {
            clearTimeout(timeout);
            request = null;
            plan();
        }
    }
    if ('BroadcastChannel' in window) {
        const changes = new BroadcastChannel('schedulekit-live');
        changes.onmessage = () => {
            changed = true;
            refresh();
        };
    }
    window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    refresh();
})();
