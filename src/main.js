import './style.css';
import { applyQuality, PRESETS } from './systems/QualitySettings.js';
import { ChristmasVillage } from './ChristmasVillage.js';

const loader = document.getElementById('loader');
const bar = document.getElementById('loader-bar');
const label = document.getElementById('loader-label');
const $ = (id) => document.getElementById(id);

// --- the interface the game talks to --------------------------------------------------------------
const HINTS = {
  overview: [['Drag', 'orbit'], ['Scroll', 'zoom to street level'], ['Right-drag', 'pan']],
  rink: [['Drag', 'orbit'], ['Scroll', 'zoom']],
  skate: [['WASD', 'skate'], ['Shift', 'faster'], ['Space', 'jump'], ['R', 'spin'], ['E', 'at the gate to step off']],
  explore: [['WASD', 'walk'], ['Shift', 'faster'], ['Space', 'jump'], ['Drag', 'look around'], ['E', 'interact']],
  firstPerson: [['Click', 'to look with the mouse'], ['Esc', 'releases it'], ['WASD', 'move'], ['E', 'interact']],
  cinematic: [['Any key', 'take control'], ['H', 'hide the interface']],
  seated: [['E', 'or move to stand up']],
  sledding: [['A D', 'steer'], ['S', 'brake']],
};
let hintTimer = 0;
let toastTimer = 0;

const ui = {
  hint(view, state) {
    if (app.film) return; // the films set their own line
    const key = state === 'seated' || (state === 'sledding' && view !== 'overview' && view !== 'rink') ? state : view;
    const parts = HINTS[key];
    const el = $('hint-line');
    if (!parts) return el.classList.remove('show');
    el.innerHTML = parts.map(([k, t]) => `<kbd>${k}</kbd>${t}`).join('<span class="sep"></span>');
    el.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.remove('show'), view === 'cinematic' ? 3500 : 7000);
  },
  /** a short line where the hints go (works during films too, where toasts are held back) */
  note(text) {
    const el = $('hint-line');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.remove('show'), 1800);
  },
  prompt(zone) {
    const el = $('prompt');
    if (!zone) return el.classList.remove('show');
    el.querySelector('.prompt-label').textContent = zone.label;
    el.querySelector('.prompt-sub').textContent = zone.sub ?? '';
    el.classList.toggle('info', !zone.action && !zone.key);
    el.classList.add('show');
  },
  toast(text) {
    if (app.film) return; // nothing pops up over a film
    const el = $('toast');
    // a discovery message shouldn't be replaced instantly by the next line
    if (this._hold && Date.now() < this._hold && !text.startsWith('✦')) {
      clearTimeout(this._queued);
      this._queued = setTimeout(() => this.toast(text), this._hold - Date.now());
      return;
    }
    if (text.startsWith('✦')) this._hold = Date.now() + 2600;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  },
  found(n, total, label) {
    $('collect-n').textContent = n;
    $('collect-total').textContent = total;
    // after the interaction's own line has been read
    setTimeout(() => this.toast(`✦ Found ${label}  ·  ${n} of ${total}`), 2700);
    document.body.classList.add('collect-flash');
    clearTimeout(this._flash);
    this._flash = setTimeout(() => document.body.classList.remove('collect-flash'), 4000);
  },
  /** Fade to warm dark, run `mid` while the screen is covered, fade back. */
  fade(mid) {
    const el = $('fade');
    el.classList.add('on');
    setTimeout(() => {
      mid();
      // give the room a couple of frames to draw before revealing it
      setTimeout(() => el.classList.remove('on'), 250);
    }, 470);
  },
    /** while a scenic flight plays: say where to, and that any key skips */
  flightHint(on, name) {
    const el = $('hint-line');
    if (!on) return el.classList.remove('show');
    el.innerHTML = `Flying to ${name}<span class="sep"></span><kbd>Any key</kbd>skip`;
    el.classList.add('show');
    clearTimeout(hintTimer);
  },
  // --- films (Stage 07) ---
  /** the title card at the end of the film */
  title(on) {
    $('film-title').classList.toggle('show', on && app.captions !== false);
  },
  /** a lower-third naming the place on screen (null hides it) */
  caption(text) {
    const el = $('caption');
    if (!text || app.captions === false) return el.classList.remove('show');
    el.textContent = text;
    el.classList.add('show');
  },
  /** a film (the opening or the Showcase) starts or ends */
  film(kind, on) {
    const body = document.body;
    body.classList.toggle('showcase', on && kind === 'showcase');
    body.classList.remove('paused', 'bar-pinned');
    if (!on) {
      this.title(false);
      this.caption(null);
      return;
    }
    // the Showcase starts clean (for recording): its strip appears only when the mouse moves
    if (kind === 'showcase') return;
    // the opening: how to skip it, and that a key brings the sound in (browsers wait for a gesture)
    const el = $('hint-line');
    const sound = app.audio && !app.audio.started ? '<span class="sep"></span><kbd>Any key</kbd>sound on' : '';
    el.innerHTML = `<kbd>Esc</kbd>skip the opening<span class="sep"></span><kbd>P</kbd>pause${sound}`;
    el.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.remove('show'), 6000);
  },
  inShop(on) {
    document.body.classList.toggle('in-shop', on);
  },
  view(view, state) {

    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    document.body.classList.toggle('cinematic', view === 'cinematic');
    document.body.classList.toggle('first-person', view === 'firstPerson');
    this.hint(view, state);
  },
};

