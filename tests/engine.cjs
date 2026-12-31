// Run with Node.js and Playwright Chromium available.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

test('Cached Elementor background waits for the scheduled image and recovers on failure', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const early = fs.readFileSync(path.resolve(__dirname, '../assets/first-paint.js'), 'utf8');
    const html = `<!doctype html><head>
        <style>#sample-banner{background-image:url(/original.webp);height:200px}</style>
        <script>window.scheduleKitTargets=[['#sample-banner','all','background','div']];
        window.scheduleKitEndpoint='/live';${early}</script>
        <script defer src="/engine.js"></script></head>
        <body><div id="sample-banner" class="elementor-element elementor-element-abc1234"></div></body>`;
    for (const mode of ['active','inactive','broken','unavailable']) {
        const page = await browser.newPage();
        const requests = [];
        let respond;
        const gate = new Promise(resolve => { respond = resolve; });
        await page.route('https://shop.test/**', async route => {
            const url = new URL(route.request().url());
            requests.push(url.pathname);
            if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:html});
            if (url.pathname === '/engine.js') return route.fulfill({path:path.resolve(__dirname, '../assets/engine.js')});
            if (url.pathname === '/live') {
                await gate;
                if (mode === 'unavailable') return route.abort();
                const slot = {tag:'div', selector:'#sample-banner', scope:'site', device:'all', kind:'background',
                    asset:{image:'https://shop.test/promo.webp'}};
                return route.fulfill({json:{now:Date.now()/1000, next:null, slots:mode==='inactive'?[]:[slot]}});
            }
            if (mode === 'broken' && url.pathname === '/promo.webp') return route.abort();
            return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'});
        });
        await page.goto('https://shop.test/', {waitUntil:'domcontentloaded'});
        const hero = page.locator('#sample-banner');
        assert.equal(await hero.evaluate(el=>getComputedStyle(el).backgroundImage), 'none');
        assert.equal((await hero.boundingBox()).height, 200);
        respond();
        await page.waitForFunction(name => getComputedStyle(document.querySelector('#sample-banner')).backgroundImage.includes(name),
            mode==='active'?'promo.webp':'original.webp', {timeout:1800});
        assert.equal(requests.filter(path=>path==='/live').length,1);
        if (mode==='active') assert(!requests.includes('/original.webp'));
        await page.close();
    }
});

test('Pause and expiry remove the override without reloading or restoring a saved image', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const context = await browser.newContext();
    const page = await context.newPage();
    const admin = await context.newPage();
    let state = 'active';
    await page.context().route('https://shop.test/**', route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/live') {
            const now = Date.now() / 1000;
            const next = state === 'ending' ? now + 0.6 : null;
            const slot = {tag:'div', selector:'#sample-banner', scope:'site', device:'all', kind:'background',
                asset:{image:'https://shop.test/campaign.webp'}, until:next || now + 60};
            const slots = state === 'paused' ? [] : [slot];
            if (next) state = 'paused';
            return route.fulfill({json:{now, next, slots}});
        }
        if (path.endsWith('.webp')) return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'});
        return route.fulfill({contentType:'text/html',body:'<style>#sample-banner{background-image:url(/original.webp)}</style><div id="sample-banner"></div>'});
    });
    await admin.goto('https://shop.test/admin');
    await admin.evaluate(() => { window.skCache = {saved:true}; });
    await page.goto('https://shop.test/');
    await page.evaluate(() => {window.scheduleKitEndpoint='/live';});
    const bg = name => page.waitForFunction(name => getComputedStyle(document.querySelector('#sample-banner')).backgroundImage.includes(name),name,{timeout:3500});
    const notify = () => admin.addScriptTag({path:path.resolve(__dirname,'../assets/cache-check.js')});
    await page.addScriptTag({path:path.resolve(__dirname,'../assets/engine.js')});
    await bg('campaign.webp');
    state = 'paused';
    await notify();
    await bg('original.webp');
    await page.addStyleTag({content:'#sample-banner{background-image:url(/new-original.webp)}'});
    state = 'ending';
    await notify();
    await bg('campaign.webp');
    await bg('new-original.webp');
    assert.equal(await page.locator('#sample-banner').evaluate(el=>el.style.backgroundImage), '');
});

