// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// Playwright browser_run_code: open the local docs/demo.html, then run this file.
// Only the four header controls. Capture actual mouse targets before actions re-render.
async page => {
  const base = page.url().split('?')[0].split('#')[0];
  if (!base.startsWith('file:') || !base.endsWith('/docs/demo.html')) throw Error('Open local docs/demo.html first');
  const tab = await page.context().newPage();
  const errors = [], sizes = {}, misses = [], small = [], clipped = [];
  let clicks = 0, measured = 0;
  tab.on('pageerror', e => errors.push(e.message));
  try {
    for (const [width, height, device] of [[375,812,'phone'], [390,844,'phone'], [800,1280,'port'], [1280,800,'land']]) {
      await tab.setViewportSize({width,height});
      for (const lang of ['ar','en']) for (const theme of ['light','dark']) {
        for (const screen of ['home','tx']) {
          await tab.goto(base + '?screen=' + screen + '&lang=' + lang + '&theme=' + theme);
          await tab.evaluate(async device => {
            s.dev = device;
            render(true);
            await document.fonts.ready;
            window.hits = [];
            window.addEventListener('click', e => {
              window.hits.push(e.target.closest('button')?.dataset.act || '-');
              e.stopImmediatePropagation();
            }, true);
          }, device);
          const actions = screen === 'tx' ? ['new:0'] : ['theme:' + Number(theme === 'light'), 'lang:' + (lang === 'ar' ? 'en' : 'ar'), 'go:settings'];
          for (const zoom of [1,0]) {
            const boxes = await tab.evaluate(({actions, zoom}) => {
              s.zoom = zoom;
              fit();
              return actions.map(action => {
                const b = [...document.querySelectorAll('#screen .top button')].find(el => el.dataset.act === action);
                if (!b) throw Error('Missing ' + action);
                const r = b.getBoundingClientRect(), icon = b.querySelector('svg');
                if (!action.startsWith('lang:') && (icon?.getAttribute('width') !== '22' || icon.getAttribute('height') !== '22')) throw Error('Icon changed');
                const overlap = [...b.parentElement.children].some(el => {
                  const q = el.getBoundingClientRect();
                  return el !== b && q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom;
                });
                return {action, overlap, w:r.width, h:r.height, x:r.left+r.width/2, y:r.top+r.height/2, layout:Math.min(b.offsetWidth,b.offsetHeight)};
              });
            }, {actions,zoom});
            for (const b of boxes) {
              const key = [width,lang,theme,zoom,b.action].join('/');
              measured++;
              const size = Math.min(b.w,b.h);
              sizes[width + '/' + zoom] = Math.min(sizes[width + '/' + zoom] ?? Infinity, +size.toFixed(4));
              if (size < 48 || b.layout < 48) small.push(key);
              if (b.overlap) clipped.push(key);
              for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                await tab.mouse.click(b.x+dx*(b.w/2-2), b.y+dy*(b.h/2-2));
                clicks++;
              }
              const hits = await tab.evaluate(() => window.hits.splice(0));
              if (hits.length !== 4 || hits.some(x => x !== b.action)) misses.push([key,hits]);
            }
          }
        }
      }
    }
    const summary = {measured, clicks, sizes, below48:small.length, overlaps:clipped.length, missedSets:misses.length, examples:misses.slice(0,3), errors};
    if (small.length || clipped.length || misses.length || errors.length || measured !== 128 || clicks !== 512) throw Error(JSON.stringify(summary));
    return summary;
  } finally { await tab.close(); }
};
