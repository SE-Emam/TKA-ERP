from playwright.sync_api import sync_playwright

ASSET = """() => ({
  headerLogo: (() => { const i = document.querySelector('#site-header header img'); return i ? {src: i.currentSrc.replace('http://localhost:5173',''), naturalW: i.naturalWidth} : null; })(),
  footerLogo: (() => { const i = document.querySelector('#site-footer img'); return i ? {naturalW: i.naturalWidth} : null; })(),
  heroBg: getComputedStyle(document.querySelector('.hero')).backgroundImage,
  sections: document.querySelectorAll('main section').length,
})"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    bad = []
    pg.on('response', lambda r: bad.append((r.status, r.url.split('5173')[1])) if r.status >= 400 else None)
    for path in ['/web/tech-makers.html', '/web/ar/tech-makers.html', '/web/ar/about.html', '/web/ar/index.html']:
        pg.set_viewport_size({'width': 1280, 'height': 900})
        pg.goto('http://localhost:5173' + path)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(600)
        print({'url': path, **pg.evaluate(ASSET)})
    print({'broken4xx': sorted(set(f for _, f in bad))})
    pg.set_viewport_size({'width': 390, 'height': 844})
    pg.goto('http://localhost:5173/web/ar/tech-makers.html')
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(400)
    print({'url': '/web/ar/tech-makers.html', 'w': 390, 'overflowX': pg.evaluate('document.documentElement.scrollWidth > innerWidth'),
           'heroBg': pg.evaluate("getComputedStyle(document.querySelector('.hero')).backgroundImage")})
    pg.screenshot(path='/tmp/webar_fixed_390.png', full_page=True)
    b.close()
