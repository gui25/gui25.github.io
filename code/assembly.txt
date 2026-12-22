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

export function mountAssembly(scene: HTMLElement) {
  const stage = get('.stage');
  const motion = get('#motion');
  const layers = get('#layers');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stopped = reduced.matches || preferences.read('motion') === 'paused';
  let animations: Animation[] = [];
  let entranceObserver: IntersectionObserver | undefined;

  function animate(
    selector: string,
    keys: Keyframe[],
    start: number,
    duration: number,
    easing = 'cubic-bezier(.22,.9,.32,1)',
  ) {
    animations.push(
      get(selector, scene).animate(keys, { delay: start, duration, easing, fill: 'backwards' }),
    );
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
    animate(
      '.shell',
      [
        { opacity: 0.08, translate: '4% 6% -16cqi', rotate: 'x 26deg' },
        { opacity: 1, translate: '0 0 0', rotate: 'x 0deg' },
      ],
      0,
      740,
    );
    animate(
      '.wire path',
      [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
      160,
      550,
      'ease-in-out',
    );
    animate('.artwork', entrance('10% -24% 18cqi'), 350, 710);
    animate('.titles', entrance('-25% 6% 10cqi'), 640, 640);
    animate('.transport', entrance('14% 94% 8cqi'), 780, 670);
    animate('.play-slot', jump(), 1120, 1040, 'linear');
    animate(
      '.scrubber',
      [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
      1820,
      620,
    );
    animate('.cursor-demo', entrance('145% 230% 5cqi'), 1910, 610);
    animate(
      '.handles',
      [{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 0.62 }],
      2220,
      540,
    );
    animate('.assembly', [{ scale: 1 }, { scale: 0.985, offset: 0.36 }, { scale: 1 }], 1830, 360);
  }
  layers.addEventListener('click', () => {
    settle();
    setLayers(!scene.classList.contains('exploded'));
  });
  motion.addEventListener('click', () => {
    stopped = !stopped;
    preferences.save('motion', stopped ? 'paused' : 'playing');
    update();
  });
  get('#replay').addEventListener('click', () => {
    stopped = false;
    preferences.save('motion', 'playing');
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
  if (stopped) return;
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
}
