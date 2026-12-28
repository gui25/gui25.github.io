// The Studio and the developer catalog consume the same literal, non-executable stories.
// No imports are needed to enumerate the catalog in Node or during a static build.
export const stories = [];
const field = (key, en, pt, value, type = 'text') => ({ key, label: [en, pt], value, type });
function add(category, id, en, pt, description, options = {}) {
  stories.push({ category, id, name: [en, pt], description, ...options });
}
const layout = (category, id, en, pt, selector, extra = {}) =>
  add(
    category,
    id,
    en,
    pt,
    ['Uses the current page’s content and theme.', 'Usa o conteúdo e o tema da página atual.'],
    { selector, ...extra },
  );
const block = (id, en, pt, body, extra = {}) =>
  add(
    'content',
    id,
    en,
    pt,
    [
      'Insert this block and edit its content on the page.',
      'Insira o bloco e edite o conteúdo na página.',
    ],
    { body, ...extra },
  );
const variant = (en, pt, body) => ({ name: [en, pt], body });
const pick = (en, pt, selector) => ({ name: [en, pt], selector });

for (const [id, en, pt] of [
  ['colors', 'Color tokens', 'Cores do tema'],
  ['typography', 'Typography', 'Tipografia'],
  ['spacing', 'Spacing', 'Espaçamento'],
  ['surfaces', 'Borders and elevation', 'Bordas e sombras'],
])
  add('foundations', id, en, pt, [
    'Inspect the active design tokens at this viewport.',
    'Confira os valores do tema neste tamanho de tela.',
  ]);

layout('elements', 'button', 'Action button', 'Botão de ação', '.actions .primary', {
  section: 'intro',
  fields: [field('text', 'Preview label', 'Texto de prévia', '')],
  variants: [
    pick('Primary', 'Primário', '.actions .primary'),
    pick('Secondary', 'Secundário', '.actions .secondary'),
    pick('Browse', 'Ver mais', '.browse a'),
  ],
});
layout('elements', 'icon', 'Icons', 'Ícones', '.technologies', { section: 'tech' });
layout('elements', 'badge', 'Tags', 'Etiquetas', '.story-tags', { section: 'portfolio' });
layout('elements', 'link', 'Navigation links', 'Links de navegação', '.list-links', {
  route: 'portfolio',
});
layout('elements', 'input', 'Search field', 'Campo de busca', '.list-filter label', {
  route: 'blog',
});
layout('elements', 'theme-switch', 'Theme switch', 'Seletor de tema', '.theme-button');
layout('components', 'header', 'Navigation', 'Navegação', 'header');
layout('components', 'footer', 'Footer', 'Rodapé', 'footer');
layout('components', 'project-card', 'Project card', 'Card de projeto', '#portfolio .story', {
  section: 'portfolio',
  variants: [
    pick('Standard', 'Padrão', '#portfolio .story'),
    pick('Featured', 'Destaque', '.hero-project'),
    pick('Next project', 'Próximo projeto', '#portfolio .story:nth-child(2)'),
  ],
});
layout('components', 'article-card', 'Article card', 'Card de artigo', '#blog .story', {
  section: 'blog',
});
layout('components', 'job-card', 'Experience card', 'Card de experiência', '.position', {
  section: 'experience',
});
layout('components', 'filters', 'Search and filters', 'Busca e filtros', '.listing', {
  route: 'portfolio',
});
layout('components', 'language-menu', 'Language menu', 'Menu de idiomas', '.locale-button');
for (const [id, en, pt, selector] of [
  ['intro', 'Introduction', 'Apresentação', '.hero'],
  ['tech', 'Skills', 'Habilidades', '#tech'],
  ['experience', 'Experience', 'Experiência', '#experience'],
  ['portfolio', 'Projects', 'Projetos', '#portfolio'],
  ['blog', 'Articles', 'Artigos', '#blog'],
  ['about', 'About', 'Sobre', '#about'],
  ['contact', 'Contact', 'Contato', '#contact'],
])
  layout('sections', id, en, pt, selector, { section: id });

