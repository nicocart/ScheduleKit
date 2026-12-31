// Run with Node.js and Playwright Chromium available.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');

test('Elementor picker and renderer keep images and buttons scoped to the selected widget', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const fields = 'id device scope kind custom selector verified tag original_image original_text original_link width height'.split(' ');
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
            <div class="sk-asset"><div data-field="visibility"></div></div><div id="sk-more"></div>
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
    }
    await selector.fill('.elementor-button');
    await page.click('[data-do=verify]');
    assert.equal(await page.locator('#sk-status').textContent(), 'Rebind');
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
