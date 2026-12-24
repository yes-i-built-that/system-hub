/*
  service-worker.js — lets the app open without internet.

  A service worker is a small script the browser keeps running in the
  background for this site. It sits between the app and the internet, and
  every time a page asks for a file (an HTML page, the CSS, a script), the
  request passes through the "fetch" handler below first.

  Our strategy is "network first":
    1. Try to get the newest file from GitHub Pages.
    2. If that works, keep a copy in the cache and use it.
    3. If there's no internet, use the copy from the cache instead.

  That way you always get updates when you're online, and the app still
  opens when you're offline.

  Note: this only stores the app's *files*. Your members and other data are
  in IndexedDB, which never needed the internet in the first place.
*/

// The name of our cache. If you ever need to throw away every stored copy
// (for example after renaming files), change the number here.
const CACHE_NAME = "system-hub-v18";

// Files to store as soon as the app is installed, so it works offline
// right away, even for pages you haven't opened yet.
const APP_FILES = [
  "./",
  "./index.html",
  "./members.html",
  "./member.html",
  "./media.html",
  "./backup.html",
  "./library.html",
  "./lists.html",
  "./closet.html",
  "./support.html",
  "./calendar.html",
  "./inventory.html",
  "./moodboard.html",
  "./chat.html",
  "./notes.html",
  "./css/styles.css",
  "./css/lists.css",
  "./css/member.css",
  "./css/calendar.css",
  "./css/moodboard.css",
  "./css/social.css",
  "./js/db.js",
  "./js/app.js",
  "./js/theme.js",
  "./js/members.js",
  "./js/member-info.js",
  "./js/member.js",
  "./js/things.js",
  "./js/gallery.js",
  "./js/media-page.js",
  "./js/home.js",
  "./js/event-dates.js",
  "./js/backup.js",
  "./js/library.js",
  "./js/library-starters.js",
  "./js/lists.js",
  "./js/closet.js",
  "./js/support.js",
  "./js/calendar.js",
  "./js/inventory.js",
  "./js/photos.js",
  "./js/moodboard.js",
  "./js/media.js",
  "./js/links.js",
  "./js/social.js",
  "./js/chat.js",
  "./js/notes.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

// "install" runs once, when the browser first sets up this service worker.
self.addEventListener("install", function (event) {
  // waitUntil tells the browser: don't finish installing until this is done.
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_FILES);
    })
  );
  // Start using this version straight away instead of waiting.
  self.skipWaiting();
});

// "activate" runs after install. We delete caches with old names here.
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names
          .filter(function (name) { return name !== CACHE_NAME; })
          .map(function (name) { return caches.delete(name); })
      );
    })
  );
  // Take control of pages that are already open.
  self.clients.claim();
});

// "fetch" runs every time a page asks for a file.
self.addEventListener("fetch", function (event) {
  const request = event.request;

  // Only handle normal "get a file" requests from our own site.
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(function (response) {
        // Online: save a copy for later, then use the fresh file.
        const copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(request, copy);
        });
        return response;
      })
      .catch(function () {
        // Offline: use the saved copy. ignoreSearch means
        // "members.html?x=1" still finds "members.html".
        return caches.match(request, { ignoreSearch: true });
      })
  );
});
