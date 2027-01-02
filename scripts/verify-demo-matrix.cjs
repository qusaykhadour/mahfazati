// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// Playwright browser_run_code expression. Open local docs/demo.html first.
// Only SESSION-005 failing keys: 8 report views and 45 dialogs in 12 presets.
async page => {
  const source = page.context().pages().map(p => p.url().split(/[?#]/)[0])
    .filter(url => url.startsWith('file:') && url.endsWith('/docs/demo.html')).at(-1);
  if (!source) throw Error('Open local docs/demo.html first');
  const tab = await page.context().newPage();
  const counts = {reports:0, dialogs:0, dates:0, headers:0};
  const failures = {}, examples = {}, errors = [];
  function check(ok, type, key, value) {
    if (ok) return;
    failures[type] = (failures[type] || 0) + 1;
    examples[type] ??= {key, value};
  }
  tab.on('pageerror', e => errors.push(e.message));
  tab.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  try {
    await tab.emulateMedia({reducedMotion:'reduce'});
    await tab.goto(source);
    for (const [width,height,dev] of [[375,812,'phone'],[390,844,'phone'],[800,1280,'port'],[1280,800,'land']]) {
      await tab.setViewportSize({width,height});
      for (const lang of ['ar','en']) for (const dark of [false,true]) {
        const preset = [width,lang,+dark].join('/');
        const overflow = await tab.evaluate(async config => {
          Object.assign(s,config);
          go(config.dev === 'phone' ? 'reports' : 'home');
          await document.fonts.ready;
          fit();
          const main = document.querySelector('#screen .main');
          if (s.dev === 'phone' && main.querySelectorAll('[data-act^="chart:"]').length !== 6) throw Error('Missing months');
          return main.scrollWidth-main.clientWidth;
        }, {dev,lang,dark,zoom:0});
        if (dev === 'phone') {
          counts.reports++;
          check(overflow === 0,'reports',preset,overflow);
        }
        if (width === 375) continue;
        for (let id = 4; id <= 49; id++) {
          if (id === 38) continue;
          const key = preset+'/'+id;
          const opened = await tab.evaluate(n => {
            const trigger = document.querySelector('#bar [data-act="catalog"]');
            trigger.focus(); trigger.click();
            const item = document.querySelector(`#indexList [data-act="demo:${n}"]`);
            item.focus(); item.click();
            const panel = document.querySelector('#screen [role="dialog"]');
            if (!panel || topm().id !== n || !$('catalog').hidden) throw Error('Wrong dialog '+n);
            const controls = [...panel.querySelectorAll('button,input,select,textarea,[tabindex]')]
              .filter(x => x.tabIndex >= 0 && !x.matches(':disabled') && x.getClientRects().length);
            const inside = panel.contains(document.activeElement);
            window.ends = [controls[0],controls.at(-1)];
            window.ends[1].focus();
            return inside;
          }, id);
          counts.dialogs++;
          check(opened,'entry',key);
          await tab.keyboard.press('Tab');
          check(await tab.evaluate(() => {
            const ok = document.activeElement === window.ends[0];
            window.ends[0].focus(); return ok;
          }),'forward',key);
          await tab.keyboard.press('Shift+Tab');
          check(await tab.evaluate(() => document.activeElement === window.ends[1]),'reverse',key);
          if (dev === 'land' && (lang === 'ar' ? id === 14 : [14,18,43,47].includes(id))) {
            counts.headers++;
            const rect = await tab.evaluate(() => {
              const panel = document.querySelector('.panel'), form = panel.querySelector('.form');
              form.scrollTop = form.scrollHeight;
              const close = panel.querySelector('header button'), r = close.getBoundingClientRect();
              return {top:r.top-panel.getBoundingClientRect().top, gap:form.getBoundingClientRect().top-r.bottom,
                height:r.height,hit:document.elementFromPoint(r.x+r.width/2,r.bottom-0.25)?.closest('button') === close};
            });
            check(rect.top >= 0 && rect.height >= 47.99,'clipping',key,rect);
            check(rect.gap >= 0 && rect.hit,'separation',key,rect);
          }
          if (width === 390 && id === 8) {
            counts.dates++;
            const edge = await tab.evaluate(() => {
              const days = [...document.querySelectorAll('.calendar button')];
              if (days.length !== 31 || !days[0].dataset.act.endsWith('-01')) throw Error('Wrong month');
              days[0].scrollIntoView({block:'center'});
              const boxes = days.map(x => x.getBoundingClientRect()), first = boxes[0];
              const clear = boxes.every((r,i) => r.width >= 47.99 && r.height >= 47.99 && boxes.slice(i+1).every(b =>
                Math.min(b.right,r.right)-Math.max(b.left,r.left) < 0.01 || Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top) < 0.01));
              window.receiver = null;
              window.addEventListener('click', e => {
                e.stopImmediatePropagation(); e.preventDefault();
                window.receiver = e.isTrusted && e.target.closest('button')?.dataset.act;
              }, {once:true,capture:true});
              return {clear,day:days[0].dataset.act,x:s.lang === 'en' ? first.right-2 : first.left+2,y:first.top+first.height/2};
            });
            check(edge.clear,'calendar',key,edge);
            await tab.mouse.move(1,1);
            await tab.mouse.click(edge.x,edge.y);
            const receiver = await tab.evaluate(() => window.receiver);
            check(receiver === edge.day,'edge',key,receiver);
          }
          await tab.keyboard.press('Escape');
          check(await tab.evaluate(() => !document.querySelector('[role="dialog"]') &&
            document.activeElement === document.querySelector('#bar [data-act="catalog"]')),'restore',key);
        }
      }
    }
    const summary = {counts,failures,examples,errors};
    if (counts.dialogs !== 540 || counts.reports !== 8 || counts.dates !== 4 || counts.headers !== 10 || errors.length || Object.keys(failures).length) {
      throw Error(JSON.stringify(summary));
    }
    return summary;
  } finally { await tab.close(); }
};
