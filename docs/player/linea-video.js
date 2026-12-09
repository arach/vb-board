// Linea video player (<linea-video>), vendored from Linea's site (public/site-video.js).
// Reusable Linea hosted video player (<linea-video> + [data-site-player]).
// Progressive enhancement: keeps native <video controls> as the no-script fallback,
// then upgrades any <linea-video> element (or legacy [data-site-player]) with
// consistent Broad Nib editorial controls across all lineareads.com pages.

const SPEEDS = [1, 1.25, 1.5, 2];

const clock = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const iconSvg = (name) => {
  const paths = {
    play: '<path fill="currentColor" d="M5 3.5 16 10 5 16.5Z"/>',
    pause: '<path fill="currentColor" d="M5 4h3.2v12H5zm6.8 0H15v12h-3.2z"/>',
    replay: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M4.5 10a5.5 5.5 0 1 0 1.6-3.9L4 8.2M4 4.2v4h4"/>',
    sound: '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M9 4.5 5.2 7.5H2.5v5h2.7L9 15.5zm3.3 2.7a4 4 0 0 1 0 5.6m2.5-8.1a7.4 7.4 0 0 1 0 10.6"/>',
    muted: '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M9 4.5 5.2 7.5H2.5v5h2.7L9 15.5zm3.5 3 5 5m0-5-5 5"/>',
    cc: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M8.7 8.4a1.8 1.8 0 1 0 0 3.2m5.1-3.2a1.8 1.8 0 1 0 0 3.2"/>',
    fullscreen: '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M7 3.5H3.5V7m9.5-3.5h3.5V7m0 6v3.5H13m-6 0H3.5V13"/>',
    exitFullscreen: '<path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M3.5 7H7V3.5m9.5 3.5H13V3.5m0 13V13h3.5M7 16.5V13H3.5"/>',
  };
  return `<svg viewBox="0 0 20 20" aria-hidden="true">${paths[name] || ''}</svg>`;
};

function enhanceLegacySitePlayer(player) {
  if (player.dataset.lineaVideoReady === 'true') return;
  const video = player.querySelector('video');
  const controls = player.querySelector('[data-player-controls]');
  const play = controls?.querySelector('[data-play]');
  const seek = controls?.querySelector('[data-seek]');
  const time = controls?.querySelector('[data-time]');
  const sound = controls?.querySelector('[data-sound]');
  const captions = controls?.querySelector('[data-captions]');
  const fullscreen = controls?.querySelector('[data-fullscreen]');
  const status = controls?.querySelector('[data-player-status]');
  if (!(video && controls && play && seek && time && sound && captions && fullscreen && status)) return;

  player.dataset.lineaVideoReady = 'true';
  const fallbackDuration = Number(video.dataset.duration || seek.max || 61.5);
  const update = () => {
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : fallbackDuration;
    seek.max = String(duration);
    seek.value = String(video.currentTime);
    seek.style.setProperty('--played', `${duration ? (video.currentTime / duration) * 100 : 0}%`);
    seek.setAttribute('aria-valuetext', `${clock(video.currentTime)} of ${clock(duration)}`);
    time.textContent = `${clock(video.currentTime)} / ${clock(duration)}`;
    play.textContent = video.ended ? 'Replay →' : video.paused ? 'Play →' : 'Pause';
    play.setAttribute('aria-label', video.ended ? 'Replay film' : video.paused ? 'Play film' : 'Pause film');
    sound.textContent = video.muted ? 'Sound off' : 'Sound on';
    sound.setAttribute('aria-label', video.muted ? 'Unmute film' : 'Mute film');
    sound.setAttribute('aria-pressed', String(video.muted));
  };
  const togglePlay = async () => {
    status.textContent = '';
    if (!video.paused) { video.pause(); return; }
    if (video.ended) video.currentTime = 0;
    try { await video.play(); } catch { status.textContent = 'Playback unavailable. Try again or download the film below.'; }
  };
  play.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);
  video.tabIndex = 0;
  if (!video.getAttribute('aria-label') && !video.getAttribute('aria-labelledby')) {
    video.setAttribute('aria-label', 'Linea film. Press Space to play or pause, or arrow keys to seek.');
  }
  video.addEventListener('keydown', (event) => {
    if (event.key === ' ' || event.key === 'k') { event.preventDefault(); void togglePlay(); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      video.currentTime = Math.max(0, Math.min(video.duration || fallbackDuration, video.currentTime + (event.key === 'ArrowRight' ? 5 : -5)));
    }
  });
  seek.addEventListener('input', () => { video.currentTime = Number(seek.value); update(); });
  sound.addEventListener('click', () => { video.muted = !video.muted; update(); });
  const track = video.textTracks[0];
  if (track) {
    track.mode = 'hidden';
    captions.addEventListener('click', () => {
      const showing = track.mode !== 'showing';
      track.mode = showing ? 'showing' : 'hidden';
      captions.setAttribute('aria-pressed', String(showing));
      captions.textContent = showing ? 'Captions on' : 'Captions';
    });
  } else {
    captions.hidden = true;
  }
  fullscreen.hidden = !(player.requestFullscreen || video.webkitEnterFullscreen);
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (player.requestFullscreen) await player.requestFullscreen();
      else video.webkitEnterFullscreen();
    } catch { status.textContent = 'Fullscreen is unavailable in this browser.'; }
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement === player ? 'Exit fullscreen' : 'Fullscreen ↗';
  });
  for (const event of ['loadedmetadata', 'timeupdate', 'play', 'pause', 'ended', 'volumechange', 'durationchange']) {
    video.addEventListener(event, update);
  }
  video.addEventListener('error', () => { status.textContent = 'The film could not load. Try again or download it below.'; });
  video.controls = false;
  controls.hidden = false;
  update();
}

