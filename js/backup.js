/*
  backup.js — the code that makes the Backup page work.

  A backup is one text file in a format called JSON ("JavaScript Object
  Notation"). JSON is just JavaScript objects and lists written out as
  text, so it's easy for the app to read back, and you can even open it in
  a text editor and see your data. A backup looks like this:

    {
      "app": "the-void-hub",            <- so we can tell it's one of ours
      "format": 1,                      <- the backup layout's version
      "exportedAt": "2026-12-21T15:30:00.000Z",
      "stores": {                       <- one list per database store
        "members": [ { "id": "...", "name": "Ash", ... }, ... ]
      },
      "settings": {
        "theme": { "memberId": "...", "accent": "#7c6cf0", ... }
      }
    }

  The page does two jobs:
    1. Make a backup: read every store from the database, turn it into a
       file, and hand that file to the phone (share sheet or download).
    2. Load a backup: read a file the person picks, check it, and put its
       records back into the database.
*/

// What we write in "app" and "format". If the layout of a backup ever has
// to change, BACKUP_FORMAT goes up and the loading code can tell old from new.
const BACKUP_APP = "the-void-hub";
const BACKUP_FORMAT = 1;

// The date of the last backup is saved in localStorage so the page can
// say "Last backup: 3 days ago" as a gentle reminder.
const LAST_BACKUP_KEY = "system-hub-last-backup";

// ---- Find the parts of the page we'll use ----
const backupSummary = document.getElementById("backup-summary");
const lastBackupText = document.getElementById("last-backup");
const shareButton = document.getElementById("share-button");
const downloadButton = document.getElementById("download-button");
const fileInput = document.getElementById("file-input");
const restorePanel = document.getElementById("restore-panel");
const restoreSummary = document.getElementById("restore-summary");
const mergeButton = document.getElementById("merge-button");
const replaceButton = document.getElementById("replace-button");
const messageBox = document.getElementById("message");

// The backup file we've prepared, and the backup someone picked to load.
// "let" (not "const") because they change while the page is open.
let backupFile = null;
let pickedBackup = null;

// ---- Small helpers ----

// Show a message at the bottom of the page.
function showMessage(text) {
  messageBox.textContent = text;
  messageBox.hidden = false;
}

// Turn { members: 3, lists: 1 } into "3 members, 1 list".
// The store names are plural already, so for 1 we drop the final "s".
function describeCounts(counts) {
  const parts = Object.keys(counts).map(function (name) {
    const n = counts[name];
    const word = n === 1 ? name.replace(/s$/, "") : name;
    return n + " " + word;
  });
  return parts.length ? parts.join(", ") : "nothing yet";
}

// Today's date as "2026-12-21", for the file name.
function todayForFileName() {
  // toISOString gives "2026-12-21T15:30:00.000Z"; we keep the first 10 letters.
  return new Date().toISOString().slice(0, 10);
}

