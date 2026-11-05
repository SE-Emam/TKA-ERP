from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    failures = []
    pg.on('response', lambda r: failures.append((r.status, r.url.split('5173')[1])) if r.status >= 400 else None)
    for path in ['/web/ar/tech-makers.html', '/web/ar/index.html', '/web/ar/programs.html', '/web/tech-makers.html']:
        pg.goto('http://localhost:5173' + path)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(500)
        print({'url': path,
               'sections': pg.evaluate("document.querySelectorAll('main section').length"),
               'cards': pg.evaluate("document.querySelectorAll('.program-grid .program-card').length"),
               'header': pg.evaluate("document.querySelectorAll('#site-header header').length"),
               'footer': pg.evaluate("document.querySelectorAll('#site-footer footer').length"),
               'h1': pg.evaluate("document.querySelector('main h1')?.textContent?.trim()")})
    print({'broken': sorted(set(f for _, f in failures))})
    pg.screenshot(path='/tmp/webar_tm_1280.png', full_page=True)
    pg.set_viewport_size({'width': 390, 'height': 844})
    pg.goto('http://localhost:5173/web/ar/tech-makers.html')
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(400)
    print({'url': 'ar/390', 'sections': pg.evaluate("document.querySelectorAll('main section').length"),
           'overflowX': pg.evaluate('document.documentElement.scrollWidth > innerWidth')})
    pg.screenshot(path='/tmp/webar_tm_390.png', full_page=True)
    b.close()
