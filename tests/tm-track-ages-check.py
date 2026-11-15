from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    for url in ['http://localhost:5173/ar/tech-makers', 'http://localhost:5173/web/ar/tech-makers.html', 'http://localhost:5173/web/tech-makers.html']:
        for w in (1280, 800, 390):
            pg.set_viewport_size({'width': w, 'height': 900})
            pg.goto(url); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400)
            print({'url': url.replace('http://localhost:5173',''), 'w': w,
                   'ages': pg.evaluate("""[...document.querySelectorAll('.track-ages')].map(e => {
                       const cs = getComputedStyle(e);
                       return {t: e.textContent.trim(), color: cs.color, size: cs.fontSize, weight: cs.fontWeight, mt: cs.marginTop};
                   })"""),
                   'h2ToList': pg.evaluate("""[...document.querySelectorAll('.program-card')].map(c => {
                       const h = c.querySelector('h2').getBoundingClientRect();
                       const a = c.querySelector('.track-ages').getBoundingClientRect();
                       const f = c.querySelector('.track-ages + p').getBoundingClientRect();
                       return [Math.round(a.top - h.bottom), Math.round(f.top - a.bottom)];
                   })"""),
                   'overflowX': pg.evaluate('document.documentElement.scrollWidth > innerWidth')})
            if w == 1280:
                pg.screenshot(path=f"/tmp/ages_{url.split('5173')[1].replace('/','_').replace('.html','')}.png", full_page=True)
    b.close()