// A friendly "Monday 21 December 2026" from a saved date.
function friendlyDate(isoText) {
  return new Date(isoText).toLocaleDateString(undefined, {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

// ===================================================================
// 1. MAKING A BACKUP
// ===================================================================

// Read everything and build the backup file. We do this as soon as the
// page opens, not when a button is tapped. Why? iPhones only let a page
// open the share sheet *straight away* after a tap. Reading the database
// takes a moment, and if we did it after the tap, the phone would decide
// the tap was "too long ago" and refuse to share.
async function prepareBackup() {
  const backup = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    stores: {},
    settings: {},
  };

  // Every store the database has, so new sections are included on their own.
  const counts = {};
  for (const name of await HubDB.storeNames()) {
    const records = await HubDB.getAll(name);
    // Photos and other files can't go into a text file as they are, so
    // HubMedia (js/media.js) turns each one into text first.
    backup.stores[name] = [];
    for (const record of records) {
      backup.stores[name].push(await HubMedia.encodeRecord(record));
    }
    counts[name] = backup.stores[name].length;
  }

  // The "Who's here?" choice from theme.js, if one is saved.
  const theme = loadSavedTheme();
  if (theme) backup.settings.theme = theme;

  // JSON.stringify turns the object into text. The "null, 2" part adds
  // line breaks and indents, so the file is readable by humans too.
  const text = JSON.stringify(backup, null, 2);

  // A File is a chunk of data with a name and a type, like a real file.
  backupFile = new File([text], "void-hub-backup-" + todayForFileName() + ".json", {
    type: "application/json",
  });

  backupSummary.textContent = "This backup will hold: " + describeCounts(counts) + ".";
  downloadButton.disabled = false;

  // navigator.canShare asks "could you share this file?". iPhones say yes.
  // Many computers and Android phones say no to .json files, and that's
  // fine: they get the download button instead.
  if (navigator.canShare && navigator.canShare({ files: [backupFile] })) {
    shareButton.hidden = false;
  }
}

// Show when the last backup was made, if ever.
function showLastBackup() {
  const saved = localStorage.getItem(LAST_BACKUP_KEY);
  if (!saved) {
    lastBackupText.textContent = "No backup made on this phone yet.";
    return;
  }
  // Dates subtract to a number of milliseconds; divide to get whole days.
  const days = Math.floor((Date.now() - new Date(saved)) / (1000 * 60 * 60 * 24));
  const ago = days === 0 ? "today" : days === 1 ? "yesterday" : days + " days ago";
  lastBackupText.textContent = "Last backup: " + ago + " (" + friendlyDate(saved) + ").";
}

function rememberBackupMade() {
  localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
  showLastBackup();
}

// Share button: opens the phone's share sheet with the file attached.
// Pick "Save to Files" to keep it in iCloud Drive or on the phone.
shareButton.addEventListener("click", async function () {
  try {
    await navigator.share({ files: [backupFile], title: "The Void Hub backup" });
    rememberBackupMade();
    showMessage("Backup shared. If you picked \"Save to Files\", it's in the Files app.");
  } catch (error) {
    // "AbortError" means the person closed the share sheet. Not a problem.
    if (error.name !== "AbortError") {
      showMessage("Sharing didn't work (" + error.message + "). Try \"Download backup file\" instead.");
    }
  }
});

// Download button: the classic web trick for saving a file.
//   1. URL.createObjectURL gives the file a temporary web address.
//   2. A hidden link with a "download" attribute points to it.
//   3. "Clicking" that link from code makes the browser save the file.
downloadButton.addEventListener("click", function () {
  const url = URL.createObjectURL(backupFile);
  const link = document.createElement("a");
  link.href = url;
  link.download = backupFile.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Free the temporary address a little later, once the download started.
  setTimeout(function () { URL.revokeObjectURL(url); }, 10000);

  rememberBackupMade();
  showMessage("Saved " + backupFile.name + ". On an iPhone, look in Files → Downloads.");
});

// ===================================================================
// 2. LOADING A BACKUP
// ===================================================================

// Check that a parsed file really is one of our backups, and keep only
// the parts this version of the app understands. Returns a cleaned copy,
// or throws an Error with a plain explanation of what's wrong.
async function checkBackup(data, knownStores) {
  if (!data || data.app !== BACKUP_APP || typeof data.stores !== "object") {
    throw new Error("This doesn't look like a Void Hub backup file.");
  }
  if (data.format > BACKUP_FORMAT) {
    throw new Error("This backup was made by a newer version of the app. Reload the app while online to update it, then try again.");
  }

  const cleaned = { stores: {}, skipped: [], counts: {}, settings: data.settings || {}, exportedAt: data.exportedAt };
  for (const name of Object.keys(data.stores)) {
    // A store this version doesn't have yet (maybe the backup came from a
    // newer copy of the app). We can't load it, so we say so and skip it.
    if (!knownStores.includes(name)) {
      cleaned.skipped.push(name);
      continue;
    }
    const records = data.stores[name];
    if (!Array.isArray(records)) {
      throw new Error("The \"" + name + "\" part of this backup is damaged.");
    }
    // Every record must be an object with an id, because the database
    // uses the id to tell records apart.
    for (const record of records) {
      if (!record || typeof record !== "object" || record.id === undefined) {
        throw new Error("Something in the \"" + name + "\" part of this backup is damaged.");
      }
    }
    // Turn any photos and files (saved as text) back into real files.
    cleaned.stores[name] = records.map(HubMedia.decodeRecord);
    cleaned.counts[name] = records.length;
  }
  return cleaned;
}

// When a file is picked: read it, check it, and show what's inside.
fileInput.addEventListener("change", async function () {
  restorePanel.hidden = true;
  messageBox.hidden = true;
  pickedBackup = null;

  const file = fileInput.files[0];
  if (!file) return; // they cancelled the picker

  try {
    // file.text() reads the whole file as text. JSON.parse turns the text
    // back into objects. If the file isn't JSON at all, JSON.parse throws
    // an error and we jump straight to "catch" below.
    const data = JSON.parse(await file.text());
    pickedBackup = await checkBackup(data, await HubDB.storeNames());
  } catch (error) {
    // SyntaxError is what JSON.parse throws for text that isn't JSON.
    const why = error instanceof SyntaxError
      ? "This file isn't a backup (it couldn't be read as JSON)."
      : error.message;
    showMessage("Couldn't load that file. " + why);
    return;
  }

  let summary = "This backup holds " + describeCounts(pickedBackup.counts) + ".";
  if (pickedBackup.exportedAt) summary += " Made " + friendlyDate(pickedBackup.exportedAt) + ".";
  if (pickedBackup.skipped.length) {
    summary += " (It also has " + pickedBackup.skipped.join(", ") + ", which this version of the app doesn't have yet, so those will be left out.)";
  }
  restoreSummary.textContent = summary;
  restorePanel.hidden = false;
});

// Put the picked backup into the database.
async function loadPickedBackup(replace) {
  if (!pickedBackup) return;

  // Copy the backup's stores. When replacing, also add an empty list for
  // any store the backup doesn't mention (say, "lists" in a backup made
  // before Lists existed), so "Replace everything" really empties it.
  const stores = Object.assign({}, pickedBackup.stores);
  if (replace) {
    for (const name of await HubDB.storeNames()) {
      if (!stores[name]) stores[name] = [];
    }
  }

  try {
    await HubDB.restore(stores, replace);
  } catch (error) {
    showMessage("Loading failed, and nothing was changed. (" + error.message + ")");
    return;
  }

  // Bring back the "Who's here?" theme. When adding, only do it if nobody
  // is picked on this phone yet, so we don't switch the theme on someone.
  const theme = pickedBackup.settings.theme;
  if (theme && (replace || !loadSavedTheme())) {
    saveTheme(theme);
    applyTheme(theme);
  }
  // Redraw the "Who's here?" picker so it lists the loaded members.
  HubTheme.refresh();

  showMessage("Backup loaded: " + describeCounts(pickedBackup.counts) + ". Open Members to see them.");
  restorePanel.hidden = true;
  fileInput.value = ""; // clear the picker so the same file can be picked again
  pickedBackup = null;

  // The data changed, so the backup we prepared earlier is out of date.
  prepareBackup();
}

mergeButton.addEventListener("click", function () {
  loadPickedBackup(false);
});

replaceButton.addEventListener("click", function () {
  // confirm() shows an OK / Cancel box and gives back true or false.
  const sure = confirm("Replace everything? What's in the app now will be deleted and swapped for the backup. Tip: make a backup of the current data first if you might want it.");
  if (sure) loadPickedBackup(true);
});

// ---- Start ----
showLastBackup();
prepareBackup().catch(function (error) {
  backupSummary.textContent = "Couldn't read your data to back it up. (" + error.message + ")";
});
