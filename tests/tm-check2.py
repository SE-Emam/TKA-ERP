from playwright.sync_api import sync_playwright

CHECKS = """() => ({
  title: document.title,
  htmlLang: document.documentElement.lang,
  cardCount: document.querySelectorAll('.program-grid .program-card').length,
  discovers: Array.from(document.querySelectorAll('.program-card .inline-link')).map((a) => a.textContent.trim()),
  headings: Array.from(document.querySelectorAll('section h2')).map((h) => h.textContent.trim().replace(/\\s+/g, ' ')),
})"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://localhost:5173/ar/tech-makers')
    pg.wait_for_load_state('networkidle')
    pg.wait_for_timeout(400)
    print({'url': '/ar/tech-makers', **pg.evaluate(CHECKS)})
    pg.screenshot(path='/tmp/tm_ar_1280.png', full_page=True)
    pg.set_viewport_size({'width': 390, 'height': 844})
    pg.screenshot(path='/tmp/tm_ar_390.png', full_page=True)
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://localhost:5173/techno-math')
    pg.wait_for_load_state('networkidle')
    c = pg.content()
    print({'url': '/techno-math', 'placeholderEN': 'will be published here' in c, 'placeholderAR': 'ستُنشر' in c})
    b.close()
