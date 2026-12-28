import { get, label } from '../ui/dom.ts';
import { preferences } from '../ui/settings.ts';

/** Sample two ballistic arcs with an elastic landing, ending at the layout position. */
export function jump(): Keyframe[] {
  const keys: Keyframe[] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const first = t < 0.7;
    const u = first ? t / 0.7 : (t - 0.7) / 0.3;
    const height = (first ? 3.15 : 0.72) * 4 * u * (1 - u);
    const x = first ? 2.8 * (1 - u) : 0;
    const compression = Math.max(0, 1 - Math.abs(t - 0.7) * 22) * 0.23;
    keys.push({
      offset: t,
      translate: `${x * 100}% ${-height * 100}% ${x * 1.8}cqi`,
      rotate: `${-x * 43}deg`,
      scale: `${1 + compression} ${1 - compression}`,
    });
  }
  return keys;
}

// Values are milliseconds from the first frame. Also used by the motion guide.
export const timeline: Record<string, [number, number]> = {
  '.shell': [0, 740],
  '.wire path': [160, 550],
  '.artwork': [350, 710],
  '.titles': [640, 640],
  '.transport': [780, 670],
  '.play-slot': [1120, 1040],
  '.scrubber': [1820, 620],
  '.cursor-demo': [1910, 610],
  '.handles': [2220, 540],
  '.assembly': [1830, 360],
};
export const assemblyDuration = Math.max(
  ...Object.values(timeline).map(([delay, duration]) => delay + duration),
);

export function mountAssembly(scene: HTMLElement, persist = true) {
  const stage = get('.stage');
  const motion = get('#motion');
  const layers = get('#layers');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stopped = reduced.matches || preferences.read('motion') === 'paused';
  let animations: Animation[] = [];
  let speed = 1;
  const setSpeed = (rate: number) => {
    speed = rate;
    for (const animation of animations) animation.updatePlaybackRate(speed);
  };
  let entranceObserver: IntersectionObserver | undefined;

  function animate(selector: string, keys: Keyframe[], easing = 'cubic-bezier(.22,.9,.32,1)') {
    const [start, duration] = timeline[selector];
    const sequence = get(selector, scene).animate(keys, {
      delay: start,
      duration,
      easing,
      fill: 'backwards',
    });
    sequence.playbackRate = speed;
    animations.push(sequence);
  }
  function settle() {
    entranceObserver?.disconnect();
    animations.forEach((animation) => animation.cancel());
    animations = [];
  }
  function setLayers(open: boolean) {
    scene.classList.toggle('exploded', open);
    layers.setAttribute('aria-pressed', String(open));
    label(layers, open ? layers.dataset.join! : layers.dataset.layers!);
  }
  function update() {
    label(motion, stopped ? motion.dataset.resume! : motion.dataset.stop!);
    scene.classList.toggle('still', stopped);
    for (const item of animations) {
      if (stopped && item.playState === 'running') item.pause();
      else if (!stopped && item.playState === 'paused') item.play();
    }
  }
  function assemble() {
    settle();
    setLayers(false);
    if (!stage.animate) return;
    const entrance = (from: string): Keyframe[] => [
      { opacity: 0, translate: from, rotate: '-6deg', scale: 0.84 },
      { opacity: 1, translate: '0 0 0', rotate: '0deg', scale: 1 },
    ];
    animate('.shell', [
      { opacity: 0.08, translate: '4% 6% -16cqi', rotate: 'x 26deg' },
      { opacity: 1, translate: '0 0 0', rotate: 'x 0deg' },
    ]);
    animate('.wire path', [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 'ease-in-out');
    animate('.artwork', entrance('10% -24% 18cqi'));
    animate('.titles', entrance('-25% 6% 10cqi'));
    animate('.transport', entrance('14% 94% 8cqi'));
    animate('.play-slot', jump(), 'linear');
    animate('.scrubber', [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }]);
    animate('.cursor-demo', entrance('145% 230% 5cqi'));
    animate('.handles', [{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 0.62 }]);
    animate('.assembly', [{ scale: 1 }, { scale: 0.985, offset: 0.36 }, { scale: 1 }]);
  }
  layers.addEventListener('click', () => {
    settle();
    setLayers(!scene.classList.contains('exploded'));
  });
  motion.addEventListener('click', () => {
    stopped = !stopped;
    if (persist) preferences.save('motion', stopped ? 'paused' : 'playing');
    update();
  });
  get('#replay').addEventListener('click', () => {
    stopped = false;
    if (persist) preferences.save('motion', 'playing');
    update();
    assemble();
  });
  get('.transport').addEventListener('pointerdown', settle);
  get('.transport').addEventListener('focusin', settle);
  reduced.addEventListener('change', () => {
    stopped = reduced.matches || preferences.read('motion') === 'paused';
    if (stopped) settle();
    update();
  });
  const turn = (x = 0, y = 0) => {
    scene.style.setProperty('--yaw', `${x * 4}deg`);
    scene.style.setProperty('--pitch', `${-y * 5}deg`);
  };
  stage.addEventListener('pointermove', (e) => {
    if (stopped || e.pointerType !== 'mouse') return;
    const rect = stage.getBoundingClientRect();
    turn((e.clientX - rect.left) / rect.width - 0.5, (e.clientY - rect.top) / rect.height - 0.5);
  });
  stage.addEventListener('pointerleave', () => turn());
  update();
  const controls = {
    setSpeed,
    seek(time: number) {
      if (!animations.length) assemble();
      stopped = true;
      update();
      for (const a of animations) {
        a.pause();
        a.currentTime = time;
      }
    },
    reset() {
      settle();
      setLayers(false);
      speed = 1;
      stopped = reduced.matches || preferences.read('motion') === 'paused';
      turn();
      update();
      if (!stopped) assemble();
    },
  };
  if (stopped) return controls;
  // Start the sequence on first view, including narrow screens where the player sits below the fold.
  const rect = stage.getBoundingClientRect();
  const threshold = 0.5;
  const visible = Math.min(rect.bottom, innerHeight) - Math.max(0, rect.top);
  if (visible >= rect.height * threshold || !('IntersectionObserver' in window)) {
    assemble();
  } else {
    entranceObserver = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= threshold && !stopped) assemble();
      },
      { threshold },
    );
    entranceObserver.observe(stage);
  }
  return controls;
}
