from playwright.sync_api import sync_playwright

METRIC = """() => {
  const blocks = [...document.querySelectorAll('.hero, main > section')];
  return blocks.map((s) => {
    const r = s.getBoundingClientRect();
    const eb = s.querySelector('.eyebrow');
    const h2 = s.querySelector('h2');
    const ebR = eb ? eb.getBoundingClientRect() : null;
    const h2R = h2 ? h2.getBoundingClientRect() : null;
    const padT = parseFloat(getComputedStyle(s).paddingTop);
    const gapAfter = parseFloat(s.nextElementSibling ? (s.nextElementSibling.getBoundingClientRect().top - r.bottom) : 0);
    return {
      cls: (s.className || 'hero').split(' ').slice(0, 2).join('.'),
      padTop: padT, padBottom: parseFloat(getComputedStyle(s).paddingBottom),
      h: Math.round(r.height),
      eyebrowMark: eb ? (eb.querySelector('span') ? 'SPAN' : 'clean') : null,
      ebToH2: (ebR && h2R) ? Math.round(h2R.top - ebR.bottom) : null,
      gapAfter: Math.round(gapAfter),
    };
  });
}"""

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page()
    for url, w in [('http://localhost:5173/ar/tech-makers', 1280),
                   ('http://localhost:5173/ar/tech-makers', 800),
                   ('http://localhost:5173/ar/tech-makers', 390),
                   ('http://localhost:5173/web/ar/tech-makers.html', 1280),
                   ('http://localhost:5173/web/tech-makers.html', 1280)]:
        pg.set_viewport_size({'width': w, 'height': 900})
        pg.goto(url)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(400)
        m = pg.evaluate(METRIC)
        print({'url': url.replace('http://localhost:5173', ''), 'w': w,
               'overflowX': pg.evaluate('document.documentElement.scrollWidth > innerWidth'),
               'blocks': m})
        pg.screenshot(path=f"/tmp/tm_dash_{w}_{url.split('5173')[1].replace('/','_').replace('.html','')}.png", full_page=True)
    # other pages keep their eyebrow marks
    for url in ['http://localhost:5173/ar/programs', 'http://localhost:5173/ar/about']:
        pg.set_viewport_size({'width': 1280, 'height': 900})
        pg.goto(url)
        pg.wait_for_load_state('networkidle')
        pg.wait_for_timeout(300)
        print({'url': url.replace('http://localhost:5173', ''),
               'eyebrowMarks': pg.evaluate("document.querySelectorAll('main .eyebrow span').length")})
    b.close()
