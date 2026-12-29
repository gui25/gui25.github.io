// Only one local draft per origin. No account, network calls or credentials.
export const themes = Object.freeze([
  'signature',
  'monograph',
  'obsidian',
  'canvas',
  'structure',
  'console',
  'prism',
  'essence',
]);

const copy = {
  en: ['English', 'Projects', 'Contact', 'Skills'],
  'pt-BR': ['Português', 'Projetos', 'Contato', 'Habilidades'],
  es: ['Español', 'Proyectos', 'Contacto', 'Habilidades'],
  fr: ['Français', 'Projets', 'Contact', 'Compétences'],
  de: ['Deutsch', 'Projekte', 'Kontakt', 'Fähigkeiten'],
  it: ['Italiano', 'Progetti', 'Contatti', 'Competenze'],
  nl: ['Nederlands', 'Projecten', 'Contact', 'Vaardigheden'],
  sv: ['Svenska', 'Projekt', 'Kontakt', 'Färdigheter'],
  da: ['Dansk', 'Projekter', 'Kontakt', 'Færdigheder'],
  fi: ['Suomi', 'Projektit', 'Yhteystiedot', 'Taidot'],
  nb: ['Norsk bokmål', 'Prosjekter', 'Kontakt', 'Ferdigheter'],
  pl: ['Polski', 'Projekty', 'Kontakt', 'Umiejętności'],
  cs: ['Čeština', 'Projekty', 'Kontakt', 'Dovednosti'],
  ro: ['Română', 'Proiecte', 'Contact', 'Abilități'],
  uk: ['Українська', 'Проєкти', 'Контакти', 'Навички'],
  ru: ['Русский', 'Проекты', 'Контакты', 'Навыки'],
  tr: ['Türkçe', 'Projeler', 'İletişim', 'Beceriler'],
  ar: ['العربية', 'المشاريع', 'التواصل', 'المهارات'],
  fa: ['فارسی', 'پروژه‌ها', 'تماس', 'مهارت‌ها'],
  he: ['עברית', 'פרויקטים', 'יצירת קשר', 'כישורים'],
  hi: ['हिन्दी', 'परियोजनाएँ', 'संपर्क', 'कौशल'],
  bn: ['বাংলা', 'প্রকল্প', 'যোগাযোগ', 'দক্ষতা'],
  'zh-CN': ['简体中文', '项目', '联系', '技能'],
  'zh-TW': ['繁體中文', '專案', '聯絡', '技能'],
  ja: ['日本語', 'プロジェクト', 'お問い合わせ', 'スキル'],
  ko: ['한국어', '프로젝트', '연락처', '기술'],
  id: ['Bahasa Indonesia', 'Proyek', 'Kontak', 'Keahlian'],
  ms: ['Bahasa Melayu', 'Projek', 'Hubungi', 'Kemahiran'],
  th: ['ไทย', 'ผลงาน', 'ติดต่อ', 'ทักษะ'],
  vi: ['Tiếng Việt', 'Dự án', 'Liên hệ', 'Kỹ năng'],
};
export const languages = Object.freeze(
  Object.fromEntries(Object.entries(copy).map(([key, [name]]) => [key, name])),
);

export function labels(lang) {
  const [, projects, contact, skills] = Object.hasOwn(copy, lang) ? copy[lang] : copy.en;
  return { projects, contact, skills };
}

export function defaults() {
  return {
    name: 'Profolio Kit',
    role: 'A multilingual portfolio studio',
    bio: 'Build a portfolio in your browser. Choose a layout, edit your projects and take your work with you.',
    email: '',
    lang: 'en',
    theme: 'signature',
    hero: 'auto',
    grid: 'auto',
    motion: true,
    skillsFirst: false,
    accent: '#ff743d',
    image: '',
    projects: [
      [
        'Visual Studio',
        'Edit your introduction and arrange your work in a live preview.',
        'studio',
      ],
      ['Theme Lab', 'Experiment with color, contrast and typography.', 'themes'],
      ['30 languages', 'Explore localized content and right-to-left layouts.', 'i18n'],
    ].map(([title, description, page]) => ({
      title,
      description,
      url: 'https://profolio-kit.vercel.app/en/portfolio/' + page + '/',
      image: '',
    })),
    skills: ['TypeScript', 'Preact', 'MDX', 'HTML', 'CSS'],
    labels: labels('en'),
  };
}

const MiB = 1024 * 1024;
const imageLimit = 2 * MiB;
const totalLimit = 12 * MiB;

function assert(condition, message) {
  if (!condition) throw new TypeError(message);
}

function record(value, keys) {
  assert(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => keys.includes(key)),
    'Invalid portfolio format.',
  );
}

function text(value, max, field) {
  assert(
    typeof value === 'string' &&
      value.length <= max &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value),
    'Check ' + field + ' (maximum ' + max + ' characters).',
  );
  return value;
}

export function validEmail(email) {
  return !email || /^[^\s@<>?&#%:"/\\]+@[^\s@<>?&#%:"/\\]+\.[^\s@<>?&#%:"/\\]+$/.test(email);
}

function projectURL(value) {
  if (value === '') return '';
  const url = text(value, 2048, 'project link');
  const message = 'Use an HTTPS project link without credentials.';
  assert(/^https:\/\/[^/]/i.test(url) && !/[\s\\]/.test(url), message);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError(message);
  }
  assert(
    !parsed.username && !parsed.password && parsed.hostname && parsed.href.length <= 2048,
    message,
  );
  return parsed.href;
}

function matchesImage(type, header) {
  if (type === 'image/jpeg') return header.startsWith('\xff\xd8\xff');
  if (type === 'image/png')
    return header.startsWith('\x89PNG\r\n\x1a\n') && header.slice(12, 16) === 'IHDR';
  return type === 'image/webp' && header.startsWith('RIFF') && header.slice(8, 15) === 'WEBPVP8';
}

