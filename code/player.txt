import { createSound } from './audio.ts';
import { duration, formatTime, tracks } from './tracks.ts';
import { get, label } from '../ui/dom.ts';

/** Use the audio clock as the only source of truth during playback. */
export function mountPlayer(scene: HTMLElement) {
  const play = get<HTMLButtonElement>('#listen');
  const seek = get<HTMLInputElement>('#playhead');
  const name = get('.track-name');
  const timer = get('.timer');
  const artwork = get('.cover');
  const waveform = get<SVGUseElement>('.scrubber use', scene);
  const stops = scene.querySelectorAll<SVGStopElement>('#playback-progress stop');
  let lastSecond = -1;
  let track = 0;
  let offset = 0;
  let sound: ReturnType<typeof createSound> | undefined;
  let frame = 0;

  function sync() {
    cancelAnimationFrame(frame);
    const playing = sound?.playing ?? false;
    const seconds = sound?.position ?? offset;
    const elapsed = Math.floor(seconds);
    if (elapsed !== lastSecond) {
      lastSecond = elapsed;
      seek.setAttribute('aria-valuetext', formatTime(elapsed) + ' / ' + formatTime(duration));
      timer.textContent = formatTime(duration - elapsed);
    }
    seek.valueAsNumber = seconds;
    for (const stop of stops) stop.offset.baseVal = seconds / duration;
    if (playing) frame = requestAnimationFrame(sync);
    if (scene.classList.contains('playing') !== playing) {
      scene.classList.toggle('playing', playing);
      label(play, playing ? play.dataset.pause! : play.dataset.play!);
    }
  }

  function pause() {
    sound?.mute();
    sync();
  }

  async function toggle() {
    if (sound?.playing) return pause();
    try {
      if (!sound) {
        sound = createSound();
        sound.tune(track);
        sound.seek(offset);
      }
      const started = sound.play();
      sync();
      await started;
    } catch {
      // Leave the artwork and track navigation usable if audio is disabled.
      play.disabled = true;
      seek.disabled = true;
    }
    sync();
  }

  function change(step: number) {
    track = (track + step + tracks.length) % tracks.length;
    offset = 0;
    scene.dataset.track = String(track);
    sound?.tune(track);
    name.textContent = name.dataset.tracks ? JSON.parse(name.dataset.tracks)[track] : tracks[track];
    waveform.setAttribute('href', '#wave-' + track);
    if (artwork.animate && !scene.classList.contains('still')) {
      artwork.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 380 });
      name.animate(
        [
          { opacity: 0, translate: '0 .4em' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 350, easing: 'ease-out' },
      );
    }
    sync();
  }

  play.addEventListener('click', toggle);
  get('#previous').addEventListener('click', () => change(-1));
  get('#next').addEventListener('click', () => change(1));
  seek.addEventListener('input', () => {
    offset = seek.valueAsNumber;
    sound?.seek(offset);
    sync();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('pagehide', pause);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && sound?.playing) pause();
    }).observe(scene);
  }
}