// the Showcase strip shows while the mouse moves (and stays while paused, or pinned with H)
let barTimer = 0;
function flashBar() {
  document.body.classList.add('mouse-moved');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => document.body.classList.remove('mouse-moved'), 2400);
}

const app = new ChristmasVillage($('app'), {
  ui,
  onProgress: (text, pct) => {
    label.textContent = text;
    bar.style.width = `${pct}%`;
  },
});

app
  .init()
  .then(() => {
    bar.style.width = '100%';
    loader.classList.add('done');
    document.body.classList.add('ready');
    app.start();
    window.village = app; // handy for inspecting from the console
    setupControls();
  })
  .catch((err) => {
    console.error(err);
    label.textContent = 'Something went wrong while building the village. See the console.';
  });

function setupControls() {
  const modes = app.modes;
  const views = [...document.querySelectorAll('[data-view]')];
  if (!modes) {
    // no player character: only the free views
    views.forEach((b) => {
      if (!['overview', 'rink'].includes(b.dataset.view)) b.disabled = true;
    });
  }
  const setView = (v) => {
    if (modes) modes.setView(v);
    else {
      app.cameraController.setMode(v);
      ui.view(v);
    }
  };
  ui.view(modes?.view ?? 'overview');
  const c = app.shopInteriors?.collectibles;
  if (c) {
    $('collect-n').textContent = c.count;
    $('collect-total').textContent = c.total;
  }
  views.forEach((b) =>
    b.addEventListener('click', () => {
      setView(b.dataset.view);
      b.blur(); // keep Space for jumping, not for pressing this button again
    }),
  );
  // destinations: a menu above the dock, quick (fade) or scenic (flight) travel
  setupDestinations();
  setupFilms();
  setupSound();
  $('reset-view').addEventListener('click', (e) => {
    app.cameraController.resetView();
    e.currentTarget.blur();
  });

  // Hide UI for recording: H toggles; the faint "Show interface" button appears on mouse move
  const setHidden = (on) => {
    document.body.classList.toggle('ui-hidden', on);
    if (on) ui.toast('Interface hidden. Press H to bring it back');
    // the toast itself is hidden too, so show the reminder button briefly instead
    if (on) flashShowButton();
  };
  let moveTimer = 0;
  const flashShowButton = () => {
    document.body.classList.add('mouse-moved');
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => document.body.classList.remove('mouse-moved'), 2200);
  };
  window.addEventListener('mousemove', () => {
    if (document.body.classList.contains('showcase')) flashBar();
    else if (document.body.classList.contains('ui-hidden')) flashShowButton();
  });
  $('hide-ui').addEventListener('click', (e) => {
    setHidden(true);
    e.currentTarget.blur();
  });
  $('show-ui').addEventListener('click', (e) => {
    setHidden(false);
    e.currentTarget.blur();
  });

  // first person: look speed, and a dot in the middle while the mouse is captured
  $('look-speed').addEventListener('input', (e) => (app.cameraController.fp.sensitivity = +e.target.value));
  app.cameraController.onPointerLock = (on) => document.body.classList.toggle('pointer-locked', on);

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input')) return;
    if (e.code === 'KeyH') {
      // in the Showcase the interface is already gone: H keeps its control strip on screen instead
      if (document.body.classList.contains('showcase')) document.body.classList.toggle('bar-pinned');
      else setHidden(!document.body.classList.contains('ui-hidden'));
    }

    if (e.code === 'KeyV' && modes && modes.view !== 'cinematic') {
      const order = ['overview', 'rink', modes.state === 'skating' ? 'skate' : 'explore', 'firstPerson'];
      const i = order.indexOf(modes.view);
      setView(order[(i + 1) % order.length]);
    }
  });
}

