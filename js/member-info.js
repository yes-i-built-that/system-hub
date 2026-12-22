/*
  member-info.js — what a member record looks like, and small bits for
  showing one.

  Three pages show members: the Members list, each member's own page, and
  the greeting on Home. What they all need lives here, so it's written once.
  Load this file after db.js and before the page's own script.
*/

// The longer text fields, with the label to show for each one. Keeping
// them in a list means the form-filling and page-drawing code can loop over
// them instead of repeating itself eleven times.
// "group" is the card each one goes in on the member's page.
const TEXT_FIELDS = [
  { key: "traits", label: "Traits", group: "Personality" },
  { key: "communicationStyle", label: "Communication style", group: "Personality" },
  { key: "likes", label: "Likes", group: "Personality" },
  { key: "dislikes", label: "Dislikes", group: "Personality" },
  { key: "aesthetic", label: "Aesthetic", group: "Personality" },
  { key: "comfortItems", label: "Comfort items", group: "Comfort and sensory" },
  { key: "sensoryLikes", label: "Sensory likes", group: "Comfort and sensory" },
  { key: "sensoryAvoids", label: "Sensory avoids", group: "Comfort and sensory" },
  { key: "positiveTriggers", label: "Positive triggers", group: "Triggers" },
  { key: "negativeTriggers", label: "Negative triggers", group: "Triggers" },
  { key: "notes", label: "Notes", group: "Notes" },
];

// ---- Old records ----
// IndexedDB doesn't have a fixed list of columns. Each record is just an
// object, so members saved before we added new fields simply don't have them.
// This function fills in anything missing, so the rest of the code can
// assume every field is there.
function memberWithDefaults(member) {
  // The first version stored one "role" as text. Now it's a list called "roles".
  let roles = member.roles;
  if (!roles) roles = member.role ? [member.role] : [];

  const full = {
    id: member.id,
    name: member.name || "",
    pronouns: member.pronouns || "",
    age: member.age || "",
    status: member.status || "Active",
    roles: roles,
    color: member.color || "#7c6cf0",
    // Theme background: "auto", "light", "dark" or "custom" (their own colour).
    themeMode: member.themeMode || "auto",
    themeBackground: member.themeBackground || "#2a2433",
    // How their own page looks. font is an id from FONTS in theme.js.
    font: member.font || "plain",
    motto: member.motto || "",
    avatar: member.avatar || "",   // profile picture, a data URL or ""
    banner: member.banner || "",   // wide picture at the top, the same
  };
  // Every text field: use the saved text, or "" if it doesn't exist yet.
  for (const field of TEXT_FIELDS) {
    full[field.key] = member[field.key] || "";
  }
  return full;
}

// The address of a member's own page. The id goes after a # so it's never
// sent over the internet (see "linkedMember" in theme.js).
function memberPageLink(id) {
  return "member.html#" + encodeURIComponent(id);
}

// ---- Small builders ----

// Their profile picture in a circle, or their first letter on their colour.
function buildAvatar(member) {
  if (member.avatar) {
    const img = document.createElement("img");
    img.className = "avatar";
    img.src = member.avatar;
    img.alt = ""; // their name is always right beside it
    return img;
  }
  const circle = document.createElement("span");
  circle.className = "avatar";
  circle.style.background = member.color;
  circle.style.color = readableTextOn(member.color); // from theme.js
  // Array.from splits text into whole characters, so an emoji isn't cut in half.
  circle.textContent = (Array.from(member.name)[0] || "?").toUpperCase();
  circle.setAttribute("aria-hidden", "true");
  return circle;
}

function makeLine(text, className) {
  const p = document.createElement("p");
  p.textContent = text;
  if (className) p.className = className;
  return p;
}

function makeTag(text, extraClass) {
  const span = document.createElement("span");
  span.className = "tag" + (extraClass ? " " + extraClass : "");
  span.textContent = text;
  return span;
}
