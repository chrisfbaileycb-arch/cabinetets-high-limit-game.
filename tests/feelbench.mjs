import { chromium } from 'playwright';
const fails=[]; const ok=(n,c,x='')=>{console.log(`${c?'PASS':'FAIL'}  ${n}${x?' — '+x:''}`); if(!c)fails.push(n);};
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({viewport:{width:1000,height:860}, deviceScaleFactor:2})).newPage();
const errs=[], warns=[];
p.on('pageerror',e=>errs.push(e.message));
p.on('console',m=>{ if(m.type()==='error'&&!/favicon/i.test(m.location()?.url??''))errs.push(m.text());
                    if(m.type()==='warning'&&/machine/.test(m.text()))warns.push(m.text()); });
// Feature overlays block on a click. Dismiss in-page and flag the round so
// feature spins are excluded from base-rhythm timings. The rewarded ad counts
// too: a Hold & Win on the FREE tier ends in offerDouble(), which parks the
// machine in HOLD_END until the ad is closed, and an ad-length round is not a
// base rhythm sample either.
await p.addInitScript(() => {
  window.__modal = false;
  setInterval(() => {
    for (const id of ['ovBigBtn', 'ovHoldBtn', 'ovFeatureBtn']) {
      const el = document.getElementById(id); const ov = el && el.closest('.overlay');
      if (ov && !ov.hidden) { window.__modal = true; el.click(); }
    }
    const ad = document.getElementById('adBreak'), adX = document.getElementById('adClose');
    if (ad && !ad.hidden) { window.__modal = true; if (adX && !adX.disabled) adX.click(); }
  }, 100);
});
await p.goto('http://127.0.0.1:4500/index.html?dev=1&tier=free',{waitUntil:'networkidle'});

/** Returns ms for a base-game round, or null if a feature ran (not comparable). */
const spinOnce = async () => {
  await p.evaluate(() => { window.__modal = false; });
  const t0 = Date.now();
  await p.locator('#spinBtn').click();
  await p.waitForFunction(() => window.__cabinet.state === 'IDLE', null, { timeout: 240000 });
  const ms = Date.now() - t0;
  return (await p.evaluate(() => window.__modal)) ? null : ms;
};
/** Collect n base-game samples, skipping feature rounds. */
const sample = async (n) => {
  const out = [];
  for (let i = 0; i < n * 4 && out.length < n; i++) {
    const ms = await spinOnce();
    if (ms !== null) out.push(ms);
  }
  return out;
};

// --- Baseline measurement of the CURRENT feel
// Median, not mean, and over enough rounds to have one: a base-game round that
// pays a line spends extra seconds in presentWins(), and with a mean of four a
// single one of those moves the baseline by more than the preset gap being
// measured — which made this suite disagree with itself run to run.
const SAMPLES = 7;
const avg = a => Math.round(a.reduce((x,y)=>x+y,0)/a.length);
const med = a => { const s=[...a].sort((x,y)=>x-y), h=s.length>>1;
  return Math.round(s.length%2 ? s[h] : (s[h-1]+s[h])/2); };
const base = await sample(SAMPLES);
console.log(`\n   DEFAULT preset: spin wall-clock ${base.join(', ')} ms (median ${med(base)}, avg ${avg(base)})`);
ok('default spin lands in a slot-plausible window', med(base) > 1200 && med(base) < 3500, `${med(base)}ms`);

// --- Ruler populated
await p.locator('#feelBtn').click();
await p.waitForTimeout(350);
ok('feel drawer opens', await p.locator('#feelDrawer.is-open').count() === 1);
const rows = await p.locator('#fdRuler .fd-row').count();
ok('timing ruler drew the beats', rows >= 4, `${rows} rows`);
const beatText = await p.locator('#fdRuler').innerText();
console.log('   measured beats:\n' + beatText.split('\n').map(l=>'     '+l).join('\n'));
ok('ruler reports a total', /TAP → IDLE: \d+ MS/.test(await p.locator('#fdTotal').textContent()),
   (await p.locator('#fdTotal').textContent()).trim());

// --- Presets actually change the feel
await p.locator('.fd-preset[data-preset="snappy"]').click();
ok('snappy preset lights up', await p.locator('.fd-preset[data-preset="snappy"].is-on').count() === 1);
ok('snappy rewrote the knobs', (await p.locator('#vSpin').textContent()) === '260',
   'spin-up ' + await p.locator('#vSpin').textContent());
await p.locator('#feelClose').click();
await p.waitForTimeout(350);
const snappy = await sample(SAMPLES);
console.log(`   SNAPPY preset: ${snappy.join(', ')} ms (median ${med(snappy)}, avg ${avg(snappy)})`);
ok('snappy is measurably faster than default', med(snappy) < med(base) - 300,
   `${med(snappy)}ms vs ${med(base)}ms`);

await p.locator('#feelBtn').click();
await p.waitForTimeout(300);
await p.locator('.fd-preset[data-preset="dramatic"]').click();
await p.locator('#feelClose').click();
await p.waitForTimeout(350);
const dramatic = await sample(SAMPLES);
console.log(`   DRAMATIC preset: ${dramatic.join(', ')} ms (median ${med(dramatic)}, avg ${avg(dramatic)})`);
ok('dramatic is measurably slower than default', med(dramatic) > med(base) + 400,
   `${med(dramatic)}ms vs ${med(base)}ms`);

// --- A single knob move must break the preset highlight
await p.locator('#feelBtn').click();
await p.waitForTimeout(300);
await p.locator('#kStagger').fill('40');
ok('moving a knob clears the preset highlight', await p.locator('.fd-preset.is-on').count() === 0);
ok('knob readout follows', (await p.locator('#vStagger').textContent()) === '40');

// --- Audio path must not throw when enabled
await p.locator('#kSound').check();
await p.locator('#feelClose').click();
await p.waitForTimeout(300);
await sample(1);
ok('a spin with sound on does not throw', errs.length === 0, errs.slice(0,3).join(' | '));
ok('no refused machine transitions', warns.length === 0, warns.slice(0,3).join(' | '));

await b.close();
console.log(fails.length?`\n${fails.length} FAILED: ${fails.join(', ')}`:'\nFeel bench verified.');
process.exit(fails.length?1:0);