function checkImage(value) {
  if (value === undefined || value === '') return '';
  const message = 'Use a JPEG, PNG or WebP image up to 2 MiB.';
  assert(typeof value === 'string' && value.length <= 32 + Math.ceil(imageLimit / 3) * 4, message);
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  assert(match && match[2].length % 4 === 0, message);
  const encoded = match[2];
  const bytes =
    (encoded.length * 3) / 4 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
  assert(
    bytes >= 24 && bytes <= imageLimit && matchesImage(match[1], atob(encoded.slice(0, 32))),
    message,
  );
  return value;
}

// A document owns its attachments. Only named WebP/JPEG/PNG files used by its body survive.
function documentFields(item, budget) {
  const result = {};
  if (item.body !== undefined) result.body = text(item.body, item.mdx ? 240000 : 30000, 'body');
  if (item.mdx !== undefined) {
    assert(item.mdx === true && typeof result.body === 'string', 'Invalid document.');
    result.mdx = true;
  }
  if (item.blockPreviews !== undefined) {
    assert(
      item.blockPreviews === true && item.mdx === true && !!item.page,
      'Invalid preview version.',
    );
    result.blockPreviews = true;
  }
  if (item.page !== undefined) {
    assert(
      typeof item.page === 'string' &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.page) &&
        item.page.length <= 90,
      'Invalid page.',
    );
    result.page = item.page;
  }
  if (item.media !== undefined) {
    assert(
      item.mdx && item.media && typeof item.media === 'object' && !Array.isArray(item.media),
      'Invalid attachments.',
    );
    const media = {};
    for (const [key, value] of Object.entries(item.media)) {
      assert(/^\/media\/studio-[a-f0-9-]{36}\.webp$/.test(key), 'Invalid attachment.');
      if (!result.body.includes('](' + key + ')')) continue;
      media[key] = checkImage(value);
      budget.size += media[key].length;
      assert(budget.size <= totalLimit, 'Keep encoded images under 12 MiB in total.');
    }
    if (Object.keys(media).length) result.media = media;
  }
  return result;
}

export const audioLimits = {
  caption: 64,
  title: 100,
  address: 38,
  artist: 36,
  track1: 32,
  track2: 32,
  track3: 32,
};
export const audioPositions = ['home', 'experience', 'portfolio', 'blog', 'about', 'contact'];
// A page may move or hide the section. An article owns its position through MDX.
export function validateAudio(value, home = false) {
  record(value, [
    ...Object.keys(audioLimits),
    'accent',
    ...(home ? ['after', 'hidden', 'cover', 'summary'] : []),
  ]);
  const result = {};
  for (const [key, limit] of Object.entries(audioLimits)) {
    if (value[key] !== undefined) result[key] = text(value[key], limit, key);
  }
  if (value.accent !== undefined) {
    assert(
      typeof value.accent === 'string' && /^#[0-9a-f]{6}$/i.test(value.accent),
      'Invalid player accent.',
    );
    result.accent = value.accent;
  }
  if (home && value.summary !== undefined) result.summary = text(value.summary, 500, 'summary');
  if (home && value.cover !== undefined) result.cover = checkImage(value.cover);
  if (home && value.after !== undefined) {
    assert(audioPositions.includes(value.after), 'Invalid player position.');
    result.after = value.after;
  }
  if (home && value.hidden !== undefined) {
    assert(typeof value.hidden === 'boolean', 'Invalid player visibility.');
    result.hidden = value.hidden;
  }
  return result;
}

// Built-in section IDs are stable across locales. Custom text is always plain text.
const originalSections = ['tech', 'experience', 'portfolio', 'blog', 'about', 'contact'];
export const homeSections = [
  'intro',
  'tech',
  'experience',
  'portfolio',
  'demo',
  'blog',
  'about',
  'contact',
];
const introIDs = ['role', 'name', 'bio', 'actions', 'location', 'feature'];
function readIntroBlocks(items) {
  assert(
    Array.isArray(items) && items.length >= introIDs.length && items.length <= introIDs.length + 8,
    'Invalid introduction.',
  );
  const remaining = new Set(introIDs),
    custom = new Set();
  const result = Array.from(items, (item) => {
    record(item, ['id', 'hidden', 'text']);
    const { id, hidden } = item;
    assert(
      typeof id === 'string' && (hidden === undefined || typeof hidden === 'boolean'),
      'Invalid introduction block.',
    );
    if (!remaining.delete(id)) {
      assert(
        /^note-[a-f0-9-]{36}$/.test(id) && !custom.has(id),
        'Unknown or repeated introduction block.',
      );
      custom.add(id);
    }
    const block = { id };
    if (hidden !== undefined) block.hidden = hidden;
    if (item.text !== undefined) {
      assert(
        custom.has(id) || id === 'location' || id === 'actions',
        'Unexpected introduction text.',
      );
      block.text = text(
        item.text,
        custom.has(id) ? 1200 : id === 'location' ? 160 : 80,
        'introduction text',
      );
    }
    return block;
  });
  assert(!remaining.size, 'Missing introductory block.');
  return result;
}
// Upgrade on the first layout edit, preserving the positions of legacy drafts.
export function sectionOrder(page) {
  const items = page.sections?.slice() ?? originalSections.map((id) => ({ id }));
  if (!items.some((item) => item.id === 'intro')) items.unshift({ id: 'intro' });
  if (!items.some((item) => item.id === 'demo')) {
    const after = page.webAudio?.after || 'portfolio';
    const index = items.findIndex((item) => item.id === (after === 'home' ? 'intro' : after));
    items.splice(index + 1, 0, { id: 'demo', hidden: !!page.webAudio?.hidden });
  }
  return items;
}
function readUIText(value) {
  const fields = [
    'experienceMore',
    'portfolioMore',
    'blogMore',
    'print',
    'featured',
    'detailsOpen',
    'detailsClose',
    'back',
    'homeNav',
    'experienceNav',
    'portfolioNav',
    'blogNav',
    'aboutNav',
    'contactNav',
  ];
  record(value, fields);
  return Object.fromEntries(
    fields
      .filter((k) => value[k] !== undefined)
      .map((k) => [k, text(value[k], 80, 'button label')]),
  );
}
function readListings(value) {
  record(value, ['experience', 'portfolio', 'blog']);
  const result = {};
  for (const section of ['experience', 'portfolio', 'blog']) {
    const fields = value[section];
    if (fields === undefined) continue;
    record(
      fields,
      section === 'blog' ? ['title', 'description', 'order'] : ['title', 'description'],
    );
    const listing = (result[section] = {});
    if (fields.title !== undefined) listing.title = text(fields.title, 140, 'listing title');
    if (fields.description !== undefined)
      listing.description = text(fields.description, 500, 'listing description');
    if (fields.order !== undefined) {
      const order = fields.order;
      assert(
        Array.isArray(order) &&
          order.length <= 200 &&
          new Set(order).size === order.length &&
          order.every(
            (key) =>
              typeof key === 'string' &&
              key.length <= 95 &&
              /^(?:page|post)\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key),
          ),
        'Invalid article order.',
      );
      listing.order = [...order];
    }
  }
  return result;
}
function readComponent(value, budget) {
  record(value, ['title', 'description', 'body', 'media', 'mdx']);
  assert(value.mdx === true, 'Invalid component.');
  const result = documentFields(value, budget);
  if (value.title !== undefined) result.title = text(value.title, 140, 'component title');
  if (value.description !== undefined)
    result.description = text(value.description, 600, 'component description');
  return result;
}
// Templates are private to a single language. Links carry validated snapshots so
// a published page never needs the private catalog to display its components.
const libraryLimit = 48;
function componentName(value) {
  const name = text(value, 80, 'component name').trim();
  assert(name, 'Name the component.');
  return name;
}