test('Cache check reads the anonymous URL and does not execute the returned page', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    const url = 'https://shop.test/sale/';
    await page.context().addCookies([{url, name:'admin', value:'logged-in'}]);
    const config = '<script id="schedulekit-engine-js-before">window.scheduleKitEndpoint="/live";</script>';
    const engine = '<script id="schedulekit-engine-js" src="/engine.js?ver=1.0.0"></script>';
    const responses = [
        ['missing', '<div id="sample-banner"></div>'],
        ['missing', engine],
        ['old', config + engine.replace('1.0.0', '0.9.0')],
        ['unknown', config + engine.replace('?ver=1.0.0', '')],
        ['present', config + engine.replace('?ver=1.0.0"', '" data-sk-version="1.0.0"')],
        ['delayed', config + engine.replace(' src=', ' data-src=')],
        ['present', config + engine],
        ['present', '<script defer src="data:text/javascript,window.scheduleKitEndpoint%3D%22%2Flive%22"></script>' + engine],
    ];
    let html;
    await page.route('https://shop.test/**', async route => {
        const req = route.request();
        if (req.url().endsWith('/admin')) return route.fulfill({contentType:'text/html', body:
            '<section class="sk-cache"><select><option>' + url + '</option></select><button>Check</button><output></output></section>'});
        assert.equal(req.url(), url);
        assert.equal(await req.headerValue('cookie'), null);
        return route.fulfill({contentType:'text/html', body:html, headers:{'X-Flying-Press-Cache':'HIT','CF-Cache-Status':'HIT'}});
    });
    await page.goto('https://shop.test/admin');
    await page.evaluate(() => {window.skCache = {version:'1.0.0',missing:'missing',old:'old',unknown:'unknown',delayed:'delayed',present:'present'};});
    await page.addScriptTag({path:path.resolve(__dirname, '../assets/cache-check.js')});
    for (const [state, markup] of responses) {
        html = markup;
        await page.click('button');
        await page.waitForSelector('button:enabled', {timeout:3000});
        assert.equal(await page.textContent('output'), state + ' HTTP 200 · FlyingPress HIT · Cloudflare HIT');
    }
    assert.equal(await page.evaluate(() => window.scheduleKitEndpoint), undefined);
});

test('Campaign link hints follow the saved value, page choice, overrides and clearing', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    const buttons = 'desktop tablet mobile exit preview simulate before during after'.split(' ');
    await page.route('https://shop.test/search', route => route.fulfill({json:{success:true,data:[
        {id:5,title:'Sample',url:'https://shop.test/page/'}
    ]}}));
    await page.setContent(`<main class="sk"><form>
        <input name="start"><input name="link" value="/saved/">
        <input name="_wpnonce"><input name="type" value="sk_campaign">
        <div class="sk-source"><select name="source_type"><option value="custom">URL</option><option value="page">Page</option></select>
        <input name="source_id" value="0"><div><input type="search" id="sk-query"><div id="sk-results" hidden></div><span role="status"></span></div>
        <div class="sk-address"></div></div>
        <div class="sk-links"><a href="/original/">Original</a><div data-field="link">
          <input type="text" name="assets[1][link]"><input type="checkbox">
        </div><output></output></div>
        <div id="sk-sim"><iframe></iframe></div>
        ${buttons.map(k=>`<button type="button" data-do="${k}">${k}</button>`).join('')}
    </form></main>`);
    await page.evaluate(() => {
        window.skLabels = {sharedLink:'Shared',slotLink:'Slot',originalLink:'Original'};
        window.skSources = {choose:'Select a result'};
        window.ajaxurl = 'https://shop.test/search';
    });
    await page.addScriptTag({path:path.resolve(__dirname,'../assets/sources.js')});
    await page.addScriptTag({path:path.resolve(__dirname,'../assets/admin.js')});
    const hint = () => page.textContent('.sk-links output');
    const own = page.locator('.sk-links input[type=text]');
    const shared = page.locator('[name=link]');
    assert.equal(await hint(),'Shared · /saved/');
    await page.selectOption('select','page');
    await page.fill('#sk-query','Sample');
    await page.locator('#sk-results [role=option]').click({timeout:4000});
    assert.equal(await hint(),'Shared · https://shop.test/page/');
    assert.equal(await page.inputValue('[name=source_id]'),'5');
    await own.fill('/slot/?a=1&b=2');
    await shared.fill('/other/');
    assert.equal(await page.inputValue('[name=source_id]'),'0');
    assert.equal(await hint(),'Slot · /slot/?a=1&b=2');
    await own.fill('');
    assert.equal(await hint(),'Shared · /other/');
    await shared.fill('');
    assert.equal(await hint(),'Original');
    assert(await page.locator('input[type=checkbox]').isDisabled());
    assert.equal(await page.locator('.sk-links a').getAttribute('href'),'/original/');
});

