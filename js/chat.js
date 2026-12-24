/*
  chat.js — makes the Chat page work.

  It's like a messaging app, except everyone shares one phone. Nothing is
  sent anywhere: "sending" a message means saving it in the database, and
  "receiving" it means being the one here when the chat is next opened.

  The page has two screens, the list of chats and one open chat (a "room"):
    1. showScreen() reads the address and draws the right one.
    2. The list shows the group chat, your smaller chats, and what's new.
    3. A room shows messages, and the writing box at the bottom.

  Who's writing? Whoever is picked in the profile switcher.
*/

// How many messages to draw at first. Long chats stay quick this way.
const PAGE_SIZE = 60;

// Messages from one person within this many minutes sit together, with the
// name and picture only on the first.
const GROUP_MINUTES = 5;

// The quick reactions. Swap in any emoji you like.
const REACTIONS = ["💜", "👍", "😂", "🥺", "🎉", "🫂"];

// ---- Parts of the page ----
const listScreen = document.getElementById("chat-list");
const roomScreen = document.getElementById("room");
const pageTitle = document.getElementById("page-title");
const backLink = document.getElementById("back-link");
const chatForm = document.getElementById("chat-form");
const chatFormBox = document.getElementById("chat-form-box");
const messageList = document.getElementById("messages");
const earlierButton = document.getElementById("earlier-button");
const composer = document.getElementById("composer");
const messageText = document.getElementById("message-text");
const photoInput = document.getElementById("photo-input");
const photoBar = document.getElementById("photo-bar");
const photoPreview = document.getElementById("photo-preview");
const writingAs = document.getElementById("writing-as");
const messageMenu = document.getElementById("message-menu");
const photos = makePhotoShelf();

// ---- What we're looking at now ----
let people = new Map();   // every member, by id
let here = null;          // the member who's here, or null
let chat = null;          // the open chat, or null on the list
let showCount = PAGE_SIZE; // how many messages to draw
let newSince = null;      // where the "New" line goes (see openRoom)
let replyingTo = null;    // the message being replied to
let pickedPhoto = null;   // a shrunk photo waiting to be sent
let turn = 0;             // counts redraws (see isOldTurn)

// Loading takes a moment. If someone taps twice quickly, two redraws can
// overlap. Each one takes a number, and stops if a newer one has started.
function isOldTurn(myTurn) {
  return myTurn !== turn;
}

// ===================================================================
// WHICH SCREEN?
// ===================================================================

// "chat.html#chat=abc" means chat "abc" is open. No # means the list.
function chatIdInAddress() {
  return location.hash.startsWith("#chat=") ? decodeURIComponent(location.hash.slice(6)) : "";
}

function openChat(id) {
  location.hash = "chat=" + encodeURIComponent(id); // "hashchange" below draws it
}

// Load everything and draw. opening is true when the screen or the person
// has just changed, and false for a redraw after sending or reacting.
async function showScreen(opening) {
  turn += 1;
  const myTurn = turn;
  const [loadedPeople, chats, messages] = await Promise.all([
    HubSocial.loadPeople(), HubSocial.loadChats(), HubDB.getAll("messages"),
  ]);
  if (isOldTurn(myTurn)) return;

  people = loadedPeople;
  here = HubSocial.whoIsHere(people);
  messages.sort(function (a, b) { return a.sentAt.localeCompare(b.sentAt); });

  const id = chatIdInAddress();
  chat = chats.find(function (c) { return c.id === id; }) || null;
  photos.clear();
  listScreen.hidden = Boolean(chat);
  roomScreen.hidden = !chat;
  document.body.classList.toggle("in-room", Boolean(chat));

  if (chat) {
    const inThisChat = messages.filter(function (m) { return m.chatId === chat.id; });
    if (opening) prepareRoom(inThisChat);
    renderRoom(inThisChat);
    if (opening) {
      const line = document.getElementById("new-line");
      if (line) line.scrollIntoView({ block: "center" });
      else scrollToEnd();
    }
    await markAsRead(chat);
  } else {
    pageTitle.textContent = "Chat";
    backLink.textContent = "← Home";
    backLink.href = "index.html";
    renderList(chats, messages);
    if (opening) {
      resetChatForm();
      window.scrollTo(0, 0);
    }
  }
}