function readLibrary(items, budget) {
  assert(Array.isArray(items) && items.length <= libraryLimit, 'Use up to 48 saved components.');
  const seen = new Set();
  return Array.from(items, (entry) => {
    record(entry, ['id', 'name', 'content']);
    const { id } = entry;
    assert(
      typeof id === 'string' &&
        /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) &&
        !seen.has(id),
      'Invalid or duplicate component ID.',
    );
    seen.add(id);
    return { id, name: componentName(entry.name), content: readComponent(entry.content, budget) };
  });
}

function savedComponent(library, id) {
  const entry = library?.find((item) => item.id === id);
  assert(entry, 'Unknown saved component.');
  return entry;
}

function readInstance(value, budget, library) {
  if (value?.libraryId === undefined) return readComponent(value, budget);
  const { libraryId, ...snapshot } = value;
  const { content } = savedComponent(library, libraryId);
  const instance = readComponent(snapshot, budget);
  // A malformed import must not silently replace a visible block with private
  // content or expand a tiny input into many copies of a large attachment.
  assert(
    ['body', 'title', 'description'].every((key) => content[key] === instance[key]) &&
      Object.keys(content.media ?? {}).length === Object.keys(instance.media ?? {}).length &&
      Object.entries(content.media ?? {}).every(([key, image]) => instance.media?.[key] === image),
    'Linked component differs from its saved version.',
  );
  return { ...instance, libraryId };
}

function* componentSlots(page) {
  for (const section of page.sections ?? []) if (section.content) yield [section, 'content'];
  for (const project of page.projects) if (project.cardBlock) yield [project, 'cardBlock'];
}

export function linkComponent(page, id) {
  const { content } = savedComponent(page.library, id);
  return { ...structuredClone(content), libraryId: id };
}

export function saveComponent(page, name, content, id) {
  const previous = id === undefined ? null : savedComponent(page.library, id);
  assert(previous || (page.library?.length ?? 0) < libraryLimit, 'Use up to 48 saved components.');
  // Saving an instance as a new template creates an independent original.
  const { libraryId, ...fields } = content;
  const entry = {
    id: previous?.id ?? crypto.randomUUID(),
    name: componentName(name),
    content: readComponent(fields, { size: 0 }),
  };
  if (!previous) {
    (page.library ??= []).push(entry);
  } else {
    page.library[page.library.indexOf(previous)] = entry;
    for (const [owner, key] of componentSlots(page)) {
      if (owner[key].libraryId !== id) continue;
      owner[key] = linkComponent(page, id);
      if (key === 'content' && owner.id.startsWith('text-'))
        owner.title = entry.content.title ?? '';
    }
  }
  return entry;
}

export function updateComponent(page, content, next) {
  const { libraryId, ...fields } = next;
  if (!content?.libraryId) return readComponent(fields, { size: 0 });
  const item = savedComponent(page.library, content.libraryId);
  saveComponent(page, item.name, fields, item.id);
  return linkComponent(page, item.id);
}

export function removeComponent(page, id) {
  const entry = savedComponent(page.library, id);
  for (const [owner, key] of componentSlots(page))
    if (owner[key].libraryId === id) delete owner[key].libraryId;
  page.library.splice(page.library.indexOf(entry), 1);
  if (!page.library.length) delete page.library;
}

