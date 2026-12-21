/*
  theme.js — member themes and the "Who's here?" picker.

  How it works, in plain words:
    1. Each member can have a theme: a main colour (their "Colour" on the
       Members page) and a background (light, dark, follow the phone, or a
       colour they choose).
    2. The "Who's here?" drop-down at the top of every page picks whose
       theme to show.
    3. The choice is saved in localStorage, a tiny notepad the browser keeps
       for this site. Unlike IndexedDB, localStorage can be read instantly,
       so the colours are ready before the page appears and it doesn't flash.

  The colours themselves live in CSS "custom properties" such as --accent
  and --bg (see the top of css/styles.css). This file just overwrites those
  values. Every part of the app that uses var(--accent) changes at once.

  This file is loaded in the <head> of every page, before anything is shown.
*/

// The key (name) we save under in localStorage.
const THEME_KEY = "system-hub-theme";

// ---- Small colour helpers ----

// Work out how bright a colour is, from 0 (black) to 1 (white).
// Colours from <input type="color"> look like "#7c6cf0": three pairs of
// hexadecimal digits for red, green and blue.
function brightness(hex) {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  // Our eyes see green as brighter than red, and red brighter than blue,
  // so each gets a different weight. The result is between 0 and 255.
  return (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
}

// Pick black or white text, whichever is easier to read on this colour.
function readableTextOn(hex) {
  return brightness(hex) > 0.6 ? "#111111" : "#ffffff";
}

// ---- Applying a theme ----

// theme looks like { memberId, name, accent, mode, background },
// or is null for the plain grey default.
function applyTheme(theme) {
  const root = document.documentElement; // the <html> element
  const style = root.style;

  // Start clean: remove anything a previous theme set, so the grey
  // defaults from styles.css show through.
  for (const name of ["--accent", "--on-accent", "--bg", "--card", "--text", "--muted"]) {
    style.removeProperty(name);
  }
  root.removeAttribute("data-mode");

  if (theme) {
    // The member's main colour, used for the top bar and buttons.
    style.setProperty("--accent", theme.accent);
    style.setProperty("--on-accent", readableTextOn(theme.accent));

    if (theme.mode === "light" || theme.mode === "dark") {
      // styles.css has rules for [data-mode="dark"] and [data-mode="light"].
      root.setAttribute("data-mode", theme.mode);
    } else if (theme.mode === "custom" && theme.background) {
      // A background colour of their own. We work out the rest from it.
      const isDark = brightness(theme.background) < 0.5;
      root.setAttribute("data-mode", isDark ? "dark" : "light");
      style.setProperty("--bg", theme.background);
      style.setProperty("--text", isDark ? "#f2f2f2" : "#1c1c1c");
      // color-mix blends two colours. Cards are the background with a
      // little white (or black) mixed in, so they stand out slightly.
      style.setProperty("--card", "color-mix(in srgb, " + theme.background + ", " + (isDark ? "white" : "black") + " 7%)");
      style.setProperty("--muted", "color-mix(in srgb, var(--text), " + theme.background + " 40%)");
    }
    // mode "auto" needs nothing extra: styles.css already follows the phone.
  }

  // Colour the phone's status bar to match the top bar.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme ? theme.accent : "#3a3a3a";
}

// Turn a saved member into the small theme object we store.
function themeFromMember(member) {
  return {
    memberId: member.id,
    name: member.name,
    accent: member.color || "#3a3a3a",
    mode: member.themeMode || "auto",
    background: member.themeBackground || "",
  };
}

// Read the saved theme from localStorage (or null if there isn't one).
function loadSavedTheme() {
  try {
    return JSON.parse(localStorage.getItem(THEME_KEY));
  } catch (error) {
    return null; // the saved text was broken; just use the default
  }
}

function saveTheme(theme) {
  if (theme) localStorage.setItem(THEME_KEY, JSON.stringify(theme));
  else localStorage.removeItem(THEME_KEY);
}

// Apply the saved theme right now, before the page is drawn.
applyTheme(loadSavedTheme());

// ---- The "Who's here?" picker ----

// Build the drop-down and put it in the top bar. It's async because it
// has to wait for the database to give us the list of members.
async function buildThemePicker() {
  const bar = document.querySelector(".top-bar");
  if (!bar || typeof HubDB === "undefined") return;

  // Remove an old picker if we're rebuilding it (after a member is saved).
  const old = document.getElementById("theme-picker");
  if (old) old.remove();

  const members = (await HubDB.getAll("members")).filter(function (m) {
    return m.status !== "Fused" && m.status !== "Dormant";
  });
  members.sort(function (a, b) { return a.name.localeCompare(b.name); });

  // A <label> wrapping the <select> so screen readers announce its purpose.
  const label = document.createElement("label");
  label.id = "theme-picker";
  label.className = "theme-picker";
  const text = document.createElement("span");
  text.textContent = "Who's here?";
  const select = document.createElement("select");
  label.append(text, select);

  const everyone = document.createElement("option");
  everyone.value = "";
  everyone.textContent = "No one picked (grey)";
  select.appendChild(everyone);
  for (const member of members) {
    const option = document.createElement("option");
    option.value = member.id;
    option.textContent = member.name; // textContent: safe for typed text
    select.appendChild(option);
  }

  // Keep the saved theme up to date: if the member changed their colours,
  // or was deleted, we only find out here.
  const saved = loadSavedTheme();
  const current = saved && members.find(function (m) { return m.id === saved.memberId; });
  const fresh = current ? themeFromMember(current) : null;
  saveTheme(fresh);
  applyTheme(fresh);
  select.value = current ? current.id : "";

  // When someone picks a name, switch to their theme straight away.
  select.addEventListener("change", function () {
    const member = members.find(function (m) { return m.id === select.value; });
    const theme = member ? themeFromMember(member) : null;
    saveTheme(theme);
    applyTheme(theme);
  });

  bar.appendChild(label);
}

// Other files (members.js) call HubTheme.refresh() after a member is saved
// or deleted, so the picker and colours update without reloading.
const HubTheme = { refresh: buildThemePicker };

// Wait until the whole page (and db.js) has loaded, then build the picker.
document.addEventListener("DOMContentLoaded", buildThemePicker);