// ===================================================================
// THE LIST OF CHATS
// ===================================================================

// A chat's name: the one it was given, or the names of the people in it.
// Your own name is left out, the way messaging apps do it.
function chatTitle(c) {
  if (c.id === EVERYONE_CHAT) return "Everyone";
  if (c.title) return c.title;
  const others = c.members.filter(function (id) { return !here || id !== here.id; });
  return others.map(function (id) { return HubSocial.nameOf(people, id); }).join(", ");
}

function renderList(chats, messages) {
  // The newest message in each chat, or undefined if it's empty.
  const latest = new Map();
  for (const m of messages) latest.set(m.chatId, m); // sorted, so the last one wins

  // The group chat stays first. The rest go newest first.
  const smaller = chats.slice(1).sort(function (a, b) {
    function when(c) { return latest.has(c.id) ? latest.get(c.id).sentAt : c.created || ""; }
    return when(b).localeCompare(when(a));
  });
  const sorted = [chats[0]].concat(smaller);

  // With no one picked we can't tell whose chats are whose, so show all.
  const mine = sorted.filter(function (c) { return !here || HubSocial.isInChat(c, here.id); });
  const others = sorted.filter(function (c) { return !mine.includes(c); });
  function row(c) {
    const count = here ? HubSocial.newMessages(c, messages, here.id).length : 0;
    return buildChatRow(c, latest.get(c.id), count);
  }
  document.getElementById("my-chats").replaceChildren(...mine.map(row));
  document.getElementById("other-chats").replaceChildren(...others.map(row));
  document.getElementById("other-chats-box").hidden = others.length === 0;
}

function buildChatRow(c, last, newCount) {
  const li = document.createElement("li");
  const link = document.createElement("a");
  link.className = "chat-row";
  link.href = "#chat=" + encodeURIComponent(c.id);

  const words = document.createElement("div");
  words.className = "chat-row-words";
  words.appendChild(makeLine(chatTitle(c), "chat-row-title"));
  // Chats you're not in don't show a preview, out of courtesy.
  const isMine = !here || HubSocial.isInChat(c, here.id);
  let preview = "No messages yet";
  if (last && !isMine) preview = HubSocial.dayText(last.sentAt);
  else if (last) preview = HubSocial.nameOf(people, last.from, last.fromName) + ": " + shortText(last);
  words.appendChild(makeLine(preview, "muted chat-row-preview"));

  link.append(buildChatPicture(c), words);
  if (newCount) {
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = newCount + " new";
    link.appendChild(badge);
  }
  li.appendChild(link);
  return li;
}

// The circle beside a chat: the other person, or 👥 for several.
function buildChatPicture(c) {
  const others = c.members.filter(function (id) { return !here || id !== here.id; });
  if (c.id !== EVERYONE_CHAT && others.length === 1) return HubSocial.avatarFor(people, others[0]);
  const circle = document.createElement("span");
  circle.className = "avatar group-avatar";
  circle.textContent = "👥";
  circle.setAttribute("aria-hidden", "true");
  return circle;
}

// One line that sums up a message.
function shortText(message) {
  return message.text || (message.photo ? "📷 Photo" : "");
}

// ---- Starting or editing a smaller chat ----

function resetChatForm() {
  chatForm.reset();
  chatForm.elements.id.value = "";
  chatFormBox.open = false;
  document.getElementById("chat-form-title").textContent = "Start a chat with some of us";
  document.getElementById("chat-save").textContent = "Start chat";
  document.getElementById("chat-cancel").hidden = true;
  HubSocial.fillMemberBoxes(document.getElementById("chat-member-boxes"), people, "members", here ? [here.id] : []);
}

