import { chromium } from 'playwright';
const fails = [];
const ok = (n, c, x='') => { console.log(`${c?'PASS':'FAIL'}  ${n}${x?' — '+x:''}`); if(!c) fails.push(n); };
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await b.newContext({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const errs = [], warns = [];
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => {
  if (m.type() === 'error' && !/favicon/i.test(m.location()?.url ?? '')) errs.push(m.text());
  if (m.type() === 'warning' && /machine/.test(m.text())) warns.push(m.text());
});
await p.goto('http://127.0.0.1:4500/index.html?tier=free', { waitUntil: 'networkidle' });

ok('5 reels render', await p.locator('.reel').count() === 5);
ok('each reel has PAD+3 symbols', await p.locator('.reel').first().locator('.sym').count() === 15);
ok('4 jackpot meters', await p.locator('.jp').count() === 4);
ok('jackpots render as credits', /^[\d,]+$/.test((await p.locator('#jpv-grand').textContent()).trim()),
   await p.locator('#jpv-grand').textContent());
ok('state starts IDLE', (await p.locator('#devState').textContent()).trim() === 'IDLE');
ok('free tier boots with 10,000', (await p.locator('#mBalance').textContent()) === '10,000',
   await p.locator('#mBalance').textContent());
ok('total bet = per-line x lines x level', (await p.locator('#mBet').textContent()) === '20',
   await p.locator('#mBet').textContent());

// Denom + bet controls
await p.locator('#denomSel').selectOption('1.00');
ok('100 per line -> bet 2,000', (await p.locator('#mBet').textContent()) === '2,000',
   await p.locator('#mBet').textContent());
await p.locator('#betMax').click();
ok('max bet -> 20,000', (await p.locator('#mBet').textContent()) === '20,000',
   await p.locator('#mBet').textContent());
await p.locator('#denomSel').selectOption('0.01');
await p.locator('#betDown').click({ clickCount: 9 });
ok('back to x1', (await p.locator('#betLevel').textContent()).includes('×1'));

// One spin end to end
const bal0 = Number((await p.locator('#mBalance').textContent()).replace(/[^\d]/g,''));
await p.locator('#spinBtn').click();
await p.waitForTimeout(400);
ok('reels spin', await p.locator('.reel.is-spinning').count() > 0);
await p.waitForFunction(() => window.__cabinet.state === 'IDLE', null, { timeout: 25000 }).catch(()=>{});
const st = await p.evaluate(() => window.__cabinet.state);
ok('returns to IDLE after a spin', st === 'IDLE', st);
const bal1 = Number((await p.locator('#mBalance').textContent()).replace(/[^\d]/g,''));
ok('balance changed by the round', bal1 !== bal0, `${bal0} -> ${bal1}`);
ok('strip landed on the result block',
   (await p.locator('.reel').first().locator('.strip').getAttribute('style')).includes('translateY'));

ok('no console/page errors', errs.length === 0, errs.slice(0,3).join(' | '));
ok('no refused machine transitions', warns.length === 0, warns.slice(0,3).join(' | '));

await p.screenshot({ path: process.argv[2] + '/cab-1-idle.png' });
await b.close();
console.log(fails.length ? `\n${fails.length} FAILED: ${fails.join(', ')}` : '\nSmoke pass.');
process.exit(fails.length ? 1 : 0);