function readSections(items, budget, library) {
  assert(Array.isArray(items) && items.length <= homeSections.length + 12, 'Invalid sections.');
  const seen = new Set();
  const result = items.map((item) => {
    record(item, ['id', 'title', 'body', 'hidden', 'content']);
    const { id, hidden } = item;
    assert(typeof id === 'string' && !seen.has(id), 'Invalid section ID.');
    seen.add(id);
    assert(hidden === undefined || typeof hidden === 'boolean', 'Invalid section visibility.');
    const section = { id, ...(hidden === undefined ? {} : { hidden }) };
    if (item.content !== undefined) {
      assert(id === 'demo' || id.startsWith('text-'), 'Invalid component slot.');
      section.content = readInstance(item.content, budget, library);
    }
    if (homeSections.includes(id)) {
      assert(item.body === undefined, 'Invalid section fields.');
      if (item.title !== undefined) {
        assert(['experience', 'portfolio', 'blog', 'about'].includes(id), 'Invalid heading.');
        section.title = text(item.title, 140, 'heading');
      }
      return section;
    }
    assert(/^text-[a-f0-9-]{36}$/.test(id), 'Unknown section.');
    return {
      ...section,
      title: text(item.title, 140, 'section title'),
      body: text(item.body, 5000, 'section text'),
    };
  });
  assert(
    originalSections.every((id) => seen.has(id)) &&
      result.filter((item) => item.id.startsWith('text-')).length <= 12,
    'Incomplete section order.',
  );
  return result;
}

// Reconstruct the schema explicitly. Imported text is plain text, never trusted HTML.
// Portable themes use a fixed vocabulary. Neither CSS nor portfolio content is
// accepted by the appearance importer or the shared draft validator.
export const appearanceRanges = {
  scale: [90, 120],
  space: [60, 150],
  radius: [0, 24],
  border: [0, 3],
  shadow: [0, 4],
};
export const appearanceFonts = ['inter', 'serif', 'system', 'mono'];

export function normalizeAppearance(value) {
  const modes = ['dark', 'light'];
  record(value, ['initial', ...modes]);
  assert(modes.includes(value.initial), 'Invalid initial color mode.');
  const result = { initial: value.initial };
  for (const mode of modes) {
    const spec = value[mode];
    const colors = ['bg', 'text', 'accent'];
    record(spec, [...colors, 'heading', 'body', ...Object.keys(appearanceRanges)]);
    for (const key of colors)
      assert(
        typeof spec[key] === 'string' && /^#[a-f\d]{6}$/i.test(spec[key]),
        'Invalid theme color.',
      );
    for (const key of ['heading', 'body'])
      assert(appearanceFonts.includes(spec[key]), 'Invalid theme font.');
    for (const [key, [min, max]] of Object.entries(appearanceRanges))
      assert(
        Number.isInteger(spec[key]) && spec[key] >= min && spec[key] <= max,
        'Invalid theme dimension.',
      );
    result[mode] = { ...spec };
  }
  return result;
}

export function themeFile(appearance) {
  return { format: 'profolio-theme', version: 1, appearance: normalizeAppearance(appearance) };
}
export function readThemeFile(data) {
  record(data, ['format', 'version', 'appearance']);
  assert(data.format === 'profolio-theme' && data.version === 1, 'Unsupported theme file.');
  return normalizeAppearance(data.appearance);
}

function claim(value, used) {
  if (value === undefined) return;
  assert(
    typeof value === 'string' &&
      value.length <= 80 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) &&
      !used.has(value),
    'Invalid or duplicate experience address.',
  );
  used.add(value);
}
function uniqueJobKey(base, used) {
  let value = base;
  for (let n = 2; used.has(value); n++) {
    const suffix = '-' + n;
    value = base.slice(0, 80 - suffix.length).replace(/-$/, '') + suffix;
  }
  used.add(value);
  return value;
}
export function ensureJobAddresses(jobs = []) {
  const ids = new Set(jobs.map((job) => job.id)),
    slugs = new Set(jobs.map((job) => job.slug));
  for (const [index, job] of jobs.entries()) {
    job.id ??= uniqueJobKey('role-' + ((job.source ?? index) + 1), ids);
    if (!job.slug && (job.company.trim() || job.title.trim())) {
      const base = [job.company, job.title]
        .join(' ')
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 80)
        .replace(/^-|-$/g, '');
      job.slug = uniqueJobKey(base || job.id, slugs);
    }
  }
  return jobs;
}

