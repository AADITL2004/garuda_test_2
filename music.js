/* Background music for the whole story.
   The story pages play inside an iframe on this page, so the music never stops when the story moves
   from one page to the next.
   The track streams (it is long, so it isn't loaded into memory all at once) and loops with no gap:
   two players take turns, and the next one starts from the beginning while the current one is
   finishing, with a short crossfade between them. */
(function () {
  const script = document.currentScript;
  const SRC = script.dataset.src;          // the mp3
  const VOLUME = 0.6;                      // 0 to 1
  const FADE_IN = 2.5;                     // seconds, the very first start
  const XFADE = 2;                         // seconds of overlap at the loop point

  const frame = document.getElementById('story');

  // which page to show: index.html#p=screen3.html opens screen 3, otherwise the home page
  const m = location.hash.match(/^#p=(.+)$/);
  const first = m ? decodeURIComponent(m[1]) : 'home.html';
  frame.src = /^[\w-]+\.html(#[\w-]*)?$/.test(first) ? first : 'home.html';

  // keep the address bar pointing at the current page, so a refresh comes back to it
  frame.addEventListener('load', () => {
    const w = frame.contentWindow, d = frame.contentDocument;
    const page = w.location.pathname.split('/').pop() + w.location.hash;
    history.replaceState(null, '', page === 'home.html' ? location.pathname + location.search : '#p=' + encodeURIComponent(page));
    document.title = d.title;
    w.focus();                              // so the arrow keys reach the story straight away
    listen(d);
  });

  /* ---- the music ---- */
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !SRC) return;
  const ctx = new AC();
  const master = ctx.createGain(); master.gain.value = VOLUME; master.connect(ctx.destination); // the mute button below sets this
  const decks = [0, 1].map(i => {
    const el = new Audio(); el.preload = i === 0 ? 'auto' : 'none'; el.src = SRC;
    const g = ctx.createGain(); g.gain.value = 0;
    ctx.createMediaElementSource(el).connect(g); g.connect(master);
    return { el, g };
  });
  let cur = 0, started = false, handing = false;

  function fade(g, to, secs) {
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(to, t + secs);
  }
  function start() {
    if (started) return;
    started = true;
    const d = decks[cur];
    d.el.play().then(() => fade(d.g, 1, FADE_IN), () => { started = false; });
    decks[1 - cur].el.preload = 'auto';
  }
  // near the end of the track, the other player starts from the top and the two crossfade
  function watch() {
    const d = decks[cur], dur = d.el.duration;
    if (!started || handing || !isFinite(dur) || d.el.currentTime < dur - XFADE - .05) return;
    handing = true;
    const next = decks[1 - cur];
    next.el.currentTime = 0;
    next.el.play().then(() => {
      fade(next.g, 1, XFADE); fade(d.g, 0, XFADE);
      setTimeout(() => { d.el.pause(); d.el.currentTime = 0; handing = false; }, XFADE * 1000 + 150);
      cur = 1 - cur;
    }, () => { handing = false; });
  }
  decks.forEach(d => {
    d.el.addEventListener('timeupdate', watch);
    // a safety net: if a player ever reaches its end anyway, carry straight on with the other
    d.el.addEventListener('ended', () => { if (decks[cur] === d) { handing = false; d.el.currentTime = d.el.duration; watch(); } });
  });
  setInterval(watch, 100);

  // browsers only let sound start after the visitor clicks, taps or presses a key,
  // so the music starts on the first one (on this page or inside the story)
  function unlock() {
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    start();
  }
  function listen(target) {
    ['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => target.addEventListener(ev, unlock, true));
  }
  listen(document);
  // if the browser already allows sound, start straight away
  if (ctx.state === 'running') start();

  /* ---- the music button, top right, styled like the home button ---- */
  const NOTE = '<path d="M9 17V5l11-2v12"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="17.5" cy="15" r="2.5"/>';
  const style = document.createElement('style');
  style.textContent = `
    .music-btn { position: fixed; z-index: 20; top: max(16px, calc(env(safe-area-inset-top, 0px) + 12px)); right: max(16px, calc(env(safe-area-inset-right, 0px) + 12px));
      width: 46px; height: 46px; border-radius: 50%; border: 3px solid #fff7e6; box-sizing: border-box; padding: 0;
      background: #9b2a2a; color: #fff7e6; cursor: pointer; display: grid; place-items: center;
      transition: transform .25s cubic-bezier(.3,1.7,.5,1); -webkit-tap-highlight-color: transparent; }
    .music-btn:hover, .music-btn:focus-visible { transform: scale(1.12); }
    .music-btn:focus-visible { outline: 3px solid #fff7e6; outline-offset: 4px; }
    .music-btn svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
    @media (orientation: landscape) and (max-height: 520px) { .music-btn { width: 38px; height: 38px; } }
    @media (prefers-reduced-motion: reduce) { .music-btn { transition: none; } }`;
  document.head.appendChild(style);
  const btn = document.createElement('button');
  btn.className = 'music-btn'; btn.type = 'button';
  document.body.appendChild(btn);
  let muted = false;
  try { muted = localStorage.getItem('garuda-music-muted') === '1'; } catch (e) {}
  function setMuted(m) {
    muted = m;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(m ? 0 : VOLUME, t + .4);
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${NOTE}${m ? '<path d="M3 3l18 18"/>' : ''}</svg>`;
    btn.setAttribute('aria-label', m ? 'Turn the music on' : 'Mute the music');
    btn.setAttribute('aria-pressed', m ? 'true' : 'false');
    btn.title = m ? 'Music off' : 'Music on';
    try { localStorage.setItem('garuda-music-muted', m ? '1' : '0'); } catch (e) {}
  }
  master.gain.value = muted ? 0 : VOLUME;
  setMuted(muted);
  btn.addEventListener('click', () => {
    setMuted(!muted);
    const w = frame.contentWindow; if (w) w.focus(); // the arrow keys keep working in the story
  });

  // a handle for later settings
  window.storyMusic = { ctx, master, decks, get playing() { return started; }, get muted() { return muted; }, setMuted, VOLUME };
})();