test('Shared content matches once per instance, including dynamically opened menus', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    const button = '<div class="elementor-element elementor-element-a11ce"><a class="elementor-button" href="/old">Original</a></div>';
    const block = (id, content = button) => `<div data-elementor-id="${id}">${content}</div>`;
    await page.setContent(block(12) + block(12) + block(34) + block(12,button + button) + button);
    await page.addScriptTag({path:path.resolve(__dirname,'../assets/engine.js')});
    await page.evaluate(() => {
        window.view = ScheduleKit.renderer(document);
        view.update([{scope:'instances',sourceId:12,selector:'.elementor-element-a11ce .elementor-button',
            tag:'a',kind:'element',device:'all',asset:{text:'Offer',link:'/new'}}]);
    });
    const links = page.locator('a');
    assert.deepEqual(await links.allTextContents(),['Offer','Offer','Original','Original','Original','Original']);
    await page.evaluate(html=>document.body.insertAdjacentHTML('beforeend',html),block(12));
    await page.waitForSelector('[data-elementor-id]:last-child a[href="/new"]',{timeout:3000});
    await page.evaluate(()=>view.update([]));
    assert.equal(await page.locator('a[href="/old"]').count(),7);
    assert.equal(await page.getByText('Original',{exact:true}).count(),7);
});

test('WoodMart marquee binds the overlay and message once and restores both tracks in each header', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    const item = '<span class="wd-marquee-item"><i aria-hidden="true">★</i>Sale<a href="/old" class="wd-fill"></a></span>';
    const block = (id, first = item, second = first) => `<div data-elementor-id="${id}">
        <div class="elementor-element elementor-element-b123abc elementor-widget-wd_marquee" data-id="b123abc">
            <div class="wd-marquee"><div class="wd-marquee-content">${first}</div>
            <div class="wd-marquee-content">${second}</div></div></div></div>`;
    await page.setContent(block(12) + block(12) + block(34) + block(12, item + item) + block(12, item, item.replace('Sale','Other')));
    await page.addScriptTag({path:path.resolve(__dirname,'../assets/engine.js')});
    const before = await page.locator('body').innerHTML();
    const selector = '[data-elementor-id="12"] .elementor-element-b123abc.elementor-widget-wd_marquee .wd-marquee';
    await page.evaluate(selector => {
        window.view = ScheduleKit.renderer(document);
        window.show = (asset, scope = 'site') => view.update([{
            selector, tag:'div', kind:'element', device:'all', scope, sourceId:12, asset
        }]);
        show({text:'Offer',link:'/new',blank:true});
    }, selector);
    assert.equal(await page.locator('a[href="/new"][target="_blank"]').count(),4);
    assert.equal(await page.locator('.wd-marquee-item').filter({hasText:'Offer'}).count(),4);
    assert.equal(await page.locator('i').count(),12);
    assert.equal(await page.locator('[data-elementor-id="34"] a[href="/old"]').count(),2);
    await page.evaluate(() => show({text:'Next'},'instances'));
    assert.equal(await page.locator('a[href="/old"]').count(),12);
    assert.equal(await page.locator('.wd-marquee-item').filter({hasText:'Next'}).count(),4);
    await page.evaluate(() => show({link:'/only'}));
    assert.equal(await page.locator('a[href="/only"]').count(),4);
    assert.equal(await page.locator('.wd-marquee-item').filter({hasText:'Sale'}).count(),11);
    await page.evaluate(() => view.destroy());
    assert.equal(await page.locator('body').innerHTML(),before);
});

