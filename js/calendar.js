/*
  calendar.js — makes the Calendar page work.

  It follows the same pattern as members.js and library.js:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the event with HubDB.
    3. Re-draw the page from the database ("render").

  Each event is one record in the "events" store, like this:
    {
      id:          "3f2a…",
      title:       "Dentist",
      type:        "Appointment",     one of TYPES below
      date:        "2026-12-21",      the (first) day, as text
      endDate:     "",                last day, only for events over several days
      allDay:      false,
      time:        "14:30",           start time ("" when all day)
      endTime:     "15:15",           optional
      location:    "High Street",
      collective:  false,             true = for the whole system
      members:     ["member id", …],  who it's for (can be empty)
      sensoryPrep: "Headphones, water",
      notes:       "",
      repeat:      "weekly",          one of the ids in REPEATS below ("none" = once)
      repeatUntil: "2027-06-30",      last day it can repeat ("" = keeps going)
      cancelledDates: ["2027-01-04"], days this event (or one repeat of it) is cancelled
      created:     1766340000000,     timestamps, like the Library uses
      updated:     1766340000000
    }

  ===== Repeating events =====
  A weekly therapy session is saved ONCE, not once per week. When the page
  draws a day, it asks "does this event land on this day?" (see
  occurrenceOn below). Each time a repeating event lands on a day is called
  an "occurrence". Cancelling one occurrence just adds its date to
  cancelledDates, so the rest of the series is untouched.

  Events saved before repeats existed have no repeat or cancelledDates
  fields. The code treats a missing field as "none" / [] so they still work.

  ===== Why dates are saved as text =====
  JavaScript's Date mixes in time zones, so "midnight on the 21st" can turn
  into "the 20th" if you're not careful. Saving the day as plain text like
  "2026-12-21" avoids that. A nice side effect: text in this format sorts
  in date order, so "2026-12-21" < "2027-01-03" works with a plain <.
*/

const STORE = "events";

// The event types, the same as the Notion hub's Calendar "Type" options.
// To add one, add a line. "Other" is the default for new events.
const TYPES = ["School", "Appointment", "Social", "Spiritual", "Hobby", "Rest day", "Other"];

// How an event can repeat. id is what's saved; label is what people see.
const REPEATS = [
  { id: "none", label: "Doesn't repeat" },
  { id: "daily", label: "Every day" },
  { id: "weekly", label: "Every week" },
  { id: "fortnightly", label: "Every 2 weeks" },
  { id: "monthly", label: "Every month (same date)" },
  { id: "yearly", label: "Every year" },
];

// How far ahead "Coming up" looks for repeats, in days.
const LOOK_AHEAD_DAYS = 400;

// Which day the week starts on in the month grid: 0 = Sunday, 1 = Monday.
const WEEK_STARTS_ON = 0;

// How many events "Coming up" shows.
const UPCOMING_COUNT = 5;

// The same key theme.js uses to remember who's picked in "Who's here?".
const THEME_KEY_NAME = "system-hub-theme";

// ---- 1. Find the elements on the page ----
const whoseSelect = document.getElementById("whose-select");
const monthTitle = document.getElementById("month-title");
const weekdayNames = document.getElementById("weekday-names");
const monthGrid = document.getElementById("month-grid");
const dayTitle = document.getElementById("day-title");
const dayList = document.getElementById("day-list");
const dayEmpty = document.getElementById("day-empty");
const upcomingList = document.getElementById("upcoming-list");
const upcomingEmpty = document.getElementById("upcoming-empty");
const formBox = document.getElementById("form-box");
const form = document.getElementById("event-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const timeFields = document.getElementById("time-fields");
const memberBoxes = document.getElementById("member-boxes");
const noMembers = document.getElementById("no-members");
const repeatUntilField = document.getElementById("repeat-until-field");

// Things the page remembers while it's open.
let members = [];               // everyone, for names and colours
let events = [];                // every event, loaded from the database
let shownMonth = firstOfMonth(new Date()); // which month the grid shows
let pickedDay = dateKey(new Date());       // which day's events are listed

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

// ---- Members and "Who's here?" ----

function memberById(id) {
  return members.find(function (m) { return m.id === id; });
}

// Whoever is picked in "Who's here?" (saved by theme.js), or "".
function whoIsHere() {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_KEY_NAME));
    return saved ? saved.memberId : "";
  } catch (error) {
    return "";
  }
}

