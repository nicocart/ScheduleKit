const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');

test('Preview reads a public page without login cookies and keeps simulation private', async t => {
    const requests = [];
    const server = http.createServer(async (req,res) => {
        requests.push({url:req.url, cookie:req.headers.cookie, referrer:req.headers.referer});
        if (req.url === '/preview') {
            res.setHeader('Content-Type','application/json');
            let body = '';
            for await (const chunk of req) body += chunk;
            if (body.includes('woodmart_load_html_dropdowns')) {
                requests.at(-1).menu = body;
                res.end(JSON.stringify({status:'success',data:{7:
                    '<div data-elementor-id="7"><a class="offer" href="/old">Before</a><script src="/tracker"></script></div>'}}));
                return;
            }
            res.end(JSON.stringify({success:true,data:{selected:'Draft',slots:[
                {name:'Unrelated',campaign:'Other',scope:'instances',sourceId:8,device:'all',selector:'.missing'},
                {name:'Menu ad',campaign:'Draft',scope:'instances',sourceId:7,device:'all',selector:'.offer',
                    tag:'a',kind:'element',asset:{text:'Promotion',link:'/campaign'}},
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
        } else if (req.url === '/menus/') {
            res.setHeader('Content-Type','text/html');
            const block = '<div class="dropdown-html-placeholder" data-id="7"></div>';
            res.end(`<style>
                .wd-dropdown-menu {opacity:0; visibility:hidden}
                .wd-offsets-calculated .wd-event-hover:hover>.wd-dropdown-menu {opacity:1;visibility:visible}
                .mobile-nav:not(.wd-opened),.wd-sub-menu:not([data-sk-open]),.wd-nav-mobile:not(.wd-active){display:none}
                .wd-header-mobile-nav {display:none}
                @media(max-width:500px){.wd-nav-header{display:none}.wd-header-mobile-nav{display:block}}
                .wd-carousel {width:100px}.wd-carousel-item{flex:0 0 100%}
            </style>
            <ul class="wd-nav-header"><li class="wd-event-hover"><a href="/store/">Shop</a>
                <div class="wd-dropdown-menu">${block}</div></li></ul>
            <div class="wd-header-mobile-nav"><a href="#">Open</a></div>
            <div class="mobile-nav"><div class="close-side-widget"><a href="#">Close</a></div>
                <ul class="wd-nav-mob-tab"><li data-menu="pages">Pages</li><li data-menu="categories">Categories</li></ul>
                <ul class="wd-nav-mobile mobile-pages-menu wd-active"><li>Home</li></ul>
                <ul class="wd-nav-mobile mobile-categories-menu"><li><a href="#">Products</a>
                    <div class="wd-sub-menu">${block}</div></li></ul>
            </div>
            <div class="wd-carousel-container"><div class="wd-carousel"><div class="wd-carousel-wrap">
                <div class="wd-carousel-item">First</div><div class="wd-carousel-item">Second</div>
            </div></div><button class="wd-btn-arrow wd-next">Next</button></div>
            <div class="elementor-widget" data-settings='{"slides_to_show_mobile":1}'>
              <button class="elementor-menu-toggle">Toggle</button>
              <nav class="elementor-nav-menu--dropdown" style="display:none">Navigation</nav>
              <div class="swiper" style="width:150px"><div class="swiper-wrapper">
                <div class="swiper-slide">One</div><div class="swiper-slide">Two</div>
              </div></div>
            </div>
            <form action="/checkout"><button>Checkout</button></form><a href="/?add-to-cart=1">Buy</a>`);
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
                <iframe width="1366" height="600" credentialless data-sk-frame sandbox="allow-same-origin" referrerpolicy="no-referrer"></iframe>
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
        window.skLabels={guestLogin:'Rejected',guestError:'Failed',page:'Invalid',guestLink:'Link',locate:'Locate',next:'Forward',previous:'Previous'};
    });
    for (const file of ['engine','guest','preview-controls','admin']) {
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
    await page.fill('[name=target]','/menus/');
    await preview();
    const locate = page.getByText('Locate · Menu ad');
    await locate.waitFor();
    const dropdown = frame.locator('.wd-dropdown-menu');
    assert(!await dropdown.isVisible());
    await frame.getByText('Shop',{exact:true}).hover();
    await dropdown.getByText('Promotion').waitFor();
    await page.mouse.move(0,0);
    await locate.click();
    await dropdown.locator('[data-sk-focus]').waitFor();
    await dropdown.locator('a').click();
    assert.match(await page.textContent('#sk-link'),/campaign$/);
    await page.click('[data-do=mobile]');
    await frame.getByText('Open',{exact:true}).click();
    await frame.getByText('Categories',{exact:true}).click();
    await frame.getByText('Products',{exact:true}).click();
    const promo = frame.locator('.mobile-nav .offer');
    await promo.waitFor();
    await frame.getByText('Close',{exact:true}).click();
    assert(!await promo.isVisible());
    await frame.getByText('Next',{exact:true}).click();
    assert.equal(await frame.locator('.wd-carousel-wrap').evaluate(el=>el.scrollLeft),100);
    await frame.getByText('Toggle',{exact:true}).click();
    await frame.getByText('Navigation',{exact:true}).waitFor();
    await frame.locator('.swiper button[aria-label="Forward"]').click();
    assert.equal(await frame.locator('.swiper-wrapper').evaluate(el=>el.scrollLeft),150);
    await frame.getByText('Buy',{exact:true}).click();
    await frame.getByText('Checkout',{exact:true}).click();
    await locate.click();
    await frame.locator('.mobile-nav [data-sk-focus]').waitFor();
    assert.equal(await promo.textContent(),'Promotion');
    const menu = requests.filter(r=>r.menu);
    assert.equal(menu.length,1);
    assert.equal(menu[0].cookie,undefined);
    assert.equal(menu[0].referrer,undefined);
    assert.deepEqual(new URLSearchParams(menu[0].menu).getAll('ids[]'),['7']);
    assert(!requests.some(r=>/tracker|add-to-cart|checkout|campaign/.test(r.url)));
    await page.fill('[name=target]','/?add-to-cart=123');
    await preview();
    assert.equal(await page.textContent('#sk-status'),'Failed');
    assert(!requests.some(r=>r.url.includes('add-to-cart')));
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
