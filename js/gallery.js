/*
  gallery.js — the grid of photos, videos, audio and links, with the "Add"
  buttons and the pop-up viewer.

  Two pages use it: each member's own page (just their media) and the Media
  page (everyone's). Either one does this:

    const gallery = buildGallery(box);     put a gallery inside this element
    gallery.show(["id-1"], "id-1");        show whose media, and who new
                                           files belong to

  The files themselves are saved by media.js.
*/

// The gallery's HTML. It's fixed text that we wrote, so innerHTML is fine
// here. Anything a person typed is added later with textContent.
const GALLERY_HTML = `
        <div class="card">
          <p id="media-size" class="muted"></p>
          <div id="media-grid" class="media-grid"></div>
          <p id="media-for" class="muted" hidden></p>
          <div class="button-row">
            <button type="button" id="add-media">Add photos, videos or audio</button>
          </div>
          <p class="muted">Photos are saved as smaller copies to save space.
            Your originals stay in your camera roll. Videos and audio are
            saved at full size, so a link is better for long ones.</p>
          <details id="link-panel" class="link-panel">
            <summary>Add a link instead</summary>
            <p class="muted">For a photo, video or album that's kept online
              (iCloud, Google Photos, YouTube…). Only the address is saved, so
              it needs internet to open. Who else can see it depends on
              its sharing settings on that site.</p>
            <form id="link-form">
              <label>
                Link
                <input type="url" name="url" required placeholder="https://…">
              </label>
              <label>
                Name
                <input type="text" name="caption" placeholder="e.g. Beach day album">
              </label>
              <label>
                Small preview picture (optional)
                <input type="file" name="preview" accept="image/*">
              </label>
              <button type="submit">Save link</button>
            </form>
          </details>
        </div>
  <input type="file" id="media-input" accept="image/*,video/*,audio/*" multiple hidden>
  <dialog id="media-viewer" class="media-viewer">
    <div id="media-view-box" class="media-view-box"></div>
    <p id="media-view-info" class="muted"></p>
    <label>
      Caption
      <input type="text" id="media-caption" placeholder="optional">
    </label>
    <div class="button-row">
      <button type="button" id="media-save">Save caption</button>
      <button type="button" id="media-delete" class="danger">Delete</button>
      <button type="button" id="media-close" class="secondary">Close</button>
    </div>
  </dialog>
`;

// Photos get shrunk, but videos and audio can't be from here. Anything
// bigger than this gets an "are you sure?" first.
const BIG_FILE = 20 * 1024 * 1024; // 20 MB

