// Shared by the Studio preview and the portable, script-free site export.
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const number = (i) => String(i).padStart(2, '0');
const link = (value) => {
  try {
    if (typeof value !== 'string' || !/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value))
      return '';
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? esc(u.href) : '';
  } catch {
    return '';
  }
};

// Each illustration is generated locally. Keep IDs unique across the document.
function art(kind, i) {
  const k = 'p' + i;
  const gradients = `<defs>
    <linearGradient id="${k}a" x1="0" y1="0" x2=".88" y2="1">
      <stop stop-color="white"/><stop offset=".16" stop-color="var(--a)"/>
      <stop offset=".43" stop-color="#20172d"/><stop offset=".67" stop-color="var(--a)"/>
      <stop offset=".89" stop-color="#ffe7cb"/><stop offset="1" stop-color="#482338"/>
    </linearGradient>
    <linearGradient id="${k}b" x2="1" y2=".6">
      <stop stop-color="#b3f6ff"/><stop offset=".34" stop-color="#7965fb"/>
      <stop offset=".68" stop-color="#ffb6e6"/><stop offset="1" stop-color="var(--a)"/>
    </linearGradient>
    <radialGradient id="${k}c">
      <stop stop-color="#fff7de"/><stop offset=".46" stop-color="var(--a)"/>
      <stop offset="1" stop-color="var(--a)" stop-opacity="0"/>
    </radialGradient></defs>`;
  const a = `url(#${k}a)`,
    b = `url(#${k}b)`,
    c = `url(#${k}c)`;
  const shapes = {
    signature: () => `<circle cx="430" cy="300" r="375" fill="${c}" opacity=".19"/>
      <g transform="translate(400 302) rotate(-32)" fill="#130f17" stroke="${a}" stroke-width="4">
      ${series(86, (n) => `<ellipse rx="108" ry="181" transform="translate(${n * 5 - 212} ${Math.round(Math.sin(n / 13) * 77)}) rotate(${n * 3})"/>`)}</g>`,
    monograph: () => `<rect width="800" height="600" fill="#222122"/>
      <g fill="none" stroke="var(--a)" stroke-width="4" transform="rotate(-12 400 300)">
      ${series(74, (n) => `<path d="M-150 ${550 - n * 8} Q160 ${-580 + n * 16} 405 ${245 + n * 4} T950 ${-70 + n * 11}"/>`)}</g>`,
    obsidian: () => `<rect width="800" height="600" fill="#08080c"/>
      <circle cx="400" cy="300" r="370" fill="${c}"/>
      <circle cx="400" cy="294" r="164" fill="#090910" stroke="${a}" stroke-width="2"/>
      <path d="M0 379H800V600H0Z" fill="#08080c"/>
      <g stroke="${c}">${series(53, (n) => `<path stroke-width="${(n % 3) + 1}" d="M${37 + ((n * 237) % 220)} ${380 + n * 4}h${510 - ((n * 123) % 145)}"/>`)}</g>
      ${series(70, (n) => `<circle cx="${(n * 359) % 800}" cy="${(n * n * 173) % 356}" r="${n % 4 === 0 ? 1.5 : 0.7}" fill="white"/>`)}`,
    canvas: () => `<rect width="800" height="600" fill="#fbe6ac"/>
      <circle cx="685" cy="220" r="251" fill="#ab9bfd"/>
      <g transform="rotate(-32 360 320)" fill="var(--a)">
      ${series(9, (n) => `<ellipse cx="323" cy="306" rx="92" ry="328" transform="rotate(${20 * n} 323 306)"/>`)}</g>
      <circle cx="322" cy="303" r="98" fill="#161511"/>
      <g fill="#ffead4" transform="translate(568 394) rotate(27)">
      ${series(12, (n) => `<rect x="-15" y="-160" width="30" height="320" transform="rotate(${n * 15})"/>`)}</g>`,
    structure: () => `<rect width="800" height="600" fill="#1629cb"/>
      <g fill="none" stroke="#ffffff40">${series(21, (n) => `<path d="M${n * 40} 0v600 M0 ${n * 40}h800"/>`)}</g>
      <g stroke="white" stroke-width="2">${series(11, (n) => `<path fill="${n === 7 ? 'var(--a)' : '#1629cb'}" d="M${120 + n * 8} ${442 - n * 29}l195 -104 270 88 -195 104Z"/>`)}</g>
      <path fill="none" stroke="white" stroke-dasharray="8 6" d="M120 30v540M665 30v540M10 154h780M10 442h780"/>`,
    console: () => `<g stroke="var(--a)" stroke-width="1.8" fill="#07100f">
      ${series(52, (n) => `<path d="M0 ${181 + n * 6} q177 76 258 ${-60 + n * 3} t190 -8 t200 12 L800 ${180 + n * 6}V600H0Z"/>`)}</g>
      <path stroke="#99ffd4" fill="none" stroke-width="3" d="M30 90v-40h40M730 50h40v40M30 510v40h40M730 550h40v-40"/>`,
    prism: () => `<circle cx="330" cy="250" r="358" fill="${b}" opacity=".3"/>
      <g fill="${b}" stroke="white" stroke-width="2" fill-opacity=".57">
      ${series(22, (n) => `<rect x="204" y="102" width="390" height="390" rx="99" transform="rotate(${n * 3} 400 300) translate(${n * 7 - 74} ${n * 2 - 23})"/>`)}</g>`,
    essence: () => `<circle cx="400" cy="295" r="253" fill="#edece5"/>
      <circle cx="400" cy="242" r="122" fill="var(--a)"/>
      <g stroke="#28382c" fill="none" stroke-width="3">
      ${series(28, (n) => `<path d="M88 ${350 + n * 4} Q225 ${217 + n * 6} 400 ${350 + n * 6} T712 ${350 + n * 4}"/>`)}</g>`,
  };
  return `<svg aria-hidden="true" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice">${gradients}${shapes[kind]()}</svg>`;
}
const styles = {
  signature: `
    body{background:radial-gradient(ellipse at 91% 12%,color-mix(in srgb,var(--a) 9%,transparent),transparent 35rem),#101011;color:#faf9f7}
    h1:after{content:".";color:var(--a)}
    .lead{padding-block:5vw;gap:0}
    .role:before{content:"❯_";color:var(--a);margin-inline-end:.8em}
    .card{padding:1rem;background:#ffffff08;border:1px solid var(--line);border-radius:1.4rem}
    .card .media{border-radius:.7rem}
  `,
  monograph: `
    body{background:#f6f2e7;color:#241c16;font-family:Georgia,serif}
    header{border-bottom:4px double}
    .lead{grid-template-columns:2fr 1fr;align-items:end;gap:3vw}
    h1{font-size:clamp(3rem,10vw,10rem);font-weight:400;font-style:italic}
    .intro{border-inline-start:4px solid var(--a);padding-inline-start:1.5rem}
    .lead .media{aspect-ratio:4/5;border-radius:50% 50% 0 0}
    h2{font:italic 2.3rem Georgia,serif;text-transform:none;letter-spacing:-.04em}
    .items{grid-template-columns:1.45fr 1fr}
    .card:first-child{grid-row:span 2}
    .card:first-child .media{aspect-ratio:1/1}
    .card:first-child h3{font-size:2.5rem}
    .card:not(:first-child){display:grid;grid-template-columns:1fr 1.2fr;gap:1rem;border-top:1px solid;padding-top:1rem}
    .card:not(:first-child) h3{margin-top:0}
  `,
  obsidian: `
    body{background:#08080c;color:#fff8ec}
    .lead{display:flex;flex-direction:column-reverse;text-align:center;gap:0;padding-top:0}
    .lead .media{width:min(100%,55rem);aspect-ratio:2.2;mask-image:linear-gradient(transparent,#000 12%,#000 80%,transparent)}
    .intro{display:grid;justify-items:center}
    h1{font:400 clamp(2.5rem,8vw,8rem)/1.08 Georgia,serif;letter-spacing:.04em;text-transform:uppercase}
    .items{grid-template-columns:1fr}
    .card{display:grid;grid-template-columns:1.5fr 1fr;align-items:center;gap:5vw;border-bottom:1px solid var(--line);padding-block:2rem}
    .card:nth-child(even){grid-template-columns:1fr 1.5fr}
    .card:nth-child(even) .media{order:1}
    h3{font:2.5rem Georgia,serif}
  `,
  canvas: `
    body{background:#fff9ef;color:#211c1b}
    header,.lead,.lower,footer{border:0}
    .lead{grid-template-columns:1fr 1.12fr;gap:5vw}
    .lead .media{order:-1;transform:rotate(-4deg);box-shadow:7px 8px;border:2px solid;border-radius:4rem}
    h1{font-weight:900;letter-spacing:-.08em}
    .role,.skill{background:#e0d6fd;border:2px solid;border-radius:2rem;display:inline-block;padding:.7em 1em}
    .items{gap:2rem}
    .card{background:#f8e7a3;padding:1.25rem;border:2px solid;border-radius:1.7rem;box-shadow:5px 5px}
    .card:nth-child(3n+2){background:#e9d8ff}
    .card:nth-child(3n){background:#d7f3cd}
    .media{border-radius:.85rem}
  `,
  structure: `
    body{color:#151515;background:#f4f5f6}
    header{border-bottom:4px solid}
    .lead{grid-template-columns:1.25fr 1fr;align-items:start}
    .role{border-top:.5rem solid var(--a);padding-block-start:.75rem}
    h1{font-weight:900;text-transform:uppercase;letter-spacing:-.075em}
    .items{grid-template-columns:1fr;gap:0;counter-reset:cases}
    .card{display:grid;grid-template-columns:1fr 2fr 5fr;gap:3vw;padding-block:1.25rem;border-top:2px solid}
    .card:before{counter-increment:cases;content:counter(cases,decimal-leading-zero);font-size:clamp(2rem,5vw,5rem);line-height:1;color:#1629cb;letter-spacing:-.06em}
    h3{font-size:clamp(1.6rem,4vw,4rem);margin:0}
    h2{text-transform:uppercase}
  `,
  console: `
    body{background:#07100f;color:#ccffe6;font-family:ui-monospace,monospace}
    header,.lead,.lower,footer{border-color:#85fcc94f;border-block-end-style:dashed}
    .lead{gap:0;padding-block:2rem}
    .lead .media{order:-1}
    h1{font-size:clamp(2.1rem,5.5vw,6rem);letter-spacing:-.055em}
    h1:after{content:"_";color:var(--a)}
    h2:before,.role:before{content:"> ";color:#9affbe}
    .items{grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}
    .card{display:grid;grid-template-columns:1fr 2fr;align-items:center;gap:1rem;border:1px solid #85fcc94f;padding:1rem}
    h3{margin:0}
    .skill{border-radius:0}
  `,
  prism: `
    body{color:#231833;background:radial-gradient(ellipse at 8% 18%,#ffdaca,transparent 38%),radial-gradient(ellipse at 94% 32%,#bcb5ff,transparent 43%),#e8e7fa}
    header,.card,.lead{background:#ffffff65;border:1px solid white;box-shadow:0 18px 50px #492f9012;border-radius:2rem;padding:clamp(1rem,3vw,3rem)}
    header{margin:1rem auto 2rem;border-radius:1.5rem;padding:1.2rem}
    .lead{gap:0;grid-template-columns:1.28fr 1fr}
    .media{border-radius:1.5rem}
    .items{grid-template-columns:1fr 1fr}
    .card:first-child{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:3vw;align-items:center}
    .card:first-child h3{font-size:2.5rem}
  `,
  essence: `
    body{background:#fff;color:#23312b}
    header,footer{border:0}
    .lead{display:flex;flex-direction:column-reverse;text-align:center;gap:2rem;max-width:48rem;margin:auto}
    .lead .media{width:clamp(10rem,24vw,20rem);aspect-ratio:1;border-radius:50%}
    .bio{margin-inline:auto}
    h1,h3{font-family:Georgia,serif;font-weight:400;letter-spacing:-.04em}
    h1{font-size:clamp(3rem,6.5vw,6.5rem)}
    .items{grid-template-columns:1fr 1fr;gap:5vw}
    .card:nth-child(even){margin-block-start:5vw}
    .card .media{aspect-ratio:5/4}
    .lower,h2{text-align:center}
    ul{justify-content:center}
  `,
};

