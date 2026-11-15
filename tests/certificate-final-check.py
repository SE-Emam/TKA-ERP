from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for url, w in [('http://127.0.0.1:5173/ar/certificate', 1280), ('http://127.0.0.1:5173/ar/certificate', 390)]:
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.goto(url); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400)
        print({'url': url, 'w': w, 'h1': pg.evaluate("document.querySelector('h1').textContent.trim()"),
               'modes': pg.evaluate("[...document.querySelectorAll('fieldset label')].map(l=>l.textContent.trim())"),
               'overflowX': pg.evaluate('document.documentElement.scrollWidth > innerWidth')})
        pg.screenshot(path=f'/tmp/certfinal_{w}.png', full_page=True)
    pg.set_viewport_size({'width': 1280, 'height': 900})
    pg.goto('http://127.0.0.1:5173/ar/certificate'); pg.wait_for_load_state('networkidle')
    pg.fill('input[type=text]', 'TKA-2026-0001')
    pg.click('form button')
    pg.wait_for_timeout(3500)
    print({'alert': pg.evaluate("document.querySelector('.certificate-alert')?.innerText")})
    pg.screenshot(path='/tmp/certfinal_state.png', full_page=True)
    pg.click('fieldset label:nth-of-type(2)'); pg.wait_for_timeout(200)
    pg.fill('input[type=text]', '29001011234567')
    pg.click('form button'); pg.wait_for_timeout(3500)
    print({'nidAlert': pg.evaluate("document.querySelector('.certificate-alert')?.innerText"),
           'pageErrors': errs[:3]})
    b.close()