export class LineaVideoElement extends HTMLElement {
  connectedCallback() {
    if (this._initialized) return;
    this._initialized = true;

    let video = this.querySelector('video');
    if (!video) {
      video = document.createElement('video');
      video.playsInline = true;
      video.preload = this.getAttribute('preload') || 'metadata';
      const poster = this.getAttribute('poster');
      if (poster) video.poster = poster;
      const src = this.getAttribute('src');
      if (src) {
        const source = document.createElement('source');
        source.src = src;
        source.type = 'video/mp4';
        video.append(source);
      }
      const captionsSrc = this.getAttribute('captions');
      if (captionsSrc) {
        const track = document.createElement('track');
        track.kind = 'captions';
        track.src = captionsSrc;
        track.srclang = 'en';
        track.label = 'English';
        video.append(track);
      }
      this.append(video);
    }

    const title = this.getAttribute('title') || video.dataset.title || 'Linea video';
    const isSilent = this.hasAttribute('silent') || video.dataset.audio === 'none';
    const playCta = this.getAttribute('play-label') || 'Watch demo';
    const fallbackDuration = Number(this.getAttribute('duration') || video.dataset.duration || 0);

    const shell = document.createElement('div');
    shell.className = 'lv-shell';
    shell.dataset.state = 'paused';

    const stage = document.createElement('div');
    stage.className = 'lv-stage';

    const overlay = document.createElement('button');
    overlay.type = 'button';
    overlay.className = 'lv-overlay';
    overlay.setAttribute('aria-label', `Play ${title}`);
    overlay.innerHTML = `<span class="lv-overlay-badge"><span class="lv-overlay-icon">${iconSvg('play')}</span><span>${playCta}</span></span>`;

    const bar = document.createElement('div');
    bar.className = 'lv-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', `Playback controls for ${title}`);
    bar.innerHTML = `
      <div class="lv-scrubber">
        <input class="lv-seek" type="range" min="0" max="${fallbackDuration || 100}" step="0.1" value="0" aria-label="Seek ${title}">
      </div>
      <div class="lv-toolbar">
        <div class="lv-left">
          <button type="button" class="lv-btn" data-lv-play data-primary aria-label="Play ${title}">${iconSvg('play')}<span>Play</span></button>
          <span class="lv-time" data-lv-time>0:00${fallbackDuration ? ` / ${clock(fallbackDuration)}` : ''}</span>
        </div>
        <div class="lv-right">
          <button type="button" class="lv-btn" data-lv-speed aria-label="Playback speed">1×</button>
          <button type="button" class="lv-btn" data-lv-sound aria-label="Mute ${title}" aria-pressed="false">${iconSvg('sound')}<span>Sound</span></button>
          <button type="button" class="lv-btn" data-lv-captions aria-label="Toggle captions" aria-pressed="false">${iconSvg('cc')}<span>CC</span></button>
          <button type="button" class="lv-btn" data-lv-fullscreen aria-label="Enter fullscreen">${iconSvg('fullscreen')}<span>Fullscreen</span></button>
        </div>
      </div>
      <p class="lv-status" data-lv-status role="status" aria-live="polite"></p>
    `;

    video.parentNode.insertBefore(shell, video);
    stage.append(video, overlay);
    shell.append(stage, bar);

    const playBtn = bar.querySelector('[data-lv-play]');
    const seek = bar.querySelector('[data-lv-seek], .lv-seek');
    const timeEl = bar.querySelector('[data-lv-time]');
    const speedBtn = bar.querySelector('[data-lv-speed]');
    const soundBtn = bar.querySelector('[data-lv-sound]');
    const captionsBtn = bar.querySelector('[data-lv-captions]');
    const fsBtn = bar.querySelector('[data-lv-fullscreen]');
    const statusEl = bar.querySelector('[data-lv-status]');

    if (isSilent) {
      video.muted = true;
      soundBtn.hidden = true;
    }

    const getDuration = () => (Number.isFinite(video.duration) && video.duration > 0 ? video.duration : fallbackDuration);
    let lastPlayState = null;
    let lastMuted = null;

