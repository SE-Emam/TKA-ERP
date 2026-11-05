from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    pg.goto('http://localhost:5173/web/ar/tech-makers.html')
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(600)
    print({'logoImg': pg.evaluate("(() => { const i = document.querySelector('#site-header header img'); return i ? {src: i.currentSrc, naturalW: i.naturalWidth} : null; })()"),
           'footerLogo': pg.evaluate("(() => { const i = document.querySelector('#site-footer img'); return i ? {src: i.currentSrc, naturalW: i.naturalWidth} : null; })()"),
           'heroBg': pg.evaluate("getComputedStyle(document.querySelector('.hero')).getPropertyValue('--hero-image')"),
           'heroDisplayed': pg.evaluate("(() => { const s = document.querySelector('.hero'); const cs = getComputedStyle(s); return cs.backgroundImage; })()")})
    b.close()
