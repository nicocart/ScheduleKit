(() => {
    'use strict';

    // All handlers run in the admin page. The guest frame stays scriptless.
    window.scheduleKitControls = (doc, labels) => {
        const win = doc.defaultView;
        const drawer = doc.querySelector('.mobile-nav');
        const style = doc.createElement('style');
        style.textContent = [
            '.wd-dropdown-menu[data-sk-open]{visibility:visible!important;opacity:1!important;pointer-events:auto!important;transform:none!important}',
            '.mobile-nav [data-sk-open],.elementor-nav-menu [data-sk-open],.elementor-menu-toggle.elementor-active~nav.elementor-nav-menu--dropdown{display:block!important;visibility:visible!important;opacity:1!important;height:auto!important;max-height:none!important;transform:none!important}',
            '.mobile-nav .wd-nav-opener{background:transparent;border:0;color:inherit;padding:0;min-height:36px}',
            '[data-sk-focus]{outline:3px solid #007cba!important;outline-offset:-3px!important;box-shadow:inset 0 0 0 5px #fff9!important}',
            '[data-sk-track]{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;scroll-snap-type:x mandatory;transform:none!important;scrollbar-width:none;touch-action:auto}',
            '[data-sk-track]>*{scroll-snap-align:start;flex-shrink:0}',
            '[data-sk-track]>.swiper-slide{flex:0 0 calc(100% / var(--sk-count,1))!important}',
            '.sk-preview-arrow{position:absolute;top:50%;z-index:10;min-width:32px;background:#fff;color:#111;padding:5px;font:24px/1 sans-serif}'
        ].join('\n');
        doc.head.append(style);

        function mobile(open) {
            drawer?.classList.toggle('wd-opened',open);
            doc.querySelector('.wd-close-side')?.classList.toggle('wd-close-side-opened',open);
            for (const button of doc.querySelectorAll('.wd-header-mobile-nav')) {
                button.classList.toggle('wd-opened',open);
                button.querySelector('a')?.setAttribute('aria-expanded',String(open));
            }
        }
        function tab(name) {
            for (const item of drawer.querySelectorAll('.wd-nav-mob-tab [data-menu]')) {
                item.classList.toggle('wd-active',item.dataset.menu === name);
            }
            for (const menu of drawer.querySelectorAll('.wd-nav-mobile')) {
                menu.classList.toggle('wd-active',menu.classList.contains('mobile-' + name + '-menu'));
            }
        }
        function toggleNav(button,open) {
            button.classList.toggle('elementor-active',open);
            button.setAttribute('aria-expanded',String(open));
            button.parentElement.querySelector('nav.elementor-nav-menu--dropdown')?.setAttribute('aria-hidden',String(!open));
        }
        const submenu = ':scope > :is(.wd-dropdown-menu,.wd-sub-menu,.sub-sub-menu,.sub-menu)';
        function expand(panel,open) {
            const item = panel.parentElement;
            panel.toggleAttribute('data-sk-open',open);
            if (panel.matches('.wd-dropdown-menu')) panel.classList.toggle('wd-opened',open);
            item.classList.toggle('opener-page',open);
            item.querySelector(':scope > .wd-nav-opener')?.classList.toggle('wd-active',open);
            item.querySelector(':scope > a')?.setAttribute('aria-expanded',String(open));
        }
        function closeDropdowns(except) {
            for (const panel of doc.querySelectorAll('[data-sk-open]')) {
                if (!panel.parentElement.contains(except)) expand(panel,false);
            }
        }
        function fit(panel) {
            panel.style.removeProperty('left');
            panel.style.maxWidth = '100vw';
            const rect = panel.getBoundingClientRect();
            if (!rect.width) return;
            const shift = Math.max(-rect.left, Math.min(0,doc.documentElement.clientWidth - rect.right));
            if (shift) panel.style.left = (panel.offsetLeft + shift) + 'px';
        }
        for (const panel of doc.querySelectorAll('.wd-nav-header .wd-dropdown-menu')) {
            panel.parentElement.addEventListener('mouseenter', () => {
                closeDropdowns(panel);
                fit(panel);
            });
        }
        for (const item of doc.querySelectorAll('.mobile-nav .wd-nav-mobile li')) {
            if (!item.querySelector(submenu) || item.querySelector(':scope > .wd-nav-opener')) continue;
            const arrow = doc.createElement('button');
            arrow.type = 'button';
            arrow.className = 'wd-nav-opener';
            arrow.setAttribute('aria-label', labels.submenu);
            item.append(arrow);
        }

        const tracks = [...doc.querySelectorAll('.wd-carousel > .wd-carousel-wrap, .swiper > .swiper-wrapper, .swiper-container > .swiper-wrapper')];
        function sizeSlides() {
            for (const track of tracks) {
                if (!track.matches('.swiper-wrapper')) continue;
                const widget = track.closest('[data-settings]');
                if (!widget) continue;
                let settings;
                try { settings = JSON.parse(widget.dataset.settings); }
                catch { continue; }
                const size = win.innerWidth < 768 ? 'slides_to_show_mobile' : win.innerWidth < 1025 ? 'slides_to_show_tablet' : 'slides_to_show';
                track.style.setProperty('--sk-count', Math.max(1, Number(settings?.[size]) || 1));
            }
        }
        for (const track of tracks) {
            const slides = [...track.children];
            if (slides.length < 2) continue;
            track.dataset.skTrack = '';
            const container = track.closest('.wd-carousel-inner,.wd-carousel-container,.elementor-widget') || track.parentElement;
            for (const dir of [-1,1]) {
                let arrow = container.querySelector(dir < 0
                    ? '.wd-btn-arrow.wd-prev,.elementor-swiper-button-prev,.swiper-button-prev'
                    : '.wd-btn-arrow.wd-next,.elementor-swiper-button-next,.swiper-button-next');
                if (!arrow) {
                    arrow = doc.createElement('button');
                    arrow.type = 'button';
                    arrow.className = 'sk-preview-arrow';
                    arrow.style[dir < 0 ? 'left' : 'right'] = '0';
                    arrow.textContent = dir < 0 ? '‹' : '›';
                    track.parentElement.append(arrow);
                }
                arrow.classList.remove('wd-disabled','swiper-button-disabled');
                arrow.setAttribute('aria-label',dir < 0 ? labels.previous : labels.next);
                arrow.addEventListener('click', event => {
                    event.preventDefault();
                    const step = slides[1].offsetLeft - slides[0].offsetLeft;
                    const end = track.scrollWidth - track.clientWidth;
                    const position = Math.abs(track.scrollLeft);
                    if (dir > 0 && position >= end - 1) track.scrollLeft = 0;
                    else if (dir < 0 && position < 1) track.scrollLeft = Math.sign(step) * end;
                    else track.scrollBy({left:dir * step});
                });
            }
        }
        sizeSlides();
        function closeMenus() {
            mobile(false);
            closeDropdowns();
            for (const toggle of doc.querySelectorAll('.elementor-menu-toggle.elementor-active')) toggleNav(toggle,false);
        }
        win.addEventListener('resize', () => {
            closeMenus();
            sizeSlides();
        });
        doc.addEventListener('keydown', event => {
            if (event.key === 'Escape') closeMenus();
        });
        doc.addEventListener('submit', event => event.preventDefault(),true);
        doc.addEventListener('click', event => {
            const el = event.target;
            const toggle = el.closest('.elementor-menu-toggle');
            if (toggle) {
                event.preventDefault();
                toggleNav(toggle,!toggle.classList.contains('elementor-active'));
                return;
            }
            if (el.closest('.wd-header-mobile-nav,.mobile-nav .close-side-widget,.wd-close-side')) {
                mobile(!!el.closest('.wd-header-mobile-nav') && !drawer?.classList.contains('wd-opened'));
                event.preventDefault();
                return;
            }
            const tabItem = el.closest('.mobile-nav .wd-nav-mob-tab [data-menu]');
            if (tabItem) {
                tab(tabItem.dataset.menu);
                event.preventDefault();
                return;
            }
            const trigger = el.closest('.wd-nav-mobile li > .wd-nav-opener,.wd-nav-mobile li > a,.wd-nav-header li > a,.elementor-nav-menu li > a');
            const panel = trigger?.parentElement.querySelector(submenu);
            closeDropdowns(el);
            if (panel) {
                event.preventDefault();
                expand(panel,!panel.hasAttribute('data-sk-open'));
                if (panel.matches('.wd-dropdown-menu')) fit(panel);
            }
        },true);

        let timer;
        return function locate(elements) {
            const candidates = elements.filter(el => el.isConnected);
            const el = candidates.find(node => node.getClientRects().length && !node.closest('.mobile-nav'))
                || candidates.find(node => !!node.closest('.mobile-nav') === (win.innerWidth <= 1024))
                || candidates[0];
            if (!el) return false;
            const inside = !!el.closest('.mobile-nav');
            mobile(inside);
            closeDropdowns(el);
            const toggle = el.closest('nav.elementor-nav-menu--dropdown')?.parentElement.querySelector('.elementor-menu-toggle');
            if (toggle) toggleNav(toggle,true);
            if (inside) {
                if (el.closest('.mobile-categories-menu')) tab('categories');
                if (el.closest('.mobile-pages-menu')) tab('pages');
            }
            for (let node=el; node && node !== doc.body; node=node.parentElement) {
                if (node.matches('li > .wd-dropdown-menu,li > .wd-sub-menu,li > .sub-sub-menu,.elementor-nav-menu li > .sub-menu')) {
                    expand(node,true);
                    if (node.matches('.wd-dropdown-menu')) fit(node);
                }
            }
            doc.querySelector('[data-sk-focus]')?.removeAttribute('data-sk-focus');
            if (!el.getClientRects().length) return false;
            el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
            el.setAttribute('data-sk-focus','');
            win.clearTimeout(timer);
            timer = win.setTimeout(()=>el.removeAttribute('data-sk-focus'),3500);
            return true;
        };
    };
})();
