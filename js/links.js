/*
  links.js — turns web addresses inside typed text into tappable links.

  The Library, the Chat and the Notes page all need this, so it lives in
  its own small file. Load it before the page's own script.
*/

// Show text, turning anything that starts with http:// or https:// into a
// tappable link. We build the link with createElement and textContent
// instead of innerHTML, so typed text can never become HTML.
function appendTextWithLinks(box, text) {
  // split() with a "capturing group" ( ) keeps the links in the result:
  // "see https://a.com now" → ["see ", "https://a.com", " now"]
  // The pattern needs a dot in the address (so "https://" alone isn't a
  // link), and leaves a final . , or ) out of the link, since that's
  // usually the end of the sentence. (?: ) is a group that isn't kept.
  const parts = text.split(/(https?:\/\/[\w-]+(?:\.[\w-]+)+(?:[^\s]*[^\s.,)])?)/);
  for (const part of parts) {
    if (/^https?:\/\//.test(part)) {
      const link = document.createElement("a");
      link.href = part;
      link.textContent = part;
      link.target = "_blank";      // open in a new tab, so the app stays put
      link.rel = "noopener";       // a safety habit for links that open new tabs
      box.appendChild(link);
    } else {
      box.appendChild(document.createTextNode(part));
    }
  }
}