function profile(data, budget) {
  record(data, [
    'name',
    'nameSuffix',
    'role',
    'bio',
    'email',
    'lang',
    'theme',
    'hero',
    'grid',
    'motion',
    'skillsFirst',
    'accent',
    'appearance',
    'image',
    'projects',
    'skills',
    'skillIcons',
    'webAudio',
    'sections',
    'library',
    'introBlocks',
    'listings',
    'uiText',
    'labels',
    'jobs',
    'about',
    'contactTitle',
    'contactText',
    'seo',
  ]);
  if (data.nameSuffix !== undefined)
    assert(
      typeof data.nameSuffix === 'string' && /^[.!?…。！？؟]?$/.test(data.nameSuffix),
      'Invalid name punctuation.',
    );
  if (data.seo !== undefined) record(data.seo, ['title', 'description']);
  const { lang, theme, accent, labels: headings, projects, skills } = data;
  assert(typeof lang === 'string' && Object.hasOwn(languages, lang), 'Unknown language.');
  assert(themes.includes(theme), 'Unknown theme.');
  const { hero = 'auto', grid = 'auto', motion = true, skillsFirst = false } = data;
  assert(
    ['auto', 'split', 'reverse', 'center', 'banner', 'text', 'poster'].includes(hero),
    'Unknown hero layout.',
  );
  assert(
    ['auto', 'cards', 'list', 'mosaic', 'stack', 'compact', 'gallery'].includes(grid),
    'Unknown project layout.',
  );
  assert(
    typeof motion === 'boolean' && typeof skillsFirst === 'boolean',
    'Invalid layout preferences.',
  );
  assert(
    typeof accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent),
    'Use a six-digit hex color.',
  );
  record(headings, ['projects', 'contact', 'skills']);
  const email = text(data.email === undefined ? '' : data.email, 254, 'email');
  assert(validEmail(email), 'Check the email address.');
  assert(Array.isArray(projects) && projects.length <= 12, 'Use up to 12 projects.');
  assert(Array.isArray(skills) && skills.length <= 32, 'Use up to 32 skills.');

  if (data.skillIcons !== undefined) {
    assert(
      Array.isArray(data.skillIcons) &&
        data.skillIcons.length === skills.length &&
        data.skillIcons.every(
          (id) => typeof id === 'string' && (/^[a-z0-9-]{0,60}$/.test(id) || !!image(id)),
        ),
      'Invalid skill icons.',
    );
  }
  const projectPaths = new Set();
  const ids = new Set();
  function projectID(id) {
    assert(
      typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) && !ids.has(id),
      'Invalid project ID.',
    );
    ids.add(id);
    return id;
  }
  function image(value) {
    const result = checkImage(value);
    budget.size += result.length;
    assert(budget.size <= totalLimit, 'Keep encoded images under 12 MiB in total.');
    return result;
  }
  const library = data.library === undefined ? undefined : readLibrary(data.library, budget);
  let sections = {};
  if (data.jobs !== undefined) {
    assert(Array.isArray(data.jobs) && data.jobs.length <= 36, 'Invalid experience');
    const jobIDs = new Set(),
      jobSlugs = new Set();
    sections = {
      about: text(data.about, 2500, 'about'),
      contactTitle: text(data.contactTitle, 180, 'contact title'),
      contactText: text(data.contactText, 800, 'contact text'),
      jobs: data.jobs.map((job) => {
        record(job, [
          'title',
          'company',
          'description',
          'icon',
          'source',
          'id',
          'slug',
          'seo',
          'body',
          'mdx',
          'media',
        ]);
        claim(job.id, jobIDs);
        claim(job.slug, jobSlugs);
        if (job.seo !== undefined) record(job.seo, ['title', 'description']);
        assert(
          job.source == null ||
            (Number.isInteger(job.source) && job.source >= 0 && job.source < 36),
          'Invalid experience source.',
        );
        return {
          ...documentFields(job, budget),
          ...(job.id !== undefined ? { id: job.id } : {}),
          ...(job.slug !== undefined ? { slug: job.slug } : {}),
          ...(job.seo !== undefined
            ? {
                seo: {
                  title: text(job.seo.title, 120, 'experience SEO title'),
                  description: text(job.seo.description, 320, 'experience SEO description'),
                },
              }
            : {}),
          ...(job.source !== undefined ? { source: job.source } : {}),
          ...(job.icon !== undefined ? { icon: image(job.icon) } : {}),
          company: text(job.company, 120, 'company'),
          title: text(job.title, 120, 'title'),
          description: text(job.description, 1200, 'description'),
        };
      }),
    };
  }
  return {
    ...sections,
    ...(library?.length ? { library } : {}),
    ...(data.uiText !== undefined ? { uiText: readUIText(data.uiText) } : {}),
    ...(data.listings !== undefined ? { listings: readListings(data.listings) } : {}),
    ...(data.introBlocks !== undefined ? { introBlocks: readIntroBlocks(data.introBlocks) } : {}),
    ...(data.sections !== undefined
      ? { sections: readSections(data.sections, budget, library) }
      : {}),
    ...(data.webAudio !== undefined ? { webAudio: validateAudio(data.webAudio, true) } : {}),
    ...(data.seo
      ? {
          seo: {
            title: text(data.seo.title, 120, 'SEO title'),
            description: text(data.seo.description, 320, 'SEO description'),
          },
        }
      : {}),
    name: text(data.name, 100, 'name'),
    ...(data.nameSuffix !== undefined ? { nameSuffix: data.nameSuffix } : {}),
    role: text(data.role, 160, 'role'),
    bio: text(data.bio, 1200, 'bio'),
    email,
    lang,
    theme,
    hero,
    grid,
    motion,
    skillsFirst,
    accent,
    ...(data.appearance !== undefined ? { appearance: normalizeAppearance(data.appearance) } : {}),
    image: image(data.image),
    projects: Array.from(projects, (project) => {
      record(project, [
        'title',
        'description',
        'url',
        'image',
        'body',
        'mdx',
        'blockPreviews',
        'cover',
        'experienceId',
        'showInExperience',
        'homeRank',
        'stack',
        'cardMotion',
        'cardBlock',
        'media',
        'page',
        'id',
        'slug',
        'seo',
      ]);
      if (project.homeRank !== undefined)
        assert(
          Number.isInteger(project.homeRank) && project.homeRank >= 0 && project.homeRank <= 3,
          'Invalid home project position.',
        );
      if (project.cover !== undefined)
        assert(
          typeof project.cover === 'string' &&
            /^\/(?:cases|neon|portfolio|covers)\/[a-z0-9-]{1,100}\.(?:jpe?g|webp|png)$/.test(
              project.cover,
            ),
          'Invalid project cover.',
        );
      claim(project.experienceId, new Set());
      if (project.showInExperience !== undefined)
        assert(
          typeof project.showInExperience === 'boolean' &&
            (!project.showInExperience || project.experienceId),
          'Choose an experience before featuring a project.',
        );
      if (project.cardMotion !== undefined)
        assert(
          ['auto', 'none', 'lift', 'zoom', 'tilt'].includes(project.cardMotion),
          'Invalid card motion.',
        );
      if (project.slug !== undefined) {
        assert(
          project.id &&
            !project.page &&
            typeof project.slug === 'string' &&
            project.slug.length <= 80 &&
            /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug),
          'Invalid project slug.',
        );
      }
      if (project.id && !project.page) {
        const key = project.slug || project.id;
        assert(!projectPaths.has(key), 'Duplicate project address in this language.');
        projectPaths.add(key);
      }
      if (project.seo !== undefined) record(project.seo, ['title', 'description']);
      return {
        ...(project.homeRank !== undefined ? { homeRank: project.homeRank } : {}),
        ...(project.cover ? { cover: project.cover } : {}),
        ...(project.experienceId
          ? {
              experienceId: project.experienceId,
              showInExperience: project.showInExperience === true,
            }
          : {}),
        ...(project.stack !== undefined
          ? { stack: text(project.stack, 240, 'technology stack') }
          : {}),
        ...(project.cardMotion !== undefined ? { cardMotion: project.cardMotion } : {}),
        ...(project.cardBlock !== undefined
          ? { cardBlock: readInstance(project.cardBlock, budget, library) }
          : {}),
        ...(project.slug !== undefined ? { slug: project.slug } : {}),
        ...(project.seo !== undefined
          ? {
              seo: {
                title: text(project.seo.title, 120, 'project SEO title'),
                description: text(project.seo.description, 320, 'project SEO description'),
              },
            }
          : {}),
        ...documentFields(project, budget),
        ...(project.id !== undefined ? { id: projectID(project.id) } : {}),
        title: text(project.title, 140, 'project title'),
        description: text(project.description, 600, 'project description'),
        url: projectURL(project.url),
        image: image(project.image),
      };
    }),
    ...(data.skillIcons ? { skillIcons: [...data.skillIcons] } : {}),
    skills: Array.from(skills, (skill) => text(skill, 60, 'skill')),
    labels: {
      projects: text(headings.projects, 80, 'projects label'),
      contact: text(headings.contact, 80, 'contact label'),
      skills: text(headings.skills, 80, 'skills label'),
    },
  };
}

