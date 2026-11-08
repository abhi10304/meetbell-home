// Built by _tools/build-site.js from js/boot.js: edit those, not this file.
// Once the page has loaded: the hero may start its bob and fetch its clouds (.ready), and the live sky and the card
// to try (js/live-sky.js) are fetched, so none of them competes with the first paint.
addEventListener('load', function () {
  var hero = document.querySelector('.sky-hero');
  if (hero) hero.classList.add('ready');
  var s = document.createElement('script');
  s.src = 'js/live-sky.js';
  document.body.appendChild(s);
});
