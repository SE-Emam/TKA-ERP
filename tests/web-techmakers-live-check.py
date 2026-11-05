from playwright.sync_api import sync_playwright

CHECK = """() => ({
  cardCount: document.querySelectorAll('.program-grid .program-card').length,
  discovers: Array.from(document.querySelectorAll('.program-card .inline-link')).map((a) => a.textContent.trim()),
  headings: Array.from(document.querySelectorAll('section h2')).map((h) => h.textContent.trim().replace(/\\s+/g, ' ')),
  hasSections: document.querySelectorAll('#page-content section').length,
})"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    for url, w, h in [('http://localhost:5173/web/tech-makers.html', 1280, 900),
                      ('http://localhost:5173/web/tech-makers.html', 390, 844)]:
        pg.set_viewport_size({'width': w, 'height': h})
        pg.goto(url); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
        try:
            print({'url': url, 'w': w, **pg.evaluate(CHECK)})
            pg.screenshot(path=f'/tmp/webtm_{w}.png', full_page=True)
        except Exception as e:
            print({'url': url, 'w': w, 'error': str(e)[:160]})
    # Pre-existing status of the Arabic static page (not in build inputs / baseline)
    pg.goto('http://localhost:5173/web/ar/tech-makers.html'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
    print({'url': '/web/ar/tech-makers.html', 'sections': pg.evaluate("document.querySelectorAll('#page-content section').length"),
           'scriptStatus': pg.evaluate("fetch('/web/ar/pages.js').then(r => r.status).catch(e => 'blocked')") if False else 'unchecked'})
    pg.close()
    pg2 = b.new_page()
    pg2.goto('http://localhost:5173/web/ar/tech-makers.html'); pg2.wait_for_load_state('networkidle'); pg2.wait_for_timeout(400)
    print({'url': '/web/ar check2', 'bodyEmpty': pg2.evaluate("document.getElementById('page-content').children.length")})
    b.close()