// --- destinations menu -----------------------------------------------------------------------------
const ICONS = {
  rink: '<path d="M3 11.5c0-2.5 3.1-4.5 7-4.5s7 2 7 4.5-3.1 4.5-7 4.5-7-2-7-4.5z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.5 11.8c1.6.9 5.4.9 7 0" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  mug: '<path d="M4 8h9v4.5A3.5 3.5 0 0 1 9.5 16h-2A3.5 3.5 0 0 1 4 12.5V8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M13 9.5h1.3a1.8 1.8 0 0 1 0 3.6H13" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M7 3.5c-.6.8.6 1.4 0 2.3M10 3.5c-.6.8.6 1.4 0 2.3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  gift: '<rect x="3.5" y="8" width="13" height="8.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3 8h14M10 8v8.5M10 8c-1.5-3.5-4.5-3.5-4.5-1.5S8.5 8 10 8zm0 0c1.5-3.5 4.5-3.5 4.5-1.5S11.5 8 10 8z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  bread: '<path d="M3.5 12.5C3.5 9 6.4 6.5 10 6.5s6.5 2.5 6.5 6v1.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M7.5 9.5l1 2M10.5 9l.5 2.2M13 9.8l-.2 2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  flame: '<path d="M10 17c-3 0-5-2.1-5-4.8 0-3.2 2.6-4.4 3.3-8.2 2.7 1.6 3.4 3.6 3.4 5.4.9-.6 1.4-1.6 1.5-2.5 1.3 1.2 1.8 3.2 1.8 5.3 0 2.7-2 4.8-5 4.8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  tree: '<path d="M10 2.8l3.3 4.6h-1.8l3 4.2h-2l3 4.2H4.5l3-4.2h-2l3-4.2H6.7z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 15.8v1.7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  sled: '<path d="M2.5 13.5h12.2a2.6 2.6 0 0 0 2.6-2.6V9.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M4 10.5h10.5M6 10.5v3M12.5 10.5v3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M3 16.5l14-3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity=".6"/>',
  arch: '<path d="M3.5 17V10a6.5 6.5 0 0 1 13 0v7" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.5 17v-6.5a3.5 3.5 0 0 1 7 0V17" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="3.5" cy="12" r=".6" fill="currentColor"/><circle cx="16.5" cy="12" r=".6" fill="currentColor"/><circle cx="10" cy="3.5" r=".6" fill="currentColor"/>',
};

