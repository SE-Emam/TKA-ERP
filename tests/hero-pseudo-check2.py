from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    bad = []
    pg.on('response', lambda r: bad.append((r.status, r.url.split('5173')[1])) if r.status >= 400 else None)
    for path in ['/web/tech-makers.html', '/web/ar/tech-makers.html', '/web/ar/about.html', '/web/ar/index.html', '/web/index.html']:
        pg.goto('http://localhost:5173' + path)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(600)
        print({'url': path,
               'hero': pg.evaluate("getComputedStyle(document.querySelector('.hero'), '::before').backgroundImage.replace('http://localhost:5173','')"),
               'headerLogoW': pg.evaluate("document.querySelector('#site-header header img')?.naturalWidth"),
               'footerLogoW': pg.evaluate("document.querySelector('#site-footer img')?.naturalWidth")})
    print({'broken4xx': sorted(set(f for _, f in bad))})
    b.close()
