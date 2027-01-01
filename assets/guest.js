(() => {
    'use strict';

    // Build a non-executable copy. Only the parent admin page receives preview data.
    window.scheduleKitGuest = async (target, signal) => {
        const labels = window.skLabels;
        const response = await fetch(target, {
            credentials: 'omit', mode: 'same-origin', redirect: 'error',
            referrerPolicy: 'no-referrer', signal
        });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
            throw Error(labels.guestError);
        }
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        if (doc.querySelector('body.logged-in, body.admin-bar, #wpadminbar, #loginform[action*="wp-login.php"]')) {
            throw Error(labels.guestLogin);
        }
        doc.querySelectorAll('script,noscript,iframe,frame,object,embed,base,meta[http-equiv],link:not([rel~="stylesheet"]),video,audio')
            .forEach(node => node.remove());
        for (const node of doc.querySelectorAll('link[data-href],img[data-src],img[data-srcset],source[data-srcset]')) {
            for (const attr of ['href','src','srcset']) {
                const value = node.getAttribute('data-' + attr);
                if (value) node.setAttribute(attr, value);
            }
        }
        for (const img of doc.images) {
            if ((img.getAttribute('width') === '1' && img.getAttribute('height') === '1') ||
                /google-analytics\.com|googletagmanager\.com|facebook\.com\/tr[/?]/i.test(img.getAttribute('src'))) {
                img.removeAttribute('src');
                img.removeAttribute('srcset');
            }
        }
        doc.querySelectorAll('.e-con.e-parent').forEach(node => node.classList.add('e-lazyloaded'));
        doc.querySelectorAll('.elementor-invisible').forEach(node => node.classList.remove('elementor-invisible'));
        const base = doc.createElement('base');
        base.href = target;
        const policy = doc.createElement('meta');
        policy.httpEquiv = 'Content-Security-Policy';
        policy.content = "default-src 'none'; base-uri 'self'; form-action 'none'; style-src 'self' https: 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' https: data:";
        const referrer = doc.createElement('meta');
        referrer.name = 'referrer';
        referrer.content = 'no-referrer';
        doc.head.prepend(policy, referrer, base);
        return '<!doctype html>' + doc.documentElement.outerHTML;
    };
})();
