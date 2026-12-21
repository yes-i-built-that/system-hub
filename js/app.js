/*
  app.js — small bits every page needs. Loaded on every page.

  Right now it does one thing: switch on the service worker
  (service-worker.js), which lets the app open without internet.
*/

// Not every browser supports service workers, so check first.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js").catch(function (error) {
    // If it fails, the app still works; it just won't work offline.
    console.log("Service worker not registered:", error);
  });
}