function makeOption(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

// The "Show" drop-down: everyone, collective only, or one member.
function fillWhoseSelect() {
  const keep = whoseSelect.value;
  whoseSelect.innerHTML = "";
  whoseSelect.appendChild(makeOption("all", "Everyone's events"));
  whoseSelect.appendChild(makeOption("collective", "Collective events only"));
  for (const member of members) {
    if (member.status === "Fused") continue;
    whoseSelect.appendChild(makeOption(member.id, member.name + "'s events + collective"));
  }
  whoseSelect.value = keep || "all";
  // If the remembered member was deleted, fall back to everyone.
  if (!whoseSelect.value) whoseSelect.value = "all";
}

// Should this event be shown, given the "Show" drop-down?
function passesFilter(event) {
  const whose = whoseSelect.value;
  if (whose === "all") return true;
  if (whose === "collective") return event.collective;
  return event.collective || event.members.includes(whose);
}

// The tick boxes in the form, one per member. Fused members are left out,
// but if an older event already has one ticked, they're kept on that event
// (see the submit handler).
function buildMemberBoxes() {
  memberBoxes.innerHTML = "";
  const shown = members.filter(function (m) { return m.status !== "Fused"; });
  noMembers.hidden = shown.length > 0;
  for (const member of shown) {
    const label = document.createElement("label");
    label.className = "checkbox-label";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "members";   // every box has the same name...
    box.value = member.id;  // ...and FormData.getAll("members") gives the ticked values
    const swatch = document.createElement("span");
    swatch.className = "dot";
    swatch.style.background = member.color;
    label.append(box, swatch, document.createTextNode(member.name));
    memberBoxes.appendChild(label);
  }
}

// ---- 2. Drawing the page ----

function render() {
  const visible = events.filter(passesFilter);
  renderMonth(visible);
  renderDay(visible);
  renderUpcoming(visible);
}

// The weekday names above the grid (Sun Mon Tue…), in the phone's language.
function buildWeekdayNames() {
  weekdayNames.innerHTML = "";
  // 4 January 2026 was a Sunday, so 4 + n gives each weekday in turn.
  for (let i = 0; i < 7; i++) {
    const day = new Date(2026, 0, 4 + ((WEEK_STARTS_ON + i) % 7));
    const cell = document.createElement("div");
    cell.textContent = day.toLocaleDateString(undefined, { weekday: "narrow" });
    weekdayNames.appendChild(cell);
  }
}

function renderMonth(visible) {
  monthTitle.textContent = shownMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  monthGrid.innerHTML = "";

  const year = shownMonth.getFullYear();
  const month = shownMonth.getMonth();
  // new Date(year, month + 1, 0) is "day 0 of next month", which JavaScript
  // treats as the last day of this month. A handy trick for "how many days".
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // How many empty boxes go before the 1st, so it lands under the right weekday.
  const blanks = (shownMonth.getDay() - WEEK_STARTS_ON + 7) % 7;
  const today = dateKey(new Date());

  for (let i = 0; i < blanks; i++) {
    monthGrid.appendChild(document.createElement("div"));
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const key = dateKey(new Date(year, month, day));
    const onThisDay = occurrencesOn(visible, key);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "day";
    if (key === today) button.classList.add("today");
    // aria-pressed marks the picked day, for screen readers and the CSS.
    button.setAttribute("aria-pressed", key === pickedDay);
    // What a screen reader says, e.g. "Monday 21 December, 2 events".
    button.setAttribute("aria-label", longDate(key) +
      (onThisDay.length ? ", " + onThisDay.length + " event" + (onThisDay.length === 1 ? "" : "s") : ""));

    const number = document.createElement("span");
    number.textContent = day;
    button.appendChild(number);

    // Up to three coloured dots for the day's events. A cancelled one is
    // just a ring (an outline), so you can see it's not happening.
    const dots = document.createElement("span");
    dots.className = "dots";
    for (const occurrence of onThisDay.slice(0, 3)) {
      const dot = document.createElement("span");
      dot.className = "dot";
      const colour = eventColour(occurrence.event);
      if (isCancelled(occurrence)) {
        dot.classList.add("dot-cancelled");
        dot.style.borderColor = colour;
      } else {
        dot.style.background = colour;
      }
      dots.appendChild(dot);
    }
    button.appendChild(dots);

    button.addEventListener("click", function () {
      pickedDay = key;
      render();
    });
    monthGrid.appendChild(button);
  }
}

// A dot's colour: the first tagged member's colour, or the theme colour
// for collective events and events with no one tagged.
function eventColour(event) {
  if (!event.collective) {
    for (const id of event.members) {
      const member = memberById(id);
      if (member) return member.color;
    }
  }
  return "var(--accent)";
}

function renderDay(visible) {
  dayTitle.textContent = longDate(pickedDay);
  const onThisDay = occurrencesOn(visible, pickedDay);
  dayList.innerHTML = "";
  for (const occurrence of onThisDay) dayList.appendChild(buildEventItem(occurrence, false));
  dayEmpty.hidden = onThisDay.length > 0;
}

// The next few events from today, soonest first. Repeating events can
// land on any future day, so we walk forward one day at a time and collect
// what happens on each, until we have enough (or have looked far enough).
// An event already going on (e.g. a trip that started yesterday) counts too.
function renderUpcoming(visible) {
  const today = dateKey(new Date());
  const coming = [];
  const seen = new Set(); // so a 3-day trip is listed once, not 3 times

  for (let ahead = 0; ahead < LOOK_AHEAD_DAYS && coming.length < UPCOMING_COUNT; ahead++) {
    const key = addDays(today, ahead);
    for (const occurrence of occurrencesOn(visible, key)) {
      const id = occurrence.event.id + "@" + occurrence.start;
      if (seen.has(id)) continue;
      seen.add(id);
      coming.push(occurrence);
    }
  }

  upcomingList.innerHTML = "";
  for (const occurrence of coming.slice(0, UPCOMING_COUNT)) {
    upcomingList.appendChild(buildEventItem(occurrence, true));
  }
  upcomingEmpty.hidden = coming.length > 0;
}

// "All day", "14:30", or "14:30 – 15:15".
function timeText(event) {
  if (event.allDay || !event.time) return "All day";
  return niceTime(event.time) + (event.endTime ? " – " + niceTime(event.endTime) : "");
}

// "Every week", "Every week until Wed, Jun 30", or "" if it doesn't repeat.
function repeatText(event) {
  const repeat = REPEATS.find(function (r) { return r.id === (event.repeat || "none"); });
  if (!repeat || repeat.id === "none") return "";
  return repeat.label + (event.repeatUntil ? " until " + shortDate(event.repeatUntil) : "");
}

// One occurrence of an event: a <details>, so only the time and title show
// until it's tapped. showDate adds the date in front (for "Coming up").
function buildEventItem(occurrence, showDate) {
  const event = occurrence.event;
  const cancelled = isCancelled(occurrence);
  const li = document.createElement("li");

  const details = document.createElement("details");
  details.className = "event";
  if (cancelled) details.classList.add("cancelled");
  details.style.borderLeftColor = eventColour(event);

  const summary = document.createElement("summary");
  const when = document.createElement("span");
  when.className = "event-when";
  let whenText = timeText(event);
  if (showDate) whenText = shortDate(occurrence.start) + " · " + whenText;
  when.textContent = whenText;
  const title = document.createElement("span");
  title.className = "event-title";
  title.textContent = event.title; // textContent: typed text stays text
  summary.append(when, title);
  if (event.repeat && event.repeat !== "none") {
    // ↻ is a "repeat" symbol. aria-label lets screen readers say it in words.
    const icon = document.createElement("span");
    icon.className = "repeat-icon";
    icon.textContent = "↻";
    icon.setAttribute("aria-label", "repeats");
    summary.appendChild(icon);
  }
  if (cancelled) summary.appendChild(makeTag("Cancelled"));
  details.appendChild(summary);

  // Tags: the type, "Collective", and each member's name.
  const tags = document.createElement("div");
  tags.className = "tags";
  tags.appendChild(makeTag(event.type));
  if (event.collective) tags.appendChild(makeTag("Collective"));
  for (const id of event.members) {
    const member = memberById(id);
    if (!member) continue; // the member was deleted
    const tag = makeTag(member.name);
    tag.style.borderColor = member.color;
    tags.appendChild(tag);
  }
  details.appendChild(tags);

  if (event.endDate && event.endDate !== event.date) {
    // For a repeating multi-day event, show this occurrence's own dates.
    const last = addDays(occurrence.start, daysBetween(event.date, event.endDate));
    addLine(details, "Dates", shortDate(occurrence.start) + " to " + shortDate(last));
  }
  addLine(details, "Repeats", repeatText(event));
  addLine(details, "Where", event.location);
  addLine(details, "Sensory prep", event.sensoryPrep);
  addLine(details, "Notes", event.notes);

  const repeating = event.repeat && event.repeat !== "none";
  const buttons = document.createElement("div");
  buttons.className = "button-row";

  // Cancel (or un-cancel) just this occurrence. For a one-off event that's
  // the whole event; for a repeating one, only this day's session.
  const cancelOneButton = document.createElement("button");
  cancelOneButton.type = "button";
  cancelOneButton.className = "secondary";
  if (cancelled) {
    cancelOneButton.textContent = "It's back on";
  } else {
    cancelOneButton.textContent = repeating ? "Cancel this one" : "Mark cancelled";
  }
  cancelOneButton.addEventListener("click", function () { toggleCancelled(occurrence); });

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary";
  editButton.textContent = repeating ? "Edit all repeats" : "Edit";
  editButton.addEventListener("click", function () { startEditing(event); });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "danger";
  deleteButton.textContent = repeating ? "Delete all repeats" : "Delete";
  deleteButton.addEventListener("click", function () { deleteEvent(event); });

  buttons.append(cancelOneButton, editButton, deleteButton);
  details.appendChild(buttons);

  li.appendChild(details);
  return li;
}

// Add this occurrence's day to cancelledDates, or take it off again.
async function toggleCancelled(occurrence) {
  const event = occurrence.event;
  const dates = (event.cancelledDates || []).slice(); // slice() makes a copy
  const index = dates.indexOf(occurrence.start);
  if (index === -1) {
    dates.push(occurrence.start);
  } else {
    dates.splice(index, 1); // splice(index, 1) removes 1 item at that spot
  }
  event.cancelledDates = dates;
  event.updated = Date.now();
  await HubDB.put(STORE, event);
  await loadEvents();
}

function makeTag(text) {
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = text;
  return tag;
}

// A "Heading: text" line, skipped when the text is empty.
function addLine(box, heading, text) {
  if (!text) return;
  const p = document.createElement("p");
  p.className = "pre-line event-line";
  const strong = document.createElement("strong");
  strong.textContent = heading + ": ";
  p.append(strong, document.createTextNode(text));
  box.appendChild(p);
}

// ---- Moving between months ----

function moveMonth(change) {
  shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + change, 1);
  render();
}