test('Elementor picker and renderer keep images and buttons scoped to the selected widget', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const fields = 'id device scope kind selector verified tag original_image original_text original_link width height'.split(' ');
    const buttons = 'desktop tablet mobile open exit confirm mode again cancel parent child verify'.split(' ');
    const widget = id => `<div class="elementor-element elementor-element-${id}" data-id="${id}">
        <a href="/photo"><img class="attachment-full size-full" width="80" height="50" alt="Photo"></a>
        <a class="elementor-button" href="/shop"><span class="elementor-button-text">Shop</span></a></div>`;
    await page.route('https://shop.test/**', route => route.fulfill({
        contentType: 'text/html',
        body: route.request().url().endsWith('/store') ? widget('a8be716') : `<main class="sk"><form>
            ${fields.map(k => `<input name="${k}">`).join('')}
            ${buttons.map(k => `<button type="button" data-do="${k}">${k}</button>`).join('')}
            <input name="target" value="/store"><input type="checkbox" name="fields[]" value="visibility">
            <input type="checkbox" name="fields[]" value="text"><input type="checkbox" name="fields[]" value="link">
            <div id="sk-more"></div>
            <div id="sk-status"></div><div id="sk-controls"></div><div id="sk-picker">
            <div id="sk-side"></div><div id="sk-detail"></div><div id="sk-info"></div><div id="sk-weak"></div>
            <iframe data-sk-frame></iframe></div></form></main>`
    }));
    await page.goto('https://shop.test/admin');
    await page.evaluate(() => { window.skLabels = {rebind: 'Rebind'}; });
    for (const name of ['engine', 'admin']) {
        await page.addScriptTag({path: path.resolve(__dirname, '../assets/' + name + '.js')});
    }
    await page.click('[data-do=open]');
    const frame = page.frameLocator('iframe');
    const selector = page.locator('[name=selector]');
    for (const part of ['img', '.elementor-button-text', '.elementor-button']) {
        await frame.locator(part).evaluate(el => el.click());
        assert.equal(await selector.inputValue(), '.elementor-element-a8be716 ' + part);
        assert.equal(await page.inputValue('[name=original_link]'), 'https://shop.test' + (part === 'img' ? '/photo' : '/shop'));
    }
    await selector.fill('.elementor-button');
    await page.click('[data-do=verify]');
    assert.equal(await page.locator('#sk-status').textContent(), 'Rebind');
    await page.evaluate(() => {
        const doc = document.querySelector('iframe').contentDocument;
        const track = '<div class="wd-marquee-content"><span class="wd-marquee-item">Sale<a class="wd-fill" href="/sale"></a></span></div>';
        const header = '<div data-elementor-id="12"><div class="elementor-element elementor-element-b123abc elementor-widget-wd_marquee" data-id="b123abc"><div class="wd-marquee">' + track + track + '</div></div></div>';
        doc.body.insertAdjacentHTML('beforeend', header + header);
    });
    for (const part of ['.wd-fill', '.wd-marquee-item', '.wd-marquee']) {
        await frame.locator(part).last().evaluate(el=>el.click());
        assert.equal(await page.inputValue('[name=verified]'),'1');
        assert.equal(await page.inputValue('[name=original_text]'),'Sale');
        assert.equal(await page.inputValue('[name=original_link]'),'https://shop.test/sale');
        assert.deepEqual(await page.locator('input:checked:enabled').evaluateAll(nodes=>nodes.map(el=>el.value)),['text','link']);
    }
    await page.click('[data-do=verify]');
    assert.equal(await page.inputValue('[name=verified]'),'1');
    await frame.locator('[data-elementor-id="12"]').evaluateAll(headers => headers.forEach(el => el.remove()));
    const links = () => frame.locator('a').evaluateAll(nodes => nodes.map(el => el.getAttribute('href')));
    await page.evaluate(html => {
        const doc = document.querySelector('iframe').contentDocument;
        const view = ScheduleKit.renderer(doc);
        const slot = {device:'all',scope:'site',asset:{link:'/promo'}};
        window.render = legacy => view.update([
            {...slot, tag:'img', selector:legacy ? '.attachment-full' : '.elementor-element-a8be716 img'},
            {...slot, tag:'a', selector:legacy ? '.elementor-button' : '.elementor-element-a8be716 .elementor-button'}
        ]);
        doc.body.insertAdjacentHTML('beforeend', html);
        render(false);
    }, widget('b33dc78'));
    assert.deepEqual(await links(), ['/promo','/promo','/photo','/shop']);
    await frame.locator('.elementor-element-a8be716').evaluate(el => el.remove());
    await page.evaluate(() => render(false));
    assert.deepEqual(await links(), ['/photo','/shop']);
    await page.evaluate(() => render(true));
    assert.deepEqual(await links(), ['/photo','/shop']);
});

