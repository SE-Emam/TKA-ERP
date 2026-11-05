"""Live check of the Tech Makers program page (public, no auth)."""
from playwright.sync_api import sync_playwright

CHECKS = """
() => ({
  title: document.title,
  cardCount: document.querySelectorAll('.program-grid .program-card').length,
  trackLinks: Array.from(document.querySelectorAll('.program-card .inline-link')).map((a) => a.getAttribute('href')),
  discovers: Array.from(document.querySelectorAll('.program-card .inline-link')).map((a) => a.textContent.trim()),
  headings: Array.from(document.querySelectorAll('section h2')).map((h) => h.textContent.trim().replace(/\\s+/g, ' ')),
})
"""

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    for path, w, h in [('/tech-makers', 1280, 900), ('/tech-makers', 390, 844), ('/en/tech-makers', 1280, 900)]:
        url = 'http://localhost:5173' + path
        page.set_viewport_size({'width': w, 'height': h})
        page.goto(url)
        page.wait_for_load_state('networkidle')
        page.wait_for_timeout(400)
        print({'url': path, 'w': w, **page.evaluate(CHECKS),
               'overflowX': page.evaluate('document.documentElement.scrollWidth > innerWidth')})
        stem = path.replace('/', '_')
        page.screenshot(path=f'/tmp/tm{stem}_{w}.png', full_page=True)
    # generic program keeps the placeholder
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.goto('http://localhost:5173/techno-math')
    page.wait_for_load_state('networkidle')
    print({'url': '/techno-math', 'placeholder': 'ستُنشر' in page.content()})
    browser.close()