const shared = `
*{box-sizing:border-box;min-width:0}
html{scroll-padding:1rem}
body{margin:0;overflow-wrap:anywhere;font:1rem/1.55 Arial,Helvetica,sans-serif;--line:color-mix(in srgb,currentColor 20%,transparent)}
main,header,footer{width:min(89%,84rem);margin-inline:auto}
a{color:inherit;text-decoration:none}
a:hover,a:hover h3{text-decoration:underline;text-underline-offset:.2em}
a:focus-visible{outline:3px solid currentColor;outline-offset:5px}
header,footer,nav,.brand{display:flex;align-items:center;flex-wrap:wrap;gap:1.3rem}
header,footer{justify-content:space-between;padding-block:1.4rem;border:0;border-block-end:1px solid var(--line);font-size:.925rem}
.brand{font-weight:bold;letter-spacing:-.035em;font-size:1.2rem;gap:.6rem}
.brand:before{content:'';display:inline-block;background:var(--a);width:1.4rem;height:1.4rem;clip-path:polygon(0 0,100% 0,100% 60%,66% 60%,66% 34%,34% 34%,34% 100%,0 100%)}
nav a{display:inline-block;padding-block:.45rem}
.lead{display:grid;align-items:center;grid-template-columns:1fr 1fr;gap:4vw;padding-block:clamp(2.2rem,7vw,8rem)}
.media{width:100%;aspect-ratio:4/3;overflow:hidden}
.media>*{display:block;width:100%;height:100%;object-fit:cover}
.role,h2{font:600 .86rem/1.5 ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase}
h1,h2,h3,p,ul{margin:0}
h1{font-size:clamp(2.75rem,7.3vw,7.25rem);line-height:1.04;letter-spacing:-.065em;margin-block:.24em;text-wrap:balance}
.bio{font-size:clamp(1rem,1.5vw,1.2rem);max-width:47ch;white-space:pre-line}
h2{margin-block-end:1.5rem}
h3{font-size:1.5rem;line-height:1.15;letter-spacing:-.035em;margin-block:.85em .4em}
p{opacity:.86}
.items{display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))}
.card{display:block}
.card .media{aspect-ratio:3/2}
.lower,footer{border:0;border-top:1px solid var(--line);padding-block:2.5rem}
.lower{margin-top:4rem}
ul{display:flex;flex-wrap:wrap;gap:.6rem;padding:0;list-style:none}
.skill{border:1px solid var(--line);border-radius:2em;padding:.5em 1em}
footer a{font-size:clamp(1.2rem,3vw,3rem);letter-spacing:-.03em}
footer h2{margin:0}
footer p{margin-top:.6rem;max-width:47ch;white-space:pre-line}
:lang(ar),:lang(fa),:lang(he),:lang(hi),:lang(th),:lang(bn){letter-spacing:normal!important;line-height:1.5!important;text-transform:none}
`;

