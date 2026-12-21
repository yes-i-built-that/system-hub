/*
  media.js — photos, videos and audio, saved on the phone.

  Where do the files go?
  ----------------------
  Into the same IndexedDB database as everything else, in a store called
  "media". IndexedDB can hold real files (the browser calls them "Blobs",
  short for Binary Large OBjects), not just text. So a photo you add is
  copied into the app's own storage on this phone. It doesn't stay linked
  to your camera roll, and it's never uploaded anywhere.

  One media record looks like this:
    {
      id: "3f2a…",
      memberId: "…",          <- whose media it is
      blob: (the file itself),
      type: "image/jpeg",     <- what kind of file
      name: "IMG_1234.jpg",   <- its original name
      caption: "",
      addedAt: "2026-12-21T19:50:00.000Z"
    }

  This file gives the rest of the app a few simple functions, grouped in
  one object called HubMedia (the same idea as HubDB in db.js).
*/

const MEDIA_STORE = "media";

const HubMedia = {
  // Every media record for one member, oldest first.
  forMember: async function (memberId) {
    const all = await HubDB.getAll(MEDIA_STORE);
    return all
      .filter(function (m) { return m.memberId === memberId; })
      .sort(function (a, b) { return a.addedAt.localeCompare(b.addedAt); });
  },

  // Save a file someone picked, for one member. Returns the new record.
  add: async function (file, memberId) {
    const record = {
      id: crypto.randomUUID(),
      memberId: memberId,
      // new Blob([file]) copies the file's contents into a plain Blob.
      blob: new Blob([file], { type: file.type }),
      type: file.type || "application/octet-stream",
      name: file.name || "file",
      caption: "",
      addedAt: new Date().toISOString(),
    };
    await HubDB.put(MEDIA_STORE, record);
    HubMedia.askToKeepStorage();
    return record;
  },

  // "image", "video", "audio" or "file", from a type like "image/jpeg".
  kind: function (record) {
    const first = (record.type || "").split("/")[0];
    return ["image", "video", "audio"].includes(first) ? first : "file";
  },

  // A friendly size, like "2.4 MB".
  sizeText: function (bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  },

  // Browsers can clear a website's storage when the phone runs low on
  // space. navigator.storage.persist() asks the browser to keep ours.
  // Some browsers say yes quietly, some decide for themselves; either way
  // it does no harm to ask.
  askToKeepStorage: function () {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {});
    }
  },

  // ---- Used by backups (js/backup.js) ----
  // A backup is a text file (JSON), and files aren't text. So, when making
  // a backup, every Blob is turned into a long line of text called a
  // "data URL" (it starts "data:image/jpeg;base64,…"). When loading a
  // backup, that text is turned back into a Blob.

  // Copy a record, swapping any Blob for { "$blob": "data:…" }.
  encodeRecord: async function (record) {
    const copy = {};
    for (const key of Object.keys(record)) {
      const value = record[key];
      copy[key] = value instanceof Blob ? { $blob: await blobToDataURL(value) } : value;
    }
    return copy;
  },

  // The opposite: swap { "$blob": "data:…" } back into a Blob.
  decodeRecord: function (record) {
    const copy = {};
    for (const key of Object.keys(record)) {
      const value = record[key];
      const isEncoded = value && typeof value === "object" && typeof value.$blob === "string";
      copy[key] = isEncoded ? dataURLToBlob(value.$blob) : value;
    }
    return copy;
  },
};

// FileReader is the browser's tool for reading a Blob. readAsDataURL
// gives back "data:<type>;base64,<the bytes written as text>".
function blobToDataURL(blob) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () { resolve(reader.result); };
    reader.onerror = function () { reject(reader.error); };
    reader.readAsDataURL(blob);
  });
}

// Turn "data:image/jpeg;base64,AAAA…" back into a Blob.
//   atob() turns base64 text back into the original bytes, one character
//   per byte; we copy those into a Uint8Array (a list of bytes).
function dataURLToBlob(dataURL) {
  const comma = dataURL.indexOf(",");
  const type = dataURL.slice(5, comma).replace(";base64", "");
  const bytes = atob(dataURL.slice(comma + 1));
  const array = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) array[i] = bytes.charCodeAt(i);
  return new Blob([array], { type: type });
}
