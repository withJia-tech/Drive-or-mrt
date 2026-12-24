/**
 * Calendar hand-off, built on the phone. No permissions, no server, no account.
 *
 * Why: people decide how to travel when they schedule the activity, days or
 * hours ahead, not when they open a website. So the answer goes into their
 * calendar as a travel block with an alarm at the leave-by time. The calendar
 * app does the reminding (no push server), and the travel time sits next to
 * the event, which is what stops double-booking.
 *
 * Two outputs, because neither works everywhere:
 *  - an .ics file (RFC 5545): Apple Calendar, Outlook, most Android calendars
 *  - a Google Calendar "template" link: Google Calendar on any device
 *
 * Singapore keeps UTC+8 all year (no daylight saving), so local times are
 * computed by fixed offset and come out the same under any device time zone.
 */
export const TZID = 'Asia/Singapore';
const SGT_MS = 8 * 3600 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** 20261021T182000 in Singapore time, for DTSTART;TZID=Asia/Singapore. */
export function sgLocalStamp(date) {
  const d = new Date(date.getTime() + SGT_MS);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

/** 20261021T102000Z: UTC, for DTSTAMP and Google links. */
export function utcStamp(date) {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

/** RFC 5545 §3.3.11 text escaping: backslash, semicolon, comma, newline. */
export function icsEscape(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 5545 §3.1: lines longer than 75 octets are folded with CRLF + space. */
export function foldLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let curLen = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (curLen + n > limit) { out.push(cur); cur = ''; curLen = 0; }
    cur += ch;
    curLen += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'BEGIN:STANDARD',
  'DTSTART:19820101T000000',
  'TZOFFSETFROM:+0800',
  'TZOFFSETTO:+0800',
  'TZNAME:SGT',
  'END:STANDARD',
  'END:VTIMEZONE',
];

function calendar(eventLines) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Drive or MRT//Trip planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...VTIMEZONE,
    ...eventLines,
    'END:VCALENDAR',
  ].map(foldLine).join('\r\n') + '\r\n';
}

/**
 * The travel block for one trip: from leave-by to arrival.
 * @param p.mode       'mrt' | 'drive' | 'grab'
 * @param p.destLabel  place name (never coordinates)
 * @param p.leaveBy    Date
 * @param p.arriveBy   Date (the deadline), or null for "about trip length"
 * @param p.minutes    one-way minutes for the chosen mode (used when arriveBy is null)
 * @param p.costs      { mrt, drive, grab } return costs in dollars
 * @param p.url        link back to the app (optional)
 */
export function travelEvent({ mode, destLabel, leaveBy, arriveBy = null, minutes = 30, costs = {}, url = null }) {
  const name = { mrt: 'MRT', drive: 'Drive', grab: 'Grab' }[mode] || 'Travel';
  const icon = { mrt: '🚇', drive: '🚗', grab: '🚕' }[mode] || '';
  const place = destLabel || 'your destination';
  const end = arriveBy || new Date(leaveBy.getTime() + Math.max(5, Math.round(minutes)) * 60000);
  const hm = (d) => sgLocalStamp(d).slice(9, 13).replace(/^(\d\d)(\d\d)$/, '$1:$2');
  const money = (n) => (Number.isFinite(n) ? `$${n.toFixed(2)}` : null);
  const costLine = [['MRT', costs.mrt], ['Drive', costs.drive], ['Grab', costs.grab]]
    .filter(([, v]) => Number.isFinite(v)).map(([k, v]) => `${k} ${money(v)}`).join(' · ');
  const description = [
    `Leave by ${hm(leaveBy)}${arriveBy ? `, arrive by ${hm(arriveBy)}` : ''}.`,
    costLine ? `Return trip: ${costLine}.` : null,
    'Estimates only.',
    url ? `Check again before you go: ${url}` : null,
  ].filter(Boolean).join('\n');
  return {
    title: `${icon} ${name} to ${place} · leave ${hm(leaveBy)}`.trim(),
    description,
    location: place,
    start: leaveBy,
    end,
    url,
  };
}

/** One .ics event with an alarm when it starts (the leave-by time). */
export function icsEvent(ev, { now = new Date(), uid, rrule = null, busy = true } = {}) {
  const id = uid || `${utcStamp(ev.start)}-${Math.random().toString(36).slice(2, 10)}@driveormrt`;
  return calendar([
    'BEGIN:VEVENT',
    `UID:${id}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;TZID=${TZID}:${sgLocalStamp(ev.start)}`,
    `DTEND;TZID=${TZID}:${sgLocalStamp(ev.end)}`,
    `SUMMARY:${icsEscape(ev.title)}`,
    `DESCRIPTION:${icsEscape(ev.description)}`,
    ev.location ? `LOCATION:${icsEscape(ev.location)}` : null,
    ev.url ? `URL:${ev.url}` : null,
    rrule,
    busy ? 'TRANSP:OPAQUE' : 'TRANSP:TRANSPARENT', // busy: the travel time can't be double-booked
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(ev.title)}`,
    'TRIGGER;RELATED=START:PT0M',
    'END:VALARM',
    'END:VEVENT',
  ].filter(Boolean));
}

/** Google Calendar "add event" link. Opens pre-filled; nothing is sent until the person saves it. */
export function googleTemplateUrl(ev, { recur = null } = {}) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${utcStamp(ev.start)}/${utcStamp(ev.end)}`,
    details: ev.description,
    ctz: TZID,
  });
  if (ev.location) q.set('location', ev.location);
  if (recur) q.set('recur', recur);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** The next Sunday at 20:00 Singapore time, strictly after `now`. */
export function nextSundayEvening(now = new Date(), hour = 20) {
  const local = new Date(now.getTime() + SGT_MS); // read its UTC fields as Singapore wall time
  const daysAhead = (7 - local.getUTCDay()) % 7;
  const target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + daysAhead, hour, 0, 0) - SGT_MS;
  return new Date(target > now.getTime() ? target : target + 7 * 86400000);
}

export const WEEKLY_RRULE = 'RRULE:FREQ=WEEKLY;BYDAY=SU';

/** A weekly 15-minute "review my week" event that links back to the app. */
export function weeklyReviewEvent({ now = new Date(), url }) {
  const start = nextSundayEvening(now);
  return {
    title: '🧾 Transport: review my week',
    description: `Two minutes: what you spent, what you took, and next week's trips.\n${url}`,
    location: null,
    start,
    end: new Date(start.getTime() + 15 * 60000),
    url,
  };
}

export function weeklyReviewIcs({ now = new Date(), url, uid } = {}) {
  const ev = weeklyReviewEvent({ now, url });
  return icsEvent(ev, { now, uid, rrule: WEEKLY_RRULE, busy: false });
}
