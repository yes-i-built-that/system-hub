/*
  notes.js — makes the Notes page work.

  A note is for things that shouldn't scroll away in the chat: "the dentist
  moved to Tuesday", or something kind for someone to find. It's for one
  member, several, or everyone.

  Opening the page does NOT mark notes as read. The person taps "I've read
  this" themselves, so a note is never missed because of a quick switch.
*/

const noteTabs = document.getElementById("note-tabs");
const noteList = document.getElementById("note-list");
const emptyMessage = document.getElementById("empty-message");
const readBox = document.getElementById("read-box");
const readList = document.getElementById("read-list");
const formBox = document.getElementById("form-box");
const noteForm = document.getElementById("note-form");
const toBoxes = document.getElementById("to-boxes");
const photoInput = document.getElementById("photo-input");
const photoPreview = document.getElementById("photo-preview");
const writingAs = document.getElementById("writing-as");
const photos = makePhotoShelf();

let people = new Map(); // every member, by id
let here = null;        // the member who's here, or null
let tab = "forMe";      // "forMe", "byMe" or "all"
let formPhoto = null;   // the photo in the form, not saved yet
let photoChanged = false; // was the photo swapped or removed while editing?
let turn = 0;           // counts redraws, so an older one can stop

// ---- Drawing the page ----

async function renderNotes() {
  turn += 1;
  const myTurn = turn;
  const [loadedPeople, notes] = await Promise.all([HubSocial.loadPeople(), HubDB.getAll("notes")]);
  if (myTurn !== turn) return; // a newer redraw has started
  people = loadedPeople;
  here = HubSocial.whoIsHere(people);

  // Pinned first, then newest first.
  notes.sort(function (a, b) {
    return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.created.localeCompare(a.created);
  });

  photos.clear();
  renderTabs();
  HubSocial.showWritingAs(writingAs, here);

  // With no one picked, there's no "for me", so show them all.
  const showing = here ? tab : "all";
  let main = notes;
  let read = [];
  if (showing === "forMe") {
    const forMe = notes.filter(function (n) { return HubSocial.isNoteFor(n, here.id); });
    // Unread and pinned notes stay out; the rest fold away once read.
    main = forMe.filter(function (n) { return n.pinned || HubSocial.isNoteNew(n, here.id); });
    read = forMe.filter(function (n) { return !main.includes(n); });
  } else if (showing === "byMe") {
    main = notes.filter(function (n) { return n.from === here.id; });
  }

  noteList.replaceChildren(...main.map(buildNote));
  readList.replaceChildren(...read.map(buildNote));
  readBox.hidden = read.length === 0;
  document.getElementById("read-title").textContent = "Already read (" + read.length + ")";
  emptyMessage.hidden = main.length > 0;
  emptyMessage.textContent = {
    forMe: "Nothing new for you right now.",
    byMe: "You haven't left any notes yet.",
    all: "No notes yet.",
  }[showing];
}

function renderTabs() {
  noteTabs.hidden = !here;
  if (!here) return;
  const choices = [["forMe", "For " + here.name], ["byMe", "Written by " + here.name], ["all", "All notes"]];
  noteTabs.replaceChildren(...choices.map(function (choice) {
    const button = makeButton(choice[1], "chip", function () {
      tab = choice[0];
      renderNotes();
    });
    button.setAttribute("aria-pressed", tab === choice[0]);
    return button;
  }));
}

// "Everyone", or "Ash, Moss".
function noteAudience(note) {
  if (note.everyone) return "everyone";
  return note.to.map(function (id) { return HubSocial.nameOf(people, id); }).join(", ");
}

function buildNote(note) {
  const li = document.createElement("li");
  li.className = "card note";
  const author = people.get(note.from);
  if (author) li.style.borderLeftColor = author.color;

  // ---- Who it's from and for ----
  const top = document.createElement("div");
  top.className = "note-top";
  const words = document.createElement("div");
  words.append(
    makeLine((note.pinned ? "📌 " : "") + HubSocial.nameOf(people, note.from, note.fromName)
      + " → " + noteAudience(note), "note-names"),
    makeLine(HubSocial.dayText(note.created) + ", " + HubSocial.timeText(note.created)
      + (note.updated ? " (edited)" : ""), "muted note-time")
  );
  top.append(HubSocial.avatarFor(people, note.from, note.fromName), words);
  if (here && HubSocial.isNoteNew(note, here.id)) top.appendChild(makeTag("New", "badge"));
  li.appendChild(top);

  // ---- What it says ----
  const content = document.createElement("div");
  content.className = "note-content";
  const photo = photos.show(note.photo, "Photo from " + HubSocial.nameOf(people, note.from, note.fromName));
  if (photo) content.appendChild(photo);
  if (note.text) {
    const text = document.createElement("div");
    text.className = "note-text";
    appendTextWithLinks(text, note.text); // from links.js
    content.appendChild(text);
  }

  // A note for particular people starts folded for anyone else, so nobody
  // reads it by accident. It isn't locked: tapping it opens it.
  const isMine = Boolean(here) && note.from === here.id;
  const isForMe = Boolean(here) && HubSocial.isNoteFor(note, here.id);
  if (note.everyone || isMine || isForMe) {
    li.appendChild(content);
  } else {
    const folded = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "This one's for " + noteAudience(note) + ". Open anyway";
    folded.append(summary, content);
    li.appendChild(folded);
  }

  // ---- Who's read it, and the buttons ----
  if (note.readBy.length) {
    li.appendChild(makeLine("Read by " + note.readBy.map(function (id) {
      return HubSocial.nameOf(people, id);
    }).join(", "), "muted note-time"));
  }
  const buttons = document.createElement("div");
  buttons.className = "button-row";
  if (isForMe) {
    const isRead = note.readBy.includes(here.id);
    buttons.appendChild(makeButton(isRead ? "Mark as not read" : "I've read this", isRead ? "secondary" : "", function () {
      setRead(note.id, !isRead);
    }));
  }
  // You can change your own notes, and unsigned ones.
  if (isMine || !note.from) {
    buttons.append(
      makeButton("Edit", "secondary", function () { editNote(note); }),
      makeButton("Delete", "danger", function () { deleteNote(note); })
    );
  }
  if (buttons.children.length) li.appendChild(buttons);
  return li;
}

