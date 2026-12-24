/**
 * Phase A (2026-10-21): meet people where they decide.
 * Calendar hand-off, planning days ahead, share link, install, offline.
 * GPS is mocked to Toa Payoh Central; TTSH is an on-phone landmark.
 * The clock is Wednesday 21 Oct 2026, 12:00 Singapore time.
 */
const fs = require('node:fs');

const GEO = { geolocation: { latitude: 1.3343, longitude: 103.8563 }, permissions: ['geolocation'] };
const WED_NOON = '2026-10-21T12:00:00+08:00';

async function gpsToTtsh(h, page) {
  await page.click('#geoBtn');
  await page.waitForTimeout(350);
  await h.pickDest('tan tock');
  await page.fill('#parkHours', '2');
}
async function planSaturday(h, page) {
  await gpsToTtsh(h, page);
  await page.fill('#arriveDate', '2026-10-24');
  await page.fill('#arriveBy', '14:00');
  await h.compare();
  const main = await page.textContent('#planMain');
  const m = main.match(/leave by Sat 24 Oct, (\d\d):(\d\d)/);
  return { main, hh: m && m[1], mm: m && m[2] };
}
const unfold = (s) => s.replace(/\r\n /g, '');

module.exports = [
  {
    id: 'QA-A-01', priority: 'P0', title: 'Plan days ahead: Saturday arrive-by gives a dated leave-by and a matching .ics travel block',
    context: GEO, clock: WED_NOON,
    run: async ({ h, page, assert }) => {
      const plan = await planSaturday(h, page);
      assert.ok(plan.hh, `plan names the day: ${plan.main}`);
      assert.equal(await page.isVisible('#calRow'), true);
      assert.equal(await page.isVisible('#leavingBtn'), false, '"leaving now" hidden for a trip days away');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#icsBtn')]);
      assert.equal(download.suggestedFilename(), 'trip.ics');
      const ics = unfold(fs.readFileSync(await download.path(), 'utf8'));
      const lines = ics.split('\r\n');
      assert.ok(lines.includes(`DTSTART;TZID=Asia/Singapore:20261024T${plan.hh}${plan.mm}00`), 'starts at the leave-by time');
      assert.ok(lines.includes('DTEND;TZID=Asia/Singapore:20261024T140000'), 'ends at the arrive-by time');
      assert.ok(lines.includes('TRIGGER;RELATED=START:PT0M'), 'alarm at leave-by');
      assert.match(ics, /SUMMARY:.* to Tan Tock Seng/);
      assert.doesNotMatch(ics, /1\.33|103\.8/, 'no coordinates in the file');
      assert.match(await page.textContent('#calStatus'), /Saved trip\.ics/);
      return { plan: plan.main };
    },
  },
  {
    id: 'QA-A-02', priority: 'P0', title: 'Google Calendar link: same block in UTC (SGT − 8 h), opens in a new tab',
    context: GEO, clock: WED_NOON,
    run: async ({ h, page, assert }) => {
      const plan = await planSaturday(h, page);
      const href = await page.getAttribute('#gcalLink', 'href');
      const url = new URL(href);
      assert.equal(url.hostname, 'calendar.google.com');
      const utcH = String(Number(plan.hh) - 8).padStart(2, '0');
      assert.equal(url.searchParams.get('dates'), `20261024T${utcH}${plan.mm}00Z/20261024T060000Z`);
      assert.match(url.searchParams.get('text'), new RegExp(`to Tan Tock Seng Hospital · leave ${plan.hh}:${plan.mm}$`));
      assert.equal(await page.getAttribute('#gcalLink', 'target'), '_blank');
      return { dates: url.searchParams.get('dates') };
    },
  },
  {
    id: 'QA-A-03', priority: 'P1', title: 'No arrive-by time: no calendar row (nothing to schedule); a past day says so',
    context: GEO, clock: WED_NOON,
    run: async ({ h, page, assert }) => {
      await gpsToTtsh(h, page);
      await h.compare();
      assert.equal(await page.isVisible('#calRow'), false);
      await h.setVal('arriveDate', '2026-10-20');
      await h.setVal('arriveBy', '14:00');
      await page.waitForTimeout(400);
      assert.match(await page.textContent('#arriveHelp'), /passed/);
      assert.equal(await page.isVisible('#calRow'), false);
    },
  },
  {
    id: 'QA-A-04', priority: 'P0', title: 'Share text ends with a link that types the destination in; no coordinates, no saved places',
    context: { ...GEO, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] },
    run: async ({ h, page, assert, base }) => {
      await gpsToTtsh(h, page);
      await h.compare();
      await page.click('#copyBtn');
      await page.waitForTimeout(200);
      const text = await page.evaluate(() => navigator.clipboard.readText());
      const last = text.split('\n').at(-1);
      assert.match(last, /^Try your own trip: http:\/\/127\.0\.0\.1:\d+\/\?to=Tan%20Tock%20Seng/);
      assert.doesNotMatch(text, /1\.33|103\.8/);
      return { last, base };
    },
  },
  {
    id: 'QA-A-05', priority: 'P0', title: 'Opening a shared link (?to=tan tock) types it in and shows the match; address bar cleaned',
    noGoto: true,
    run: async ({ page, assert, base }) => {
      await page.goto(`${base}?to=tan%20tock`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      assert.equal(await page.inputValue('#destSearch'), 'tan tock');
      assert.match(await page.textContent('#destResults'), /Tan Tock Seng/);
      assert.equal(new URL(page.url()).search, '');
      await page.click('#destResults .place-option >> nth=0');
      assert.match(await page.inputValue('#destSearch'), /Tan Tock Seng/);
    },
  },
  {
    id: 'QA-A-06', priority: 'P1', title: 'Shared link with markup is shown as plain text, capped at 80 characters',
    noGoto: true,
    run: async ({ page, assert, base }) => {
      const evil = encodeURIComponent(`<img src=x onerror=alert(1)>${'a'.repeat(200)}`);
      let dialog = false;
      page.on('dialog', (d) => { dialog = true; d.dismiss(); });
      await page.goto(`${base}?to=${evil}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      const v = await page.inputValue('#destSearch');
      assert.ok(v.length <= 80, `length ${v.length}`);
      assert.doesNotMatch(v, /[<>]/);
      assert.equal(await page.$('#destResults img'), null);
      assert.equal(dialog, false);
    },
  },
  {
    id: 'QA-A-07', priority: 'P1', title: 'Install tip on iPhone after the first answer; dismissed once, gone for good',
    context: GEO,
    run: async ({ h, page, assert }) => {
      assert.equal(await page.isVisible('#a2hsTip'), false, 'not on first open');
      await gpsToTtsh(h, page);
      await h.compare();
      await page.waitForTimeout(1400);
      assert.equal(await page.isVisible('#a2hsTip'), true);
      assert.match(await page.textContent('#a2hsText'), /Add to Home Screen/);
      await page.click('#a2hsClose');
      await page.reload({ waitUntil: 'networkidle' });
      await gpsToTtsh(h, page);
      await h.compare();
      await page.waitForTimeout(1400);
      assert.equal(await page.isVisible('#a2hsTip'), false);
    },
  },
  {
    id: 'QA-A-08', priority: 'P0', title: 'Installable: manifest, icons and apple-touch-icon all load',
    run: async ({ page, assert, base }) => {
      const href = await page.getAttribute('link[rel="manifest"]', 'href');
      const res = await page.request.get(new URL(href, base).href);
      assert.equal(res.status(), 200);
      const m = await res.json();
      assert.equal(m.display, 'standalone');
      assert.ok(m.icons.some((i) => i.sizes === '512x512') && m.icons.some((i) => i.sizes === '192x192'));
      for (const i of m.icons) assert.equal((await page.request.get(new URL(i.src, base).href)).status(), 200, i.src);
      const apple = await page.getAttribute('link[rel="apple-touch-icon"]', 'href');
      assert.equal((await page.request.get(new URL(apple, base).href)).status(), 200);
      return { name: m.name };
    },
  },
  {
    id: 'QA-A-09', priority: 'P0', title: 'Offline: after one visit the app opens and compares with no network',
    context: { serviceWorkers: 'allow' },
    run: async ({ h, page, ctx, assert }) => {
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload({ waitUntil: 'networkidle' }); // now controlled; files cached
      assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page is controlled');
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#calcBtn');
      await h.open('discManual');
      await page.fill('#distance', '10');
      await page.fill('#parkHours', '1');
      await page.selectOption('#destType', 'hdb');
      await h.compare();
      assert.equal(await page.isVisible('#result'), true);
      const cards = await h.cards();
      assert.equal(cards.length, 3);
      await ctx.setOffline(false);
      return { cards: cards.map((c) => `${c.name} ${c.cost}`).join(', ') };
    },
  },
];