let editAfterList = null; // a chat to open in the form once the list is showing

function fillChatForm(c) {
  chatForm.elements.id.value = c.id;
  chatForm.elements.title.value = c.title;
  document.getElementById("chat-form-title").textContent = "Edit chat";
  document.getElementById("chat-save").textContent = "Save changes";
  document.getElementById("chat-cancel").hidden = false;
  HubSocial.fillMemberBoxes(document.getElementById("chat-member-boxes"), people, "members", c.members);
  chatFormBox.open = true;
  chatFormBox.scrollIntoView();
}

chatForm.addEventListener("submit", async function (event) {
  event.preventDefault(); // stop the browser reloading the page
  const data = new FormData(chatForm);
  const members = data.getAll("members");
  const title = data.get("title").trim();
  const id = data.get("id");
  if (members.length < 2) {
    alert("Tick at least two members. The group chat already has everyone in it.");
    return;
  }

  const saved = await HubDB.getAll("chats");
  // Starting a chat with the same people again? Open the one they have.
  if (!id && !title) {
    const same = saved.find(function (c) {
      return c.id !== EVERYONE_CHAT && !c.title && c.members.length === members.length
        && members.every(function (m) { return c.members.includes(m); });
    });
    if (same) {
      openChat(same.id);
      return;
    }
  }

  const old = saved.find(function (c) { return c.id === id; });
  const record = {
    id: id || crypto.randomUUID(),
    title: title,
    members: members,
    lastRead: old ? old.lastRead : {},
    created: old ? old.created : new Date().toISOString(),
  };
  await HubDB.put("chats", record);
  openChat(record.id);
});

document.getElementById("chat-cancel").addEventListener("click", resetChatForm);

async function deleteChat(c, messageCount) {
  const extra = messageCount ? " Its " + messageCount + " message(s) will be deleted too, for everyone in it." : "";
  if (!confirm("Delete this chat? This can't be undone." + extra)) return;
  for (const m of await HubDB.getAll("messages")) {
    if (m.chatId === c.id) await HubDB.remove("messages", m.id);
  }
  await HubDB.remove("chats", c.id);
  localStorage.removeItem(draftKey(c.id));
  location.hash = ""; // back to the list
}

// ===================================================================
// ONE OPEN CHAT
// ===================================================================

// Get a room ready when it's opened, or when someone else switches in.
function prepareRoom(messages) {
  // Remember where this person got to BEFORE we mark it all as read, so
  // the "New" line stays put while they're looking.
  const unread = here ? HubSocial.newMessages(chat, messages, here.id) : [];
  newSince = unread.length ? unread[0].id : null;
  // Draw far enough back to include the first new one.
  const firstNew = messages.findIndex(function (m) { return m.id === newSince; });
  showCount = firstNew < 0 ? PAGE_SIZE : Math.max(PAGE_SIZE, messages.length - firstNew + 5);

  stopReplying();
  messageText.value = localStorage.getItem(draftKey(chat.id)) || "";
  fitTextBox();
}

