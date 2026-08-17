// Entry gate + ad engine. These are the two surfaces a player meets before
// and between spins, so they get their own suite.
import { chromium } from 'playwright';
const fails=[]; const ok=(n,c,x='')=>{console.log(`${c?'PASS':'FAIL'}  ${n}${x?' — '+x:''}`); if(!c)fails.push(n);};
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errs=[], warns=[];

async function fresh() {
  const ctx = await b.newContext({ viewport:{width:430,height:930}, deviceScaleFactor:2 });
  const p = await ctx.newPage();
  p.on('pageerror',e=>errs.push(e.message));
  p.on('console',m=>{ if(m.type()==='error'&&!/favicon/i.test(m.location()?.url??''))errs.push(m.text());
                      if(m.type()==='warning'&&/machine/.test(m.text()))warns.push(m.text()); });
  await p.goto('http://127.0.0.1:4500/index.html',{waitUntil:'networkidle'});
  return { ctx, p };
}
const num = async (p,sel) => Number((await p.locator(sel).textContent()).replace(/[^\d]/g,''));

/* ---------- Entry gate ---------- */
let { ctx, p } = await fresh();
ok('a fresh profile meets the gate first', await p.locator('#entryGate').isVisible());
ok('the gate covers the reels', await p.evaluate(() => {
  const g = document.getElementById('entryGate').getBoundingClientRect();
  return g.top <= 0 && g.left <= 0 && g.width >= window.innerWidth;
}));
ok('the gate states the no-cash-value terms up front',
   (await p.locator('.gate-note').textContent()).includes('no cash value'));
await p.locator('#gateFree').click();
await p.waitForTimeout(300);
ok('Play Free dismisses the gate', await p.locator('#entryGate').isHidden());
ok('Play Free sets the FREE tier', await p.evaluate(() => window.__cabinet.S.userTier) === 'FREE');
ok('Play Free boots with 10,000 credits', await num(p,'#mBalance') === 10000, `${await num(p,'#mBalance')}`);
await ctx.close();

({ ctx, p } = await fresh());
await p.evaluate(() => { window.__pur=[]; window.__cabinet.events.on('PURCHASE_COMPLETE', e => window.__pur.push(e)); });
await p.locator('#gateVip').click();
await p.waitForTimeout(300);
ok('Ad-Free VIP emits a purchase', (await p.evaluate(()=>window.__pur.map(e=>e.tier))).includes('adfree'));
ok('Ad-Free VIP sets the VIP tier', await p.evaluate(() => window.__cabinet.isVip()));
ok('Ad-Free VIP boots with 15,000 credits', await num(p,'#mBalance') === 15000, `${await num(p,'#mBalance')}`);
ok('VIP never gets an interstitial', await p.evaluate(async () => {
  window.__cabinet.S.spinsSinceAd = 999;
  await window.__cabinet.spin();
  return document.getElementById('adBreak').hidden;
}));
await ctx.close();

/* ---------- Rewarded video ---------- */
({ ctx, p } = await fresh());
await p.locator('#gateFree').click();
await p.waitForTimeout(250);
await p.locator('#storeBtn').click();
await p.waitForTimeout(250);
const beforeAd = await num(p,'#mBalance');
await p.locator('#adBtn').click();
await p.waitForTimeout(400);
ok('the rewarded ad opens', await p.locator('#adBreak').isVisible());
ok('the close button is locked while it plays', await p.locator('#adClose').isDisabled());
ok('the lock shows a countdown, not an X', /^[0-5]$/.test((await p.locator('#adClose').textContent()).trim()),
   (await p.locator('#adClose').textContent()).trim());
ok('the reward is stated before it is earned',
   (await p.locator('#adRewardNote').textContent()).includes('500'));
ok('a blocked video falls back to the rendered card',
   await p.locator('#adVideo').isHidden() && await p.locator('#adFallback').isVisible());
const firstAd = (await p.locator('#adTitle').textContent()).trim();
ok('the fallback carries a real CTA link',
   /^https?:\/\//.test(await p.locator('#adCta').getAttribute('href')),
   await p.locator('#adCta').getAttribute('href'));
ok('the progress bar advances', await p.evaluate(() =>
   parseFloat(getComputedStyle(document.getElementById('adBar')).width) > 0));

// Clicking early must do nothing at all.
await p.locator('#adClose').click({ force: true });
await p.waitForTimeout(100);
ok('an early click cannot skip the ad', await p.locator('#adBreak').isVisible());

await p.waitForFunction(() => !document.getElementById('adClose').disabled, null, { timeout: 15000 });
ok('the close button unlocks after the countdown',
   (await p.locator('#adClose').textContent()).includes('Continue'));
await p.locator('#adClose').click();
await p.waitForTimeout(400);
ok('the ad closes', await p.locator('#adBreak').isHidden());
ok('watching pays 500 credits', await num(p,'#mBalance') === beforeAd + 500,
   `${beforeAd} -> ${await num(p,'#mBalance')}`);

// Rotation: the next slot must be a different advertiser.
await p.locator('#adBtn').click();
await p.waitForTimeout(400);
const secondAd = (await p.locator('#adTitle').textContent()).trim();
ok('the rotator advances between plays', secondAd !== firstAd, `${firstAd} -> ${secondAd}`);
await p.waitForFunction(() => !document.getElementById('adClose').disabled, null, { timeout: 15000 });
await p.locator('#adClose').click();
await p.waitForTimeout(300);
await p.locator('#storeClose').click();

/* ---------- Interstitial cadence ---------- */
await p.evaluate(() => { window.__cabinet.S.spinsSinceAd = window.__cabinet.adEveryN - 1; });
await p.locator('#spinBtn').click();
await p.waitForSelector('#adBreak:not([hidden])', { timeout: 30000 }).then(()=>{}).catch(()=>{});
ok('the interstitial fires on the cadence spin', await p.locator('#adBreak').isVisible());
ok('an interstitial promises no reward', await p.locator('#adRewardNote').isHidden());
await p.waitForFunction(() => !document.getElementById('adClose').disabled, null, { timeout: 15000 });
await p.locator('#adClose').click();
await p.waitForTimeout(300);
ok('the counter resets after the break', await p.evaluate(() => window.__cabinet.S.spinsSinceAd) === 0);
await p.waitForFunction(() => window.__cabinet.state === 'IDLE', null, { timeout: 240000 });

ok('no console/page errors', errs.length === 0, errs.slice(0,3).join(' | '));
ok('no refused machine transitions', warns.length === 0, warns.slice(0,3).join(' | '));

await b.close();
console.log(fails.length?`\n${fails.length} FAILED: ${fails.join(', ')}`:'\nGate + ad engine verified.');
process.exit(fails.length?1:0);
