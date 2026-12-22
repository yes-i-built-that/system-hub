/*
  event-dates.js — working out which days events land on.

  Shared by the Calendar page and each member's own page ("coming up"), so
  both always agree about when a repeating event happens. There's nothing
  about drawing the page in here, only dates in and answers out.

  calendar.js explains what an event record and an "occurrence" are.
*/

// How far ahead "Coming up" looks for repeats, in days.
const LOOK_AHEAD_DAYS = 400;

// ---- Date helpers ----

// Turn a Date into text like "2026-12-21", using the phone's own time zone.
// padStart(2, "0") turns 5 into "05", so the text always has the same shape.
function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0"); // months count from 0!
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

// The other way: "2026-12-21" → a Date at midnight on that day, local time.
function keyToDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function firstOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

// "Monday 21 December" (or the phone's own way of writing it).
// toLocaleDateString uses the phone's language settings, so we don't have to.
function longDate(key) {
  return keyToDate(key).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

// "Mon 21 Dec", for the "Coming up" list.
function shortDate(key) {
  return keyToDate(key).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// "14:30" → "2:30 PM" or "14:30", whichever the phone normally shows.
function niceTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// How many days from one day to another: daysBetween("2026-12-21", "2026-12-28") is 7.
// Date.UTC counts in UTC, where every day is exactly 24 hours long. (In
// local time, the day the clocks change is 23 or 25 hours, which would
// throw the sum off.) 86400000 is the number of milliseconds in a day.
function daysBetween(fromKey, toKey) {
  const [y1, m1, d1] = fromKey.split("-").map(Number);
  const [y2, m2, d2] = toKey.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

// The day a number of days after (or before, if negative) another day.
// JavaScript sorts out month and year ends for us: 31 Dec + 1 = 1 Jan.
function addDays(key, days) {
  const date = keyToDate(key);
  return dateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
}

// Does a (repeat of) this event START on this day?
function startsOn(event, key) {
  if (key < event.date) return false;                        // before it begins
  const repeat = event.repeat || "none";
  if (repeat === "none") return key === event.date;
  if (event.repeatUntil && key > event.repeatUntil) return false; // after it stops

  const days = daysBetween(event.date, key);
  // % gives the remainder after dividing: 14 % 7 is 0, so 14 days later is
  // the same weekday. That's how "every week" is worked out.
  if (repeat === "daily") return true;
  if (repeat === "weekly") return days % 7 === 0;
  if (repeat === "fortnightly") return days % 14 === 0;
  // The text "2026-12-21" has the day at positions 8-9 and the month at 5-6,
  // so slice() can pick them out. A monthly event on the 31st skips months
  // without a 31st, the same as most phone calendars.
  if (repeat === "monthly") return key.slice(8) === event.date.slice(8);
  if (repeat === "yearly") return key.slice(5) === event.date.slice(5);
  return false;
}

// Does this event happen on this day? If it does, give back the day that
// occurrence STARTED (for a multi-day event, that can be a day or two
// earlier). If it doesn't, give back null (nothing).
function occurrenceOn(event, key) {
  // How many extra days each occurrence lasts: 0 for a normal one-day event.
  const extraDays = event.endDate ? daysBetween(event.date, event.endDate) : 0;
  for (let back = 0; back <= extraDays; back++) {
    const start = addDays(key, -back);
    if (startsOn(event, start)) return start;
  }
  return null;
}

// Everything happening on one day, as "occurrences": { event, start }.
// start is the day this occurrence began; it's what cancelling remembers.
function occurrencesOn(eventList, key) {
  const found = [];
  for (const event of eventList) {
    const start = occurrenceOn(event, key);
    if (start) found.push({ event: event, start: start });
  }
  return found.sort(byTime);
}

function isCancelled(occurrence) {
  return (occurrence.event.cancelledDates || []).includes(occurrence.start);
}

// Sort occurrences within one day: all-day ones first, then by start time.
function byTime(a, b) {
  if (a.event.allDay !== b.event.allDay) return a.event.allDay ? -1 : 1;
  return (a.event.time || "").localeCompare(b.event.time || "");
}

// "All day", "14:30", or "14:30 – 15:15".
function timeText(event) {
  if (event.allDay || !event.time) return "All day";
  return niceTime(event.time) + (event.endTime ? " – " + niceTime(event.endTime) : "");
}

// The next few occurrences from today, soonest first. Repeating events can
// land on any future day, so we walk forward one day at a time and collect
// what happens on each, until we have enough (or have looked far enough).
// An event already going on (e.g. a trip that started yesterday) counts too.
function upcomingOccurrences(eventList, count) {
  const today = dateKey(new Date());
  const coming = [];
  const seen = new Set(); // so a 3-day trip is listed once, not 3 times

  for (let ahead = 0; ahead < LOOK_AHEAD_DAYS && coming.length < count; ahead++) {
    const key = addDays(today, ahead);
    for (const occurrence of occurrencesOn(eventList, key)) {
      const id = occurrence.event.id + "@" + occurrence.start;
      if (seen.has(id)) continue;
      seen.add(id);
      coming.push(occurrence);
    }
  }
  return coming.slice(0, count);
}
