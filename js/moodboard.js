/*
  moodboard.js — makes the Aesthetic moodboards page work.

  Same pattern as the other pages:
    1. Find the HTML elements we need.
    2. When the form is submitted, save the board with HubDB.
    3. Re-draw the boards from the database ("render").

  Each board is one record in the "moodboards" store, like this:
    {
      id:          "3f2a…",
      title:       "Cozy",                 the aesthetic's name
      collective:  true,                   true = it's everyone's
      members:     ["member id", …],       and/or these members'
      description: "soft knits, earth tones",
      colors:      ["#8a6f5a", "#d9c7a7"], the palette
      images:      [ { id: "…", src: "data:image/jpeg;base64,…" }, … ],
      links:       "https://…\nhttps://…", one per line
      created:     1766340000000,
      updated:     1766340000000
    }

  Pictures are saved as text ("data URLs"), the same way Closet photos
  are, so they live on this phone and go into backup files with no extra
  work. The first picture is the board's cover.
*/

const STORE = "moodboards";

// Pictures are shrunk so their longest side is at most this many pixels.
// Moodboard pictures are bigger than Closet photos (800px) because you
// look at them full screen. 1200px is sharp on a phone and about 150 KB.
const PICTURE_MAX_SIZE = 1200;

// Animated GIFs can't be shrunk without losing the animation, so they're
// kept as they are, but only if smaller than this (2 MB).
const GIF_MAX_BYTES = 2 * 1024 * 1024;

// The palette colour a new colour picker starts on.
const NEW_COLOUR = "#9a8fb5";

// ---- 1. Find the elements on the page ----
const whoseTabs = document.getElementById("whose-tabs");
const boardList = document.getElementById("board-list");
const emptyMessage = document.getElementById("empty-message");
const formBox = document.getElementById("form-box");
const form = document.getElementById("board-form");
const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const memberBoxes = document.getElementById("member-boxes");
const aestheticNames = document.getElementById("aesthetic-names");
const paletteEditor = document.getElementById("palette-editor");
const addColourButton = document.getElementById("add-colour");
const pictureInput = document.getElementById("picture-input");
const pictureStatus = document.getElementById("picture-status");
const pictureEditor = document.getElementById("picture-editor");
const viewer = document.getElementById("viewer");
const viewerImage = document.getElementById("viewer-image");
const viewerClose = document.getElementById("viewer-close");

// Things the page remembers while it's open.
let members = [];            // everyone, for "Whose board"
let closetItems = [];        // the Closet's clothes, to match by aesthetic
let currentWhose = "all";    // "all", "collective", or a member's id
let formColours = [];        // the palette being edited in the form
let formPictures = [];       // the pictures being edited in the form

// ---- Old or imported records: fill in anything missing ----
function withDefaults(board) {
  return {
    id: board.id,
    title: board.title || "",
    collective: Boolean(board.collective),
    members: board.members || [],
    description: board.description || "",
    colors: board.colors || [],
    images: board.images || [],
    links: board.links || "",
    created: board.created || 0,
    updated: board.updated || 0,
  };
}

function findMember(id) {
  return members.find(function (m) { return m.id === id; });
}

// ---- Small helpers for building elements ----
function makeTag(text, extraClass) {
  const span = document.createElement("span");
  span.className = "tag" + (extraClass ? " " + extraClass : "");
  span.textContent = text;
  return span;
}

function makeDot(color) {
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.style.background = color || "#7c6cf0";
  return dot;
}

function makeButton(text, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  if (className) button.className = className;
  button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}

// ---- The "Whose" buttons ----
function buildWhoseTabs() {
  whoseTabs.innerHTML = "";
  const choices = [
    { id: "all", label: "Everyone's" },
    { id: "collective", label: "Collective" },
  ];
  for (const member of members) {
    // Fused and dormant members are left out, unless we came here from
    // that member's own page.
    const away = member.status === "Fused" || member.status === "Dormant";
    if (away && member.id !== currentWhose) continue;
    choices.push({ id: member.id, label: member.name });
  }
  for (const choice of choices) {
    const button = makeButton(choice.label, "chip", function () {
      currentWhose = choice.id;
      buildWhoseTabs();
      renderBoards();
    });
    button.setAttribute("aria-pressed", choice.id === currentWhose);
    whoseTabs.appendChild(button);
  }
}

// Picking a member shows their boards and the collective's.
function matchesWhose(board) {
  if (currentWhose === "all") return true;
  if (currentWhose === "collective") return board.collective;
  return board.collective || board.members.includes(currentWhose);
}

