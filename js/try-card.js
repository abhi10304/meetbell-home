// Built by _tools/build-site.js from js/try-card.js: edit those, not this file.
// The home hero's card, made something to try once the page has loaded (W1): its three buttons become real buttons
// that show what they do in the app, honestly, without pretending a meeting is joined.
//   Join now      the plane takes off with its card (a fade with reduced motion), a note under the store button says
//                 what Join does in the app, the focus moves to that store button, and the plane comes back.
//   Snooze 2 min  a bubble over the card: in the app the plane comes back in 2 minutes.
//   Running late? a bubble: the app drafts "Running 5 minutes late" to the organizer; you press Send.
// Screen readers hear each result through one polite status line. Without script the card stays a picture
// (aria-hidden, inside the plane's role="img"), so no button is ever dead.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.MeetbellTryCard = api;
    api.start();
  }
})(this, function (root) {
  const SAY = {
    join: 'In Meetbell, Join now opens your meeting straight in Teams or Zoom. Get it to fly before your real meetings.',
    snooze: 'Snoozed. In Meetbell the plane comes back in 2 minutes.',
    late: 'Meetbell drafts “Running 5 minutes late” to the organizer. You press Send.'
  };
  const LABEL = { join: 'Join now', snooze: 'Snooze 2 min', late: 'Running late?' };

  // How the plane leaves and comes back: a climb to the right, or only a fade with reduced motion.
  function plan(reduce) {
    return reduce
      ? { leave: [{ opacity: 1 }, { opacity: 0 }], leaveMs: 250, back: [{ opacity: 0 }, { opacity: 1 }], backMs: 250, away: 2600 }
      : {
          leave: [{ transform: 'translate(0, 0) rotate(0deg)', opacity: 1 }, { transform: 'translate(40vw, -42vh) rotate(-9deg) scale(0.9)', opacity: 0 }],
          leaveMs: 1300,
          back: [{ opacity: 0, transform: 'translateX(-6vw)' }, { opacity: 1, transform: 'none' }],
          backMs: 700,
          away: 2400
        };
  }

  // The hero's filled button, which Join points to: a phone's "Send the link to my computer", a Mac's Mac App Store,
  // else the Microsoft Store (home.css decides which is filled, by the same tests).
  const PHONE = '(max-width: 759px) and (pointer: coarse)';
  function mainButton(phone, mac) {
    return phone ? '.sky-hero .send-btn' : mac ? '.sky-hero .alt' : '.sky-hero .btn';
  }

  function start() {
    const doc = root.document;
    const flight = doc.querySelector('.sky-hero .flight');
    const card = flight && flight.querySelector('.rcard');
    const phone = !!(root.matchMedia && root.matchMedia(PHONE).matches);
    const store = doc.querySelector(mainButton(phone, doc.documentElement.classList.contains('mac')));
    if (!flight || !card || !store || !card.animate) return;
    const reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const banner = flight.querySelector('.banner');

    // the plane stays a described picture; its card becomes a group of real buttons

    flight.removeAttribute('role');
    flight.removeAttribute('aria-label');
    const plane = flight.querySelector('.plane');
    if (plane) plane.alt = doc.documentElement.classList.contains('xmas') ? 'A little airliner in its Christmas colours' : 'A little airliner with Meetbell on its side';
    banner.removeAttribute('aria-hidden');
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'Try the reminder card');
    card.querySelectorAll('.tools').forEach((el) => el.setAttribute('aria-hidden', 'true'));
    const status = doc.createElement('p');
    status.className = 'sr-only';
    status.setAttribute('role', 'status');
    flight.parentNode.appendChild(status);
    const bubble = doc.createElement('p');
    bubble.className = 'try-bubble';
    bubble.setAttribute('aria-hidden', 'true');
    bubble.hidden = true;
    card.appendChild(bubble);
    const note = doc.createElement('p');
    note.className = 'try-note';
    note.setAttribute('aria-hidden', 'true');
    note.hidden = true;
    store.parentNode.after(note);

    let bubbleTimer = 0;
    const say = (text) => {
      status.textContent = '';
      root.setTimeout(() => (status.textContent = text), 50);
    };
    const show = (text) => {
      bubble.textContent = text;
      bubble.hidden = false;
      root.clearTimeout(bubbleTimer);
      bubbleTimer = root.setTimeout(() => (bubble.hidden = true), 4500);
      say(text);
    };

    const buttons = [];
    for (const kind of ['join', 'snooze', 'late']) {
      const span = card.querySelector(`.actions .${kind}`);
      if (!span) continue;
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = span.className;
      b.innerHTML = span.innerHTML;
      b.setAttribute('aria-label', `${LABEL[kind]} (try it)`);
      span.replaceWith(b);
      buttons.push(b);
      b.addEventListener('click', () => {
        if (kind !== 'join') return show(SAY[kind]);
        bubble.hidden = true;
        buttons.forEach((x) => (x.disabled = true));
        const p = plan(reduce);
        flight.animate(p.leave, { duration: p.leaveMs, easing: 'cubic-bezier(.4,0,.7,.4)', fill: 'forwards' });
        note.textContent = SAY.join;
        note.hidden = false;
        note.parentNode.classList.add('noting');
        say(SAY.join);
        store.classList.add('nudge');
        // on a wide screen the button is in view; on a phone it may be below, so the focus brings it (and the note) in
        store.focus({ preventScroll: root.innerWidth >= 600 });
        root.setTimeout(() => {
          flight.animate(p.back, { duration: p.backMs, easing: 'ease-out', fill: 'forwards' });
          buttons.forEach((x) => (x.disabled = false));
          store.classList.remove('nudge');
          note.hidden = true;
          note.parentNode.classList.remove('noting');
        }, p.leaveMs + p.away);
      });
    }
  }

  return { SAY, LABEL, PHONE, plan, mainButton, start };
});
