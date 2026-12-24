/*
  social.js — what the Chat page, the Notes page and Home share.

  Three stores in the database are used for this:

    "chats"     one record per chat:
                { id, title, members: [ids], lastRead: { memberId: time } }
                The group chat always has the id "everyone".

    "messages"  one record per message:
                { id, chatId, from: memberId, fromName, text, photo: Blob,
                  replyTo: messageId, reactions: { memberId: "💜" }, sentAt }

    "notes"     one record per note:
                { id, from: memberId, fromName, everyone: true/false,
                  to: [ids], text, photo: Blob, pinned, readBy: [ids],
                  created, updated }

  "fromName" is a copy of the sender's name. If a member is ever deleted,
  their messages still say who wrote them.

  Load this file after db.js, theme.js and member-info.js.
*/

// The id of the group chat with all of us in it.
const EVERYONE_CHAT = "everyone";

// Photos in chats and notes are shrunk to this many pixels before saving.
// It's smaller than on the Media page, because there can be a lot of them.
const SOCIAL_PHOTO_SIZE = 1000;

const HubSocial = {
  // Everyone we know, in a Map: a lookup table from id to member.
  loadPeople: async function () {
    const members = (await HubDB.getAll("members")).map(memberWithDefaults);
    members.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return new Map(members.map(function (m) { return [m.id, m]; }));
  },

  // Can this member be picked in "Who's here?"? (The same rule as theme.js.)
  canBeHere: function (member) {
    return member.status !== "Fused" && member.status !== "Dormant";
  },

  // The member who's here now, or null if no one is picked.
  whoIsHere: function (people) {
    return people.get(HubTheme.memberHere()) || null;
  },

  // A name to show for an id. savedName is the copy kept on the message.
  nameOf: function (people, id, savedName) {
    const person = people.get(id);
    if (person) return person.name;
    if (savedName) return savedName;
    return id ? "Someone removed" : "Unsigned";
  },

  // Their round picture. Unsigned messages get a plain "?".
  avatarFor: function (people, id, savedName) {
    const person = people.get(id);
    if (person) return buildAvatar(person);
    return buildAvatar({ name: savedName || "?", color: "#8a8a8a" });
  },

  // Is this member part of a chat? Everyone is in the group chat.
  isInChat: function (chat, memberId) {
    return chat.id === EVERYONE_CHAT || (chat.members || []).includes(memberId);
  },

  // Every chat, with the group chat first. The group chat isn't saved until
  // someone has read it, so we make a blank one if it's missing.
  loadChats: async function () {
    const saved = await HubDB.getAll("chats");
    const group = saved.find(function (c) { return c.id === EVERYONE_CHAT; })
      || { id: EVERYONE_CHAT, title: "", members: [], lastRead: {} };
    return [group].concat(saved.filter(function (c) { return c.id !== EVERYONE_CHAT; }));
  },

  // The messages in one chat that this member hasn't seen: sent by someone
  // else, after the last time they had the chat open. Times are saved like
  // "2026-12-24T09:30:00.000Z", which sorts correctly as plain text.
  newMessages: function (chat, messages, memberId) {
    if (!memberId || !HubSocial.isInChat(chat, memberId)) return [];
    const seen = (chat.lastRead || {})[memberId] || "";
    return messages.filter(function (m) {
      return m.chatId === chat.id && m.from !== memberId && m.sentAt > seen;
    });
  },

  // Is this note for them (by name, or because it's for everyone)?
  isNoteFor: function (note, memberId) {
    return Boolean(memberId) && note.from !== memberId
      && (note.everyone || (note.to || []).includes(memberId));
  },

  isNoteNew: function (note, memberId) {
    return HubSocial.isNoteFor(note, memberId) && !(note.readBy || []).includes(memberId);
  },

  // For the badges on Home: { chat: 3, notes: 1 }.
  countNew: async function (memberId) {
    if (!memberId) return { chat: 0, notes: 0 };
    const [chats, messages, notes] = await Promise.all([
      HubSocial.loadChats(), HubDB.getAll("messages"), HubDB.getAll("notes"),
    ]);
    let chat = 0;
    for (const c of chats) chat += HubSocial.newMessages(c, messages, memberId).length;
    return {
      chat: chat,
      notes: notes.filter(function (n) { return HubSocial.isNoteNew(n, memberId); }).length,
    };
  },

  // "Writing as Ash", on the button above a writing box. Tapping it opens
  // the profile switcher, so it's easy to fix if someone else is here.
  setUpWritingAs: function (button) {
    button.addEventListener("click", function () {
      const switcher = document.getElementById("switcher"); // made by theme.js
      if (switcher) switcher.showModal();
    });
  },
  showWritingAs: function (button, here) {
    const words = document.createElement("span");
    words.textContent = here ? "Writing as " + here.name : "Unsigned. Tap to pick who's here";
    button.replaceChildren(words);
    if (here) button.prepend(buildAvatar(here));
  },

  // Tick boxes, one per member. tickedIds are the ones already chosen.
  // Dormant and fused members only appear if they were chosen before.
  fillMemberBoxes: function (box, people, name, tickedIds) {
    box.replaceChildren();
    for (const person of people.values()) {
      const ticked = tickedIds.includes(person.id);
      if (!HubSocial.canBeHere(person) && !ticked) continue;
      const label = document.createElement("label");
      label.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = name;
      input.value = person.id;
      input.checked = ticked;
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = person.color;
      label.append(input, dot, person.name);
      box.appendChild(label);
    }
  },

  // "Today", "Yesterday" or "Monday 21 December".
  dayText: function (isoTime) {
    const day = new Date(isoTime);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (day.toDateString() === today.toDateString()) return "Today";
    if (day.toDateString() === yesterday.toDateString()) return "Yesterday";
    const options = { weekday: "long", day: "numeric", month: "long" };
    if (day.getFullYear() !== today.getFullYear()) options.year = "numeric";
    return day.toLocaleDateString(undefined, options);
  },

  // "9:30 AM" or "09:30", whichever way the phone is set.
  timeText: function (isoTime) {
    return new Date(isoTime).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  },
};

// ---- Photos in messages and notes ----
// They're saved as real files (Blobs). To show one, the browser needs a
// temporary address for it, and each address uses memory until it's freed.
// A PhotoShelf remembers the addresses it made, so a page can free them all
// just before it redraws.
function makePhotoShelf() {
  let urls = [];
  return {
    clear: function () {
      for (const url of urls) URL.revokeObjectURL(url);
      urls = [];
    },
    // A photo you can tap to see bigger. Returns null if there isn't one.
    show: function (blob, alt) {
      if (!(blob instanceof Blob)) return null;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "social-photo";
      button.setAttribute("aria-label", "Show the photo bigger");
      const img = document.createElement("img");
      img.src = url;
      img.alt = alt;
      button.appendChild(img);
      button.addEventListener("click", function () { HubPhotos.view(url, alt); });
      return button;
    },
  };
}
