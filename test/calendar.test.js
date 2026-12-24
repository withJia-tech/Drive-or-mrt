/**
 * Calendar hand-off (calendar.js). Expected values worked out by hand.
 * Singapore is UTC+8 all year, so 18:20 SGT is 10:20Z.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  sgLocalStamp, utcStamp, icsEscape, foldLine, travelEvent, icsEvent,
  googleTemplateUrl, nextSundayEvening, weeklyReviewIcs, WEEKLY_RRULE,
} from '../calendar.js';

const leave = new Date('2026-10-23T18:20:00+08:00'); // Friday
const arrive = new Date('2026-10-23T19:00:00+08:00');
const ev = travelEvent({
  mode: 'mrt', destLabel: 'Jewel Changi', leaveBy: leave, arriveBy: arrive,
  costs: { mrt: 3.6, drive: 14, grab: 18 }, url: 'https://driveormrt.vercel.app/',
});
const unfold = (s) => s.replace(/\r\n /g, '');

describe('time stamps', () => {
  test('Singapore local and UTC forms of 18:20 SGT', () => {
    assert.equal(sgLocalStamp(leave), '20261023T182000');
    assert.equal(utcStamp(leave), '20261023T102000Z');
  });
  test('just after midnight SGT is still the previous day in UTC', () => {
    const d = new Date('2026-10-24T00:30:00+08:00');
    assert.equal(sgLocalStamp(d), '20261024T003000');
    assert.equal(utcStamp(d), '20261023T163000Z');
  });
});

describe('RFC 5545 text rules', () => {
  test('escapes backslash, semicolon, comma and newline', () => {
    assert.equal(icsEscape('a\\b;c,d\ne'), 'a\\\\b\\;c\\,d\\ne');
  });
  test('folds long lines at 75 octets, continuation starts with a space', () => {
    const line = `DESCRIPTION:${'x'.repeat(200)}`;
    const folded = foldLine(line);
    const parts = folded.split('\r\n');
    assert.ok(parts.length > 1);
    for (const p of parts) assert.ok(new TextEncoder().encode(p).length <= 75, p.length);
    assert.ok(parts.slice(1).every((p) => p.startsWith(' ')));
    assert.equal(unfold(folded), line);
  });
  test('never splits an emoji across lines', () => {
    const line = `SUMMARY:${'🚇'.repeat(30)}`;
    assert.equal(unfold(foldLine(line)), line);
  });
});

describe('the travel block', () => {
  test('title names the mode, place and leave-by time', () => {
    assert.equal(ev.title, '🚇 MRT to Jewel Changi · leave 18:20');
    assert.match(ev.description, /^Leave by 18:20, arrive by 19:00\./);
    assert.match(ev.description, /MRT \$3\.60 · Drive \$14\.00 · Grab \$18\.00/);
  });
  test('without an arrive-by time it lasts the trip: 18:20 + 35 min = 18:55', () => {
    const e = travelEvent({ mode: 'drive', destLabel: 'NUH', leaveBy: leave, minutes: 35 });
    assert.equal(sgLocalStamp(e.end), '20261023T185500');
  });
  test('no destination: says "your destination", never coordinates', () => {
    const e = travelEvent({ mode: 'grab', destLabel: null, leaveBy: leave, minutes: 20 });
    assert.match(e.title, /to your destination/);
    assert.doesNotMatch(JSON.stringify(e), /\d\.\d{4,}/);
  });
});

describe('.ics file', () => {
  const ics = icsEvent(ev, { now: new Date('2026-10-21T00:00:00Z'), uid: 'test-1' });
  const lines = unfold(ics).split('\r\n');
  test('uses CRLF line endings and wraps one event in a calendar', () => {
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
    assert.doesNotMatch(ics.replace(/\r\n/g, ''), /\n/);
    assert.equal(lines.filter((l) => l === 'BEGIN:VEVENT').length, 1);
  });
  test('start and end are in Singapore time with a VTIMEZONE', () => {
    assert.ok(lines.includes('DTSTART;TZID=Asia/Singapore:20261023T182000'));
    assert.ok(lines.includes('DTEND;TZID=Asia/Singapore:20261023T190000'));
    assert.ok(lines.includes('TZOFFSETTO:+0800'));
  });
  test('alarm fires at the leave-by time; block shows as busy', () => {
    assert.ok(lines.includes('TRIGGER;RELATED=START:PT0M'));
    assert.ok(lines.includes('TRANSP:OPAQUE'));
  });
  test('the summary is escaped', () => {
    const e = travelEvent({ mode: 'mrt', destLabel: 'Block 5, Level 3; Unit 2', leaveBy: leave, minutes: 30 });
    assert.match(unfold(icsEvent(e, { uid: 'u' })), /SUMMARY:🚇 MRT to Block 5\\, Level 3\\; Unit 2 · leave 18:20/);
  });
});

describe('Google Calendar link', () => {
  const url = new URL(googleTemplateUrl(ev));
  test('pre-fills title, UTC dates, details and time zone', () => {
    assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/render');
    assert.equal(url.searchParams.get('action'), 'TEMPLATE');
    assert.equal(url.searchParams.get('text'), ev.title);
    assert.equal(url.searchParams.get('dates'), '20261023T102000Z/20261023T110000Z');
    assert.equal(url.searchParams.get('ctz'), 'Asia/Singapore');
    assert.equal(url.searchParams.get('location'), 'Jewel Changi');
  });
});

describe('weekly review reminder', () => {
  test('next Sunday 20:00 SGT from a Wednesday', () => {
    assert.equal(sgLocalStamp(nextSundayEvening(new Date('2026-10-21T12:00:00+08:00'))), '20261025T200000');
  });
  test('on Sunday before 20:00 → today; after 20:00 → next week', () => {
    assert.equal(sgLocalStamp(nextSundayEvening(new Date('2026-10-25T19:59:00+08:00'))), '20261025T200000');
    assert.equal(sgLocalStamp(nextSundayEvening(new Date('2026-10-25T20:00:00+08:00'))), '20261101T200000');
  });
  test('Saturday 23:30 SGT (Saturday in UTC too) → the next day', () => {
    assert.equal(sgLocalStamp(nextSundayEvening(new Date('2026-10-24T23:30:00+08:00'))), '20261025T200000');
  });
  test('repeats weekly on Sundays, links back, does not block time', () => {
    const lines = unfold(weeklyReviewIcs({ now: new Date('2026-10-21T04:00:00Z'), url: 'https://driveormrt.vercel.app/#review', uid: 'w' })).split('\r\n');
    assert.ok(lines.includes(WEEKLY_RRULE));
    assert.ok(lines.includes('URL:https://driveormrt.vercel.app/#review'));
    assert.ok(lines.includes('TRANSP:TRANSPARENT'));
    assert.ok(lines.includes('DTSTART;TZID=Asia/Singapore:20261025T200000'));
  });
});
