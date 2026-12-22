/*
  home.js — the "Hi, Ash" card at the top of the home page.

  When someone is picked in "Who's here?", the home page greets them and
  links to their own page. With no one picked, the card stays hidden.
*/

const myPage = document.getElementById("my-page");

async function renderMyPage() {
  const id = HubTheme.memberHere();
  const saved = id ? await HubDB.get("members", id) : null;
  myPage.hidden = !saved;
  if (!saved) return;

  const member = memberWithDefaults(saved);
  myPage.href = memberPageLink(member.id);

  const words = document.createElement("div");
  words.append(makeLine("Hi, " + member.name, "member-name"),
    makeLine("Open your page →", "muted"));
  // replaceChildren empties the card, then puts these in.
  myPage.replaceChildren(buildAvatar(member), words);
}

renderMyPage();

// Someone new was picked in "Who's here?". (theme.js builds that drop-down
// after this file runs, so we listen on the whole page.)
document.addEventListener("change", function (event) {
  if (event.target.closest("#theme-picker")) renderMyPage();
});

// Coming "back" to a remembered copy of this page: draw it afresh.
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    HubTheme.refresh();
    renderMyPage();
  }
});
