from playwright.sync_api import sync_playwright

CHECK = """() => ({
  eyebrowTexts: [...document.querySelectorAll('main .eyebrow')].map(e => e.textContent.trim()).filter(Boolean),
  eyebrowCount: document.querySelectorAll('main .eyebrow').length,
  heroEyebrow: document.querySelector('.hero .eyebrow')?.textContent?.trim() || null,
  trackAges: [...document.querySelectorAll('.track-ages')].map(e => ({t: e.textContent.trim(), color: getComputedStyle(e).color, size: getComputedStyle(e).fontSize})),
  cards: document.querySelectorAll('.program-grid .program-card').length,
  h2s: [...document.querySelectorAll('main h2')].map(h => h.textContent.trim().replace(/\\s+/g,' ')),
  overflowX: document.documentElement.scrollWidth > innerWidth,
})"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    for url, w in [('http://localhost:5173/ar/tech-makers', 1280), ('http://localhost:5173/ar/tech-makers', 390),
                   ('http://localhost:5173/en/tech-makers', 1280),
                   ('http://localhost:5173/web/ar/tech-makers.html', 1280), ('http://localhost:5173/web/tech-makers.html', 1280)]:
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.goto(url)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(400)
        r = pg.evaluate(CHECK)
        print({'url': url.replace('http://localhost:5173',''), 'w': w, **r})
        pg.screenshot(path=f"/tmp/noeb_{w}_{url.split('5173')[1].replace('/','_').replace('.html','')}.png", full_page=True)
    # scope guard: other pages keep their eyebrows
    for u in ['http://localhost:5173/ar/programs', 'http://localhost:5173/web/ar/programs.html']:
        pg.goto(u); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(300)
        print({'url': u.replace('http://localhost:5173',''), 'eyebrowCount': pg.evaluate("document.querySelectorAll('main .eyebrow').length")})
    b.close()