// ---- 2. Draw the boards ----
async function renderBoards() {
  const boards = (await HubDB.getAll(STORE)).map(withDefaults);
  // Re-read the Closet too, in case clothes were added in another tab.
  closetItems = await HubDB.getAll("closet");
  updateAestheticSuggestions(boards);

  const shown = boards.filter(matchesWhose);
  shown.sort(function (a, b) { return a.title.localeCompare(b.title); });

  boardList.innerHTML = "";
  emptyMessage.hidden = shown.length > 0;
  emptyMessage.textContent = boards.length === 0
    ? "No boards yet. Tap \"Add a board\" below to start one."
    : "No boards for this person yet.";

  for (const board of shown) boardList.appendChild(buildBoard(board));
}

// One board: a <details> card. Closed, it shows the cover picture, name,
// whose it is and the palette. Tapped open, it shows everything.
function buildBoard(board) {
  const li = document.createElement("li");
  const details = document.createElement("details");
  details.className = "board";

  // ----- The part you always see (the <summary>) -----
  const summary = document.createElement("summary");
  if (board.images.length > 0) {
    const cover = document.createElement("img");
    cover.className = "board-cover";
    cover.src = board.images[0].src;
    cover.alt = ""; // decorative here: the title below says what it is
    summary.appendChild(cover);
  }
  const head = document.createElement("div");
  head.className = "board-head";
  const title = document.createElement("h2");
  title.textContent = board.title;
  head.appendChild(title);
  head.appendChild(buildWhoseTags(board));
  if (board.colors.length > 0) head.appendChild(buildPalette(board.colors));
  summary.appendChild(head);
  details.appendChild(summary);

  // ----- The part you see once it's open -----
  const body = document.createElement("div");
  body.className = "board-body";

  if (board.description) {
    const p = document.createElement("p");
    p.className = "pre-line";
    p.textContent = board.description;
    body.appendChild(p);
  }

  // All the pictures, in a grid. Tap one to see it big.
  if (board.images.length > 0) {
    const grid = document.createElement("div");
    grid.className = "picture-grid";
    for (const picture of board.images) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "picture-button";
      button.setAttribute("aria-label", "Show picture bigger");
      const img = document.createElement("img");
      img.src = picture.src;
      img.alt = "";
      button.appendChild(img);
      button.addEventListener("click", function () { openViewer(picture.src); });
      grid.appendChild(button);
    }
    body.appendChild(grid);
  }

  const links = buildLinks(board.links);
  if (links) body.appendChild(links);

  const clothes = buildMatchingClothes(board.title);
  if (clothes) body.appendChild(clothes);

  const buttons = document.createElement("div");
  buttons.className = "button-row";
  buttons.appendChild(makeButton("Edit", "secondary", function () { startEditing(board); }));
  buttons.appendChild(makeButton("Delete", "danger", function () { deleteBoard(board); }));
  body.appendChild(buttons);

  details.appendChild(body);
  li.appendChild(details);
  return li;
}

// "Collective" and/or each member's name with their colour dot.
function buildWhoseTags(board) {
  const tags = document.createElement("div");
  tags.className = "tags";
  if (board.collective) tags.appendChild(makeTag("Collective", "shared-tag"));
  for (const id of board.members) {
    const member = findMember(id);
    if (!member) continue; // that member was deleted
    const tag = makeTag(member.name);
    tag.prepend(makeDot(member.color));
    tags.appendChild(tag);
  }
  return tags;
}

// A row of colour squares.
function buildPalette(colors) {
  const row = document.createElement("div");
  row.className = "palette";
  for (const color of colors) {
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = color;
    swatch.title = color;
    row.appendChild(swatch);
  }
  return row;
}

// Turn the links text into tappable links, one per line.
// Only lines starting with http:// or https:// become links, so nothing
// typed can turn into a sneaky "javascript:" link.
function buildLinks(text) {
  const lines = text.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
  if (lines.length === 0) return null;
  const box = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = "Links";
  const ul = document.createElement("ul");
  ul.className = "board-links";
  for (const line of lines) {
    const li = document.createElement("li");
    if (/^https?:\/\//i.test(line)) {
      const a = document.createElement("a");
      a.href = line;
      a.textContent = line;
      a.target = "_blank";          // open in a new tab, so the app stays open
      a.rel = "noopener noreferrer";
      li.appendChild(a);
    } else {
      li.textContent = line;        // not a web address: show it as text
    }
    ul.appendChild(li);
  }
  box.append(heading, ul);
  return box;
}

