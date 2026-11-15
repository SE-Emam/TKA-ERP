from playwright.sync_api import sync_playwright

SNAP = """() => ({
  title: document.title,
  h1: document.querySelector('h1')?.textContent.trim(),
  modes: [...document.querySelectorAll('fieldset label')].map(l => l.textContent.trim()),
  active: [...document.querySelectorAll('fieldset input')].map(i => i.checked),
  fieldLabel: document.querySelector('form label:not(.radio-row)')?.textContent.trim(),
  placeholder: document.querySelector('input[type=text]')?.placeholder,
  btn: document.querySelector('form button')?.textContent.trim(),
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
        pg.goto(url); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400)
        print({'url': url, 'w': w, **pg.evaluate(SNAP)})
        tag = 'ar' if '/ar/' in url else 'en'
        pg.screenshot(path=f'/tmp/cert2_{tag}_{w}.png', full_page=True)

    # mode switch + submit with the disconnected service
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://127.0.0.1:5173/ar/certificate'); pg.wait_for_load_state('networkidle')
    pg.click('fieldset label:nth-of-type(2)')
    pg.wait_for_timeout(200)
    print({'afterSwitch': pg.evaluate(SNAP)})
    pg.fill('input[type=text]', '29001011234567')
    pg.click('form button')
    pg.wait_for_timeout(800)
    print({'alert': pg.evaluate("document.querySelector('.certificate-alert')?.innerText"),
           'notFoundShown': pg.evaluate("Boolean(document.querySelector('.certificate-notfound'))"),
           'resultsShown': pg.evaluate("Boolean(document.querySelector('.certificate-results'))")})
    pg.screenshot(path='/tmp/cert2_state.png', full_page=True)
    print({'consoleErrors': errs[:6]})
    b.close()
