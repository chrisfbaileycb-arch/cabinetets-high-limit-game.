import { chromium } from 'playwright';
const fails=[]; const ok=(n,c,x='')=>{console.log(`${c?'PASS':'FAIL'}  ${n}${x?' — '+x:''}`); if(!c)fails.push(n);};
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await b.newContext({ viewport:{width:1000,height:900}, deviceScaleFactor:2 });
const p = await ctx.newPage();
const errs=[], warns=[];
p.on('pageerror',e=>errs.push(e.message));
p.on('console',m=>{ if(m.type()==='error'&&!/favicon/i.test(m.location()?.url??''))errs.push(m.text());
                    if(m.type()==='warning'&&/machine/.test(m.text()))warns.push(m.text()); });
// Every modal here blocks the round on a real click, so the suite has to stand
// in for the player. addInitScript rather than evaluate: the reload test below
// navigates, and an interval installed on the old document dies with it.
// #adClose matters as much as the win overlays — a Hold & Win on the FREE tier
// ends in offerDouble(), which plays a rewarded ad and holds the machine in
// HOLD_END until the ad is dismissed.
await p.addInitScript(() => { setInterval(() => {
  for (const id of ['ovBigBtn','ovHoldBtn','ovFeatureBtn']) {
    const el = document.getElementById(id); const ov = el && el.closest('.overlay');
    if (ov && !ov.hidden) el.click(); }
  const ad = document.getElementById('adBreak'), adX = document.getElementById('adClose');
  if (ad && !ad.hidden && adX && !adX.disabled) adX.click();
}, 100); });
await p.goto('http://127.0.0.1:4500/index.html?tier=free',{waitUntil:'networkidle'});

const num = async sel => Number((await p.locator(sel).textContent()).replace(/[^\d]/g,''));

// --- Credits display
ok('free tier boots with 10,000', await num('#mBalance') === 10000, `${await num('#mBalance')} credits`);
ok('bet reads in credits', await num('#mBet') === 20, `${await num('#mBet')} credits`);
const machineText = await p.locator('.cabinet').innerText();
ok('the machine itself shows no dollar amounts', !machineText.includes('$'),
   machineText.includes('$') ? 'found: ' + machineText.match(/\$[\d.]*/g).join(' ') : 'none');

// --- Dev tools hidden from players
ok('feel bench is hidden by default', await p.locator('#devbar').isHidden());

// --- Store
await p.locator('#storeBtn').click();
await p.waitForTimeout(300);
ok('store opens', await p.locator('#ovStore').isVisible());
ok('three bundles render', await p.locator('.bundle').count() === 3);
ok('free rewards sit above the paid bundles', await p.locator('#adBtn').isVisible() && await p.locator('#wheelBtn').isVisible());
const spinsLine = await p.locator('#storeSpins').textContent();
ok('store states spins-per-grant plainly', /about \d+ spins/.test(spinsLine), spinsLine.trim());
ok('daily already claimed on first run (cooldown running)',
   (await p.locator('#dailyBtn').textContent()).startsWith('Next in'),
   (await p.locator('#dailyBtn').textContent()).trim());

// PURCHASE_COMPLETE has to fire for a native wrapper to hear it at all.
await p.evaluate(() => {
  window.__purchases = [];
  window.__cabinet.events.on('PURCHASE_COMPLETE', e => window.__purchases.push(e));
  window.__credits = [];
  window.__cabinet.events.on('CREDITS_PURCHASED', e => window.__credits.push(e));
});

const before = await num('#mBalance');
await p.locator('.bundle[data-id="stack"]').click();
await p.waitForTimeout(300);
ok('Stack Pack grants 15,000', await num('#mBalance') === before + 15000,
   `${before} -> ${await num('#mBalance')}`);
ok('PURCHASE_COMPLETE fired with the tier',
   (await p.evaluate(() => window.__purchases.map(e => e.tier))).includes('stack'));
ok('CREDITS_PURCHASED carried the amount',
   (await p.evaluate(() => window.__credits.at(-1).credits)) === 15000);
ok('Stack Pack turned on the 2x win multiplier',
   await p.evaluate(() => window.__cabinet.winMult()) === 2);
ok('store closes after purchase', await p.locator('#ovStore').isHidden());

// Starter pack is a one-time hook and has to actually lock.
await p.locator('#storeBtn').click();
await p.waitForTimeout(250);
await p.locator('.bundle[data-id="starter"]').click();
await p.waitForTimeout(300);
ok('starter pack grants 3 free feature triggers',
   await p.evaluate(() => window.__cabinet.S.triggers) === 3);
await p.locator('#storeBtn').click();
await p.waitForTimeout(250);
ok('starter pack is spent after one buy',
   await p.locator('.bundle[data-id="starter"]').isDisabled());
ok('spent bundle reads OWNED',
   (await p.locator('.bundle[data-id="starter"] .bundle-price').textContent()).trim() === 'OWNED');

// A free trigger is spent before credits are.
await p.locator('#storeClose').click();
await p.waitForTimeout(200);
const balBeforeBuy = await num('#mBalance');
await p.locator('#buyFree').click();
await p.waitForTimeout(400);
ok('buy-feature spends a free trigger, not credits',
   await p.evaluate(() => window.__cabinet.S.triggers) === 2 &&
   await num('#mBalance') === balBeforeBuy,
   `${balBeforeBuy} -> ${await num('#mBalance')}, ${await p.evaluate(() => window.__cabinet.S.triggers)} left`);