export function normalize(data) {
  assert(data && typeof data === 'object' && !Array.isArray(data), 'Invalid portfolio format.');
  const { translations, posts, favicon, portrait, trash, ...primary } = data;
  const budget = { size: 0 };
  const page = profile(primary, budget);
  if (portrait !== undefined) {
    record(portrait, ['src', 'effect']);
    assert(
      typeof portrait.src === 'string' &&
        ['inspect', 'orbit', 'pixel', 'prism', 'none'].includes(portrait.effect),
      'Invalid portrait.',
    );
    const src = portrait.src === 'original' ? 'original' : checkImage(portrait.src);
    budget.size += src.length;
    assert(budget.size <= totalLimit, 'Keep encoded images under 12 MiB in total.');
    page.portrait = { src, effect: portrait.effect };
  }
  if (favicon !== undefined) {
    assert(typeof favicon === 'string' && favicon.length < 160000, 'Invalid site icon.');
    page.favicon = checkImage(favicon);
  }
  if (translations !== undefined) {
    record(translations, Object.keys(languages));
    page.translations = {};
    for (const lang of Object.keys(translations).sort()) {
      assert(
        lang !== page.lang && translations[lang]?.lang === lang,
        'Invalid translation language.',
      );
      page.translations[lang] = profile(translations[lang], budget);
    }
  }
  if (posts !== undefined) page.posts = readPosts(posts, page, budget);
  if (trash !== undefined) {
    assert(Array.isArray(trash) && trash.length <= 500, 'Empty older items in Trash first.');
    const seen = new Set();
    if (trash.length)
      page.trash = Array.from(trash, (entry) => {
        record(entry, ['key', 'kind', 'lang', 'index', 'at', 'item']);
        const { key, kind, lang, index, at, item } = entry;
        assert(
          typeof key === 'string' &&
            /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(key) &&
            !seen.has(key),
          'Invalid trash key.',
        );
        seen.add(key);
        assert(
          typeof lang === 'string' &&
            Object.hasOwn(languages, lang) &&
            Number.isSafeInteger(index) &&
            index >= 0 &&
            index < 100 &&
            Number.isSafeInteger(at) &&
            at >= 0 &&
            at <= 8640000000000000,
          'Invalid trash record.',
        );
        // Validate discarded snapshots independently so IDs can be reused on live pages.
        // Share the attachment budget with the entire draft and never follow private library links.
        let stored;
        if (kind === 'blog' || kind === 'pages') {
          stored = readPosts([item], { lang }, budget)[0];
          assert(!!stored.standalone === (kind === 'pages'), 'Invalid trash collection.');
        } else if (kind === 'experience') {
          stored = profile(
            {
              ...defaults(),
              lang,
              projects: [],
              about: '',
              contactTitle: '',
              contactText: '',
              jobs: [item],
            },
            budget,
          ).jobs[0];
        } else {
          assert(kind === 'portfolio', 'Invalid trash collection.');
          stored = profile({ ...defaults(), lang, projects: [item] }, budget).projects[0];
        }
        return { key, kind, lang, index, at, item: stored };
      });
  }
  return page;
}
function readPosts(posts, page, budget) {
  assert(Array.isArray(posts) && posts.length <= 100, 'Use up to 100 posts.');
  const seen = new Set();
  return Array.from(posts, (post) => {
    record(post, [
      'lang',
      'slug',
      'title',
      'body',
      'date',
      'draft',
      'standalone',
      'mdx',
      'blockPreviews',
      'media',
      'page',
      'description',
    ]);
    const { lang, slug, date, draft } = post;
    assert(
      post.standalone === undefined || (post.standalone === true && !post.page),
      'Invalid standalone page.',
    );
    assert(
      typeof lang === 'string' &&
        (lang === page.lang || Object.hasOwn(page.translations ?? {}, lang)),
      'Add the post language first.',
    );
    assert(
      typeof slug === 'string' &&
        slug.length <= (post.page ? 90 : 80) &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug),
      'Invalid post slug.',
    );
    const key = lang + (post.page ? '/page/' : '/post/') + slug;
    assert(!seen.has(key), 'Duplicate post slug in this language.');
    seen.add(key);
    assert(
      typeof date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date,
      'Invalid post date.',
    );
    assert(typeof draft === 'boolean', 'Set an explicit post status.');
    const title = text(post.title, 140, 'post title');
    const doc = documentFields(post, budget);
    const { body } = doc;
    assert(typeof body === 'string' && (!doc.page || doc.page === slug), 'Invalid article.');
    if (post.standalone) doc.standalone = true;
    if (post.description !== undefined)
      doc.description = text(post.description, 600, 'description');
    assert(draft || (title.trim() && body.trim()), 'Published posts require a title and body.');
    return { lang, slug, title, body, date, draft, ...doc };
  });
}

