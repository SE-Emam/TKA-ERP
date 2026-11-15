from playwright.sync_api import sync_playwright

CHECKS = """() => ({
  title: document.title,
  lang: document.documentElement.lang,
  dir: document.documentElement.dir,
  h1: document.querySelector('main h1, h1')?.textContent.trim(),
  labels: [...document.querySelectorAll('form label')].map(l => l.textContent.trim()),
  buttons: [...document.querySelectorAll('form button')].map(b => b.textContent.trim()),
  radios: document.querySelectorAll('input[type=radio]').length,
  placeholder: document.querySelector('input[type=text]')?.placeholder,
  navLinks: [...document.querySelectorAll('#site-header a, header a')].map(a => a.textContent.trim()).filter(Boolean).slice(0, 12),
  overflowX: document.documentElement.scrollWidth > innerWidth,
})"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    for url, w in [('http://127.0.0.1:5173/ar/certificate', 1280), ('http://127.0.0.1:5173/ar/certificate', 390),
                   ('http://127.0.0.1:5173/certificate', 1280)]:
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.goto(url); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
        print({'url': url, 'w': w, **pg.evaluate(CHECKS)})
        pg.screenshot(path=f"/tmp/cert_{w}_{'ar' if '/ar/' in url else 'en'}.png", full_page=True)
    # submit a synthetic number
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://127.0.0.1:5173/ar/certificate'); pg.wait_for_load_state('networkidle')
    pg.fill('input[type=text]', 'TKA-2026-0001')
    pg.click('form button')
    pg.wait_for_timeout(2500)
    print({'afterSubmit': pg.evaluate("document.body.innerText").replace('\\n',' | ')[:600]})
    pg.screenshot(path='/tmp/cert_after_submit.png', full_page=True)
    print({'consoleErrors': errs[:6]})
    b.close()
