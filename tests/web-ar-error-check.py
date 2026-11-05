from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    errors = []
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('PAGEERROR: ' + str(e)))
    for path in ['/web/ar/tech-makers.html', '/web/ar/index.html', '/web/ar/programs.html', '/web/tech-makers.html']:
        pg.goto('http://localhost:5173' + path)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(400)
        print({'url': path, 'sections': pg.evaluate("document.querySelectorAll('#page-content section').length"),
               'errors': errors[:]})
        errors.clear()
    b.close()