// Closet items tagged with this board's aesthetic (ignoring capitals).
function buildMatchingClothes(aesthetic) {
  const wanted = aesthetic.trim().toLowerCase();
  const matches = closetItems.filter(function (item) {
    return (item.aesthetics || []).some(function (a) { return a.toLowerCase() === wanted; });
  });
  if (matches.length === 0) return null;
  matches.sort(function (a, b) { return a.item.localeCompare(b.item); });

  const box = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = "In the Closet (" + matches.length + ")";
  const grid = document.createElement("div");
  grid.className = "closet-matches";
  for (const item of matches) {
    const card = document.createElement("div");
    card.className = "closet-match";
    if (item.photo) {
      const img = document.createElement("img");
      img.src = item.photo;
      img.alt = "";
      card.appendChild(img);
    }
    const name = document.createElement("span");
    name.textContent = item.item;
    card.appendChild(name);
    grid.appendChild(card);
  }
  box.append(heading, grid);
  return box;
}

// Suggestions for the Aesthetic box: every aesthetic on a Closet item,
// plus the Closet's built-in ones, minus boards that already exist.
function updateAestheticSuggestions(boards) {
  const names = ["Cozy", "Cottagecore", "Techwear", "Alt", "Kidcore"];
  for (const item of closetItems) {
    for (const a of item.aesthetics || []) {
      if (!names.includes(a)) names.push(a);
    }
  }
  const taken = boards.map(function (b) { return b.title.toLowerCase(); });
  aestheticNames.innerHTML = "";
  for (const name of names) {
    if (taken.includes(name.toLowerCase())) continue;
    const option = document.createElement("option");
    option.value = name;
    aestheticNames.appendChild(option);
  }
}

// ---- The full-screen picture viewer ----
function openViewer(src) {
  viewerImage.src = src;
  viewer.showModal(); // shows the <dialog> on top of everything
}
viewerClose.addEventListener("click", function () { viewer.close(); });
// Tapping anywhere on the dark background (or the picture) closes it too.
viewer.addEventListener("click", function () { viewer.close(); });

// ---- The form: "Whose board" tick boxes ----
function buildMemberBoxes(checkedIds) {
  memberBoxes.innerHTML = "";
  for (const member of members) {
    const label = document.createElement("label");
    label.className = "check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "members";
    box.value = member.id;
    box.checked = checkedIds.includes(member.id);
    const name = document.createElement("span");
    name.textContent = member.name;
    label.append(box, makeDot(member.color), name);
    memberBoxes.appendChild(label);
  }
}

// ---- The form: colour palette ----
// formColours is the list; this draws one colour picker (and a ×) per colour.
function renderPaletteEditor() {
  paletteEditor.innerHTML = "";
  formColours.forEach(function (color, index) {
    const wrap = document.createElement("div");
    wrap.className = "palette-pick";
    const input = document.createElement("input");
    input.type = "color";
    input.value = color;
    input.setAttribute("aria-label", "Colour " + (index + 1));
    // "input" fires while the colour is being changed.
    input.addEventListener("input", function () { formColours[index] = input.value; });
    const remove = makeButton("×", "tag-remove", function () {
      formColours.splice(index, 1); // take this one colour out of the list
      renderPaletteEditor();
    });
    remove.setAttribute("aria-label", "Remove colour " + (index + 1));
    wrap.append(input, remove);
    paletteEditor.appendChild(wrap);
  });
}

addColourButton.addEventListener("click", function () {
  formColours.push(NEW_COLOUR);
  renderPaletteEditor();
});

// ---- The form: pictures ----

// Shrink a picture and turn it into a data URL (text), like closet.js does.
function shrinkPicture(file) {
  // Animated GIFs: keep the original file so it still moves.
  if (file.type === "image/gif") {
    if (file.size > GIF_MAX_BYTES) {
      return Promise.reject(new Error(file.name + " is a GIF over 2 MB, so it was skipped."));
    }
    return new Promise(function (resolve, reject) {
      // FileReader reads a file; readAsDataURL gives it back as text.
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error); };
      reader.readAsDataURL(file);
    });
  }
  return new Promise(function (resolve, reject) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const scale = Math.min(1, PICTURE_MAX_SIZE / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error(file.name + " couldn't be opened as a picture."));
    };
    img.src = url;
  });
}