async function setRead(noteId, isRead) {
  const note = await HubDB.get("notes", noteId);
  if (!note || !here) return;
  // Take them out of the list, then add them back if they've read it.
  note.readBy = note.readBy.filter(function (id) { return id !== here.id; });
  if (isRead) note.readBy.push(here.id);
  await HubDB.put("notes", note);
  renderNotes();
}

async function deleteNote(note) {
  if (!confirm("Delete this note? This can't be undone.")) return;
  await HubDB.remove("notes", note.id);
  if (noteForm.elements.id.value === note.id) resetForm();
  renderNotes();
}

// ---- The form ----

function resetForm() {
  noteForm.reset();
  noteForm.elements.id.value = "";
  setPhoto(null);
  photoInput.value = "";
  HubSocial.fillMemberBoxes(toBoxes, people, "to", []);
  document.getElementById("form-title").textContent = "Leave a note";
  document.getElementById("save-button").textContent = "Leave note";
  document.getElementById("cancel-button").hidden = true;
  writingAs.hidden = false;
  formBox.open = false;
}

function editNote(note) {
  resetForm();
  noteForm.elements.id.value = note.id;
  noteForm.elements.everyone.checked = note.everyone;
  noteForm.elements.text.value = note.text;
  noteForm.elements.pinned.checked = note.pinned;
  HubSocial.fillMemberBoxes(toBoxes, people, "to", note.to);
  setPhoto(note.photo);
  photoChanged = false; // that was only showing the saved one
  document.getElementById("form-title").textContent = "Edit note";
  document.getElementById("save-button").textContent = "Save changes";
  document.getElementById("cancel-button").hidden = false;
  writingAs.hidden = true; // editing never changes who wrote it
  formBox.open = true;
  formBox.scrollIntoView();
}
document.getElementById("cancel-button").addEventListener("click", resetForm);

function setPhoto(blob) {
  if (formPhoto) URL.revokeObjectURL(photoPreview.src);
  formPhoto = blob || null;
  photoChanged = true;
  document.getElementById("photo-preview-row").hidden = !formPhoto;
  if (formPhoto) photoPreview.src = URL.createObjectURL(formPhoto);
}

photoInput.addEventListener("change", async function () {
  const file = photoInput.files[0];
  if (!file) return;
  try {
    setPhoto(await HubPhotos.shrinkToBlob(file, SOCIAL_PHOTO_SIZE));
  } catch (error) {
    alert(error.message);
  }
  photoInput.value = "";
});
document.getElementById("remove-photo").addEventListener("click", function () { setPhoto(null); });

// "Everyone" and picking names are either/or, so ticking one clears the other.
noteForm.addEventListener("change", function (event) {
  if (event.target.name === "everyone" && event.target.checked) {
    for (const box of toBoxes.querySelectorAll("input")) box.checked = false;
  } else if (event.target.name === "to" && event.target.checked) {
    noteForm.elements.everyone.checked = false;
  }
});

let saving = false;

noteForm.addEventListener("submit", async function (event) {
  event.preventDefault(); // stop the browser reloading the page
  if (saving) return;
  const data = new FormData(noteForm);
  const everyone = data.has("everyone");
  const to = data.getAll("to");
  const text = data.get("text").trim();
  if (!everyone && to.length === 0) {
    alert("Tick who the note is for, or Everyone.");
    return;
  }
  if (!text && !formPhoto) {
    alert("Write something, or add a photo.");
    return;
  }

  saving = true;
  try {
    const id = data.get("id");
    const old = id ? await HubDB.get("notes", id) : null;
    await HubDB.put("notes", {
      id: id || crypto.randomUUID(),
      from: old ? old.from : here ? here.id : "",
      fromName: old ? old.fromName : here ? here.name : "",
      everyone: everyone,
      to: to,
      text: text,
      photo: formPhoto,
      pinned: data.has("pinned"),
      // If the words or photo changed, it's new again for everyone.
      readBy: old && old.text === text && !photoChanged ? old.readBy : [],
      created: old ? old.created : new Date().toISOString(),
      updated: old ? new Date().toISOString() : "",
    });
  } catch (error) {
    alert("That couldn't be saved. (" + error.message + ")");
    return;
  } finally {
    saving = false;
  }
  HubMedia.askToKeepStorage();
  resetForm();
  // Show the note they just left.
  tab = here ? "byMe" : "all";
  await renderNotes();
  window.scrollTo(0, 0);
});

// ---- Start ----
HubSocial.setUpWritingAs(writingAs);
renderNotes().then(resetForm);

// Someone switched in: show what's for them. A half-written new note stays
// in the form, but an edit is closed, because it isn't theirs to change.
document.addEventListener("memberswitch", function () {
  tab = "forMe";
  if (noteForm.elements.id.value) resetForm();
  renderNotes();
});

// Coming "back" to a remembered copy of this page: draw it afresh.
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    HubTheme.refresh();
    renderNotes();
  }
});
