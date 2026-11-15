from playwright.sync_api import sync_playwright

PAGES = ['/ar', '/en', '/ar/tech-makers', '/ar/certificate', '/ar/programs', '/ar/admissions', '/ar/login',
         '/web/ar/tech-makers.html', '/web/tech-makers.html']

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
    pg.on('console', lambda m: errs.append('console: '+m.text[:120]) if m.type == 'error' else None)
    for path in PAGES:
        pg.set_viewport_size({'width': 1280, 'height': 900})
        pg.goto('http://127.0.0.1:5173'+path); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(350)
        print({'path': path, 'title': pg.title()[:34], 'h1': (pg.evaluate("document.querySelector('h1')?.textContent?.trim()") or '')[:30],
               'sections': pg.evaluate("document.querySelectorAll('main section').length"),
               'overflowX': pg.evaluate('document.documentElement.scrollWidth > innerWidth')})
    # router interactions after the v7 upgrade
    pg.goto('http://127.0.0.1:5173/ar'); pg.wait_for_load_state('networkidle')
    pg.click('.dropdown-trigger'); pg.wait_for_timeout(250)
    pg.click('#programs-menu a[href="/ar/tech-makers"]'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(300)
    print({'navigation': pg.evaluate('location.pathname'), 'h1': pg.evaluate("document.querySelector('h1').textContent.trim()")})
    pg.go_back(); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(200)
    print({'back': pg.evaluate('location.pathname')})
    print({'errors': errs[:5]})
    b.close()