function renderRoom(messages) {
  pageTitle.textContent = chatTitle(chat);
  backLink.textContent = "← Chats";
  backLink.href = "#";

  // ---- Who's in it ----
  const isGroup = chat.id === EVERYONE_CHAT;
  document.getElementById("room-members").textContent = isGroup
    ? "The group chat. Everyone's in it."
    : "In this chat: " + chat.members.map(function (id) { return HubSocial.nameOf(people, id); }).join(", ");

  const isMine = Boolean(here) && HubSocial.isInChat(chat, here.id);
  const buttons = document.getElementById("room-buttons");
  buttons.replaceChildren();
  // Only people in a chat can change it. If everyone in it has since been
  // removed from the app, anyone can.
  const nobodyLeft = !chat.members.some(function (id) { return people.has(id); });
  if (!isGroup && (isMine || nobodyLeft)) {
    buttons.append(
      makeButton("Edit chat", "secondary", function () {
        editAfterList = chat;
        location.hash = "";
      }),
      makeButton("Delete chat", "danger", function () { deleteChat(chat, messages.length); })
    );
  }

  // ---- The messages ----
  const shown = messages.slice(-showCount);
  earlierButton.hidden = shown.length === messages.length;
  document.getElementById("room-empty").hidden = messages.length > 0;
  const byId = new Map(messages.map(function (m) { return [m.id, m]; }));
  messageList.replaceChildren();
  let previous = null;
  for (const message of shown) {
    const newDay = !previous || HubSocial.dayText(previous.sentAt) !== HubSocial.dayText(message.sentAt);
    if (newDay) messageList.appendChild(buildDivider(HubSocial.dayText(message.sentAt)));
    if (message.id === newSince) {
      const line = buildDivider("New since you were last here");
      line.id = "new-line";
      messageList.appendChild(line);
    }
    const together = !newDay && message.id !== newSince
      && previous.from === message.from && previous.fromName === message.fromName
      && new Date(message.sentAt) - new Date(previous.sentAt) < GROUP_MINUTES * 60 * 1000;
    messageList.appendChild(buildMessage(message, together, byId));
    previous = message;
  }

  // ---- The writing box ----
  // In the group chat you can write without picking who's here, for times
  // when nobody's sure. Smaller chats are only for the people in them.
  const canWrite = isGroup || isMine;
  composer.hidden = !canWrite;
  const cannotWrite = document.getElementById("cannot-write");
  cannotWrite.hidden = canWrite;
  cannotWrite.textContent = here
    ? here.name + " isn't in this chat, so you can read it but not write in it."
    : "Pick who's here at the top to write in this chat.";
  HubSocial.showWritingAs(writingAs, here);
}

function buildDivider(text) {
  const li = document.createElement("li");
  li.className = "divider";
  li.textContent = text;
  return li;
}

function buildMessage(message, together, byId) {
  const name = HubSocial.nameOf(people, message.from, message.fromName);
  const isMine = Boolean(here) && message.from === here.id;

  const li = document.createElement("li");
  li.className = "message" + (isMine ? " mine" : "") + (together ? " together" : "");

  // Your own messages sit on the right, without a picture.
  if (!isMine) li.appendChild(HubSocial.avatarFor(people, message.from, message.fromName));

  const body = document.createElement("div");
  body.className = "message-body";
  if (!together) body.appendChild(makeLine(name + " · " + HubSocial.timeText(message.sentAt), "message-meta"));

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (message.replyTo) {
    // The original may have been deleted since.
    const original = byId.get(message.replyTo);
    bubble.appendChild(makeLine(original
      ? HubSocial.nameOf(people, original.from, original.fromName) + ": " + shortText(original)
      : "Message deleted", "quote"));
  }
  const photo = photos.show(message.photo, "Photo from " + name);
  if (photo) bubble.appendChild(photo);
  if (message.text) {
    const words = document.createElement("div");
    words.className = "message-text";
    appendTextWithLinks(words, message.text); // from links.js
    bubble.appendChild(words);
  }

  const row = document.createElement("div");
  row.className = "bubble-row";
  const more = makeButton("⋯", "plain", function () { openMessageMenu(message); });
  more.setAttribute("aria-label", "React, reply or delete: message from " + name);
  row.append(bubble, more);
  body.appendChild(row);

  const reactions = buildReactions(message);
  if (reactions) body.appendChild(reactions);
  li.appendChild(body);
  return li;
}