document.getElementById("prev-month").addEventListener("click", function () { moveMonth(-1); });
document.getElementById("next-month").addEventListener("click", function () { moveMonth(1); });
document.getElementById("today-button").addEventListener("click", function () {
  shownMonth = firstOfMonth(new Date());
  pickedDay = dateKey(new Date());
  render();
});

whoseSelect.addEventListener("change", render);

// ---- 3. Saving: add or edit ----

// Show the time boxes only when "All day" isn't ticked.
function updateTimeFields() {
  timeFields.hidden = form.elements.allDay.checked;
}
form.elements.allDay.addEventListener("change", updateTimeFields);

// Show "Repeat until" only when the event repeats.
function updateRepeatFields() {
  repeatUntilField.hidden = form.elements.repeat.value === "none";
}
form.elements.repeat.addEventListener("change", updateRepeatFields);

form.addEventListener("submit", async function (event) {
  event.preventDefault(); // don't reload the page

  const data = new FormData(form);
  const id = data.get("id");
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();
  const allDay = form.elements.allDay.checked;
  const date = data.get("date");
  let endDate = data.get("endDate");
  // A "last day" before (or the same as) the first day makes no sense, so drop it.
  if (endDate <= date) endDate = "";
  const repeat = data.get("repeat");
  let repeatUntil = repeat === "none" ? "" : data.get("repeatUntil");
  // Same idea: a "repeat until" before the first day is dropped.
  if (repeatUntil && repeatUntil < date) repeatUntil = "";

  // Keep any fused members who were already on this event (they have no
  // tick box, so FormData wouldn't include them).
  const ticked = data.getAll("members");
  const keptFused = old ? old.members.filter(function (memberId) {
    const member = memberById(memberId);
    return member && member.status === "Fused";
  }) : [];

  const saved = {
    id: id || crypto.randomUUID(),
    title: data.get("title").trim(),
    type: data.get("type"),
    date: date,
    endDate: endDate,
    allDay: allDay,
    time: allDay ? "" : data.get("time"),
    endTime: allDay ? "" : data.get("endTime"),
    location: data.get("location").trim(),
    collective: form.elements.collective.checked,
    members: ticked.concat(keptFused),
    sensoryPrep: data.get("sensoryPrep").trim(),
    notes: data.get("notes").trim(),
    repeat: repeat,
    repeatUntil: repeatUntil,
    // Editing keeps the cancelled days; "It's back on" is how to undo one.
    cancelledDates: old ? (old.cancelledDates || []) : [],
    created: old ? old.created : now,
    updated: now,
  };
  await HubDB.put(STORE, saved);

  // Stay on the picked day if the event is on it (handy after editing a
  // repeat). Otherwise jump to the event's first day, to show it was saved.
  if (!occurrenceOn(saved, pickedDay)) {
    pickedDay = date;
    shownMonth = firstOfMonth(keyToDate(date));
  }
  resetForm();
  await loadEvents();
});