test('Cached page, device switch, dynamic DOM and exact restoration', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    await page.route('https://shop.test/**', route => route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<a id="sale" href="/old" style="display:flex!important"><i>★</i><span>Shop</span></a><div class="promo"></div>'
    }));
    await page.goto('https://shop.test/deals/?utm_source=example');
    await page.addScriptTag({path: path.resolve(__dirname, '../assets/engine.js')});
    await page.evaluate(() => {
        window.view = ScheduleKit.renderer(document);
        window.slot = {tag:'a', selector:'#sale', kind:'element', scope:'single', urls:['/deals'], device:'desktop',
            asset:{text:'<b>Offer</b>',link:'/new',visibility:'hide',blank:true}};
        window.promo = {tag:'div',selector:'.promo',kind:'background',scope:'site',device:'all',
            asset:{image:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}};
        view.update([slot,promo]);
    });
    const sale = page.locator('#sale');
    assert.equal(await sale.getAttribute('href'), '/old', 'ambiguous text must not partly change links');
    await page.evaluate(() => {
        document.querySelector('i').setAttribute('aria-hidden','true');
        view.update([slot,promo]);
    });
    assert.equal(await sale.getAttribute('href'), '/new');
    assert.equal(await sale.isVisible(), false);
    assert.equal(await sale.locator('span').textContent(), '<b>Offer</b>');
    assert.equal(await sale.locator('b').count(), 0);
    await page.waitForFunction(() => document.querySelector('.promo').style.backgroundImage);
    await page.setViewportSize({width:390,height:800});
    await page.waitForSelector('#sale[href="/old"]');
    assert.equal(await sale.getAttribute('target'), null);
    assert.equal(await sale.getAttribute('rel'), null);
    assert.equal(await sale.textContent(), '★Shop');
    assert.equal(await sale.evaluate(el => el.style.getPropertyPriority('display')), 'important');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend','<div class="promo"></div>'));
    await page.waitForFunction(() => [...document.querySelectorAll('.promo')].every(el => !el.style.backgroundImage));
    await page.evaluate(() => {
        document.querySelector('.promo').remove();
        document.querySelector('.promo').outerHTML = '<article class="promo"></article>';
    });
    await page.evaluate(() => view.update([promo]));
    assert.equal(await page.locator('article').evaluate(el=>el.style.backgroundImage), '');
    await page.evaluate(() => {
        const mobile = {...slot, device:'mobile', selector:'.late', asset:{link:'/mobile'}};
        view.update([mobile]);
        document.body.insertAdjacentHTML('beforeend','<a class="late" href="/default">Late</a>');
    });
    await page.waitForSelector('.late[href="/mobile"]');
    await page.evaluate(() => view.destroy());
    assert.equal(await page.locator('.late').getAttribute('href'), '/default');
});
