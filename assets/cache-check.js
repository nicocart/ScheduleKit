(() => {
    'use strict';
    if (window.skCache.saved && 'BroadcastChannel' in window) {
        const changes = new BroadcastChannel('schedulekit-live');
        changes.postMessage('refresh');
        changes.close();
    }
    const box = document.querySelector('.sk-cache');
    if (!box) return;
    const url = box.querySelector('select');
    const button = box.querySelector('button');
    const output = box.querySelector('output');
    const labels = window.skCache;

    function inspect(html) {
        // Keep the fetched page inert. Optimizers may turn inline settings into data URLs.
        const template = document.createElement('template');
        template.innerHTML = html;
        let engine, config, version;
        for (const tag of template.content.querySelectorAll('script')) {
            const src = tag.getAttribute('src') || tag.dataset.src || '';
            if (src && (tag.id === 'schedulekit-engine-js' || src.includes('/schedulekit/assets/engine.js'))) {
                engine = tag;
                version = tag.dataset.skVersion || new URL(src, location.href).searchParams.get('ver');
            }
            if (/\b(?:window\.)?scheduleKitEndpoint\s*=/.test(tag.textContent) ||
                (src.startsWith('data:') && (src.includes('scheduleKitEndpoint') || tag.id === 'schedulekit-engine-js-before'))) {
                config = tag;
            }
        }
        if (!engine || !config) return 'missing';
        if ([engine, config].some(tag => tag.dataset.loadingMethod === 'user-interaction' || (tag.dataset.src && !tag.src))) return 'delayed';
        if (!version) return 'unknown';
        if (version !== labels.version) return 'old';
        return 'present';
    }

    url.onchange = () => { output.textContent = ''; };
    button.onclick = async () => {
        button.disabled = url.disabled = true;
        output.className = '';
        output.textContent = labels.checking;
        try {
            const response = await fetch(url.value, {
                mode: 'same-origin', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
                signal: AbortSignal.timeout(12000)
            });
            const headers = response.headers;
            const state = response.ok && headers.get('content-type')?.includes('text/html')
                ? inspect(await response.text()) : 'failed';
            const details = ['HTTP ' + response.status];
            for (const [name, key] of [['FlyingPress', 'x-flying-press-cache'], ['Cloudflare', 'cf-cache-status']]) {
                if (headers.has(key)) details.push(name + ' ' + headers.get(key));
            }
            output.className = state === 'present' ? 'sk-status' : 'sk-warning';
            output.textContent = labels[state] + ' ' + details.join(' · ');
        } catch {
            output.className = 'sk-warning';
            output.textContent = labels.failed;
        } finally {
            button.disabled = url.disabled = false;
        }
    };
})();