    const sync = () => {
      const duration = getDuration();
      const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
      seek.max = String(duration || 100);
      seek.value = String(current);
      seek.style.setProperty('--played', `${pct}%`);
      seek.setAttribute('aria-valuetext', `${clock(current)} of ${clock(duration)}`);
      timeEl.textContent = duration > 0 ? `${clock(current)} / ${clock(duration)}` : clock(current);

      const playing = !video.paused && !video.ended;
      const nextState = playing ? 'playing' : video.ended ? 'ended' : 'paused';
      if (nextState !== lastPlayState) {
        lastPlayState = nextState;
        shell.dataset.state = nextState;
        const label = playing ? 'Pause' : video.ended ? 'Replay' : 'Play';
        playBtn.innerHTML = `${iconSvg(playing ? 'pause' : video.ended ? 'replay' : 'play')}<span>${label}</span>`;
        playBtn.setAttribute('aria-label', `${label} ${title}`);
        overlay.querySelector('.lv-overlay-badge span:last-child').textContent = video.ended ? 'Replay demo' : playCta;
      }

      if (!isSilent && video.muted !== lastMuted) {
        lastMuted = video.muted;
        soundBtn.innerHTML = `${iconSvg(video.muted ? 'muted' : 'sound')}<span>${video.muted ? 'Muted' : 'Sound'}</span>`;
        soundBtn.setAttribute('aria-pressed', String(video.muted));
        soundBtn.setAttribute('aria-label', video.muted ? `Unmute ${title}` : `Mute ${title}`);
      }
    };

    const togglePlay = async () => {
      statusEl.textContent = '';
      if (!video.paused && !video.ended) {
        video.pause();
        return;
      }
      if (video.ended) video.currentTime = 0;
      try {
        await video.play();
      } catch {
        statusEl.textContent = 'Playback unavailable in this browser. Try opening the video directly.';
      }
    };

    overlay.addEventListener('click', togglePlay);
    playBtn.addEventListener('click', togglePlay);
    video.addEventListener('click', togglePlay);

    seek.addEventListener('input', () => {
      video.currentTime = Number(seek.value);
      sync();
    });

    speedBtn.addEventListener('click', () => {
      const idx = SPEEDS.indexOf(video.playbackRate);
      const next = SPEEDS[(idx + 1) % SPEEDS.length];
      video.playbackRate = next;
      speedBtn.textContent = `${next}×`;
      speedBtn.setAttribute('aria-pressed', String(next !== 1));
    });

    soundBtn.addEventListener('click', () => {
      video.muted = !video.muted;
      sync();
    });

    const hasTrack = video.querySelector('track[kind="captions"], track[kind="subtitles"]');
    const syncCaptions = () => {
      const track = video.textTracks?.[0];
      if (!track) {
        captionsBtn.hidden = !hasTrack;
        return;
      }
      const showing = track.mode === 'showing';
      captionsBtn.setAttribute('aria-pressed', String(showing));
      captionsBtn.hidden = false;
    };
    if (video.textTracks?.[0]) {
      video.textTracks[0].mode = 'hidden';
      syncCaptions();
    } else if (!hasTrack) {
      captionsBtn.hidden = true;
    }
    captionsBtn.addEventListener('click', () => {
      const track = video.textTracks?.[0];
      if (!track) return;
      track.mode = track.mode === 'showing' ? 'hidden' : 'showing';
      syncCaptions();
    });

    fsBtn.hidden = !(shell.requestFullscreen || video.webkitEnterFullscreen);
    fsBtn.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement === shell) await document.exitFullscreen();
        else if (shell.requestFullscreen) await shell.requestFullscreen();
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      } catch {
        statusEl.textContent = 'Fullscreen is unavailable in this browser.';
      }
    });
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === shell;
      fsBtn.innerHTML = `${iconSvg(active ? 'exitFullscreen' : 'fullscreen')}<span>${active ? 'Exit' : 'Fullscreen'}</span>`;
      fsBtn.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);

    video.tabIndex = 0;
    video.addEventListener('keydown', (event) => {
      if (event.key === ' ' || event.key === 'k') { event.preventDefault(); void togglePlay(); }
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const dur = getDuration();
        video.currentTime = Math.max(0, Math.min(dur || video.currentTime + 5, video.currentTime + (event.key === 'ArrowRight' ? 5 : -5)));
      } else if (event.key === 'm' && !isSilent) {
        video.muted = !video.muted;
        sync();
      } else if (event.key === 'c' && video.textTracks?.[0]) {
        video.textTracks[0].mode = video.textTracks[0].mode === 'showing' ? 'hidden' : 'showing';
        syncCaptions();
      } else if (event.key === 'f' && !fsBtn.hidden) {
        fsBtn.click();
      }
    });

    for (const eventName of ['loadedmetadata', 'timeupdate', 'play', 'pause', 'ended', 'volumechange', 'durationchange', 'ratechange']) {
      video.addEventListener(eventName, sync);
    }
    video.addEventListener('loadedmetadata', syncCaptions);
    video.addEventListener('error', () => {
      statusEl.textContent = 'This video could not load. Please try again.';
    });

    video.controls = false;
    sync();
  }
}

if (!customElements.get('linea-video')) {
  customElements.define('linea-video', LineaVideoElement);
}

for (const legacy of document.querySelectorAll('[data-site-player]')) {
  enhanceLegacySitePlayer(legacy);
}
