import { chromium } from 'playwright';
const fails=[]; const ok=(n,c,x='')=>{console.log(`${c?'PASS':'FAIL'}  ${n}${x?' — '+x:''}`); if(!c)fails.push(n);};
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const p = await (await b.newContext({viewport:{width:1000,height:860}, deviceScaleFactor:2})).newPage();
const errs=[], warns=[];
p.on('pageerror',e=>errs.push(e.message));
p.on('console',m=>{ if(m.type()==='error'&&!/favicon/i.test(m.location()?.url??''))errs.push(m.text());
                    if(m.type()==='warning'&&/machine/.test(m.text()))warns.push(m.text()); });
await p.goto('http://127.0.0.1:4500/index.html?dev=1&tier=free',{waitUntil:'networkidle'});
// Feature overlays block on a click. Dismiss in-page and flag the round so
// feature spins are excluded from base-rhythm timings.
await p.evaluate(() => {
  window.__modal = false;
  setInterval(() => {
    for (const id of ['ovBigBtn', 'ovHoldBtn', 'ovFeatureBtn']) {
      const ov = document.getElementById(id).closest('.overlay');
      if (ov && !ov.hidden) { window.__modal = true; document.getElementById(id).click(); }
    }
  }, 100);
});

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
const base = await sample(4);
const avg = a => Math.round(a.reduce((x,y)=>x+y,0)/a.length);
console.log(`\n   DEFAULT preset: spin wall-clock ${base.join(', ')} ms (avg ${avg(base)})`);
ok('default spin lands in a slot-plausible window', avg(base) > 1200 && avg(base) < 3500, `${avg(base)}ms`);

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
const snappy = await sample(4);
console.log(`   SNAPPY preset: ${snappy.join(', ')} ms (avg ${avg(snappy)})`);
ok('snappy is measurably faster than default', avg(snappy) < avg(base) - 300,
   `${avg(snappy)}ms vs ${avg(base)}ms`);

await p.locator('#feelBtn').click();
await p.waitForTimeout(300);
await p.locator('.fd-preset[data-preset="dramatic"]').click();
await p.locator('#feelClose').click();
await p.waitForTimeout(350);
const dramatic = await sample(4);
console.log(`   DRAMATIC preset: ${dramatic.join(', ')} ms (avg ${avg(dramatic)})`);
ok('dramatic is measurably slower than default', avg(dramatic) > avg(base) + 400,
   `${avg(dramatic)}ms vs ${avg(base)}ms`);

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