function buildGallery(box) {
  box.innerHTML = GALLERY_HTML;

  let showing = [];      // whose media: a list of ids, or null for everyone
  let addTo = "";        // the member new media belongs to
  let names = null;      // { id: name }, to say whose each one is (optional)

  const mediaGrid = document.getElementById("media-grid");
  const mediaSize = document.getElementById("media-size");
  const mediaInput = document.getElementById("media-input");
  const linkForm = document.getElementById("link-form");

  // Pictures shown on the page need a temporary web address made with
  // URL.createObjectURL. Each one uses memory until it's "revoked", so we
  // remember them all here and free them every time the grid is redrawn.
  let mediaURLs = [];

  async function renderMedia() {
    for (const url of mediaURLs) URL.revokeObjectURL(url);
    mediaURLs = [];

    const media = (await HubDB.getAll(MEDIA_STORE)).filter(function (record) {
      return showing === null || showing.includes(record.memberId);
    });
    media.sort(function (a, b) { return a.addedAt.localeCompare(b.addedAt); });
    mediaGrid.replaceChildren(...media.map(buildThumbnail));

    // Add up the size of everything, so it's easy to keep an eye on.
    let bytes = 0;
    for (const record of media) bytes += HubMedia.size(record);
    mediaSize.textContent = media.length === 0
      ? "Nothing here yet."
      : media.length + (media.length === 1 ? " item" : " items") + ", using " + HubMedia.sizeText(bytes) + " on this phone.";
  }

  // One small preview. Tapping it opens the viewer.
  function buildThumbnail(record) {
    const kind = HubMedia.kind(record);
    const button = makeButton("", "media-thumb", function () { openViewer(record); });
    button.setAttribute("aria-label", "Open " + kind + (record.caption ? ": " + record.caption : ""));

    // What to draw: the photo or video itself, or a link's preview picture.
    const file = kind === "link" ? record.preview : record.blob;
    if (file && (kind === "image" || kind === "video" || kind === "link")) {
      const url = URL.createObjectURL(file);
      mediaURLs.push(url);
      const preview = document.createElement(kind === "video" ? "video" : "img");
      preview.src = url;
      preview.loading = "lazy"; // wait until it's scrolled to before opening it
      if (kind === "video") {
        // For a video, load just enough to show its first frame.
        preview.muted = true;
        preview.preload = "metadata";
      } else {
        preview.alt = record.caption || "";
      }
      button.appendChild(preview);
      if (kind === "video") button.appendChild(makeBadge("▶", "media-badge"));
      if (kind === "link") button.appendChild(makeBadge("🔗", "link-badge"));
    } else {
      // Audio, other files and links with no preview get a symbol and a name.
      button.classList.add("media-thumb-file");
      button.appendChild(makeBadge({ audio: "♪", link: "🔗" }[kind] || "📄", "media-badge"));
      const name = document.createElement("span");
      name.className = "media-thumb-name";
      name.textContent = record.caption || record.name;
      button.appendChild(name);
    }
    return button;
  }

  function makeBadge(text, className) {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    return span;
  }

  // ---- Adding files ----

  document.getElementById("add-media").addEventListener("click", function () {
    mediaInput.click(); // opens the phone's file picker
  });

  mediaInput.addEventListener("change", async function () {
    const files = Array.from(mediaInput.files);
    const owner = addTo;   // remembered now, in case someone switches while it saves
    mediaInput.value = ""; // so picking the same file again still works

    for (const file of files) {
      if (file.size > BIG_FILE && !file.type.startsWith("image/")) {
        const ok = confirm(file.name + " is " + HubMedia.sizeText(file.size) + ". Big files fill up the phone and make backups slow. Adding a link instead would take almost no space. Save the whole file anyway?");
        if (!ok) continue;
      }
      try {
        await HubMedia.add(file, owner); // shrinks photos, see media.js
      } catch (error) {
        // Usually this means the phone is out of space.
        alert("Couldn't save " + file.name + ". (" + error.message + ")");
      }
    }
    renderMedia();
  });

  // ---- Adding a link ----
  linkForm.addEventListener("submit", async function (event) {
    event.preventDefault(); // don't reload the page
    const url = linkForm.elements.url.value.trim();
    if (!HubMedia.isWebAddress(url)) {
      alert("That doesn't look like a web link. It should start with https://");
      return;
    }
    try {
      await HubMedia.addLink(url, linkForm.elements.caption.value.trim(),
        linkForm.elements.preview.files[0], addTo);
    } catch (error) {
      alert("Couldn't save the link. (" + error.message + ")");
      return;
    }
    linkForm.reset();
    document.getElementById("link-panel").open = false;
    renderMedia();
  });

  // ---- The viewer ----
  const viewer = document.getElementById("media-viewer");
  const viewBox = document.getElementById("media-view-box");
  const viewInfo = document.getElementById("media-view-info");
  const captionInput = document.getElementById("media-caption");
  let viewing = null;     // the record shown in the viewer
  let viewingURL = null;  // its temporary address, freed on close

  function openViewer(record) {
    viewing = record;
    const kind = HubMedia.kind(record);
    const file = kind === "link" ? record.preview : record.blob;
    viewingURL = file ? URL.createObjectURL(file) : null;
    viewBox.replaceChildren();

    if (kind === "image" || (kind === "link" && file)) {
      const img = document.createElement("img");
      img.src = viewingURL;
      img.alt = record.caption || "";
      viewBox.appendChild(img);
    } else if (kind === "video" || kind === "audio") {
      const player = document.createElement(kind);
      player.controls = true;        // show play / pause / volume
      player.playsInline = true;     // on iPhone, play here, not full screen
      player.src = viewingURL;
      viewBox.appendChild(player);
    } else if (kind === "file") {
      const a = document.createElement("a");
      a.textContent = "Open " + record.name;
      a.download = record.name;
      a.href = viewingURL;
      viewBox.appendChild(a);
    }

    // The website is only contacted when this is tapped, never before.
    if (kind === "link" && HubMedia.isWebAddress(record.url)) {
      const a = document.createElement("a");
      a.className = "open-link";
      a.textContent = "Open " + record.url;
      a.href = record.url;
      a.target = "_blank";              // a new tab, so the app stays open
      a.rel = "noopener noreferrer";    // don't tell that site where we came from
      viewBox.appendChild(a);
    }

    viewInfo.textContent = whoseText(record) + record.name + " · " +
      (kind === "link" ? "link" : HubMedia.sizeText(HubMedia.size(record))) +
      " · added " + new Date(record.addedAt).toLocaleDateString();
    captionInput.value = record.caption;
    viewer.showModal();
  }

  // "close" fires however the viewer closes (button, or Escape on a
  // keyboard), so the clean-up lives here.
  viewer.addEventListener("close", function () {
    viewBox.replaceChildren(); // stops any video or audio that's playing
    if (viewingURL) URL.revokeObjectURL(viewingURL);
    viewingURL = null;
    viewing = null;
  });

  document.getElementById("media-close").addEventListener("click", function () { viewer.close(); });

  document.getElementById("media-save").addEventListener("click", async function () {
    viewing.caption = captionInput.value.trim();
    await HubDB.put(MEDIA_STORE, viewing);
    viewer.close();
    renderMedia();
  });

  document.getElementById("media-delete").addEventListener("click", async function () {
    const sure = confirm("Delete this from the app? This can't be undone. (Anything in your camera roll or online stays there.)");
    if (!sure) return;
    await HubDB.remove(MEDIA_STORE, viewing.id);
    viewer.close();
    renderMedia();
  });

  // "Ash · " in front of a file's name, on the page that shows everyone's.
  function whoseText(record) {
    return names && names[record.memberId] ? names[record.memberId] + " · " : "";
  }

  // What the page can do with the gallery.
  return {
    show: function (newShowing, newAddTo, newNames) {
      showing = newShowing;
      addTo = newAddTo;
      names = newNames || null;
      // Say who new media will belong to, when that isn't obvious.
      const line = document.getElementById("media-for");
      line.hidden = !names;
      if (names) line.textContent = "New media goes to: " + names[addTo];
      return renderMedia();
    },
  };
}
