from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    resp = []
    pg.on('response', lambda r: resp.append((r.status, r.url.split('supabase.co')[1][:80])) if 'supabase.co' in r.url else None)
    pg.on('requestfailed', lambda r: resp.append(('FAILED', r.url[:90], r.failure)))
    pg.goto('http://127.0.0.1:5173/ar/certificate'); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(500)
    pg.fill('input[type=text]', 'TKA-2026-0001')
    pg.click('form button')
    pg.wait_for_timeout(4000)
    print({'alerts': pg.evaluate("[...document.querySelectorAll('.certificate-alert,.certificate-notfound')].map(e=>e.innerText)"),
           'btnText': pg.evaluate("document.querySelector('form button').textContent.trim()"),
           'supabaseCalls': resp[:8]})
    b.close()
