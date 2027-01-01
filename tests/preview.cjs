const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');

test('Preview reads a public page without login cookies and keeps simulation private', async t => {
    const requests = [];
    const server = http.createServer((req,res) => {
        requests.push({url:req.url, cookie:req.headers.cookie, referrer:req.headers.referer});
        if (req.url === '/preview') {
            res.setHeader('Content-Type','application/json');
            res.end(JSON.stringify({success:true,data:{selected:'Draft',slots:[
                {name:'Unrelated',campaign:'Other',scope:'instances',sourceId:7,device:'all',selector:'.missing'},
                {name:'Banner',campaign:'Draft',tag:'a',kind:'element',scope:'single',urls:['/store/'],selector:'#banner',
                    device:'all',asset:{text:'Draft',link:'/next'}}
            ]}}));
        } else if (req.url === '/store/') {
            res.setHeader('Content-Type','text/html');
            res.end(`<!doctype html><html><head><base href="/bad/"><link rel="stylesheet" data-href="/theme.css">
                <script>fetch('/collect')</script><script src="/gtag.js"></script></head>
                <body class="page"><a href="/old" id="banner">Original</a>
                <img src="product.png"><img width="1" height="1" src="/pixel">
                <noscript><img src="/noscript"></noscript><iframe src="/tracker"></iframe></body></html>`);
        } else if (req.url === '/theme.css') {
            res.setHeader('Content-Type','text/css');
            res.end('#banner{color:rgb(20,40,60)}');
        } else if (req.url === '/logged-in') {
            res.setHeader('Content-Type','text/html');
            res.end('<body class="logged-in"><div id="wpadminbar">Admin</div></body>');
        } else if (req.url === '/admin') {
            res.setHeader('Set-Cookie','wordpress_logged_in_mock=active; Path=/; HttpOnly');
            res.setHeader('Content-Type','text/html');
            const buttons = 'desktop tablet mobile exit simulate before during after'.split(' ');
            res.end(`<main class="sk"><form><section id="sk-sim">
                <select name="id"><option>1</option></select><input name="at" value="2027-01-01T12:00">
                <input name="target" value="/store/"><div id="sk-status"></div><div id="sk-report"></div>
                <output id="sk-link"></output>
                ${buttons.map(k=>`<button type="button" data-do="${k}">${k}</button>`).join('')}
                <iframe credentialless data-sk-frame sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe>
            </section></form></main>`);
        } else {
            res.writeHead(204).end();
        }
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const browser = await chromium.launch();
    t.after(()=>browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const site = 'http://127.0.0.1:' + server.address().port;
    await page.goto(site + '/admin');
    await page.evaluate(()=>{
        window.ajaxurl='/preview';
        window.skLabels={guestLogin:'Rejected',guestError:'Failed',page:'Invalid',guestLink:'Link'};
    });
    for (const file of ['engine','guest','admin']) {
        await page.addScriptTag({path:path.resolve(__dirname,'../assets/'+file+'.js')});
    }
    const preview = () => page.click('[data-do=simulate]');
    await preview();
    const frame = page.frameLocator('iframe');
    await frame.getByText('Draft',{exact:true}).waitFor();
    assert.match(await page.textContent('#sk-status'),/Draft$/);
    assert(! (await page.textContent('#sk-report')).includes('Unrelated'));
    assert.equal(await frame.locator('#banner').evaluate(el=>getComputedStyle(el).color),'rgb(20, 40, 60)');
    await frame.locator('#banner').click();
    assert.match(await page.textContent('#sk-link'),/\/next$/);
    assert.equal(await frame.locator('script,iframe').count(),0);
    for (const url of ['/store/','/store/product.png','/theme.css']) {
        const hits = requests.filter(r=>r.url===url);
        assert(hits.length,url + ' missing');
        assert(hits.every(r=>!r.cookie && !r.referrer),url + ' credentials');
    }
    assert(requests.find(r=>r.url==='/preview').cookie.includes('wordpress_logged_in_mock'));
    assert(!requests.some(r=>/gtag|collect|tracker|pixel|noscript|\/next|\/bad/.test(r.url)));
    await page.fill('[name=target]','/logged-in');
    await preview();
    await page.getByText('Rejected',{exact:true}).waitFor();
    assert.equal(await frame.locator('#wpadminbar').count(),0);
    await page.fill('[name=target]','/wp-admin/');
    await preview();
    assert.equal(await page.textContent('#sk-status'),'Invalid');
    assert(!requests.some(r=>r.url==='/wp-admin/'));
    await page.click('[data-do=exit]');
    assert.equal(await page.locator('iframe').getAttribute('srcdoc'),null);
});
