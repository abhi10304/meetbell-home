// Built by _tools/build-site.js from js/boot.js: edit those, not this file.
// Fetches the live sky (js/live-sky.js) only once the page has loaded, so it never competes with the first paint.
addEventListener('load', function () {
  var s = document.createElement('script');
  s.src = 'js/live-sky.js';
  document.body.appendChild(s);
});
