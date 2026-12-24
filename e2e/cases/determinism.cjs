/**
 * Determinism audit (2026-11-12): regressions for D8–D11, written before the
 * fixes. The same trip must give one result, whatever the timing.
 * GPS is mocked to Toa Payoh Central; the clock is Wed 21 Oct 2026, 23:40 SGT.
 */
const GEO = { geolocation: { latitude: 1.3343, longitude: 103.8563 }, permissions: ['geolocation'] };
const WED_LATE = '2026-10-21T23:40:00+08:00';
const log = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('dom.tripLog.v1') || '[]'));
const pressed = (page) => page.$$eval('#tookRow .took-btn[data-mode][aria-pressed="true"]', (b) => b.map((x) => x.dataset.mode));

async function saturdayTrip(h, page) {
  await page.click('#geoBtn');
  await page.waitForTimeout(350);
  await h.pickDest('tan tock');
  await page.fill('#parkHours', '2');
  await page.fill('#arriveDate', '2026-10-24');
  await page.fill('#arriveBy', '14:00');
}
/** Route server that records what was asked and answers after `ms`. */
function routeServer(asked, ms, reply = { minutes: 55, source: 'onemap' }) {
  return async (r) => {
    const u = new URL(r.request().url());
    if (!u.pathname.endsWith('/route')) return r.fulfill({ status: 503, json: {} });
    asked.push(u.searchParams);
    await new Promise((res) => setTimeout(res, ms));
    return (reply ? r.fulfill({ json: reply }) : r.fulfill({ status: 503, json: {} })).catch(() => {});
  };
}
async function manualTrip(h, page, distance) {
  await h.open('discManual');
  await page.fill('#distance', String(distance));
  await page.fill('#parkHours', '1');
  await page.selectOption('#destType', 'hdb');
}

module.exports = [
  {
    id: 'QA-D8a', priority: 'P0', title: 'A planned trip asks for the train time at the planned moment, not now', context: GEO, clock: WED_LATE,
    run: async ({ h, page, assert }) => {
      const asked = [];
      await h.server('custom', routeServer(asked, 0));
      await saturdayTrip(h, page);
      await h.compare();
      assert.equal(asked.length, 1, 'asked once');
      assert.equal(asked[0].get('at'), '2026-10-24T06:00:00.000Z'); // Sat 14:00 SGT
      assert.equal(asked[0].get('arriveBy'), '1');
      return { at: asked[0].get('at') };
    },
  },
  {
    id: 'QA-D8b', priority: 'P0', title: 'Changing the arrival time after Compare asks again for the new moment', context: GEO, clock: WED_LATE,
    run: async ({ h, page, assert }) => {
      const asked = [];
      await h.server('custom', routeServer(asked, 0));
      await saturdayTrip(h, page);
      await h.compare();
      await h.setVal('arriveBy', '18:00');
      await page.waitForTimeout(700);
      assert.equal(asked.at(-1).get('at'), '2026-10-24T10:00:00.000Z');
      assert.match(await page.textContent('#planMain'), /leave by Sat 24 Oct, 16:55/); // 18:00 − 55 − 10
      const n = asked.length;
      await h.setVal('parkHours', '3'); // same journey: no new request
      await page.waitForTimeout(500);
      assert.equal(asked.length, n);
    },
  },
  {
    id: 'QA-D9a', priority: 'P0', title: 'The leave-by time never changes after it appears: it waits for the train time', context: GEO, clock: WED_LATE,
    run: async ({ h, page, assert }) => {
      await h.server('custom', routeServer([], 1500));
      await saturdayTrip(h, page);
      await h.compare(); // ~450 ms: the answer is not in yet
      const early = await page.textContent('#planMain');
      assert.doesNotMatch(early, /leave by/i, `no leave-by yet: ${early}`);
      assert.match(early, /checking/i);
      assert.equal(await page.isVisible('#icsBtn'), false, 'no calendar button while waiting');
      assert.equal(await page.isVisible('#gcalLink'), false);
      assert.equal(await page.isVisible('#tookRow'), false, 'nothing to record while waiting');
      await page.waitForTimeout(1800);
      assert.match(await page.textContent('#planMain'), /leave by Sat 24 Oct, 12:55/); // 14:00 − 55 − 10
      assert.match(await page.textContent('#planWhy'), /MRT time: OneMap/);
      assert.equal(await page.isVisible('#icsBtn'), true);
      assert.equal(await page.isVisible('#tookRow'), true);
      return { early };
    },
  },
  {
    id: 'QA-D9b', priority: 'P0', title: 'No answer from the server: the plan still appears, on the labelled estimate', context: GEO, clock: WED_LATE,
    run: async ({ h, page, assert }) => {
      const asked = [];
      await h.server('custom', routeServer(asked, 600, null));
      await saturdayTrip(h, page);
      await h.compare();
      await page.waitForTimeout(900);
      assert.match(await page.textContent('#planMain'), /leave by Sat 24 Oct, 13:34/); // 14:00 − 16 − 10
      assert.match(await page.textContent('#planWhy'), /MRT time: estimate/);
      assert.equal(await page.isVisible('#icsBtn'), true);
      await h.setVal('parkHours', '3'); // an edit must not wait on a dead server again
      await page.waitForTimeout(400);
      assert.match(await page.textContent('#planMain'), /leave by/);
      assert.equal(asked.length, 1);
    },
  },
  {
    id: 'QA-D10', priority: 'P0', title: 'Two trips in one sitting are two records; the first is not overwritten', clock: '2026-10-21T12:00:00+08:00',
    run: async ({ h, page, assert }) => {
      await manualTrip(h, page, 10);
      await h.compare();
      await page.click('#tookRow .took-btn[data-mode="mrt"]');
      await h.setVal('distance', '40');
      await page.waitForTimeout(400);
      assert.deepEqual(await pressed(page), [], 'buttons cleared for the new trip');
      await page.click('#tookRow .took-btn[data-mode="drive"]');
      const l = await log(page);
      assert.deepEqual(l.map((e) => [e.chose, e.shown.costs.drive]).sort(), [['drive', 20.6], ['mrt', 5.6]]); // 80/12×3+0.60; 20/12×3+0.60
      return { records: l.length };
    },
  },
  {
    id: 'QA-D10b', priority: 'P1', title: 'Same trip: another tap corrects the record; editing parking keeps it', clock: '2026-10-21T12:00:00+08:00',
    run: async ({ h, page, assert }) => {
      await manualTrip(h, page, 10);
      await h.compare();
      assert.equal((await log(page)).length, 0, 'a comparison alone is not remembered');
      await page.click('#tookRow .took-btn[data-mode="mrt"]');
      await h.setVal('parkHours', '2');
      await page.waitForTimeout(400);
      assert.deepEqual(await pressed(page), ['mrt'], 'same trip, still marked');
      await page.click('#tookRow .took-btn[data-mode="grab"]');
      const l = await log(page);
      assert.deepEqual(l.map((e) => e.chose), ['grab']);
    },
  },
  {
    id: 'QA-D11', priority: 'P0', title: 'Equal prices on screen are a tie, and the tie goes to MRT',
    run: async ({ h, page, assert }) => {
      await manualTrip(h, page, 7.19);
      await page.fill('#parkHours', '0');
      await h.compare();
      const cards = await h.cards();
      const cost = (n) => cards.find((c) => c.name === n).cost;
      assert.equal(cost('Drive'), 3.6);
      assert.equal(cost('MRT'), 3.6);
      assert.equal(cards.find((c) => c.winner).name, 'MRT');
    },
  },
];