function setupDestinations() {
  const travel = app.travel;
  const btn = $('dest-btn');
  const menu = $('dest-menu');
  if (!travel) {
    btn.disabled = true;
    return;
  }
  const list = $('dest-list');
  list.innerHTML = travel.destinations
    .map(
      (d, i) => `<li>
        <button type="button" class="dest-go" data-dest="${d.id}">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">${ICONS[d.icon]}</svg>
          <span class="dest-name">${d.name}</span><kbd>${i + 1}</kbd>
        </button>${d.shop ? `<button type="button" class="dest-enter" data-enter="${d.id}" title="Go there and walk in">Enter</button>` : ''}
      </li>`,
    )
    .join('');
  const syncMode = () => menu.querySelectorAll('[data-travel]').forEach((b) => b.classList.toggle('active', b.dataset.travel === travel.mode));
  syncMode();
  const open = (on) => {
    if (on) {
      $('hint-line').classList.remove('show'); // the menu covers it
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add('open'));
    } else {
      menu.classList.remove('open');
      setTimeout(() => !menu.classList.contains('open') && (menu.hidden = true), 250);
    }
    btn.setAttribute('aria-expanded', String(on));
    btn.classList.toggle('active', on);
  };
  const isOpen = () => !menu.hidden && menu.classList.contains('open');
  const go = (id, enter = false) => {
    open(false);
    travel.go(id, { enter });
  };
  btn.addEventListener('click', (e) => {
    open(!isOpen());
    e.currentTarget.blur();
  });
  menu.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.travel) {
      travel.setMode(t.dataset.travel);
      syncMode();
    } else if (t.dataset.dest) go(t.dataset.dest);
    else if (t.dataset.enter) go(t.dataset.enter, true);
    t.blur();
  });
  // close when clicking elsewhere
  window.addEventListener('mousedown', (e) => {
    if (isOpen() && !e.target.closest('#dest-menu, #dest-btn')) open(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input')) return;
    if (e.code === 'KeyG' && !travel.busy) open(!isOpen());
    else if (e.code === 'Escape' && isOpen()) open(false);
    else if (isOpen() && /^Digit[1-9]$/.test(e.code)) {
      const d = travel.destinations[Number(e.code.slice(5)) - 1];
      if (d) go(d.id);
    }
  });
}

// --- popovers above the dock -----------------------------------------------------------------------
function popover(btn, menu) {
  const isOpen = () => !menu.hidden && menu.classList.contains('open');
  const open = (on) => {
    if (on) {
      $('hint-line').classList.remove('show');
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add('open'));
    } else {
      menu.classList.remove('open');
      setTimeout(() => !menu.classList.contains('open') && (menu.hidden = true), 250);
    }
    btn.setAttribute('aria-expanded', String(on));
    btn.classList.toggle('active', on);
  };
  btn.addEventListener('click', (e) => {
    open(!isOpen());
    e.currentTarget.blur();
  });
  window.addEventListener('mousedown', (e) => {
    if (isOpen() && !menu.contains(e.target) && !btn.contains(e.target)) open(false);
  });
  window.addEventListener('keydown', (e) => e.code === 'Escape' && isOpen() && open(false));
  return { open, isOpen };
}

