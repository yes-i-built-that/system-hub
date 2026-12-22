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
      memberId: "…",          <- whose media it is ("collective" = everyone's)
      blob: (the file itself),
      type: "image/jpeg",     <- what kind of file
      name: "IMG_1234.jpg",   <- its original name
      caption: "",
      addedAt: "2026-12-21T19:50:00.000Z"
    }

  Saving space
  ------------
  Photos are the big storage eater, so there are two ways to use less:

    1. Photos are made smaller before they're saved (see add below). The
       original stays in the camera roll, untouched.
    2. A "link" record saves only a web address, not the file:
         { id, memberId, type: "link", url: "https://…",
           name: "photos.example.com", caption: "Beach day",
           preview: (a tiny picture, or null), addedAt }

  Why not link to the camera roll itself? Phones don't let websites do
  that. When you pick a photo, the browser hands us a copy of it, never its
  place in the Photos app, so there's nothing we could link back to.

  This file gives the rest of the app a few simple functions, grouped in
  one object called HubMedia (the same idea as HubDB in db.js).
*/

const MEDIA_STORE = "media";

// Media that belongs to the whole system has this instead of a member's id.
const COLLECTIVE_ID = "collective";

// Photos are shrunk so their longest side is at most this many pixels.
// 1600 still looks sharp full screen on a phone. For even smaller files,
// lower it; photos already saved don't change.
const MEDIA_MAX_SIZE = 1600;

// The little picture that can go with a link.
const PREVIEW_MAX_SIZE = 400;

const HubMedia = {
  // Every media record for one member, oldest first.
  forMember: async function (memberId) {
    const all = await HubDB.getAll(MEDIA_STORE);
    return all
      .filter(function (m) { return m.memberId === memberId; })
      .sort(function (a, b) { return a.addedAt.localeCompare(b.addedAt); });
  },

  // Save a file someone picked, for one member. Returns the new record.
  // Needs js/photos.js on the page, for shrinking.
  add: async function (file, memberId) {
    const smaller = await makeSmaller(file);
    const record = {
      id: crypto.randomUUID(),
      memberId: memberId,
      // new Blob([file]) copies the file's contents into a plain Blob.
      blob: smaller || new Blob([file], { type: file.type }),
      type: smaller ? smaller.type : file.type || "application/octet-stream",
      name: file.name || "file",
      caption: "",
      addedAt: new Date().toISOString(),
    };
    await HubDB.put(MEDIA_STORE, record);
    HubMedia.askToKeepStorage();
    return record;
  },

  // Save a web address instead of a file. previewFile is an optional
  // picture to show for it; we keep only a tiny copy.
  addLink: async function (url, caption, previewFile, memberId) {
    const record = {
      id: crypto.randomUUID(),
      memberId: memberId,
      type: "link",
      url: url,
      // new URL(…).hostname picks "photos.example.com" out of the address.
      name: new URL(url).hostname,
      caption: caption,
      preview: previewFile ? await HubPhotos.shrinkToBlob(previewFile, PREVIEW_MAX_SIZE) : null,
      addedAt: new Date().toISOString(),
    };
    await HubDB.put(MEDIA_STORE, record);
    return record;
  },

  // Is this a normal web address? Anything else (like "javascript:…", which
  // could run code) is refused. Used when saving AND when showing a link,
  // because a link can also arrive inside a backup file.
  isWebAddress: function (text) {
    try {
      return ["https:", "http:"].includes(new URL(text).protocol);
    } catch (error) {
      return false; // new URL() complains if it isn't an address at all
    }
  },

  // How many bytes a record takes up (its file, or a link's tiny preview).
  size: function (record) {
    return (record.blob ? record.blob.size : 0) + (record.preview ? record.preview.size : 0);
  },

  // "image", "video", "audio", "link" or "file", from a type like "image/jpeg".
  kind: function (record) {
    if (record.type === "link") return "link";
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

// A smaller copy of a photo, or null if the file should be kept as it is.
async function makeSmaller(file) {
  // Only photos. GIFs would stop moving and SVGs are tiny drawings already.
  if (!/^image\//.test(file.type) || /gif|svg/.test(file.type)) return null;
  try {
    const small = await HubPhotos.shrinkToBlob(file, MEDIA_MAX_SIZE);
    // A photo that was small to begin with can come out bigger. Keep the
    // original in that case.
    return small.size < file.size ? small : null;
  } catch (error) {
    return null; // this browser can't open it as a picture, so don't touch it
  }
}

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