// Apply only the requested composition so the default keeps the theme's own layout.
// Reset structural choices (including asymmetric theme selectors), not its palette.
const heroBase = `
.lead{display:grid;max-width:none;align-items:center;text-align:start;gap:4vw}
.lead .intro{display:block;justify-items:normal}
.lead .bio{margin-inline:0}
.lead .media{width:100%;aspect-ratio:4/3;order:0;transform:none;mask-image:none}
`;
const heroes = {
  split: `@media(min-width:701px){.lead{grid-template-columns:1fr 1fr}}`,
  reverse: `.lead .media{order:-1}
    @media(min-width:701px){.lead{grid-template-columns:1fr 1fr}}`,
  center: `
    .lead{grid-template-columns:1fr;text-align:center;justify-items:center;gap:1.5rem}
    .lead .bio{margin-inline:auto}
    .lead .media{order:-1;width:clamp(10rem,24vw,21rem);aspect-ratio:1;border-radius:50%}
  `,
  banner: `
    .lead{grid-template-columns:1fr;gap:2rem}
    .lead .media{aspect-ratio:2.8;max-height:32rem;border-radius:.5rem;box-shadow:none}
    @media(min-width:880px){
      .lead .intro{display:grid;grid-template-columns:3fr 2fr;column-gap:3vw;align-items:end}
      .lead .role{grid-column:1/-1;justify-self:start}
      .lead .bio{padding-bottom:1.6vw}
    }
    @media(max-width:580px){.lead .media{aspect-ratio:1.6}}
  `,
  text: `
    .lead{grid-template-columns:1fr;padding-block:clamp(3rem,9vw,9rem)}
    .lead h1{font-size:clamp(2.75rem,11.8vw,11rem);line-height:1.04}
    .lead .bio{font-size:clamp(1.125rem,2.2vw,2rem);max-width:50ch}
  `,
  poster: `
    .lead{display:grid;grid-template-columns:1fr;isolation:isolate;position:relative;overflow:hidden;
      min-height:clamp(25rem,50vw,45rem);align-items:end;padding:clamp(1.35rem,4vw,4rem);
      margin-block:2rem 3rem;background:#131315;color:#fff}
    .lead .media,.lead:after{position:absolute;inset:0;height:100%;max-height:none;
      border:0;border-radius:0;box-shadow:none;pointer-events:none;z-index:-2}
    .lead:after{content:"";z-index:-1;background:linear-gradient(180deg,#0001,#000b 64%,#000e)}
    .lead .role{background:#121214;color:white;display:inline-block;padding:.55em .9em;box-shadow:none;border:0}
    .lead h1{color:white;text-shadow:0 .03em .32em #0009}
    .lead .bio{opacity:1}
  `,
};
const gridBase = `
.items{gap:clamp(1.4rem,2.6vw,2.75rem)}
.items .card:nth-child(n){display:block;margin:0;grid-area:auto;align-items:center}
.items .card:nth-child(n):before{content:none}
.items .card:nth-child(n) .media{aspect-ratio:3/2;order:0}
.items .card:nth-child(n) h3{font-size:clamp(1.3rem,2vw,2rem);margin:.7em 0 .35em}
`;
const grids = {
  cards: `.items{grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))}`,
  list: `
    .items{grid-template-columns:1fr;gap:0}
    .items .card:nth-child(n){display:grid;grid-template-columns:clamp(4.5rem,22vw,18rem) 1fr;
      gap:clamp(1rem,3vw,3rem);padding-block:1.4rem;border:0;border-radius:0;box-shadow:none;
      background:none;border-top:1px solid var(--line);padding-inline:0}
    .items .card:nth-child(n) h3{margin-top:0}
    @media(max-width:540px){.items .card:nth-child(n){align-items:start}
      .items .card:nth-child(n) .media{aspect-ratio:1}}
  `,
  mosaic: `
    @media(min-width:701px){
      .items{grid-template-columns:repeat(3,minmax(0,1fr))}
      .items .card:nth-child(4n+1),.items .card:nth-child(4n){grid-column:span 2}
      .items .card:nth-child(4n+1):last-child,.items .card:nth-child(4n+3):last-child{grid-column:1/-1}
      .items .card:nth-child(n) .media{aspect-ratio:auto;height:clamp(14rem,28vw,24rem)}
    }
  `,
  stack: `
    .items{grid-template-columns:1fr;gap:clamp(2rem,6vw,6rem)}
    .items .card:nth-child(n) .media{aspect-ratio:2.1}
    @media(min-width:701px){
      .items .card:nth-child(n)>div:last-child{display:grid;grid-template-columns:1fr 1fr;gap:2rem;align-items:baseline;padding-block:1rem}
      .items .card:nth-child(n) h3{margin:0;font-size:clamp(2rem,3.7vw,3.5rem)}
    }
  `,
  compact: `
    .items{grid-template-columns:1fr;counter-reset:project;gap:0}
    .items .card:nth-child(n){display:grid;grid-template-columns:auto 1fr;gap:1rem;
      padding:1.2rem 0;border:0;border-radius:0;border-block-start:1px solid var(--line);box-shadow:none;background:none}
    .items .card:nth-child(n):before{counter-increment:project;content:counter(project,decimal-leading-zero);
      color:inherit;font:1rem ui-monospace,monospace;opacity:.75;align-self:baseline}
    .items .card:nth-child(n) h3{margin:0}
    @media(min-width:701px){.items .card:nth-child(n)>div:last-child{
      display:grid;grid-template-columns:2fr 3fr;align-items:baseline;gap:2rem}}
  `,
  gallery: `
    .items{grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:.8rem}
    .items .card:nth-child(n){display:grid;align-content:end;isolation:isolate;position:relative;
      min-height:clamp(21rem,34vw,35rem);padding:1.4rem;color:white;background:#151519;overflow:hidden}
    .items .card:nth-child(n) .media,.items .card:nth-child(n):after{
      position:absolute;inset:0;width:100%;height:100%;border-radius:0;z-index:-2}
    .items .card:nth-child(n):after{content:"";background:linear-gradient(#0001,#0005 26%,#000d 78%);z-index:-1}
    .items .card:nth-child(n)>div:last-child{background:linear-gradient(transparent,#000a 1.25rem);
      padding:1.25rem 1.4rem 1.4rem;margin:-1.25rem -1.4rem -1.4rem}
    .items .card:nth-child(n) p{opacity:1}
  `,
};
const movement = `
@media(prefers-reduced-motion:no-preference) and (hover:hover){
  a.card .media>*{transition:transform .45s cubic-bezier(.22,.67,.31,1)}
  a.card h3 span{display:inline-block;transition:transform .25s ease}
  a.card:is(:hover,:focus-visible) .media>*{transform:scale(1.045)}
  a.card:is(:hover,:focus-visible) h3 span{transform:translate(.13em,-.13em)}
}
`;
function layout(options, key, base) {
  return typeof key === 'string' && Object.hasOwn(options, key) ? base + options[key] : '';
}

