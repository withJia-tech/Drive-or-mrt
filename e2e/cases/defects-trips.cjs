/**
 * QA-D12: changing the start point left the old prices on screen, unmarked.
 * QA-D13: tapping a reason saved it, then said it couldn't be saved.
 * GPS is mocked to Toa Payoh Central. The clock is Wednesday 21 Oct 2026, 12:00 Singapore time.
 */
const GEO = { geolocation: { latitude: 1.3343, longitude: 103.8563 }, permissions: ['geolocation'] };
const WED_NOON = '2026-10-21T12:00:00+08:00';
const SETTLE = 400; // live edits recalculate after 150 ms

const took = (page, mode) => page.click(`#tookRow .took-btn[data-mode="${mode}"]`);
const readLog = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('dom.tripLog.v1') || '[]'));

/** Compare folds the input cards away; open the first one again, as a person would. */
async function reopen(page) {
  const head = page.locator('#card1 .card-header');
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  await page.waitForTimeout(400);
}

async function gpsTo(h, page, dest) {
  page.setDefaultTimeout(5000);
  await page.click('#geoBtn');
  await page.waitForTimeout(350);
  await h.pickDest(dest);
  await page.fill('#parkHours', '2');
}

module.exports = [
  {
    id: 'QA-D12', priority: 'P0', title: 'New start point after a result: prices follow the new distance',
    context: GEO, clock: WED_NOON,
    run: async ({ h, page, assert }) => {
      await gpsTo(h, page, 'tan tock');
      await h.compare();
      await reopen(page);
      await page.type('#originSearch', 'jewel', { delay: 15 });
      await page.waitForTimeout(SETTLE);
      await page.click('#originResults .place-option >> nth=0');
      await page.waitForTimeout(SETTLE);
      const km = Number(await page.inputValue('#distance'));
      assert.ok(km > 10, `distance updated: ${km}`);
      const petrol = (await h.rows()).find((r) => r.label.startsWith('Petrol'));
      assert.match(petrol.label, new RegExp(`${(km * 2).toFixed(1)} km return`));
      return { km, petrol };
    },
  },
  {
    id: 'QA-D13', priority: 'P1', title: 'Tapping a reason says nothing about storage, and stays marked when the choice changes',
    context: GEO, clock: WED_NOON,
    run: async ({ h, page, assert }) => {
      await gpsTo(h, page, 'tan tock');
      await h.compare();
      await took(page, 'drive');
      await page.click('#reasonRow .chip[data-reason="tired"]');
      assert.match(await page.textContent('#tookStatus'), /^Saved on this phone/);
      await took(page, 'grab'); // still against the verdict, so the reason still applies
      assert.equal(await page.getAttribute('#reasonRow .chip[data-reason="tired"]', 'aria-pressed'), 'true');
      assert.deepEqual((await readLog(page)).map((t) => [t.chose, t.reasons]), [['grab', ['tired']]]);
    },
  },
];