await p.waitForFunction(() => window.__cabinet.state === 'IDLE', null, { timeout: 240000 });

// VIP: doubles the daily refill, hides the ads, wears the skin.
await p.locator('#storeBtn').click();
await p.waitForTimeout(250);
await p.locator('.bundle[data-id="vip"]').click();
await p.waitForTimeout(300);
ok('High Roller sets the VIP tier', await p.evaluate(() => window.__cabinet.isVip()));
ok('VIP doubles the daily refill',
   await p.evaluate(() => window.__cabinet.dailyAmount()) === 100);
ok('VIP wears the cabinet skin', await p.evaluate(() => document.body.classList.contains('is-vip')));
ok('VIP badge shows', await p.locator('#vipBadge').isVisible());
await p.locator('#storeBtn').click();
await p.waitForTimeout(250);
ok('VIP cannot be sold the rewarded ad', await p.locator('#adBtn').isDisabled());
await p.locator('#storeClose').click();
await p.waitForTimeout(200);

// --- Running dry, cold: VIP has no ad to fall back on, so it lands in the store
await p.evaluate(() => {
  const S = window.__cabinet.S;
  S.balance = 0.10; S.lastScatters = 0; S.cashCollected = 0; S.respins = 0; S.inFreeSpins = false;
});
await p.locator('#spinBtn').click();
await p.waitForTimeout(600);
ok('running out of credits opens the store', await p.locator('#ovStore').isVisible());
ok('hint says out of credits', (await p.locator('#spinHint').textContent()).includes('OUT OF CREDITS'));
await p.locator('#storeClose').click();
await p.waitForTimeout(200);

// --- Running dry HOT offers the rescue pack instead
await p.evaluate(() => {
  const S = window.__cabinet.S;
  S.balance = 0.10; S.lastScatters = 2;
});
ok('two scatters showing counts as worth rescuing', await p.evaluate(() => window.__cabinet.rescueWorthy()));
await p.locator('#spinBtn').click();
await p.waitForTimeout(600);
ok('a hot dry-out offers the rescue pack, not the store', await p.locator('#ovRescue').isVisible());
ok('the rescue copy names the near miss',
   (await p.locator('#rescueBody').textContent()).includes('fireball'));
const beforeRescue = Math.round(await p.evaluate(() => window.__cabinet.S.balance) * 100);
await p.locator('#rescueBuy').click();
await p.waitForTimeout(300);
ok('rescue pack grants 500 credits', await num('#mBalance') === beforeRescue + 500,
   `${beforeRescue} -> ${await num('#mBalance')}`);
ok('rescue modal closes', await p.locator('#ovRescue').isHidden());

// --- Daily wheel
await p.locator('#storeBtn').click();
await p.waitForTimeout(250);
const beforeWheel = await num('#mBalance');
await p.locator('#wheelBtn').click();
await p.waitForTimeout(400);
const wheelWon = await num('#mBalance') - beforeWheel;
ok('daily wheel pays inside its advertised band', wheelWon >= 100 && wheelWon <= 2500, `${wheelWon} credits`);
ok('daily wheel goes on cooldown', await p.locator('#wheelBtn').isDisabled());
ok('cooldown shows a countdown', /^\d\d:\d\d:\d\d$/.test((await p.locator('#wheelSub').textContent()).trim()),
   (await p.locator('#wheelSub').textContent()).trim());

const persisted = await num('#mBalance');
await p.locator('#storeClose').click();
await p.waitForTimeout(200);
await p.goto('http://127.0.0.1:4500/index.html', { waitUntil: 'networkidle' });
ok('balance persists across reload', await num('#mBalance') === persisted,
   `${persisted} before -> ${await num('#mBalance')} after`);
ok('the reload did not re-grant a fresh stake', await num('#mBalance') !== 10000);
ok('the tier survives a reload', await p.evaluate(() => window.__cabinet.isVip()));

// --- Dev gate via long-press
await p.locator('.machine-name').dispatchEvent('pointerdown');
await p.waitForTimeout(1700);
await p.locator('.machine-name').dispatchEvent('pointerup');
ok('long-press on the machine name reveals dev tools', await p.locator('#devbar').isVisible());

// --- A spin with sound + voice on must not throw
await p.locator('#feelBtn').click();
await p.waitForTimeout(250);
await p.locator('#kSound').check();
await p.locator('#feelClose').click();
await p.waitForTimeout(250);
await p.locator('#spinBtn').click();
await p.waitForFunction(() => window.__cabinet.state === 'IDLE', null, { timeout: 240000 });
ok('spin with sound and voice enabled does not throw', errs.length === 0, errs.slice(0,3).join(' | '));
ok('no refused machine transitions', warns.length === 0, warns.slice(0,3).join(' | '));

await b.close();
console.log(fails.length?`\n${fails.length} FAILED: ${fails.join(', ')}`:'\nEconomy + dev gate verified.');
process.exit(fails.length?1:0);
