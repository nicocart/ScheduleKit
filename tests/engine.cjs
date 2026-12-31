// Run with Node.js and Playwright Chromium available.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');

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