// "💜 2" under a message. Tap one to add yours, or take it back.
function buildReactions(message) {
  const entries = Object.entries(message.reactions || {}); // [[memberId, "💜"], …]
  if (entries.length === 0) return null;
  const box = document.createElement("div");
  box.className = "reactions";
  for (const emoji of new Set(entries.map(function (e) { return e[1]; }))) {
    const who = entries.filter(function (e) { return e[1] === emoji; }).map(function (e) { return e[0]; });
    const names = who.map(function (id) { return HubSocial.nameOf(people, id); }).join(", ");
    const button = makeButton(emoji + " " + who.length, "reaction", function () { react(message, emoji); });
    button.setAttribute("aria-label", emoji + " from " + names);
    button.setAttribute("aria-pressed", Boolean(here) && who.includes(here.id));
    button.disabled = !canReact();
    box.appendChild(button);
  }
  return box;
}

function canReact() {
  return Boolean(here) && HubSocial.isInChat(chat, here.id);
}

// Each person has one reaction per message. The same one again removes it.
async function react(message, emoji) {
  const fresh = await HubDB.get("messages", message.id);
  if (!fresh || !canReact()) return;
  fresh.reactions = fresh.reactions || {};
  if (fresh.reactions[here.id] === emoji) delete fresh.reactions[here.id];
  else fresh.reactions[here.id] = emoji;
  await HubDB.put("messages", fresh);
  showScreen(false);
}

// ---- The ⋯ menu ----

function openMessageMenu(message) {
  messageMenu.replaceChildren();

  if (canReact()) {
    const row = document.createElement("div");
    row.className = "reaction-picker";
    const current = (message.reactions || {})[here.id];
    for (const emoji of REACTIONS) {
      const button = makeButton(emoji, "plain", function () {
        messageMenu.close();
        react(message, emoji);
      });
      button.setAttribute("aria-pressed", emoji === current);
      row.appendChild(button);
    }
    messageMenu.appendChild(row);
  } else {
    messageMenu.appendChild(makeLine(here
      ? here.name + " isn't in this chat, so can't react."
      : "Pick who's here at the top to react.", "muted"));
  }

  const rows = document.createElement("div");
  rows.className = "button-row";
  if (!composer.hidden) {
    rows.appendChild(makeButton("Reply", "", function () {
      messageMenu.close();
      startReplying(message);
    }));
  }
  // You can delete your own messages, and unsigned ones.
  if (!message.from || (here && message.from === here.id)) {
    rows.appendChild(makeButton("Delete", "danger", async function () {
      if (!confirm("Delete this message? This can't be undone.")) return;
      messageMenu.close();
      await HubDB.remove("messages", message.id);
      if (replyingTo && replyingTo.id === message.id) stopReplying();
      showScreen(false);
    }));
  }
  rows.appendChild(makeButton("Close", "secondary", function () { messageMenu.close(); }));
  messageMenu.appendChild(rows);
  messageMenu.showModal();
}

// A tap on the dimmed area closes the menu (the same trick as theme.js).
messageMenu.addEventListener("click", function (event) {
  if (event.target === messageMenu) messageMenu.close();
});

// ---- Replying ----

function startReplying(message) {
  replyingTo = message;
  document.getElementById("reply-text").textContent = "Replying to "
    + HubSocial.nameOf(people, message.from, message.fromName) + ": " + shortText(message);
  document.getElementById("reply-bar").hidden = false;
  messageText.focus();
}

function stopReplying() {
  replyingTo = null;
  document.getElementById("reply-bar").hidden = true;
}
document.getElementById("reply-cancel").addEventListener("click", stopReplying);

// ---- Adding a photo ----

document.getElementById("photo-button").addEventListener("click", function () { photoInput.click(); });

photoInput.addEventListener("change", async function () {
  const file = photoInput.files[0];
  photoInput.value = ""; // so the same photo can be picked again later
  if (!file) return;
  try {
    setPhoto(await HubPhotos.shrinkToBlob(file, SOCIAL_PHOTO_SIZE));
  } catch (error) {
    alert(error.message);
  }
});

