/*
  photos.js — small photo helpers shared by the Closet, the Inventory and
  the member pages.

  These live here, grouped in one object called HubPhotos (the same
  idea as HubDB in db.js), so every page uses exactly the same code:

    HubPhotos.shrink(file)   makes a phone photo small enough to keep
    HubPhotos.view(src, alt) shows a photo big, on top of the page

  Photos are kept as "data URLs": the whole picture written out as one long
  piece of text, starting "data:image/jpeg;base64,…". Text fits straight
  into IndexedDB, and goes into backup files with no extra work.

  Load this file after db.js and before the page's own script.
*/

// Photos are shrunk so the longest side is at most this many pixels.
// A phone photo is often 4000px wide and several megabytes; 800px is
// plenty to recognise a hoodie or a pair of headphones, and is only
// about 100 KB.
const PHOTO_MAX_SIZE = 800;

const HubPhotos = {
  // Shrink a photo the phone gave us (from an <input type="file">) and
  // return it as a data URL. It's a Promise, so use it with await.
  // maxSize is optional: "= PHOTO_MAX_SIZE" is what's used if it's left out.
  shrink: async function (file, maxSize = PHOTO_MAX_SIZE) {
    const canvas = await drawSmaller(file, maxSize);
    return canvas.toDataURL("image/jpeg", 0.8);
  },

  // The same, but gives back a file (a "Blob") instead of text. Members'
  // media uses this, because a Blob takes up a quarter less space than text.
  shrinkToBlob: async function (file, maxSize) {
    const canvas = await drawSmaller(file, maxSize);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error("That picture couldn't be made smaller."));
      }, "image/jpeg", 0.8);
    });
  },

  // Show a photo big, on a dark background. Tap anywhere to close it.
  // <dialog> is the browser's built-in pop-up; showModal() puts it on top
  // of everything. We only make the dialog the first time it's needed.
  view: function (src, alt) {
    let viewer = document.getElementById("photo-viewer");
    if (!viewer) {
      viewer = document.createElement("dialog");
      viewer.id = "photo-viewer";
      viewer.className = "viewer";
      const img = document.createElement("img");
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      viewer.append(img, close);
      // Tapping the picture, the button or the dark area all close it.
      viewer.addEventListener("click", function () { viewer.close(); });
      document.body.appendChild(viewer);
    }
    const img = viewer.querySelector("img");
    img.src = src;
    img.alt = alt || "";
    viewer.showModal();
  },

  // The picture at the left of an item's card. With a photo, it's a button
  // that shows the photo big. Without one, it's a dashed "Add photo" box
  // that calls onAdd (the page opens the item's form). Returns the element.
  thumbnail: function (photo, name, onAdd) {
    const button = document.createElement("button");
    button.type = "button";
    if (photo) {
      button.className = "thumb";
      button.setAttribute("aria-label", "Show the photo of " + name + " bigger");
      const img = document.createElement("img");
      img.src = photo;
      img.alt = "Photo of " + name;
      button.appendChild(img);
      button.addEventListener("click", function () { HubPhotos.view(photo, "Photo of " + name); });
    } else {
      button.className = "thumb thumb-empty";
      button.textContent = "+ Add photo";
      button.setAttribute("aria-label", "Add a photo of " + name);
      button.addEventListener("click", onAdd);
    }
    return button;
  },
};

// Draw a picture smaller on a hidden <canvas>, keeping its shape.
// 0.8 (used above) is the JPEG quality, from 0 to 1: good-looking but
// much smaller.
function drawSmaller(file, maxSize) {
  return new Promise(function (resolve, reject) {
    // An "object URL" is a temporary address for the file, so an <img>
    // can load it.
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const pen = canvas.getContext("2d");
      // JPEGs can't be see-through. Without this, clear parts turn black.
      pen.fillStyle = "white";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url); // free the temporary address
      resolve(canvas);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be opened as a picture."));
    };
    img.src = url;
  });
}