// The private workspace and public snapshot are different objects. Filter every locale.
export function publicContent(data) {
  const page = normalize(data);
  delete page.trash;
  if (
    page.portrait &&
    [page, ...Object.values(page.translations ?? {})].every((view) =>
      view.sections?.some((s) => s.id === 'about' && s.hidden),
    )
  )
    page.portrait = { src: '', effect: 'none' };
  for (const view of [page, ...Object.values(page.translations ?? {})]) {
    delete view.library;
    for (const [owner, key] of componentSlots(view)) delete owner[key].libraryId;
    // The reader never receives editable data for hidden sections.
    if (view.sections) {
      const hidden = new Set(view.sections.filter((item) => item.hidden).map((item) => item.id));
      view.sections = view.sections.filter(
        ({ id }) => !hidden.has(id) || homeSections.includes(id),
      );
      for (const section of view.sections)
        if (section.hidden) {
          delete section.title;
          delete section.content;
          if (view.listings) delete view.listings[section.id];
          if (view.uiText) {
            for (const key of [
              section.id + 'More',
              section.id + 'Nav',
              ...(section.id === 'intro' ? ['print', 'featured'] : []),
              ...(section.id === 'experience' ? ['detailsOpen', 'detailsClose'] : []),
            ])
              delete view.uiText[key];
          }
        }
      if (hidden.has('tech')) {
        view.skills = [];
        view.labels.skills = '';
        delete view.skillIcons;
      }
      if (hidden.has('experience') && view.jobs) view.jobs = [];
      if (hidden.has('about') && view.jobs) view.about = '';
      if (hidden.has('contact')) {
        view.email = '';
        view.labels.contact = '';
        if (view.jobs) view.contactText = view.contactTitle = '';
      }
      if (hidden.has('portfolio')) {
        view.projects = [];
        view.image = '';
        view.labels.projects = '';
      }
      if (hidden.has('blog') && page.posts)
        page.posts = page.posts.filter((post) => post.standalone || post.lang !== view.lang);
    }
    if (view.listings?.blog?.order) {
      const allowed = new Set(
        (page.posts || [])
          .filter(
            (post) => post.lang === view.lang && !post.draft && !post.page && !post.standalone,
          )
          .map((post) => 'post/' + post.slug),
      );
      view.listings.blog.order = view.listings.blog.order.filter(
        (key) => key.startsWith('page/') || allowed.has(key),
      );
    }
    if (view.sections?.some((s) => s.id === 'demo' && s.content)) delete view.webAudio;
    for (const project of view.projects) {
      if (project.cardBlock) project.image = '';
      // A hidden or deleted role must never remove its projects or expose its ID.
      if (project.experienceId && !view.jobs?.some((job) => job.id === project.experienceId)) {
        delete project.experienceId;
        delete project.showInExperience;
      }
    }
    const noIntro = view.sections?.some((s) => s.id === 'intro' && s.hidden);
    if (view.introBlocks)
      view.introBlocks = view.introBlocks.filter(
        (b) => !b.id.startsWith('note-') || (!noIntro && !b.hidden),
      );
    for (const id of introIDs) {
      const block = view.introBlocks?.find((b) => b.id === id);
      if (!noIntro && !block?.hidden) continue;
      if (block) delete block.text;
      if (['name', 'role', 'bio'].includes(id)) view[id] = '';
      if (id === 'name') delete view.nameSuffix;
      if (id === 'feature') view.image = '';
    }
    if (view.webAudio?.hidden || view.sections?.some((s) => s.id === 'demo' && s.hidden))
      view.webAudio = { hidden: true };
    if (view.hero === 'text') view.image = '';
    if (view.grid === 'compact') for (const project of view.projects) project.image = '';
  }
  if (page.posts) page.posts = page.posts.filter((post) => post.draft === false);
  return page;
}

// Keep the revision outside exported content. IndexedDB serializes write transactions
// on the same store, so checking and replacing the revision cannot race another tab.
let seenRevision;
let savedBase = null;
export function lastBase() {
  return savedBase;
}
function draft(value, base) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(
      globalThis.document?.documentElement?.dataset?.localStudio &&
        globalThis.document.documentElement.dataset.portfolio
        ? 'profolio-local-visual'
        : 'profolio-kit-designer',
      1,
    );
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const transaction = db.transaction('drafts', value ? 'readwrite' : 'readonly');
        const store = transaction.objectStore('drafts');
        const revision = store.get('revision');
        const previousBase = value ? null : store.get('publishedBase');
        const current = value ? null : store.get('current');
        let nextRevision;
        let conflict;
        if (value) {
          nextRevision = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
          revision.onsuccess = () => {
            if (revision.result !== seenRevision) {
              conflict = new Error(
                'Another tab changed the draft. Download your backup before reloading.',
              );
              conflict.name = 'DraftConflictError';
              transaction.abort();
              return;
            }
            store.put(value, 'current');
            store.put(base, 'publishedBase');
            store.put(nextRevision, 'revision');
          };
        }
        transaction.oncomplete = () => {
          savedBase = value ? base : (previousBase.result ?? null);
          seenRevision = value ? nextRevision : revision.result;
          resolve(current?.result);
        };
        transaction.onabort = () =>
          reject(conflict || transaction.error || new Error('Local storage unavailable.'));
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export async function save(data, base = null) {
  await draft(normalize(data), base);
}

