/*
  db.js — everything to do with saving data on the phone.

  IndexedDB is a small database built into every browser. Data stays on this
  device only; nothing is sent anywhere. It is organised like this:

    database  "system-hub"
      └─ object store "members"   (think: one table / one drawer)
           └─ records, e.g. { id: "...", name: "Ash", pronouns: "they/them" }

  IndexedDB's own API is old and awkward (it uses "events" instead of
  Promises), so this file wraps it in four simple functions. The other
  files only ever call these, so they never touch IndexedDB directly.
*/

const DB_NAME = "system-hub";

// Bump this number whenever you add a new object store (e.g. "lists").
// The browser then runs onupgradeneeded below to create it.
//   1 = members
//   2 = library (added with the Library page)
//   3 = lists (added with the Lists page)
//   4 = closet (added with the Closet page)
//   5 = support (added with the Support page)
//   6 = events (added with the Calendar page)
//   7 = inventory (added with the Inventory page)
//   8 = moodboards (added with the Closet's aesthetic moodboards)
//   9 = media (photos, videos and audio for members)
//  10 = chats, messages and notes (added with the Chat and Notes pages)
const DB_VERSION = 10;

// Open (or create) the database. Returns a Promise that gives back the db.
function openDB() {
  return new Promise(function (resolve, reject) {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    // Runs only the first time, or when DB_VERSION goes up.
    request.onupgradeneeded = function () {
      const db = request.result;
      if (!db.objectStoreNames.contains("members")) {
        // keyPath "id" means each record's "id" field is its unique key.
        db.createObjectStore("members", { keyPath: "id" });
      }
      // Version 2: the Library's pages. Phones that already have version 1
      // keep their members; only this new, empty drawer is added.
      if (!db.objectStoreNames.contains("library")) {
        db.createObjectStore("library", { keyPath: "id" });
      }
      // Version 3: every item from every list (To-do, Shopping…).
      if (!db.objectStoreNames.contains("lists")) {
        db.createObjectStore("lists", { keyPath: "id" });
      }
      // Version 4: the Closet's clothes.
      if (!db.objectStoreNames.contains("closet")) {
        db.createObjectStore("closet", { keyPath: "id" });
      }
      // Version 5: the Support page's plans.
      if (!db.objectStoreNames.contains("support")) {
        db.createObjectStore("support", { keyPath: "id" });
      }
      // Version 6: the Calendar's events.
      if (!db.objectStoreNames.contains("events")) {
        db.createObjectStore("events", { keyPath: "id" });
      }
      // Version 7: the Inventory's belongings and supplies.
      if (!db.objectStoreNames.contains("inventory")) {
        db.createObjectStore("inventory", { keyPath: "id" });
      }
      // Version 8: the Closet's aesthetic moodboards (pictures included).
      if (!db.objectStoreNames.contains("moodboards")) {
        db.createObjectStore("moodboards", { keyPath: "id" });
      }
      // Version 9: members' photos, videos and audio (see js/media.js).
      if (!db.objectStoreNames.contains("media")) {
        db.createObjectStore("media", { keyPath: "id" });
      }
      // Version 10: three drawers at once. "chats" is the list of chats,
      // "messages" is everything said in them, and "notes" is for notes
      // left for each other (see js/social.js).
      for (const name of ["chats", "messages", "notes"]) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id" });
        }
      }
      // Later: if (!db.objectStoreNames.contains("something")) { ... }
    };

    request.onsuccess = function () {
      const db = request.result;
      // If a newer version of the app (in another tab) needs to upgrade the
      // database, let go of this old connection so the upgrade isn't stuck.
      db.onversionchange = function () { db.close(); };
      resolve(db);
    };
    request.onerror = function () { reject(request.error); };
  });
}

// A helper that runs one action on a store and waits for it to finish.
// mode is "readonly" (just looking) or "readwrite" (changing things).
async function withStore(storeName, mode, action) {
  const db = await openDB();
  return new Promise(function (resolve, reject) {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const request = action(store);
    transaction.oncomplete = function () { resolve(request.result); };
    transaction.onerror = function () { reject(transaction.error); };
  });
}

// The four functions the rest of the app uses.
// They're grouped in one object called HubDB so their names don't clash
// with anything else.
const HubDB = {
  // Get every record in a store, as an array.
  getAll: function (storeName) {
    return withStore(storeName, "readonly", function (store) {
      return store.getAll();
    });
  },

  // Get one record by its id.
  get: function (storeName, id) {
    return withStore(storeName, "readonly", function (store) {
      return store.get(id);
    });
  },

  // Save a record. If one with the same id exists, it's replaced (an edit);
  // otherwise it's added (a new record).
  put: function (storeName, record) {
    return withStore(storeName, "readwrite", function (store) {
      return store.put(record);
    });
  },

  // Delete a record by its id.
  remove: function (storeName, id) {
    return withStore(storeName, "readwrite", function (store) {
      return store.delete(id);
    });
  },

  // ---- Used by the Backup page (js/backup.js) ----

  // The names of every store in the database, e.g. ["members"].
  // Asking the database itself (instead of typing a list here) means new
  // stores like "lists" are backed up automatically once they exist.
  storeNames: async function () {
    const db = await openDB();
    return Array.from(db.objectStoreNames);
  },

  // Put many records back into many stores, all in ONE transaction.
  //   data:    { members: [ {...}, {...} ], lists: [ ... ] }
  //   replace: true  = empty each store first, then fill it from the backup
  //            false = keep what's here; add the backup's records (a record
  //                    with the same id is overwritten by the backup's copy)
  //
  // Why one transaction? A transaction is all-or-nothing. If anything goes
  // wrong halfway (a broken record, the phone runs out of space), the
  // browser undoes the whole thing, so you never end up with half a restore.
  restore: async function (data, replace) {
    const db = await openDB();
    const names = Object.keys(data);
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(names, "readwrite");
      for (const name of names) {
        const store = transaction.objectStore(name);
        if (replace) store.clear();
        for (const record of data[name]) store.put(record);
      }
      transaction.oncomplete = function () { resolve(); };
      transaction.onerror = function () { reject(transaction.error); };
      transaction.onabort = function () { reject(transaction.error); };
    });
  },
};
