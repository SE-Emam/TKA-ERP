from playwright.sync_api import sync_playwright

CHECK = """() => ({
  hasProblemHeading: document.body.innerText.includes('من مستخدم للتكنولوجيا'),
  hasProblemCopy: document.body.innerText.includes('أصبح أغلب الأطفال يستخدمون التكنولوجيا يوميًا'),
  problemCards: [...document.querySelectorAll('.about-values article')].filter(a => /المشكلة|التعقيد|الاعتماد على الحفظ|التركيز على الأكواد|غياب المشاريع/.test(a.textContent)).length,
  sections: document.querySelectorAll('main section').length,
  grids: document.querySelectorAll('.about-values').length,
  cards: document.querySelectorAll('.program-grid .program-card').length,
  firstH2: document.querySelector('main h2')?.textContent.trim(),
  h2s: [...document.querySelectorAll('main h2')].map(h => h.textContent.trim()),
  overflowX: document.scrollWidth > innerWidth,
})"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    for url in ['http://localhost:5173/ar/tech-makers', 'http://localhost:5173/en/tech-makers',
                'http://localhost:5173/web/ar/tech-makers.html', 'http://localhost:5173/web/tech-makers.html']:
        for w in (1280, 390):
            pg.set_viewport_size({'width': w, 'height': 900})
            pg.goto(url); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400)
            print({'url': url.replace('http://localhost:5173',''), 'w': w, **pg.evaluate(CHECK)})
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://localhost:5173/ar/tech-makers'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/tm_noproblem_1280.png', full_page=True)
    b.close()
