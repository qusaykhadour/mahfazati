// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// Playwright browser_run_code expression. Open the local docs/demo.html first.
// Only button targets, not the full screen/dialog QA matrix. Never dispatch app actions.
async page => {
  const source = page.context().pages().map(p => p.url().split(/[?#]/)[0])
    .filter(url => url.startsWith('file:') && url.endsWith('/docs/demo.html')).at(-1);
  if (!source) throw Error('Open local docs/demo.html first');
  const tab = await page.context().newPage();
  const result = {sets:0, pages:0, fit:0, full:0, host:0, small:0, missed:0, overlap:0,
    clicks:0, outsideWrong:0, centerWrong:0, sizes:{}, examples:[], errors:[]};
  tab.on('pageerror', e => result.errors.push(e.message));
  try {
    await tab.goto(source);
    await tab.evaluate(() => {
      window.receivers = [];
      window.addEventListener('click', e => {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.receivers.push(e.isTrusted ? e.target.closest('button')?.dataset.act : 'untrusted');
      }, true);
    });
    for (const [width,height,dev] of [[375,812,'phone'],[390,844,'phone'],[800,1280,'port'],[1280,800,'land']]) {
      await tab.setViewportSize({width,height});
      for (const lang of ['ar','en']) for (const dark of [false,true]) for (const zoom of [0,1]) {
        const key = [width,lang,+dark,zoom].join('/');
        const box = await tab.evaluate(async config => {
          Object.assign(s, config);
          go('home');
          await document.fonts.ready;
          fit();
          const b = document.querySelector('#screen .hero [data-act="privacy"]');
          b.scrollIntoView({block:'center',inline:'center'});
          const r = b.getBoundingClientRect(), frame = document.querySelector('#screen');
          const q = frame.querySelector('[data-act="cycle:primary"]').getBoundingClientRect();
          if (frame.lang !== config.lang || frame.classList.contains('dark') !== config.dark ||
              document.documentElement.dir !== (config.lang === 'ar' ? 'rtl' : 'ltr')) throw Error('Wrong preset');
          return {x:r.left+r.width/2, y:r.top+r.height/2, edge:r.bottom-2,
            frame:[frame.offsetWidth,frame.offsetHeight], rendered:frame.getBoundingClientRect().width,
            overlap:Math.min(r.right,q.right)>Math.max(r.left,q.left) && r.bottom>q.top};
        }, {dev,lang,dark,zoom});
        const frameWidth = width < 800 ? 390 : width;
        if (box.frame[0] !== frameWidth || box.frame[1] !== (width < 800 ? 844 : height) ||
            (zoom ? box.rendered !== frameWidth : box.rendered >= frameWidth)) throw Error('Wrong zoom/frame '+key);
        if (box.overlap) result.overlap++;
        // Hover can change hit order. The first click must not cross the icon center.
        for (const fromCenter of [false,true]) {
          await tab.mouse.move(fromCenter ? box.x : 1, fromCenter ? box.y : 1);
          await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          await tab.mouse.click(box.x,box.edge);
          const hits = await tab.evaluate(() => window.receivers.splice(0));
          result.clicks++;
          if (hits.length !== 1 || hits[0] !== 'privacy') {
            result[fromCenter ? 'centerWrong' : 'outsideWrong']++;
            if (result.examples.length < 6) result.examples.push([key,fromCenter?'center':'outside',hits]);
          }
        }
        // Repeat the previous button sample, including the header controls now affected by shared rules.
        const extended = (width===375 && lang==='ar' && !dark) || (width===1280 && lang==='en' && dark);
        const stats = await tab.evaluate(({extended,zoom}) => {
          const counts = {n:0,host:0,small:0,missed:0,min:Infinity,examples:[]};
          const ids = pagesList.slice(0,extended ? 21 : 6).map(([id]) => id);
          for (const id of ids) {
            go(id);
            fit();
            const screen = document.querySelector('#screen');
            const root = id==='home' && !zoom ? document : screen;
            const before = counts.n;
            for (const b of root.querySelectorAll('button')) {
              if (!b.getClientRects().length || b.closest('[inert],[hidden]') || getComputedStyle(b).visibility==='hidden') continue;
              b.scrollIntoView({block:'center',inline:'center'});
              const r = b.getBoundingClientRect(), x = r.left+r.width/2, y = r.top+r.height/2;
              const side = Math.min(r.width,r.height,b.offsetWidth,b.offsetHeight);
              if (screen.contains(b)) counts.n++; else counts.host++;
              counts.min = Math.min(counts.min,side);
              if (side < 48-0.0001) counts.small++;
              for (const [px,py] of [[x,y],[r.left+2,y],[r.right-2,y],[x,r.top+2],[x,r.bottom-2]]) {
                const hit = document.elementFromPoint(px,py)?.closest('button');
                if (hit !== b) {
                  counts.missed++;
                  if (counts.examples.length<3) counts.examples.push([id,b.dataset.act,hit?.dataset.act,px,py]);
                }
              }
            }
            if (s.page!==id || counts.n===before) throw Error('Missing buttons: '+id);
          }
          return {...counts,pages:ids.length};
        },{extended,zoom});
        result.sets++;
        result[zoom?'full':'fit'] += stats.n;
        for (const k of ['pages','small','missed','host']) result[k] += stats[k];
        result.sizes[key] = [+box.rendered.toFixed(4),+stats.min.toFixed(4),stats.n];
        if (stats.missed && result.examples.length<10) result.examples.push([key,stats.examples]);
      }
    }
    if (result.sets!==32 || result.pages!==252 || result.fit!==result.full || result.fit<2834 ||
        result.host<284 || result.clicks!==64 || result.small || result.missed || result.overlap ||
        result.outsideWrong || result.centerWrong || result.errors.length) throw Error(JSON.stringify(result));
    return result;
  } finally { await tab.close(); }
};