// --- films: the opening and the Showcase -------------------------------------------------------------
function setupFilms() {
  const btn = $('film-btn');
  const director = app.director;
  if (!director || !app.modes) {
    btn.disabled = true;
    return;
  }
  const menu = popover(btn, $('film-menu'));
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  const syncFrame = () =>
    document.querySelectorAll('[data-frame]').forEach((b) => b.classList.toggle('active', b.dataset.frame === (app.film ? app.frameMode ?? 'landscape' : app.framePref ?? 'landscape')));
  const syncTitles = () => {
    const on = app.captions !== false;
    document.querySelectorAll('[data-titles]').forEach((b) => b.classList.toggle('active', (b.dataset.titles === 'on') === on));
    $('sc-titles').setAttribute('aria-pressed', String(on));
  };
  const setTitles = (on) => {
    app.captions = on;
    if (!on) {
      ui.title(false);
      ui.caption(null);
    } else if (app.film && director.t > (app.film === 'showcase' ? 54.5 : 34.4) && director.t < (app.film === 'showcase' ? 60 : 40)) ui.title(true);
    syncTitles();
  };
  const setFrame = (mode) => {
    app.framePref = mode;
    if (app.film) app.setFrame(mode); // live during a film; otherwise used when the next one starts
    syncFrame();
  };
  syncFrame();
  syncTitles();

  $('film-menu').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.film) {
      menu.open(false);
      app.playFilm(t.dataset.film);
      syncFrame();
    } else if (t.dataset.frame) setFrame(t.dataset.frame);
    else if (t.dataset.titles) setTitles(t.dataset.titles === 'on');
    else if (t.dataset.quality) {
      applyQuality(app, t.dataset.quality);
      syncQuality();
      ui.note(`Quality: ${PRESETS[app.qualityName].label}`);
    }
    t.blur();
  });
  const syncQuality = () => document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('active', b.dataset.quality === app.qualityName));
  syncQuality();

  // the Showcase strip
  const pause = () => {
    const paused = director.togglePause();
    document.body.classList.toggle('paused', paused);
    $('sc-play').setAttribute('aria-label', paused ? 'Play' : 'Pause');
    $('sc-play').title = paused ? 'Play (P)' : 'Pause (P)';
    if (!document.body.classList.contains('showcase')) ui.note(paused ? 'Paused · P to play' : 'Playing');
  };
  $('showcase-bar').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'sc-play') pause();
    else if (t.id === 'sc-replay') {
      director.replay();
      document.body.classList.remove('paused');
    } else if (t.id === 'sc-exit') director.stop(true);
    else if (t.id === 'sc-titles') setTitles(app.captions === false);
    else if (t.id === 'sc-music') toggleMusic();
    else if (t.id === 'sc-full') toggleFull();
    else if (t.dataset.frame) setFrame(t.dataset.frame);
    t.blur();
  });
  const syncMusic = () => $('sc-music').setAttribute('aria-pressed', String(!!app.audio?.settings.music));
  const toggleMusic = () => {
    if (!app.audio) return;
    app.audio.setMusic(!app.audio.settings.music);
    syncMusic();
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => ui.note('Full screen is not available here'));
  };
  syncMusic();
  app.audioListeners = [...(app.audioListeners ?? []), syncMusic];
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input')) return;
    if (app.film === 'showcase') toggleFull();
  });
  // keep the strip from interrupting: clicks on it are not "take control"
  const tick = () => {
    if (app.film === 'showcase') $('sc-time').textContent = `${fmt(director.t)} / ${fmt(director.duration)}`;
    requestAnimationFrame(tick);
  };
  tick();

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input')) return;
    if (e.code === 'KeyP' && director.playing) pause();
  });
}

// --- sound: music and effects, each with a volume --------------------------------------------------
function setupSound() {
  const audio = app.audio;
  const btn = $('sound-btn');
  if (!audio) {
    btn.disabled = true;
    return;
  }
  popover(btn, $('sound-menu'));
  const sync = () => {
    const s = audio.settings;
    $('music-on').setAttribute('aria-pressed', String(s.music));
    $('sound-on').setAttribute('aria-pressed', String(s.sound));
    $('music-vol').value = s.musicVolume;
    $('sound-vol').value = s.soundVolume;
    document.body.classList.toggle('sound-off', !s.music && !s.sound);
  };
  // (other controls, such as the Showcase strip's Music button, listen too)
  audio.onChange = (st) => {
    sync();
    for (const f of app.audioListeners ?? []) f(st);
  };
  sync();
  $('music-on').addEventListener('click', (e) => {
    audio.setMusic(!audio.settings.music);
    e.currentTarget.blur();
  });
  $('sound-on').addEventListener('click', (e) => {
    audio.setSound(!audio.settings.sound);
    e.currentTarget.blur();
  });
  $('music-vol').addEventListener('input', (e) => audio.setVolume('music', +e.target.value));
  $('sound-vol').addEventListener('input', (e) => audio.setVolume('sound', +e.target.value));
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyM' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target?.closest?.('input')) return;
    // the very first key also starts the sound: then M shouldn't immediately silence the music it brought in
    if (performance.now() - (audio.startedAt ?? 0) < 120) return ui.note('Sound on · M toggles the music');
    audio.setMusic(!audio.settings.music);
    ui.note(audio.settings.music ? 'Music on' : 'Music off');
  });
}
