/**
 * Determinism audit (2026-11-12). D11: money is judged as shown, in whole
 * cents. The rest are rules that could be broken without any test failing
 * (found by breaking them one at a time). Values are worked out by hand.
 */
import { test, describe, mock } from 'node:test';
import assert from 'node:assert/strict';
import { selectWinner, verdictBand, computeAll, recommendForSchedule } from '../calc.js';
import { patternFor } from '../habits.js';
import { biggestDriveCost, verdictCopy } from '../verdict.js';
import { fetchTransitMinutes, searchPlaces } from '../transit.js';
import { parseLatLng } from '../proxy/lib.js';
import { FARE_DEFAULTS as A } from '../defaults.js';

const trip = (o) => ({ distance: 10, fuelEconomy: 12, petrolPrice: 3, parkRate: 0, parkHours: 0, erp: 0, mrtFare: 1.8, walkTime: 10, hourlyRate: 25, grabFare: null, ...o });

describe('D11: judged by the amounts shown', () => {
  test('drive 3.595 shows as $3.60, a tie with MRT $3.60: MRT', () => {
    const r = computeAll(trip({ distance: 7.19 }), A); // 14.38/12×3 = 3.595
    assert.deepEqual([r.drive, r.mrt, r.winner], [3.6, 3.6, 'mrt']);
  });
  test('two trips that both show a $5.00 gap get the same verdict', () => {
    const a = computeAll(trip({ distance: 17.2 }), A);   // petrol 8.60
    const b = computeAll(trip({ distance: 17.209 }), A); // petrol 8.6045
    assert.deepEqual([a.delta, a.band], [5, 'line-ball']);
    assert.deepEqual([b.delta, b.band], [5, 'line-ball']);
  });
  test('every pair exactly $5.00 apart is a close call; one cent more is not', () => {
    for (let m = 0; m <= 3000; m += 1) {
      assert.equal(verdictBand({ drive: (m + 500) / 100, mrt: m / 100 }, 5), 'line-ball', `mrt ${m}`);
      assert.equal(verdictBand({ drive: (m + 501) / 100, mrt: m / 100 }, 5), 'mrt-wins', `mrt ${m}`);
      assert.equal(verdictBand({ drive: m / 100, mrt: (m + 501) / 100 }, 5), 'drive-wins', `drive ${m}`);
    }
  });
  test('one cent cheaper still wins; Drive beats Grab on a tie', () => {
    assert.equal(selectWinner({ mrt: 3.6, drive: 3.59, grab: 9 }), 'drive');
    assert.equal(selectWinner({ mrt: 9, drive: 5.001, grab: 4.999 }), 'drive');
  });
});

describe('rules no test was holding in place', () => {
  const NOW = new Date('2026-10-19T12:00:00+08:00');
  const plan = (hhmm) => recommendForSchedule({
    timingMode: 'arrive_by', requestedAt: new Date(`2026-10-19T${hhmm}:00+08:00`), now: NOW, bufferMin: 10,
    costs: { mrt: 3.6, drive: 9, grab: 16 }, durations: { mrt: 50, drive: 40, grab: 19 }, worstDurations: { mrt: 50, drive: 40, grab: 28 },
  });
  test('a typical Grab arriving exactly on time is a gamble worth naming; a minute less is not', () => {
    assert.equal(plan('12:29').reason, 'grab_gamble'); // 19 + 10 = 29
    assert.equal(plan('12:28').reason, 'none_on_time');
  });
  test('memory widens to the time band alone when nothing closer has 3 trips', () => {
    const e = (day, direction, dayType) => ({ at: `2026-10-${day}T19:00:00+08:00`, chose: 'mrt', context: { band: 'evening', direction, dayType, purpose: null } });
    const p = patternFor([e(12, 'home→other', 'weekday'), e(13, 'work→home', 'weekday'), e(17, 'other', 'weekend')],
      { band: 'evening', direction: 'home→work', dayType: 'weekday', purpose: null });
    assert.deepEqual([p.mode, p.count, p.level], ['mrt', 3, ['band']]);
  });
  test('the server refuses points just outside Singapore on each side', () => {
    assert.ok(parseLatLng('1.48,103.8'));
    for (const p of ['1.49,103.8', '1.14,103.8', '1.3,103.58', '1.3,104.11']) assert.equal(parseLatLng(p), null, p);
  });
  test('both server calls give up after 4 seconds', async () => {
    const m = mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
    try {
      const o = { baseUrl: 'https://p.example', fetchImpl: async () => Response.json({ minutes: 5, results: [] }) };
      await fetchTransitMinutes({ lat: 1.3, lng: 103.8 }, { lat: 1.31, lng: 103.81 }, o);
      await searchPlaces('jewel', o);
      assert.deepEqual(m.mock.calls.map((c) => c.arguments[0]), [4000, 4000]);
    } finally { m.mock.restore(); }
  });
  test('parking equal to petrol: parking is named, and driving still says "petrol is most"', () => {
    assert.equal(biggestDriveCost({ parking: 6, petrol: 6, erp: 0, driveExtra: 0 }), 'parking');
    const html = verdictCopy({ petrol: 2, parking: 2, erp: 0, drive: 4, mrt: 10, grab: 20, winner: 'drive', band: 'drive-wins', delta: 6 }, { destLabel: 'mall', parkHours: 1, distance: 2 }).html;
    assert.match(html, /petrol is most of/);
  });
});
