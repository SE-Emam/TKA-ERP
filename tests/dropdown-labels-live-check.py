from playwright.sync_api import sync_playwright

CHECK = """() => Array.from(document.querySelectorAll('#programs-menu a')).map((a) => a.textContent.trim())"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    pg.set_viewport_size({'width': 1280, 'height': 900})
    for url, want in [('http://localhost:5173/ar', 'ar'), ('http://localhost:5173/en', 'en'), ('http://localhost:5173/', 'en-default')]:
        pg.goto(url)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(300)
        pg.click('.dropdown-trigger')
        pg.wait_for_timeout(300)
        print({'url': url, 'labels': pg.evaluate(CHECK), 'lang': pg.evaluate('document.documentElement.lang')})
        if want == 'ar':
            pg.screenshot(path='/tmp/dropdown-ar.png')
    b.close()
