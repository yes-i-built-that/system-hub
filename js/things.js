/*
  things.js — one member's own things, gathered into cards.

  Shared by Home (the individual tab) and each member's own page. It doesn't
  store anything new. It looks through the Lists, Calendar, Closet and so on
  for whatever has this member's name on it.

  Needs db.js, event-dates.js and member-info.js on the page first.
*/

// How many of each thing to show here. "See all" opens the full page.
const THINGS_COUNT = 6;

async function buildThingsCards(member) {
  // Is this member's id in a list of ids? (Old records may have no list.)
  function mine(ids) { return (ids || []).includes(member.id); }

  // Promise.all asks for everything at once and waits for the last answer.
  const [lists, events, closet, inventory, boards, plans] = await Promise.all(
    ["lists", "events", "closet", "inventory", "moodboards", "support"].map(function (store) {
      return HubDB.getAll(store);
    })
  );

  const todo = lists.filter(function (item) { return mine(item.members) && !item.done; });
  // Soonest due date first; no date goes last ("9999" is after any real year).
  todo.sort(function (a, b) { return (a.due || "9999").localeCompare(b.due || "9999"); });

  // Each event's next date, once each, so weekly therapy doesn't fill the
  // whole list. We look a few repeats ahead in case the next is cancelled.
  const coming = [];
  for (const event of events.filter(function (e) { return mine(e.members); })) {
    const next = upcomingOccurrences([event], 5)
      .find(function (occurrence) { return !isCancelled(occurrence); });
    if (next) coming.push(next);
  }
  coming.sort(function (a, b) { return a.start.localeCompare(b.start) || byTime(a, b); });

  // Shared clothes belong to everyone, so they're left to the Closet page.
  const clothes = closet.filter(function (item) { return mine(item.wornBy) && !item.shared; });
  const belongings = inventory.filter(function (item) { return mine(item.owners); });
  const theirBoards = boards.filter(function (board) { return mine(board.members); });
  const theirPlans = plans.filter(function (plan) { return mine(plan.members); });

  return [
    buildThings(member, "Coming up", "calendar.html", textList(coming.map(function (o) {
      return shortDate(o.start) + " · " + timeText(o.event) + " · " + o.event.title;
    }))),
    buildThings(member, "To do and lists", "lists.html", textList(todo.map(function (item) {
      return item.text + (item.due ? " (due " + shortDate(item.due) + ")" : "");
    }))),
    buildThings(member, "Closet", "closet.html", pictureGrid(clothes.map(function (item) {
      return { name: item.item, photo: item.photo };
    }))),
    buildThings(member, "Moodboards", "moodboard.html", pictureGrid(theirBoards.map(function (board) {
      return { name: board.title, photo: board.images && board.images[0] ? board.images[0].src : "" };
    }))),
    buildThings(member, "Inventory", "inventory.html", pictureGrid(belongings.map(function (item) {
      return { name: item.name, photo: item.photo };
    }))),
    buildThings(member, "Support plans", "support.html", textList(theirPlans.map(function (plan) {
      return plan.title;
    })))
  ];
}

// One card: a heading, a link to the full page, and what's inside (or
// "Nothing yet" when content is null).
function buildThings(member, title, page, content) {
  const card = document.createElement("div");
  card.className = "card";

  const top = document.createElement("div");
  top.className = "things-heading";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const link = document.createElement("a");
  // "#who=" tells the other page to start on this member (see theme.js).
  link.href = page + "#who=" + encodeURIComponent(member.id);
  link.textContent = content ? "See all →" : "Add →";
  link.setAttribute("aria-label", link.textContent.replace(" →", "") + ": " + title);
  top.append(heading, link);

  card.append(top, content || makeLine("Nothing yet.", "muted"));
  return card;
}

// A plain list of lines, or null if there aren't any.
function textList(lines) {
  if (lines.length === 0) return null;
  const ul = document.createElement("ul");
  ul.className = "things-list";
  for (const line of lines.slice(0, THINGS_COUNT)) {
    const li = document.createElement("li");
    li.textContent = line;
    ul.appendChild(li);
  }
  return ul;
}

// Small pictures with names under them. Anything without a photo is just
// its name. The ones with photos go first.
function pictureGrid(items) {
  if (items.length === 0) return null;
  const sorted = items.slice().sort(function (a, b) {
    return Number(Boolean(b.photo)) - Number(Boolean(a.photo));
  });
  const grid = document.createElement("div");
  grid.className = "things-grid";
  for (const item of sorted.slice(0, THINGS_COUNT)) {
    const box = document.createElement("div");
    if (item.photo) {
      const img = document.createElement("img");
      img.src = item.photo;
      img.alt = "";
      box.appendChild(img);
    }
    box.append(item.name);
    grid.appendChild(box);
  }
  return grid;
}