function preview(type, settings = {}) {
  const attrs = Object.keys(settings).length
    ? ' settings="' + encodeURIComponent(JSON.stringify(settings)) + '"'
    : '';
  return '<LivePreview type="' + type + '"' + attrs + ' />';
}
for (const [type, en, pt, fields, alt] of [
  [
    'web-audio',
    'Web Audio player',
    'Player Web Audio',
    [
      field('artist', 'Artist', 'Artista', 'Studio'),
      field('track1', 'First track', 'Primeira faixa', 'Studio'),
      field('accent', 'Accent', 'Destaque', '#ff743d', 'color'),
    ],
    { accent: '#4385ff', artist: 'Profolio' },
  ],
  [
    'studio',
    'Profile editor',
    'Editor de perfil',
    [field('name', 'Name', 'Nome', 'Profolio Kit'), field('role', 'Role', 'Função', 'Designer')],
    { role: 'Developer' },
  ],
  ['themes', 'Theme lab', 'Laboratório de temas', [], { mode: 'light' }],
  [
    'i18n',
    'Translations',
    'Traduções',
    [field('language', 'Locale', 'Idioma', 'pt-BR')],
    { language: 'ar' },
  ],
  [
    'fluid-grid',
    'Fluid grid',
    'Grade fluida',
    [field('columns', 'Columns', 'Colunas', '3'), field('gap', 'Gap', 'Espaçamento', '16')],
    { columns: '2' },
  ],
  [
    'button',
    'Button builder',
    'Construtor de botão',
    [field('cta', 'Label', 'Rótulo', 'Studio'), field('radius', 'Radius', 'Raio', '12')],
    { radius: '30' },
  ],
  [
    'motion',
    'Animation timeline',
    'Linha de animação',
    [field('time', 'Time', 'Tempo', '0')],
    { time: '500' },
  ],
]) {
  add(
    'interactive',
    type === 'button' ? 'button-builder' : type,
    en,
    pt,
    [
      'A live demonstration with its own controls.',
      'Uma demonstração ao vivo com controles próprios.',
    ],
    {
      body: preview(type),
      preview: type,
      fields,
      variants: [
        variant('Default', 'Padrão', preview(type)),
        variant('Alternative', 'Alternativa', preview(type, alt)),
      ],
      alt,
    },
  );
}
for (const [id, en, pt, tag, key, initial, min, max, step] of [
  ['grid-lab', 'Grid control', 'Controle de grade', 'GridLab', 'columns', 4, 2, 6, 1],
  ['button-lab', 'Corner radius', 'Raio dos cantos', 'ButtonLab', 'radius', 14, 0, 40, 1],
  [
    'motion-lab',
    'Motion control',
    'Controle de movimento',
    'MotionLab',
    'duration',
    600,
    100,
    1800,
    50,
  ],
]) {
  const body = (n) => '<' + tag + ' ' + key + '="' + n + '" />';
  const fields = [
    field(
      key,
      en + ' (' + min + '–' + max + ')',
      pt + ' (' + min + '–' + max + ')',
      String(initial),
    ),
  ];
  if (tag === 'MotionLab') fields.push(field('accent', 'Accent', 'Destaque', '#3ad5bb', 'color'));
  add(
    'interactive',
    id,
    en,
    pt,
    ['Drag the slider to test the value.', 'Arraste o controle para testar o valor.'],
    {
      body: body(initial),
      fields,
      lab: { key, tag, min, max, step, initial },
      variants: [
        [initial, 'Default', 'Padrão'],
        [min, 'Minimum', 'Mínimo'],
        [max, 'Maximum', 'Máximo'],
      ].map(([n, e, p]) => variant(e, p, body(n))),
    },
  );
}

