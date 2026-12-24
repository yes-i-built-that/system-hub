/*
  home.js — the two tabs on the home page.

  When someone is picked in the profile switcher, Home has two tabs:
    - their name: a link to their own page, and their own things
    - Collective: the menu of shared sections, the same as always
  With no one picked, there are no tabs, only the menu.
*/

// Which tab was open last, so Home opens on the same one next time.
const HOME_TAB_KEY = "system-hub-home-tab";

const homeTabs = document.getElementById("home-tabs");
const mineTab = document.getElementById("mine-tab");
const collectiveTab = document.getElementById("collective-tab");
const mineBox = document.getElementById("mine");
const collectiveBox = document.getElementById("collective");
const myPage = document.getElementById("my-page");
const myThings = document.getElementById("my-things");

function showTab(tab) {
  const mine = tab === "mine";
  mineTab.setAttribute("aria-pressed", mine);
  collectiveTab.setAttribute("aria-pressed", !mine);
  mineBox.hidden = !mine;
  collectiveBox.hidden = mine;
}

function pickTab(tab) {
  localStorage.setItem(HOME_TAB_KEY, tab);
  showTab(tab);
}
mineTab.addEventListener("click", function () { pickTab("mine"); });
collectiveTab.addEventListener("click", function () { pickTab("collective"); });

// Put "3 new" next to Chat and Notes, in both tabs. Every badge says what
// it counts with data-new="chat" or data-new="notes" in index.html.
async function renderBadges(id) {
  const counts = await HubSocial.countNew(id);
  for (const badge of document.querySelectorAll("[data-new]")) {
    const count = counts[badge.dataset.new];
    badge.hidden = count === 0;
    badge.textContent = count + " new";
  }
}

async function renderHome() {
  const id = HubTheme.memberHere();
  renderBadges(id);
  const saved = id ? await HubDB.get("members", id) : null;
  homeTabs.hidden = !saved;
  if (!saved) {
    showTab("collective");
    return;
  }

  const member = memberWithDefaults(saved);
  mineTab.textContent = member.name;
  myPage.href = memberPageLink(member.id);
  const words = document.createElement("div");
  words.append(makeLine("Hi, " + member.name, "member-name"),
    makeLine("Open your page →", "muted"));
  // replaceChildren empties the card, then puts these in.
  myPage.replaceChildren(buildAvatar(member), words);
  // "..." hands over each card in the list as its own item.
  myThings.replaceChildren(...await buildThingsCards(member));

  showTab(localStorage.getItem(HOME_TAB_KEY) || "mine");
}

renderHome();

// Someone switched profile: open on their own tab.
document.addEventListener("memberswitch", function (event) {
  if (event.detail) localStorage.setItem(HOME_TAB_KEY, "mine");
  renderHome();
});

// Coming "back" to a remembered copy of this page: draw it afresh.
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    HubTheme.refresh();
    renderHome();
  }
});