function renderPictureEditor() {
  pictureEditor.innerHTML = "";
  formPictures.forEach(function (picture, index) {
    const wrap = document.createElement("div");
    wrap.className = "picture-edit";
    const img = document.createElement("img");
    img.src = picture.src;
    img.alt = "Picture " + (index + 1);
    wrap.appendChild(img);
    if (index === 0) wrap.appendChild(makeTag("Cover", "cover-tag"));
    const remove = makeButton("×", "picture-remove", function () {
      formPictures.splice(index, 1);
      renderPictureEditor();
    });
    remove.setAttribute("aria-label", "Remove picture " + (index + 1));
    wrap.appendChild(remove);
    // Any picture after the first can be made the cover (moved to the front).
    if (index > 0) {
      const cover = makeButton("Make cover", "make-cover", function () {
        formPictures.splice(index, 1);
        formPictures.unshift(picture);
        renderPictureEditor();
      });
      wrap.appendChild(cover);
    }
    pictureEditor.appendChild(wrap);
  });
}

pictureInput.addEventListener("change", async function () {
  const files = Array.from(pictureInput.files);
  pictureInput.value = ""; // so the same pictures can be picked again
  if (files.length === 0) return;

  pictureStatus.hidden = false;
  pictureStatus.textContent = "Adding " + files.length + " picture(s)…";
  const problems = [];
  // One at a time, so a phone doesn't run out of memory on a big batch.
  for (const file of files) {
    try {
      const src = await shrinkPicture(file);
      formPictures.push({ id: crypto.randomUUID(), src: src });
      renderPictureEditor();
    } catch (error) {
      problems.push(error.message);
    }
  }
  pictureStatus.textContent = problems.join("\n");
  pictureStatus.hidden = problems.length === 0;
});

// ---- 3. Saving: add or edit ----
form.addEventListener("submit", async function (event) {
  event.preventDefault();
  const data = new FormData(form);
  const id = data.get("id");
  const old = id ? await HubDB.get(STORE, id) : null;
  const now = Date.now();

  const board = {
    id: id || crypto.randomUUID(),
    title: data.get("title").trim(),
    // An unticked checkbox isn't in FormData at all, so has() = "ticked?"
    collective: data.has("collective"),
    members: data.getAll("members"),
    description: data.get("description").trim(),
    colors: formColours.slice(),
    images: formPictures.slice(),
    links: data.get("links").trim(),
    created: old && old.created ? old.created : now,
    updated: now,
  };

  try {
    await HubDB.put(STORE, board);
  } catch (error) {
    // Usually means the phone is out of space for more pictures.
    alert("Couldn't save this board: " + error.message);
    return;
  }
  resetForm();
  renderBoards();
});

function startEditing(board) {
  form.elements.id.value = board.id;
  form.elements.title.value = board.title;
  form.elements.collective.checked = board.collective;
  buildMemberBoxes(board.members);
  form.elements.description.value = board.description;
  form.elements.links.value = board.links;
  formColours = board.colors.slice();
  formPictures = board.images.slice();
  renderPaletteEditor();
  renderPictureEditor();
  pictureStatus.hidden = true;

  formTitle.textContent = "Edit " + board.title;
  saveButton.textContent = "Save changes";
  cancelButton.hidden = false;
  formBox.open = true;
  formBox.scrollIntoView({ behavior: "smooth" });
}

// The member picked in "Who's here?" (saved by theme.js), or "".
function whoIsHere() {
  return HubTheme.memberHere(); // in js/theme.js
}

function resetForm() {
  form.reset();
  form.elements.id.value = "";
  const here = whoIsHere();
  buildMemberBoxes(here ? [here] : []);
  // With no one picked in "Who's here?", a new board starts as the collective's.
  form.elements.collective.checked = !here;
  formColours = [];
  formPictures = [];
  renderPaletteEditor();
  renderPictureEditor();
  pictureStatus.hidden = true;
  formTitle.textContent = "Add a board";
  saveButton.textContent = "Add board";
  cancelButton.hidden = true;
  formBox.open = false;
}

cancelButton.addEventListener("click", resetForm);

// ---- 4. Deleting ----
async function deleteBoard(board) {
  const sure = confirm("Delete the " + board.title + " board and its pictures? This can't be undone.");
  if (!sure) return;
  await HubDB.remove(STORE, board.id);
  if (form.elements.id.value === board.id) resetForm();
  renderBoards();
}

// ---- Start ----
async function start() {
  members = await HubDB.getAll("members");
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });
  // Arrived from a member's own page? Start on their boards.
  if (findMember(HubTheme.linkedMember())) currentWhose = HubTheme.linkedMember();
  buildWhoseTabs();
  resetForm();
  renderBoards();
}
start();