function startEditing(event) {
  form.elements.id.value = event.id;
  form.elements.title.value = event.title;
  form.elements.type.value = event.type;
  form.elements.date.value = event.date;
  form.elements.endDate.value = event.endDate;
  form.elements.allDay.checked = event.allDay;
  form.elements.time.value = event.time;
  form.elements.endTime.value = event.endTime;
  form.elements.location.value = event.location;
  form.elements.collective.checked = event.collective;
  for (const box of memberBoxes.querySelectorAll("input")) {
    box.checked = event.members.includes(box.value);
  }
  form.elements.sensoryPrep.value = event.sensoryPrep;
  form.elements.notes.value = event.notes;
  form.elements.repeat.value = event.repeat || "none";
  form.elements.repeatUntil.value = event.repeatUntil || "";
  updateTimeFields();
  updateRepeatFields();

  formTitle.textContent = "Edit \"" + event.title + "\"";
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

// Empty the form, ready for a new event on the picked day, for whoever's here.
function resetForm() {
  form.reset();
  form.elements.id.value = "";
  form.elements.type.value = "Other";
  form.elements.date.value = pickedDay;
  const here = whoIsHere();
  for (const box of memberBoxes.querySelectorAll("input")) {
    box.checked = box.value === here;
  }
  form.elements.repeat.value = "none";
  updateTimeFields();
  updateRepeatFields();
  formTitle.textContent = "Add an event";
  saveButton.textContent = "Add event";
  cancelButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// "Add an event on this day": open the form with that day filled in.
document.getElementById("add-on-day").addEventListener("click", function () {
  resetForm();
  formBox.open = true;
  form.elements.title.focus();
  formBox.scrollIntoView({ behavior: "smooth" });
});

// Opening "Add an event" by hand also starts on the picked day.
formBox.addEventListener("toggle", function () {
  if (formBox.open && !form.elements.id.value && !form.elements.title.value) {
    form.elements.date.value = pickedDay;
  }
});

// ---- 4. Deleting ----
async function deleteEvent(event) {
  // A repeating event is one record, so deleting it removes every repeat.
  // Say so, and point to "Cancel this one" for a single day.
  const repeating = event.repeat && event.repeat !== "none";
  const message = repeating
    ? "Delete \"" + event.title + "\" and ALL its repeats? This can't be undone.\n\nTo skip just one day, use \"Cancel this one\" instead."
    : "Delete \"" + event.title + "\"? This can't be undone.";
  const sure = confirm(message);
  if (!sure) return;
  await HubDB.remove(STORE, event.id);
  if (form.elements.id.value === event.id) resetForm();
  await loadEvents();
}

// ---- Start ----

async function loadEvents() {
  events = await HubDB.getAll(STORE);
  render();
}

async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  const typeSelect = form.elements.type;
  for (const type of TYPES) typeSelect.appendChild(makeOption(type, type));
  const repeatSelect = form.elements.repeat;
  for (const repeat of REPEATS) repeatSelect.appendChild(makeOption(repeat.id, repeat.label));

  fillWhoseSelect();
  buildMemberBoxes();
  buildWeekdayNames();
  resetForm();
  await loadEvents();
}

start();