export function renderSite(data) {
  const theme =
    typeof data.theme === 'string' && Object.hasOwn(styles, data.theme) ? data.theme : 'signature';
  const accent =
    typeof data.accent === 'string' && /^#[\da-f]{6}$/i.test(data.accent) ? data.accent : '#ff7038';
  const lang =
    typeof data.lang === 'string' && /^[a-z]{2,3}(?:-[\da-z]{2,8})*$/i.test(data.lang)
      ? data.lang
      : 'en';
  const dir = /^(ar|he|fa|ur|dv|ps|yi)(-|$)/i.test(lang) ? 'rtl' : 'ltr';
  const name = esc(data.name);
  const labels = data.labels || {};
  const projects = Array.isArray(data.projects) ? data.projects.filter(Boolean) : [];
  const skills = Array.isArray(data.skills) ? data.skills.filter(Boolean) : [];
  const email = /^[^\s@<>?&#%:"/\\]+@[^\s@<>?&#%:"/\\]+\.[^\s@<>?&#%:"/\\]+$/.test(data.email)
    ? esc(data.email)
    : '';
  const media = (src, i) => {
    const valid =
      typeof src === 'string' &&
      /^data:image\/(?:jpeg|png|webp);base64,[a-z\d+/]+={0,2}$/i.test(src);
    const kinds = [
      'prism',
      'structure',
      'canvas',
      'essence',
      'signature',
      'monograph',
      'console',
      'obsidian',
    ].filter((id) => id !== theme);
    return `<div class="media">${valid ? `<img src="${esc(src)}" alt=""${i ? ' loading="lazy"' : ''}>` : art(i ? kinds[(i - 1) % kinds.length] : theme, i)}</div>`;
  };

  const cards = projects
    .map((p, i) => {
      const url = link(p.url);
      const heading = esc(p.title) || number(i + 1);
      const content = `${data.grid === 'compact' ? '' : media(p.image, i + 1)}<div><h3>${heading}${url ? ' <span aria-hidden="true">↗</span>' : ''}</h3><p>${esc(p.description)}</p></div>`;
      return url
        ? `<a class="card" href="${url}" rel="noopener noreferrer" target="_blank">${content}</a>`
        : `<article class="card">${content}</article>`;
    })
    .join('');
  const contents = {
    projects: cards
      ? `<section id="projects"><h2>${esc(labels.projects || 'Projects')}</h2><div class="items">${cards}</div></section>`
      : '',
    skills: skills.length
      ? `<section id="skills" class="lower"><h2>${esc(labels.skills || 'Skills')}</h2><ul>${skills.map((s) => `<li class="skill">${esc(s)}</li>`).join('')}</ul></section>`
      : '',
  };
  const sections = (
    data.skillsFirst === true ? ['skills', 'projects'] : ['projects', 'skills']
  ).filter((id) => contents[id]);
  const nav = [...sections, ...(email ? ['contact'] : [])]
    .map((id) => `<a href="#${id}">${esc(labels[id] || id)}</a>`)
    .join('');
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name}${data.role ? ' — ' + esc(data.role) : ''}</title>
<meta name="description" content="${esc(data.bio)}">
<style>
:root{--a:${accent}}
${shared}
${styles[theme]}
@media(max-width:700px){
  header,nav{gap:.75rem}
  nav{font-size:.85rem}
  .lead,.items,.items .card:nth-child(n){grid-template-columns:1fr;gap:1.2rem}
  .lead{padding-block:2rem}
  .lead .media{max-width:100%;margin-inline:auto}
  body .items .card .media{order:0}
  body .items .card h3{font-size:1.5rem}
  .card:nth-child(even){margin:0}
  .lead .media{max-height:100vw}
  h1{font-size:clamp(2.15rem,10.5vw,4.2rem)}
  .lower{margin-top:2rem}
}
${layout(heroes, data.hero, heroBase)}
${layout(grids, data.grid, gridBase)}
${data.motion === false ? '' : movement}
.lower + #projects{padding-top:2rem}
@media print{body{background:white;color:black}nav{display:none}.card,.lead{break-inside:avoid}}
</style></head>
<body>
<header><a class="brand" href="#home">${name}</a>${nav ? `<nav>${nav}</nav>` : ''}</header>
<main id="home">
<section class="lead">
  <div class="intro">
    <div class="role" data-edit="role">${esc(data.role)}</div>
    <h1 data-edit="name">${name}</h1>
    <p class="bio" data-edit="bio">${esc(data.bio)}</p>
  </div>
  ${data.hero === 'text' ? '' : media(data.image, 0)}
</section>
${sections.map((id) => contents[id]).join('')}
</main>
${email ? `<footer id="contact"><div><h2>${esc(data.contactTitle ?? (labels.contact || 'Contact'))}</h2>${data.contactText ? '<p>' + esc(data.contactText) + '</p>' : ''}</div><a href="mailto:${email}">${email} ↗</a></footer>` : ''}
</body></html>`;
}
