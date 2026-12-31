(() => {
    if (window.frameElement?.hasAttribute('data-sk-frame')) return;
    const device = innerWidth < 768 ? 'mobile' : innerWidth < 1025 ? 'tablet' : 'desktop';
    const styles = new Map();
    for (const [selector, screen, kind, tag] of window.scheduleKitTargets) {
        if (screen !== 'all' && screen !== device || styles.has(selector)) continue;
        const style = document.createElement('style');
        const img = kind === 'image' && tag !== 'img' ? ' img' : '';
        const rule = kind === 'image' ? 'opacity:0' : 'background-image:none';
        style.textContent = 'html:root ' + selector + img + '{' + rule + '!important;transition:none!important}';
        document.head.append(style);
        styles.set(selector, style);
    }
    if (!styles.size) return;
    // An unavailable engine must never leave a placement empty.
    const release = selector => {
        styles.get(selector)?.remove();
        styles.delete(selector);
    };
    const finish = () => { for (const key of styles.keys()) release(key); };
    setTimeout(finish, 2500);
    const request = fetch(window.scheduleKitEndpoint, {
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000)
    }).then(async response => {
        if (!response.ok) throw Error(response.status);
        const data = await response.json();
        const received = performance.now();
        const pending = new Set(data.slots.filter(s => s.asset.image && (s.device === 'all' || s.device === device)).map(s => s.selector));
        for (const key of styles.keys()) if (!pending.has(key)) release(key);
        return {data, received};
    }).catch(() => { finish(); return null; });
    window.scheduleKitFirst = {request, release};
})();