const literal = (text) =>
  String(text)
    .slice(0, 600)
    .replace(/[\r\n]+/g, ' ')
    .replace(/[!-/:-@[-`{-~]/g, '\\$&');
for (const [id, en, pt, prefix, value, suffix = ''] of [
  ['paragraph', 'Paragraph', 'Parágrafo', '', 'Profolio Kit'],
  ['heading', 'Heading', 'Título', '## ', 'Profolio Kit'],
  ['quote', 'Quote', 'Citação', '> ', 'Less, but better.'],
  ['callout', 'Callout', 'Destaque', '<Callout>\n\n', 'Profolio Kit', '\n\n</Callout>'],
])
  block(id, en, pt, prefix + literal(value) + suffix, {
    fields: [field('text', 'Text', 'Texto', value)],
    prefix,
    suffix,
  });
block('divider', 'Divider', 'Divisor', '---');
block('list', 'List', 'Lista', '- Design\n- Code', {
  variants: [
    variant('Bullets', 'Marcadores', '- Design\n- Code'),
    variant('Numbers', 'Numerada', '1. Design\n2. Code'),
    variant('Tasks', 'Tarefas', '- [x] Design\n- [ ] Code'),
  ],
});
block('code', 'Code', 'Código', '```css\n.grid { display: grid; }\n```', {
  variants: [
    variant('CSS', 'CSS', '```css\n.grid { display: grid; }\n```'),
    variant('JavaScript', 'JavaScript', '```js\nconst grid = [1, 2, 3];\n```'),
  ],
});
block(
  'table',
  'Table',
  'Tabela',
  '| Token | px |\n| --- | ---: |\n| XS | 4 |\n| S | 8 |\n| M | 16 |',
);
block('image', 'Image', 'Imagem', '![Grid](/covers/fluid-grid.svg)', {
  variants: ['fluid-grid', 'button', 'motion'].map((key, i) =>
    variant(
      ['Grid', 'Button', 'Motion'][i],
      ['Grade', 'Botão', 'Movimento'][i],
      '![' + key + '](/covers/' + key + '.svg)',
    ),
  ),
});
function portfolio(kind, title, rows) {
  const data = encodeURIComponent(JSON.stringify([title, rows]));
  return '<PortfolioBlock kind="' + kind + '" data="' + data + '" />';
}
for (const [id, en, pt, rows] of [
  [
    'columns',
    'Columns',
    'Colunas',
    [
      ['Design', 'Figma'],
      ['Code', 'TypeScript'],
    ],
  ],
  [
    'metrics',
    'Metrics',
    'Métricas',
    [
      ['Languages', '30'],
      ['Themes', '2'],
    ],
  ],
  [
    'timeline',
    'Timeline',
    'Linha do tempo',
    [
      ['01', 'Design'],
      ['02', 'Code'],
      ['03', 'QA'],
    ],
  ],
  [
    'accordion',
    'Accordion',
    'Acordeão',
    [
      ['UI', 'User interface'],
      ['UX', 'User experience'],
    ],
  ],
  ['toc', 'Table of contents', 'Sumário automático', []],
  [
    'demo',
    'Project demo',
    'Demonstração web',
    [['Profolio Kit', 'https://profolio-kit.vercel.app/']],
  ],
  [
    'github',
    'GitHub repository',
    'Repositório GitHub',
    [['Profolio Kit', 'https://github.com/gui25/profolio-kit']],
  ],
  [
    'figma',
    'Figma link',
    'Link do Figma',
    [['Figma Community', 'https://www.figma.com/community']],
  ],
  ['video', 'Video link', 'Link de vídeo', [['YouTube', 'https://www.youtube.com/']]],
]) {
  const fields = [field('title', 'Title', 'Título', '')];
  if (rows.length === 1) fields.push(field('url', 'URL', 'URL', rows[0][1]));
  block(id, en, pt, portfolio(id, '', rows), { rows, fields });
}
for (const [id, en, pt, description, rows] of [
  [
    'terminal',
    'Animated terminal',
    'Terminal animado',
    [
      'Replay a short transcript. Commands are only displayed.',
      'Reproduza uma sessão simulada. Os comandos são apenas texto.',
    ],
    [
      ['npm run build', '30 locales · 12 articles'],
      ['npm run preview', 'Ready ✓'],
    ],
  ],
  [
    'layers',
    '3D layers',
    'Camadas 3D',
    [
      'Explore each layer of an interface in depth.',
      'Explore cada camada de uma interface em perspectiva.',
    ],
    [
      ['HTML', 'Structure'],
      ['CSS', 'Presentation'],
      ['JS', 'Interaction'],
    ],
  ],
]) {
  const fields = [field('title', 'Title', 'Título', '')];
  rows.forEach(([key, value], i) => {
    fields.push(
      field(
        'label' + i,
        (id === 'layers' ? 'Layer ' : 'Command ') + (i + 1),
        (id === 'layers' ? 'Camada ' : 'Comando ') + (i + 1),
        key,
      ),
    );
    fields.push(
      field(
        'value' + i,
        (id === 'layers' ? 'Description ' : 'Output ') + (i + 1),
        (id === 'layers' ? 'Descrição ' : 'Saída ') + (i + 1),
        value,
      ),
    );
  });
  add('interactive', id, en, pt, description, { rows, fields, body: portfolio(id, '', rows) });
}
// Compact WebP thumbnails of the two template covers. Publish as attachments,
// using the same Studio media references as user-uploaded gallery images.
const covers = [
  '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',
];
for (const [id, en, pt] of [
  ['gallery', 'Gallery', 'Galeria'],
  ['carousel', 'Image carousel', 'Carrossel de imagens'],
  ['compare', 'Before and after', 'Antes e depois'],
]) {
  const media = {};
  const images = covers.map((base64, i) => {
    const path = '/media/studio-6aebef10-9d6b-452e-9ac1-8d690752555' + i + '.webp';
    media[path] = 'data:image/webp;base64,' + base64;
    return '  ![](' + path + ')';
  });
  const body =
    '<PortfolioBlock kind="' +
    id +
    '" data="' +
    encodeURIComponent(JSON.stringify(['', ['Button', 'Grid']])) +
    '">\n' +
    images.join('\n\n') +
    '\n</PortfolioBlock>';
  block(id, en, pt, body, { content: { body, mdx: true, media } });
}
for (const [id, en, pt, route] of [
  ['home', 'Home page', 'Página inicial', ''],
  ['projects-index', 'Project list', 'Lista de projetos', 'portfolio'],
  ['experience-index', 'Experience list', 'Lista de experiências', 'experience'],
  ['article-index', 'Article list', 'Lista de artigos', 'blog'],
])
  layout('templates', id, en, pt, 'body', { route });
for (const [id, en, pt, body] of [
  [
    'case-study',
    'Case study',
    'Estudo de caso',
    '## Design\n\n![Grid](/covers/fluid-grid.svg)\n\n## Prototype\n\n<GridLab />',
  ],
  [
    'article',
    'Article',
    'Artigo',
    portfolio('toc', '', []) + '\n\n## Design\n\nProfolio Kit\n\n## Demo\n\n<ButtonLab />',
  ],
])
  add(
    'templates',
    id,
    en,
    pt,
    ['Edit the sample blocks after insertion.', 'Edite os blocos de exemplo após inserir.'],
    { body },
  );

export function storyBody(story, variant = 0, values = {}) {
  const defaultBody = story.variants?.[variant]?.body ?? story.body ?? '';
  if (!story.fields?.length || !Object.keys(values).length) return defaultBody;
  if (story.prefix !== undefined)
    return story.prefix + literal(values.text ?? story.fields[0].value) + story.suffix;
  if (story.preview) {
    const settings = variant === 1 ? { ...story.alt } : {};
    for (const { key, type } of story.fields) {
      const value = values[key];
      if (typeof value !== 'string') continue;
      if (type === 'color' && !/^#[a-f0-9]{6}$/i.test(value)) continue;
      settings[key] = value.slice(0, ['artist', 'track1'].includes(key) ? 32 : 120);
    }
    return preview(story.preview, settings);
  }
  if (story.lab) {
    const { key, tag, min, max, step, initial } = story.lab;
    const n = values[key] === undefined ? [initial, min, max][variant] : Number(values[key]);
    const value = Number.isFinite(n)
      ? Math.max(min, Math.min(max, Math.round(n / step) * step))
      : initial;
    const accent =
      tag === 'MotionLab' && /^#[a-f0-9]{6}$/i.test(values.accent)
        ? ' accent="' + values.accent + '"'
        : '';
    return '<' + tag + ' ' + key + '="' + value + '"' + accent + ' />';
  }
  if (story.rows) {
    let rows = story.rows.map(([label, value], i) => [
      String(values['label' + i] || '')
        .trim()
        .slice(0, 160) || label,
      String(values['value' + i] || '')
        .trim()
        .slice(0, 2048) || value,
    ]);
    if (
      rows.length === 1 &&
      typeof values.url === 'string' &&
      values.url.length <= 2048 &&
      /^https:\/\/[^/]/i.test(values.url) &&
      !/[\s\\]/.test(values.url) &&
      URL.canParse(values.url)
    ) {
      const link = new URL(values.url);
      const host = ['github', 'figma'].includes(story.id) ? story.id + '.com' : '';
      if (
        !link.username &&
        !link.password &&
        (!host ||
          (!link.port && link.pathname !== '/' && [host, 'www.' + host].includes(link.hostname)))
      )
        rows = [[rows[0][0], values.url]];
    }
    return portfolio(story.id, String(values.title || '').slice(0, 120), rows);
  }
  return defaultBody;
}

const storyCSS = `
html{scrollbar-gutter:auto;overflow-x:hidden;color-scheme:dark}
html[data-theme=light]{color-scheme:light}
body{margin:0;min-height:100dvh;background:var(--bg);color:var(--text);overflow-wrap:anywhere}
[data-specimen]{min-height:100dvh;display:grid;justify-items:center;align-content:safe center;padding:clamp(12px,4vw,44px);gap:1rem}
[data-specimen]>*{max-width:100%;min-width:0}
[data-specimen]>.story,[data-specimen]>.hero-project{width:min(100%,27rem);margin:0}
[data-specimen]>.prose,[data-specimen]>.position,[data-specimen]>.book-grid{width:min(100%,46rem);margin:0}
[data-specimen]>.section,[data-specimen]>.hero,[data-specimen]>.listing{width:100%;padding-block:1rem;min-height:0}
[data-specimen]>header,[data-specimen]>footer,[data-specimen]>.tech-strip{position:relative;width:100%}
[data-specimen]>.technologies{display:flex;gap:1.2rem;flex-wrap:wrap;justify-content:center}
[data-specimen]>.technologies li{display:flex;align-items:center;gap:0.3rem}
[data-specimen]>.story-tags{display:flex;flex-wrap:wrap;gap:0.5rem}
[data-specimen]>.story-tags bdi{border:1px solid var(--outline);padding:0.35rem 0.6rem;border-radius:var(--radius,8px)}
.book-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr));gap:14px}
.book-grid figure{margin:0;min-width:0}
.book-grid figcaption{font:500 .85rem/1.4 monospace;padding-block:.45rem;color:var(--muted)}
.book-grid i,.book-bar{display:block;height:4.2rem;border:var(--page-border,1px) solid var(--outline);background:var(--panel);border-radius:var(--radius,9px);box-shadow:var(--page-shadow)}
.book-bar{height:1rem;background:var(--hot);margin-block:.45rem}
[data-sim=hover]{background:var(--hover)!important;box-shadow:0 0 0 1px var(--hot);filter:brightness(1.1)}
[data-sim=focus]{outline:3px solid var(--hot);outline-offset:4px}
[data-sim=disabled]{opacity:.45;cursor:not-allowed;filter:grayscale(1)}
.book-state{padding:1.5rem;width:min(100%,30rem);border:1px solid var(--outline);border-radius:var(--radius,12px);text-align:center;background:var(--panel)}
.book-state[role=alert]{border-color:var(--hot)}
.book-state progress{display:block;margin:1rem auto;accent-color:var(--hot)}
`;
function append(parent, tag, text) {
  const node = parent.ownerDocument.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}
function foundations(main, id) {
  const doc = main.ownerDocument;
  const css = doc.defaultView.getComputedStyle(doc.documentElement);
  const token = (key) => css.getPropertyValue('--' + key).trim();
  if (id === 'typography') {
    for (const tag of ['h1', 'h2', 'h3', 'p', 'small', 'code']) {
      const line = append(main, tag, 'Profolio Aa 0123');
      const style = doc.defaultView.getComputedStyle(line);
      append(
        main,
        'code',
        tag +
          ' · ' +
          style.fontSize +
          ' / ' +
          style.fontWeight +
          ' · ' +
          style.fontFamily.split(',')[0],
      );
    }
    return;
  }
  if (id === 'spacing') {
    for (const space of [4, 8, 12, 16, 24, 32, 48]) {
      const row = append(main, 'div');
      row.style.width = '100%';
      const bar = append(row, 'i');
      bar.className = 'book-bar';
      bar.style.width = 'calc(' + space + 'px * var(--section-scale,1))';
      append(row, 'code', space + ' → ' + bar.getBoundingClientRect().width.toFixed(1) + ' px');
    }
    return;
  }
  const grid = append(main, 'div');
  grid.className = 'book-grid';
  const keys =
    id === 'surfaces'
      ? ['panel', 'strip', 'subtle']
      : [
          'bg',
          'panel',
          'strip',
          'subtle',
          'text',
          'muted',
          'dim',
          'line',
          'outline',
          'hot',
          'accent',
          'soft',
        ];
  for (const key of keys) {
    const fig = append(grid, 'figure');
    const swatch = append(fig, 'i');
    swatch.style.background = 'var(--' + key + ')';
    append(fig, 'figcaption', '--' + key + ' · ' + token(key));
  }
  if (id === 'surfaces') {
    const sample = doc.defaultView.getComputedStyle(grid.querySelector('i'));
    for (const key of ['borderRadius', 'borderWidth', 'boxShadow'])
      append(main, 'code', key + ' · ' + sample[key]);
  }
}

function bind(doc, ctx) {
  const { rich, native, page, origin } = ctx;
  if (doc.querySelector('#results') && doc.querySelector('.list-filter')) rich.mountFilter(doc);
  rich.mountLabs(doc);
  rich.mountPreviews(doc, origin);
  if (doc.querySelector('.sample-demo')) ctx.mountGuide?.(doc.defaultView);
  doc.addEventListener('click', (event) => {
    const a = event.target.closest('a');
    if (a) {
      event.preventDefault();
      const href = a.getAttribute('href');
      if (href?.startsWith('#')) doc.getElementById(href.slice(1))?.scrollIntoView();
      a.closest('dialog')?.close();
    }
    const toggle = event.target.closest('.theme-button');
    if (toggle) {
      const root = doc.documentElement;
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      native.applyAppearance(doc, page);
      toggle.setAttribute(
        'aria-label',
        root.dataset.theme === 'dark' ? toggle.dataset.light : toggle.dataset.dark,
      );
    }
    const show = event.target.closest('[data-dialog]');
    if (show) doc.getElementById(show.dataset.dialog)?.showModal?.();
    const close = event.target.closest('form[method=dialog] button');
    if (close) {
      event.preventDefault();
      close.closest('dialog')?.close();
    }
  });
}

// A frame never navigates to arbitrary MDX or runs scripts from the page shell.
// The already-loaded Studio modules own all event listeners.
export async function renderStory(frame, story, ctx) {
  const {
    page,
    origin,
    native,
    rich,
    theme = 'dark',
    variant = 0,
    state = 'default',
    values = {},
    rtl = false,
  } = ctx;
  const doc = await ctx.loadPage(story.route || '');
  const root = doc.documentElement;
  const pt = ctx.lang.startsWith('pt');
  const name = story.name[pt ? 1 : 0];
  root.lang = ctx.lang;
  root.dir = rtl ? 'rtl' : 'ltr';
  root.dataset.theme = theme;
  root.dataset.root = origin + '/';
  native.applyAppearance(doc, page);
  // Nested live previews inherit the first theme style from the portfolio.
  const base = doc.querySelector('head style:not([data-boot])');
  const appearance = doc.getElementById('portfolio-appearance');
  if (base && appearance && base !== appearance) base.textContent += '\n' + appearance.textContent;
  const css = append(doc.head, 'style', storyCSS);
  css.dataset.storyStyle = '';
  doc.title = name;
  const body = storyBody(story, variant, values);
  const selector = story.variants?.[variant]?.selector || story.selector;
  const specimen = selector && doc.querySelector(selector);
  if (story.id === 'button' && specimen && values.text?.trim()) {
    const target =
      specimen.querySelector('[data-ui-label]') ||
      Array.from(specimen.childNodes).find((n) => n.nodeType === 3 && n.textContent.trim());
    if (target) target.textContent = values.text.slice(0, 80);
    specimen.setAttribute('aria-label', values.text.slice(0, 80));
  }
  const status = ['loading', 'empty', 'error'].includes(state);
  if (selector !== 'body' || status) {
    const dialogs = Array.from(doc.querySelectorAll('dialog'));
    const main = doc.createElement('main');
    main.dataset.specimen = story.id;
    doc.body.replaceChildren(main, ...dialogs);
    if (status || (!body && !specimen && story.category !== 'foundations' && !story.content)) {
      const key = status ? state : 'empty';
      const text = {
        loading: ['Loading…', 'Carregando…'],
        empty: ['No items to display.', 'Nenhum item para exibir.'],
        error: ['Could not load this component.', 'Não foi possível carregar este componente.'],
      }[key][pt ? 1 : 0];
      const notice = append(main, 'div');
      notice.className = 'book-state';
      notice.setAttribute('role', key === 'error' ? 'alert' : 'status');
      append(notice, 'strong', name);
      append(notice, 'p', text);
      if (key === 'loading') {
        notice.setAttribute('aria-busy', 'true');
        append(notice, 'progress').setAttribute('aria-label', text);
      }
    } else if (specimen) {
      specimen.hidden = false;
      if (story.id === 'input') {
        const filter = append(main, 'div');
        filter.className = 'list-filter';
        filter.append(specimen);
      } else main.append(specimen);
    } else if (story.category !== 'foundations') {
      if (story.content?.title) append(main, 'h2', story.content.title);
      if (story.content?.description) append(main, 'p', story.content.description);
      append(main, 'div').className = 'prose';
    }
  }
  for (const node of doc.querySelectorAll(
    'script,base,iframe,object,embed,noscript,meta[http-equiv],link:not([rel=stylesheet])',
  ))
    node.remove();
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes])
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
    if (el.matches('img[src],link[href]')) {
      const key = el.localName === 'link' ? 'href' : 'src';
      el.setAttribute(key, new URL(el.getAttribute(key), origin).href);
    }
  }
  for (const path of ['/style.css', '/live.css', '/reader.css']) {
    if (
      !Array.from(doc.querySelectorAll('link')).some(
        (el) => el.getAttribute('href') === origin + path,
      )
    ) {
      const link = append(doc.head, 'link');
      link.rel = 'stylesheet';
      link.href = origin + path;
    }
  }
  frame.setAttribute('sandbox', 'allow-same-origin');
  if (!frame.title) frame.title = name;
  await new Promise((resolve, reject) => {
    frame.onload = () => {
      frame.onload = null;
      try {
        const current = frame.contentDocument;
        if (!current || !frame.isConnected) {
          resolve();
          return;
        }
        const main = current.querySelector('[data-specimen]') || current.body;
        if (!status) {
          bind(current, ctx);
          if (story.category === 'foundations') foundations(main, story.id);
          else if (body || story.content)
            rich.renderBody(
              main.querySelector(':scope > .prose'),
              { ...story.content, mdx: true, body },
              origin,
            );
          if (state !== 'default') {
            const target =
              main.querySelector('button:not([hidden]),a[href],input,summary,select') ||
              main.firstElementChild;
            if (target) {
              target.dataset.sim = state;
              if (state === 'disabled') {
                main.inert = true;
                main.setAttribute('aria-disabled', 'true');
                for (const field of main.querySelectorAll('button,input,select,textarea'))
                  field.disabled = true;
              }
            }
          }
        }
        resolve();
      } catch (error) {
        reject(error);
      }
    };
    frame.srcdoc = '<!doctype html>' + root.outerHTML;
  });
}
