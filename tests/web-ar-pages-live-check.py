from playwright.sync_api import sync_playwright

DROPDOWN = "() => Array.from(document.querySelectorAll('#programs-menu a')).map((a) => ({t: a.textContent.trim(), h: a.getAttribute('href')}))"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)

    # 1) React dropdown labels + click-through destinations
    pg = b.new_page()
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://localhost:5173/ar')
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(300)
    pg.click('.dropdown-trigger')
    pg.wait_for_timeout(300)
    items = pg.evaluate(DROPDOWN)
    print({'url': '/ar', 'labels': [i['t'] for i in items], 'lang': pg.evaluate('document.documentElement.lang')})
    for item in items:
        pg.click('.dropdown-trigger')
        pg.wait_for_timeout(200)
        pg.click(f'#programs-menu a[href="{item["h"]}"]')
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(200)
        print({'clicked': item['t'], 'href': item['h'], 'landed': pg.evaluate('location.pathname')})
        pg.go_back()
        pg.wait_for_load_state('networkidle')
    pg.goto('http://localhost:5173/en')
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(300)
    pg.click('.dropdown-trigger')
    pg.wait_for_timeout(300)
    print({'url': '/en', 'labels': [i['t'] for i in pg.evaluate(DROPDOWN)]})
    pg.close()

    # 2) Static Arabic pages: render + broken-asset audit
    pg2 = b.new_page()
    failures = []
    pg2.on('response', lambda r: failures.append((r.status, r.url)) if r.status >= 400 else None)
    for path in ['/web/ar/tech-makers.html', '/web/ar/index.html', '/web/ar/programs.html']:
        pg2.set_viewport_size({'width': 1280, 'height': 900})
        pg2.goto('http://localhost:5173' + path)
        pg2.wait_for_load_state('networkidle')
        pg2.wait_for_timeout(500)
        print({'url': path,
               'sections': pg2.evaluate("document.querySelectorAll('#page-content section').length"),
               'headerRendered': pg2.evaluate("document.querySelectorAll('#site-header header').length"),
               'footerRendered': pg2.evaluate("document.querySelectorAll('#site-footer footer').length"),
               'lang': pg2.evaluate('document.documentElement.lang')})
    print({'brokenRequests': sorted(set(f for _, f in failures)), 'statuses': sorted(set(s for s, _ in failures))})
    pg2.screenshot(path='/tmp/webar_tm_1280.png', full_page=True)
    pg2.set_viewport_size({'width': 390, 'height': 844})
    pg2.goto('http://localhost:5173/web/ar/tech-makers.html')
    pg2.wait_for_load_state('networkidle')
    pg2.wait_for_timeout(400)
    pg2.screenshot(path='/tmp/webar_tm_390.png', full_page=True)
    pg2.close()
    b.close()
