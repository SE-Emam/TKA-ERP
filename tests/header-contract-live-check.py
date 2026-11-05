"""Header responsive contract verification across pages and viewports (read-only)."""
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
CHECK = """
(page) => Array.from(document.querySelectorAll('.home-top-frame .menu-toggle, .home-top-frame .login-button, .primary-nav .nav-account-link')).map((el) => {
  const s = getComputedStyle(el);
  return { cls: el.className, display: s.display };
})
"""

def check(page, url, width, height, open_panel):
    page.set_viewport_size({'width': width, 'height': height})
    page.goto(url)
    page.wait_for_load_state('networkidle')
    result = {'url': url, 'w': width, 'elements': page.evaluate(CHECK)}
    if open_panel:
        toggle = page.locator('.home-top-frame .menu-toggle').first
        if toggle.is_visible():
            toggle.click()
            page.wait_for_timeout(300)
            nav = page.locator('.primary-nav').first
            result['panel_open'] = nav.is_visible()
            result['panel_account_link'] = page.locator('.primary-nav .nav-account-link').count()
            result['account_link_visible'] = (page.locator('.primary-nav .nav-account-link').first.is_visible()
                                              if page.locator('.primary-nav .nav-account-link').count() else False)
            result['panel_radius'] = page.evaluate("getComputedStyle(document.querySelector('.primary-nav')).borderRadius")
            page.screenshot(path=f"/tmp/hdr_{url.split('/')[-1].split('.')[0] or 'root'}_{width}.png")
    return result

cases = [
    # React app pages (shared App.tsx header)
    # React app pages (shared App.tsx header)
    (BASE + '/', 1280, 800, False), (BASE + '/', 768, 1024, True), (BASE + '/', 390, 844, True),
    (BASE + '/about', 768, 1024, True),
    (BASE + '/login', 768, 1024, True),
    # Static /web pages (pages.js header + injected contract)
    (BASE + '/web/programs.html', 1280, 800, False), (BASE + '/web/programs.html', 768, 1024, True), (BASE + '/web/programs.html', 390, 844, True),
    (BASE + '/web/certificate.html', 768, 1024, True),
]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    for url, w, h, open_panel in cases:
        try:
            r = check(page, url, w, h, open_panel)
        except Exception as exc:
            r = {'url': url, 'w': w, 'error': str(exc)[:200]}
        print(r)
    browser.close()