function setPhoto(blob) {
  if (pickedPhoto) URL.revokeObjectURL(photoPreview.src);
  pickedPhoto = blob;
  photoBar.hidden = !blob;
  if (blob) photoPreview.src = URL.createObjectURL(blob);
}
document.getElementById("photo-cancel").addEventListener("click", function () { setPhoto(null); });

// ---- Drafts ----
// A half-written message is kept in localStorage as you type, so it's still
// there after a switch, or if the phone closes the app.

function draftKey(chatId) {
  return "system-hub-draft-" + chatId;
}

messageText.addEventListener("input", function () {
  fitTextBox();
  if (messageText.value) localStorage.setItem(draftKey(chat.id), messageText.value);
  else localStorage.removeItem(draftKey(chat.id));
});

// Make the box as tall as its text. The CSS stops it getting too tall.
function fitTextBox() {
  messageText.style.height = "auto";
  // scrollHeight leaves out the border, so add its 2 pixels back.
  messageText.style.height = messageText.scrollHeight + 2 + "px";
}

// ---- Sending ----

let sending = false;

composer.addEventListener("submit", async function (event) {
  event.preventDefault();
  const text = messageText.value.trim();
  if (sending || !chat || (!text && !pickedPhoto)) return;

  sending = true; // a quick double tap shouldn't send it twice
  const chatId = chat.id;
  try {
    await HubDB.put("messages", {
      id: crypto.randomUUID(),
      chatId: chatId,
      from: here ? here.id : "",
      fromName: here ? here.name : "",
      text: text,
      photo: pickedPhoto,
      replyTo: replyingTo ? replyingTo.id : "",
      reactions: {},
      sentAt: new Date().toISOString(),
    });
  } catch (error) {
    // Most likely the phone is full. The words stay in the box.
    alert("That couldn't be saved. (" + error.message + ")");
    return;
  } finally {
    sending = false; // "finally" runs whether or not it worked
  }
  HubMedia.askToKeepStorage(); // from media.js: please don't clear our data

  localStorage.removeItem(draftKey(chatId));
  messageText.value = "";
  fitTextBox();
  setPhoto(null);
  stopReplying();
  await showScreen(false);
  scrollToEnd();
});

function scrollToEnd() {
  window.scrollTo(0, document.documentElement.scrollHeight);
}

earlierButton.addEventListener("click", async function () {
  // Keep the same messages under your eyes: measure how far we are from
  // the bottom, draw more above, then go back to that distance.
  const fromBottom = document.documentElement.scrollHeight - window.scrollY;
  showCount += PAGE_SIZE;
  await showScreen(false);
  window.scrollTo(0, document.documentElement.scrollHeight - fromBottom);
});

// ---- Read or not ----
// Each chat remembers when each member last had it open. Only the person
// who's here is marked, so messages stay new for everyone else.
async function markAsRead(openedChat) {
  if (!here || !HubSocial.isInChat(openedChat, here.id)) return;
  const saved = await HubDB.get("chats", openedChat.id);
  // Deleted a moment ago? Then don't bring it back.
  if (!saved && openedChat.id !== EVERYONE_CHAT) return;
  const record = saved || openedChat;
  record.lastRead = Object.assign({}, record.lastRead, { [here.id]: new Date().toISOString() });
  await HubDB.put("chats", record);
}

// ===================================================================
// START
// ===================================================================
HubSocial.setUpWritingAs(writingAs);
showScreen(true);

// The address changed: a chat was opened, or we went back to the list.
window.addEventListener("hashchange", async function () {
  setPhoto(null);
  const toEdit = editAfterList;
  editAfterList = null;
  await showScreen(true);
  if (toEdit && !chat) fillChatForm(toEdit);
});

// Someone switched in. A photo or half-written message stays in the box.
document.addEventListener("memberswitch", function () { showScreen(true); });

// Coming "back" to a remembered copy of this page: draw it afresh.
window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    HubTheme.refresh();
    showScreen(true);
  }
});
