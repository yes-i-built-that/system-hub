/*
  media-page.js — the Media page: everyone's photos, videos, audio and links
  in one place, with buttons to choose whose to see.

  The gallery itself is in gallery.js. This file only decides whose media it
  shows, and who newly added media belongs to.
*/

const whoseTabs = document.getElementById("whose-tabs");
const gallery = buildGallery(document.getElementById("media"));

let members = [];
let whose = "all"; // "all", COLLECTIVE_ID, or a member's id

function render() {
  whoseTabs.replaceChildren(makeChip("all", "Everyone's"), makeChip(COLLECTIVE_ID, "Collective"));
  for (const member of members) whoseTabs.appendChild(makeChip(member.id, member.name));

  // Names for the viewer, like { "3f2a…": "Ash", collective: "Collective" }.
  const names = { [COLLECTIVE_ID]: "Collective" };
  for (const member of members) names[member.id] = member.name;

  // Under "Everyone's", new media goes to whoever is here, or to the
  // collective if no one is picked.
  const here = names[HubTheme.memberHere()] ? HubTheme.memberHere() : COLLECTIVE_ID;
  gallery.show(whose === "all" ? null : [whose], whose === "all" ? here : whose, names);
}

function makeChip(id, text) {
  const chip = makeButton(text, "chip", function () {
    whose = id;
    render();
  });
  chip.setAttribute("aria-pressed", id === whose);
  return chip;
}

async function start() {
  // Fused and dormant members only get a button if they have media to look
  // at, which keeps the row short without hiding anything.
  const media = await HubDB.getAll(MEDIA_STORE);
  members = (await HubDB.getAll("members")).filter(function (m) {
    const away = m.status === "Fused" || m.status === "Dormant";
    return !away || media.some(function (record) { return record.memberId === m.id; });
  });
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });
  render();
}
start();

// Someone switched profile: show theirs, or everyone's if no one is picked.
document.addEventListener("memberswitch", function (event) {
  whose = event.detail || "all";
  render();
});