export async function load() {
  const data = await draft();
  return data === undefined ? null : normalize(data);
}

export async function readImage(file, maxSide = 1600) {
  const message = 'Choose a JPEG, PNG or WebP file up to 12 MiB.';
  assert(file instanceof Blob && file.size > 0 && file.size <= totalLimit, message);
  const header = new Uint8Array(await file.slice(0, 24).arrayBuffer());
  assert(matchesImage(file.type, String.fromCharCode(...header)), message);
  const bitmap = await createImageBitmap(file);
  try {
    assert(bitmap.width * bitmap.height <= 40000000, 'Choose an image up to 40 megapixels.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    assert(ctx, 'Image processing is unavailable in this browser.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/webp', 0.84);
    // Icons are embedded data URLs and can use the canvas PNG fallback.
    assert(
      maxSide === 192 || result.startsWith('data:image/webp;'),
      'This browser cannot export WebP images.',
    );
    return checkImage(result);
  } finally {
    bitmap.close();
  }
}

// Only merge the selected public record into the previous release. Indexes in
// an editable list are not identities and can change on each reorder.
export function publishItem(live, draft, selection) {
  const candidate = publicContent(draft);
  if (selection?.kind === 'theme') {
    // Only copy validated design tokens onto already public profiles. A
    // language that hasn't been released must not appear as a side effect.
    assert(live && candidate.appearance, 'Publish a site and choose a theme first');
    const release = publicContent(live);
    for (const target of [release, ...Object.values(release.translations ?? {})]) {
      const source =
        target.lang === candidate.lang ? candidate : candidate.translations?.[target.lang];
      target.appearance = source?.appearance ?? {
        ...(target.appearance ?? candidate.appearance),
        initial: candidate.appearance.initial,
      };
    }
    return publicContent(release);
  }
  // Validate a batch against the same two snapshots. The server writes the
  // final result once with the original ETag, never a series of partial writes.
  const items = selection?.kind === 'batch' ? selection.items : [selection];
  assert(Array.isArray(items) && items.length && items.length <= 1600, 'Invalid selection');
  // For a first release, only create languages the editor actually selected.
  // Never use the draft profile, templates or their sample cards as a baseline.
  const primary = items.some((item) => item?.lang === candidate.lang)
    ? candidate.lang
    : items[0]?.lang;
  const release = live === null ? emptyEdition(primary) : publicContent(live);
  const seen = new Set();
  for (const item of items) {
    const id = JSON.stringify([item?.lang, item?.kind, item?.key]);
    assert(!seen.has(id), 'Duplicate selection');
    seen.add(id);
    mergePublicRecord(release, candidate, item);
  }
  return publicContent(release);
}

function emptyEdition(lang) {
  assert(typeof lang === 'string' && Object.hasOwn(languages, lang), 'Unknown language');
  return {
    ...defaults(),
    lang,
    labels: labels(lang),
    name: 'Profolio Kit',
    role: '',
    bio: '',
    projects: [],
    skills: [],
    jobs: [],
    about: '',
    contactTitle: '',
    contactText: '',
  };
}

function mergePublicRecord(release, candidate, selection) {
  const { lang, kind, key } = selection;
  assert(
    typeof lang === 'string' && Object.hasOwn(languages, lang) && typeof key === 'string' && key,
    'Invalid selection',
  );
  const edition = (doc) => (lang === doc.lang ? doc : doc.translations?.[lang]);
  const from = edition(candidate);
  assert(from, 'Missing draft language');
  if (!edition(release)) (release.translations ??= {})[lang] = emptyEdition(lang);
  const to = edition(release);
  assert(
    kind === 'standalone' ||
      !to.sections?.some(
        (section) =>
          section.hidden &&
          section.id ===
            (kind === 'project' ? 'portfolio' : kind === 'experience' ? 'experience' : 'blog'),
      ),
    'Publish the section first',
  );
  let source, target, identity;
  if (kind === 'experience') {
    assert(from.jobs && to.jobs, 'Publish the complete site first');
    source = ensureJobAddresses(from.jobs);
    target = ensureJobAddresses(to.jobs);
    identity = (item) => (item.company.trim() || item.title.trim() ? item.id : null);
    for (const list of [target, source])
      for (const [i, item] of list.entries()) if (item.source === undefined) item.source = i;
  } else if (kind === 'project') {
    source = from.projects;
    target = to.projects;
    identity = (item) => item.id || item.page || item.url;
  } else {
    assert(kind === 'post' || kind === 'standalone', 'Invalid selection');
    source = candidate.posts || [];
    target = release.posts ??= [];
    identity = (item) =>
      item.lang === lang && !!item.standalone === (kind === 'standalone')
        ? (item.standalone ? 'pages/' : item.page ? 'page/' : 'post/') + item.slug
        : null;
  }
  const matches = source.filter((item) => identity(item) === key);
  assert(
    matches.length === 1 && target.filter((item) => identity(item) === key).length <= 1,
    'Unknown or ambiguous record',
  );
  let i = target.findIndex((item) => identity(item) === key);
  if (i === -1 && kind === 'project' && (matches[0].page || matches[0].id) && matches[0].url) {
    const legacy = target.filter((item) => !item.id && !item.page && item.url === matches[0].url);
    assert(legacy.length <= 1, 'Ambiguous project URL');
    // A second project can legitimately share an external destination.
    // Never migrate an older link card if it is still present in the draft.
    if (legacy.length && !source.some((item) => item !== matches[0] && item.url === matches[0].url))
      i = target.indexOf(legacy[0]);
  }
  if (i === -1) target.unshift(matches[0]);
  else target[i] = matches[0];
}
