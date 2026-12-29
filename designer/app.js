import { studioRequest, fingerprint, reconcile, watchPublished } from './sync.js';
import {
  defaults,
  saveComponent,
  linkComponent,
  removeComponent,
  updateComponent,
  publishItem,
  publicContent,
  normalize,
  labels,
  themes,
  languages,
  readImage,
  audioLimits,
  homeSections,
  sectionOrder,
  validEmail,
  ensureJobAddresses,
  normalizeAppearance,
  appearanceFonts,
  appearanceRanges,
  themeFile,
  readThemeFile,
  load,
  save,
  lastBase,
} from './state.js';
import { renderSite } from './render.js';
import { backup, download, zipSite, zipEditable } from './publish.js';

const $ = (id) => document.getElementById(id);
const requested = new URLSearchParams(location.search).get('lang') || navigator.language;
const pt = requested.startsWith('pt');
const t = (en, br) => (pt ? br : en);
document.documentElement.lang = t('en', 'pt-BR');
const panel = $('panel'),
  frame = $('preview'),
  dialog = $('dialog'),
  sheet = $('sheet');
const localStudio =
  document.documentElement.dataset.localStudio === 'true' &&
  !document.documentElement.dataset.published &&
  location.pathname.startsWith('/designer/') &&
  !new URLSearchParams(location.search).has('standalone');
if (localStudio) document.documentElement.dataset.portfolio = 'self';
const source = document.documentElement.dataset.portfolio;
if (source) setTimeout(() => document.body.removeAttribute('data-opening'), 6000);
const native = source ? await import('./native.js') : null;
const templates = new Map();
const journal = native
  ? (await import('./editorial.js')).editorial({
      el,
      act,
      t,
      open,
      sheet,
      dialog,
      normalize,
      publicContent,
      compareVersion,
      getData: () => data,
      currentPage,
      restore(next) {
        dialog.close();
        change(() => {
          data = next;
          edition = null;
          tab = 0;
          inspected = null;
          postIndex = 0;
          previewList = '';
        });
      },
      change,
      studioRequest,
      languages,
      siteOrigin: source === 'self' ? location.origin : source,
    })
  : null;
const siteOrigin = source === 'self' || !source ? location.origin : source;
const catalogs = new Map();
const rich = native ? await import('./rich.js') : null;
const { compose } = native ? await import('./composer.js') : {};
if (native) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = './composer.css';
  document.head.append(link);
}
async function catalog(lang) {
  if (catalogs.has(lang)) return catalogs.get(lang);
  const base = new URL('/' + lang + '/entries.json', siteOrigin);
  for (const url of [base, ...(source !== 'self' && lang === 'pt-BR' ? ['./entries.json'] : [])]) {
    try {
      const res = await fetch(url, {
        credentials: 'omit',
        cache: 'no-cache',
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const { portfolio = [], blog = [], guides = [], legacyProjects = [] } = await res.json();
      if (!Array.isArray(portfolio) || !Array.isArray(blog) || !Array.isArray(guides)) continue;
      const value = { portfolio, blog, guides, legacyProjects };
      catalogs.set(lang, value);
      return value;
    } catch {
      /* A packaged copy may still be available. */
    }
  }
  return null;
}
const publicURL = () => new URL('/' + currentPage().lang + '/', siteOrigin).href;
let seeded = false;
function portfolioSeed(library) {
  return library.portfolio
    .slice(0, 12)
    .map(({ slug, title, description, experienceId, showInExperience, stack, cover }) => ({
      page: slug,
      cover,
      title,
      description,
      image: '',
      url: '',
      experienceId,
      showInExperience,
      stack,
    }));
}
async function upgradeExamples(view) {
  // Preserve drafts with even a single edited, moved or deleted sample.
  if (
    view.projects.length !== 3 ||
    !view.projects.every(
      (p) =>
        p.page &&
        !p.image &&
        !p.url &&
        Object.keys(p).every((key) =>
          ['page', 'title', 'description', 'image', 'url'].includes(key),
        ),
    )
  )
    return;
  const library = await catalog(view.lang);
  if (
    library?.legacyProjects?.length === 3 &&
    library.portfolio.length &&
    view.projects.every((p, i) => {
      const old = library.legacyProjects[i];
      return p.page === old.slug && p.title === old.title && p.description === old.description;
    })
  ) {
    ensureJobAddresses(view.jobs);
    view.projects = portfolioSeed(library);
  }
}
async function preparePage(view) {
  if (!native || view.jobs) return view;
  const [doc, library] = await Promise.all([template(view.lang), catalog(view.lang)]);
  const seed = native.fromExample(doc, view);
  const demo =
    view.name === 'Profolio Kit' &&
    ['Um estúdio para portfólios multilíngues', 'A multilingual portfolio studio'].includes(
      view.role,
    );
  if (!demo) Object.assign(seed, view);
  else if (localStudio) {
    // Local previews can run on HTTP. Keep internal addresses as page identities
    // and reserve the HTTPS-only URL field for external destinations.
    seed.email =
      doc.querySelector('#contact a[href^="mailto:"]')?.getAttribute('href')?.slice(7) || '';
    if (library?.portfolio.length) seed.projects = portfolioSeed(library);
    if (doc.querySelector('#experience a[href="/' + view.lang + '/experience/"]')) {
      const experience = await template(view.lang, false, 'experience');
      const jobs = native.fromExample(experience, view).jobs;
      if (jobs.length > seed.jobs.length) seed.jobs = jobs;
    }
    ensureJobAddresses(seed.jobs);
    for (const project of seed.projects) {
      const slug = native.pageSlug(project, siteOrigin, view.lang);
      if (slug) {
        project.page = slug;
        project.url = '';
      }
    }
  } else if (library?.portfolio.length) {
    seed.projects = library.portfolio.slice(0, 12).map(({ slug, title, description }) => ({
      title,
      description,
      image: '',
      url: new URL('/' + view.lang + '/portfolio/' + slug + '/', siteOrigin).href,
    }));
  }
  return Object.assign(view, seed);
}
async function prepareSite(model) {
  if (!native || !model) return model;
  await Promise.all(
    [model, ...Object.values(model.translations || {})].map((view) =>
      view.jobs ? upgradeExamples(view) : preparePage(view),
    ),
  );
  return normalize(model);
}

let previewTheme, temporaryMode;
if (native) {
  try {
    previewTheme = localStorage.getItem('studio-theme');
  } catch {}
  if (!['dark', 'light'].includes(previewTheme)) previewTheme = 'dark';
  document.documentElement.dataset.studioTheme = previewTheme;
}
function defaultMode(page = currentPage()) {
  return (
    page.appearance?.initial ??
    data.appearance?.initial ??
    templates.get(page.lang)?.documentElement.dataset.theme ??
    'dark'
  );
}
function chooseSiteTheme(doc, theme) {
  const pages = [data, ...Object.values(data.translations || {})];
  if (pages.some((page) => page.appearance?.initial !== theme)) {
    remember();
    for (const page of pages) {
      page.appearance ??= native.defaultAppearance(page.accent);
      page.appearance.initial = theme;
    }
    update(false, false);
  }
  setPreviewTheme(doc, theme);
}
function setPreviewTheme(doc, theme) {
  previewTheme = theme;
  document.documentElement.dataset.studioTheme = theme;
  try {
    localStorage.setItem('studio-theme', theme);
  } catch {}
  if (frame.contentDocument && frame.contentDocument !== doc)
    applyPreviewTheme(frame.contentDocument, theme);
  applyPreviewTheme(doc, theme);
  panel.querySelector('.appearance-edit')?.refreshMode?.();
}
function applyPreviewTheme(doc, theme) {
  const root = doc?.documentElement;
  if (!root) return;
  root.dataset.theme = theme;
  native.applyAppearance(doc, currentPage());
  const button = doc.querySelector('.theme-button');
  if (button)
    button.setAttribute(
      'aria-label',
      theme === 'light' ? button.dataset.dark : button.dataset.light,
    );
}

async function template(lang, blog = false, route = '') {
  if (blog) route = 'blog';
  const key = lang + (route ? '/' + route : '');
  if (!templates.has(key)) {
    if (!Object.hasOwn(languages, lang)) throw Error('Language unavailable');
    const canonical = new URL('/' + key + '/', siteOrigin);
    let res;
    try {
      const seed = new URL(canonical);
      seed.searchParams.set('studio-template', '1');
      res = await fetch(seed, {
        credentials: 'omit',
        cache: 'no-cache',
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw Error();
    } catch {
      if ((route && route !== 'blog') || source === 'self' || lang !== 'pt-BR')
        throw Error('Portfolio unavailable');
      res = await fetch(route === 'blog' ? './blog.html' : './portfolio.html');
      if (!res.ok) throw Error('Portfolio unavailable');
    }
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    doc
      .querySelectorAll(
        'script,link:not([rel=stylesheet]),noscript,.studio-gallery,base,meta[http-equiv],object,embed',
      )
      .forEach((el) => el.remove());
    for (const node of doc.querySelectorAll('[src],link[href]')) {
      const key = node.hasAttribute('src') ? 'src' : 'href';
      node.setAttribute(key, new URL(node.getAttribute(key), canonical).href);
    }
    if (localStudio)
      for (const href of ['/live.css', '/reader.css']) {
        if (doc.querySelector('link[href$="' + href + '"]')) continue;
        const link = el('link', doc.head);
        link.rel = 'stylesheet';
        link.href = href;
      }
    const required = !route ? '.hero-copy' : route.includes('/') ? '.reading .prose' : '.listing';
    if (!doc.querySelector(required)) throw Error('Unexpected page');
    templates.set(key, doc);
  }
  return templates.get(key);
}
const tools = [t('Design', 'Design'), t('Profile', 'Perfil'), t('Projects', 'Projetos'), 'Blog'];
const palette = [
  'ff743d',
  'e14933',
  'db2763',
  'da64ab',
  '9b65df',
  '714cee',
  '485ef7',
  '1487ef',
  '029fa7',
  '167b68',
  '52a555',
  'b5cf48',
  'e9aa22',
  'a97152',
  '57576a',
  '202124',
];
const fieldNames = {
  about: t('About', 'Sobre'),
  contactTitle: t('Contact heading', 'Título do contato'),
  contactText: t('Contact text', 'Texto do contato'),
  company: t('Organization', 'Organização'),
  name: t('Name', 'Nome'),
  role: t('Headline', 'Título'),
  bio: t('Introduction', 'Apresentação'),
  email: 'Email',
  title: t('Title', 'Título'),
  description: t('Description', 'Descrição'),
  url: 'Link (https://)',
  skills: t('Skills', 'Habilidades'),
};
const max = {
  about: 2500,
  contactTitle: 180,
  contactText: 800,
  company: 120,
  name: 100,
  role: 160,
  bio: 1200,
  email: 254,
  title: 140,
  description: 600,
  url: 2048,
};
function sample() {
  const d = defaults();
  if (Object.hasOwn(languages, requested)) d.lang = requested;
  if (pt) {
    d.lang = 'pt-BR';
    d.role = 'Um estúdio para portfólios multilíngues';
    d.bio =
      'Crie um portfólio no navegador. Escolha um visual, edite seus projetos e leve seu trabalho com você.';
    const texts = [
      ['Studio visual', 'Edite sua apresentação e organize os projetos com prévia em tempo real.'],
      ['Laboratório de temas', 'Explore cores, contrastes e tipografia.'],
      [
        '30 idiomas',
        'Veja a página em outros idiomas e experimente a leitura da direita para a esquerda.',
      ],
    ];
    d.projects.forEach((p, i) => {
      [p.title, p.description] = texts[i];
      p.url = p.url.replace('/en/', '/pt-BR/');
    });
  }
  d.labels = labels(d.lang);
  return d;
}
function el(tag, parent, text) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  parent.append(e);
  return e;
}
function act(parent, text, fn, css = '') {
  const e = el('button', parent, text);
  e.className = css;
  e.type = 'button';
  e.onclick = fn;
  return e;
}
function status(text, error = false) {
  $('status').replaceChildren();
  el('span', $('status'), text);
  const action = cloud
    ? conflict
      ? t('Compare drafts', 'Comparar rascunhos')
      : t('Sync now', 'Sincronizar agora')
    : '';
  $('status').title = action ? text + ' · ' + action : text;
  if (cloud) $('status').setAttribute('aria-label', $('status').title);
  $('status').toggleAttribute('data-error', error);
}
function invalidContact() {
  return [data, ...Object.values(data.translations || {})].find((page) => !validEmail(page.email));
}
function contactError(page) {
  return (
    t('Not saved · Check contact email', 'Não salvo · Confira o e-mail de contato') +
    ' (' +
    page.lang +
    ')'
  );
}
function error(e) {
  if (invalidContact()) return status(contactError(invalidContact()), true);
  if (e.name === 'DraftConflictError')
    return status(
      t(
        'Draft changed in another tab. Back up and reload.',
        'Outra aba alterou o rascunho. Faça backup e recarregue.',
      ),
      true,
    );

  status(t('Not saved · ', 'Não salvo · ') + e.message, true);
}
let previewList = '';
let listSearch;
let data = sample(),
  tab = 0,
  inspected = null,
  past = [],
  future = [],
  rev = 0,
  dirty = false,
  group = null,
  queue = Promise.resolve(),
  timer,
  scroll = 0;
const cloud = document.documentElement.dataset.cloud === 'true';
let remoteTag = null,
  cloudReady = false,
  sending = false,
  transfer = Promise.resolve(),
  finishTransfer,
  cloudTimer,
  needsUpload = false;
let published = null,
  base = null,
  hasDraft = false,
  conflict = false;
const reader = cloud && !native ? await import('./reader.js') : null;
let edition = null,
  postIndex = 0;
function currentPage(doc = data) {
  return doc.translations?.[edition] ?? doc;
}
function profileOnly(doc) {
  const { translations, posts, favicon, portrait, trash, ...page } = currentPage(doc);
  return page;
}
function customPosts() {
  return (data.posts || []).filter((post) => post.lang === currentPage().lang);
}
function postsHere() {
  const lang = currentPage().lang;
  const saved = customPosts().filter((item) => !item.standalone);
  const originals = catalogs.get(lang)?.blog || [];
  // Opening a source page must not create a new revision or overwrite a private edit.
  const result = saved.filter((p) => !p.page || !originals.some((item) => item.slug === p.page));
  for (const item of originals) {
    const override = saved.find((p) => p.page === item.slug);
    result.push(override || { ...item, lang, page: item.slug, mdx: true, draft: false });
  }
  return result;
}
function adopt(post) {
  data.posts ??= [];
  if (!data.posts.includes(post)) data.posts.push(post);
}
// Use the same localized page, styles and DOM bindings as the public reader.
async function documentPage(entry, isPost, original) {
  const page = currentPage();
  const section = isPost ? 'blog' : 'portfolio';
  const slug = isPost ? entry.page : original?.slug || entry.page;
  const route = slug ? section + '/' + slug : section;
  const path = '/' + page.lang + '/' + route + '/';
  const doc = (await template(page.lang, false, route)).cloneNode(true);
  if (previewTheme) doc.documentElement.dataset.theme = previewTheme;
  native.applyPage(doc, page, data.posts, path, true, slug ? null : entry, rich, siteOrigin);
  const paper = doc.querySelector('.prose');
  if (!paper) throw Error('Page unavailable');
  // Recreate editable blocks from the draft after mounting the page.
  paper.replaceChildren();
  doc
    .querySelectorAll('.reading > .workshop, .reading > #source, .reading > .ws-links')
    .forEach((node) => node.remove());
  doc.documentElement.dataset.root = siteOrigin + '/';
  return doc;
}
async function experiencePage(entry) {
  const page = currentPage();
  const doc = (await template(page.lang, false, 'experience')).cloneNode(true);
  const path = '/' + page.lang + '/experience/';
  native.applyPage(doc, page, data.posts, path, true, null, rich, siteOrigin);
  const main = doc.querySelector('main');
  const label =
    main.querySelector('#list-title,h1')?.textContent.trim() || t('Experience', 'Experiência');
  main.replaceChildren();
  const article = el('article', main);
  article.className = 'reading wrap';
  const header = el('div', article);
  header.className = 'measure';
  const top = el('div', header);
  top.className = 'entry-top';
  const back = el('a', top);
  back.className = 'section-link';
  back.href = path;
  el('span', back, ['ar', 'fa', 'he'].includes(page.lang) ? '→' : '←').setAttribute(
    'aria-hidden',
    'true',
  );
  back.append(' ' + label);
  if (entry.icon) {
    const icon = el('img', header);
    icon.src = entry.icon;
    icon.width = icon.height = 48;
    icon.alt = '';
  }
  const heading = el('h1', header);
  heading.id = 'entry-title';
  if (entry.company.trim()) {
    heading.dataset.company = entry.company.trim();
    el(
      'style',
      doc.head,
      '#entry-title[data-company]:not(:empty)::after{content:" — " attr(data-company)}',
    );
  }
  el('p', header).className = 'deck';
  el('div', article).className = 'prose measure';
  const links = native.relatedProjects(native.elementFactory(doc), page.projects, entry, page.lang);
  if (links) article.append(links);
  doc.documentElement.dataset.root = siteOrigin + '/';
  return doc;
}
function jobSettings(row, page, job, i) {
  act(
    row,
    t('Edit content', 'Editar conteúdo'),
    () => editDocument(job, false, false, true),
    'edit-document',
  );
  const box = el('details', row);
  box.className = 'job-settings project-search';
  el('summary', box, 'URL · SEO · ' + languages[page.lang]);
  function field(label, key, limit, multiline = false) {
    const control = el(multiline ? 'textarea' : 'input', el('label', box, label));
    control.name = 'job-' + i + '-' + key;
    control.maxLength = limit;
    control.autocomplete = 'off';
    control.lang = page.lang;
    control.dir = 'auto';
    return control;
  }
  const slug = field(t('Experience slug', 'Endereço da experiência'), 'slug', 80);
  slug.autocapitalize = 'none';
  slug.spellcheck = false;
  slug.dir = 'ltr';
  slug.placeholder = t('my-experience', 'minha-experiencia');
  const address = field(t('URL after publication', 'URL após publicar'), 'address', 2048, true);
  address.readOnly = true;
  address.dir = 'ltr';
  address.rows = 3;
  address.onclick = () => address.select();
  const copy = act(
    box,
    t('Copy URL', 'Copiar URL'),
    async () => {
      try {
        await navigator.clipboard.writeText(address.value);
        notice.textContent = t('URL copied.', 'URL copiada.');
      } catch {
        address.focus();
        address.select();
        notice.textContent = t('Copy the selected address.', 'Copie o endereço selecionado.');
      }
    },
    'outline',
  );
  const notice = el('small', box);
  notice.setAttribute('role', 'status');
  const title = field(t('SEO title', 'Título SEO'), 'seo-title', 120);
  const description = field(t('SEO description', 'Descrição SEO'), 'seo-description', 320, true);
  title.value = job.seo?.title || '';
  description.value = job.seo?.description || '';
  const preview = el('section', box);
  preview.className = 'project-snippet';
  preview.lang = page.lang;
  preview.dir = ['ar', 'he', 'fa'].includes(page.lang) ? 'rtl' : 'ltr';
  const heading = el('strong', preview);
  const excerpt = el('span', preview);
  function refresh() {
    if (document.activeElement !== slug) slug.value = job.slug || '';
    const valid = job.slug && (job.company.trim() || job.title.trim());
    address.value = valid
      ? new URL('/' + page.lang + '/experience/' + job.slug + '/', siteOrigin).href
      : '';
    address.placeholder = t('Add a company or position first.', 'Preencha a empresa ou o cargo.');
    copy.disabled = !valid;
    notice.textContent = '';
    title.placeholder = [job.title, job.company, page.name].filter(Boolean).join(' — ');
    description.placeholder = job.description;
    heading.textContent = title.value.trim() || title.placeholder;
    excerpt.textContent = description.value.trim() || job.description || job.title;
  }
  function finish() {
    if (!job.slug && (job.company.trim() || job.title.trim())) {
      ensureJobAddresses(page.jobs);
      update(false, false);
    }
    refresh();
  }
  for (const control of row.querySelectorAll(':scope > label input'))
    control.addEventListener('blur', finish);
  row.addEventListener('jobcommit', finish);
  slug.oninput = () => {
    const value = slug.value;
    const duplicate = page.jobs.some((other) => other !== job && other.slug === value);
    const invalid = !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
    feedback(
      slug,
      duplicate
        ? t('This address is in use.', 'Este endereço já está em uso.')
        : invalid
          ? t('Use lowercase letters, digits and hyphens.', 'Use minúsculas, números e hífens.')
          : '',
    );
    if (duplicate || invalid) {
      address.value = '';
      address.placeholder = t('Last valid URL retained.', 'Última URL válida mantida.');
      notice.textContent = '';
      copy.disabled = true;
      return;
    }
    remember(slug);
    job.slug = value;
    refresh();
    update(false, false);
  };
  slug.onblur = () => {
    group = null;
    if (slug.value !== (job.slug || '')) {
      slug.value = job.slug || '';
      feedback(slug, '');
      refresh();
      notice.textContent = t('Restored the last valid URL.', 'Última URL válida restaurada.');
    }
  };
  for (const control of [title, description]) {
    control.oninput = () => {
      remember(control);
      if (title.value.trim() || description.value.trim())
        job.seo = { title: title.value, description: description.value };
      else delete job.seo;
      refresh();
      update(false, false);
    };
    control.onblur = () => {
      group = null;
    };
  }
  refresh();
  return refresh;
}
// A short-lived form keeps incomplete addresses and image uploads out of the
// autosaved draft. Only changed fields are committed, never a copy of the body.
function openProperties(item, isPost = false, isJob = false, after = () => {}) {
  if ($('doc-properties')) return;
  const page = currentPage();
  const project = !isJob && !isPost;
  const source = project ? native.pageSlug(item, siteOrigin, page.lang) : item.page;
  const fixed =
    source &&
    (!project || item.page || catalogs.get(page.lang)?.portfolio.some((p) => p.slug === source));
  const modal = el('dialog', document.body);
  modal.id = 'doc-properties';
  modal.setAttribute('aria-labelledby', 'doc-properties-heading');
  const form = el('form', modal);
  const head = el('div', form);
  head.className = 'collection-head';
  el('h2', head, t('Page properties', 'Propriedades da página')).id = 'doc-properties-heading';
  el('small', head, languages[page.lang]);
  function field(key, label, limit, value = '', type = 'text') {
    const control = el(type === 'textarea' ? 'textarea' : 'input', el('label', form, label));
    if (type !== 'textarea') control.type = type;
    control.id = 'properties-' + key;
    control.autocomplete = 'off';
    control.dir = 'auto';
    control.maxLength = limit;
    control.value = value;
    return control;
  }
  let motion, sampleImage, experience, feature, stack;
  if (project) {
    const jobs = ensureJobAddresses(snapshot(page.jobs || []));
    experience = el('select', el('label', form, t('Linked experience', 'Experiência vinculada')));
    experience.id = 'properties-experience';
    experience.style.cssText =
      'width:100%;min-width:0;max-width:100%;min-height:44px;color:var(--ink);background:var(--soft);border:1px solid var(--line);border-radius:10px;font-size:16px;padding:8px';
    experience.add(new Option(t('No experience', 'Sem vínculo'), ''));
    for (const job of jobs) {
      const name = [job.company, job.title].filter(Boolean).join(' · ');
      if (name) experience.add(new Option(name, job.id));
    }
    experience.value = item.experienceId || '';
    if (experience.selectedIndex < 0) experience.value = '';
    const label = el(
      'label',
      form,
      t('Also show this project in the experience', 'Mostrar este projeto também na experiência'),
    );
    label.className = 'toggle';
    feature = el('input', label);
    feature.id = 'properties-show-in-experience';
    feature.type = 'checkbox';
    feature.checked = !!experience.value && item.showInExperience === true;
    feature.disabled = !experience.value;
    experience.onchange = () => {
      feature.disabled = !experience.value;
      if (feature.disabled) feature.checked = false;
    };
    stack = field('stack', t('Technology stack', 'Tecnologias'), 240, item.stack || '');
    stack.placeholder = 'TypeScript · React';
    motion = el(
      'select',
      el('label', form, t('Project card animation', 'Animação do cartão do projeto')),
    );
    motion.id = 'properties-card-motion';
    for (const [value, label] of [
      ['auto', t('Site default', 'Padrão do site')],
      ['none', t('No animation', 'Sem animação')],
      ['lift', t('Lift', 'Elevar')],
      ['zoom', t('Zoom', 'Ampliar')],
      ['tilt', t('Tilt', 'Inclinar')],
    ])
      motion.add(new Option(label, value));
    motion.value = item.cardMotion || 'auto';
    const sample = act(form, '', play, 'motion-sample');
    sample.setAttribute('aria-label', t('Preview card animation', 'Testar animação do cartão'));
    const card = el('span', sample);
    const initial = el('span', card, Array.from(item.title.trim())[0] || '✦');
    const img = el('img', card);
    img.alt = '';
    const fallback = item.cover
      ? new URL(item.cover, siteOrigin).href
      : fixed &&
        templates
          .get(page.lang)
          ?.querySelector(
            '#portfolio .story[href="/' + page.lang + '/portfolio/' + source + '/"] .art img',
          )?.src;
    sampleImage = (value) => {
      const src = value || fallback;
      initial.hidden = !!src;
      img.hidden = !src;
      if (src) img.src = src;
      else img.removeAttribute('src');
    };
    img.onerror = () => {
      img.hidden = true;
      initial.hidden = false;
    };
    el('bdi', card, item.title || t('Project', 'Projeto'));
    const caption = el('small', sample);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function play() {
      const disabled = reduced.matches || page.motion === false;
      sample.dataset.effect = disabled ? 'none' : motion.value;
      caption.textContent = disabled
        ? t('Reduced motion', 'Movimento reduzido')
        : motion.value === 'none'
          ? t('Static card', 'Cartão estático')
          : t('Test animation', 'Testar animação');
      sample.classList.remove('playing');
      void sample.offsetWidth;
      sample.classList.add('playing');
    }
    sample.onanimationend = () => sample.classList.remove('playing');
    motion.onchange = play;
    play();
  }
  const company = isJob && field('company', t('Company', 'Organização'), 120, item.company);
  const date =
    isPost && !item.standalone && field('date', t('Date', 'Data'), 10, item.date, 'date');
  let ready;
  if (isPost) {
    if (date) {
      date.required = true;
      date.min = '0001-01-01';
      date.max = '9999-12-31';
    }
    const wrap = el(
      'label',
      form,
      t('Include in next publication', 'Incluir na próxima publicação'),
    );
    wrap.className = 'toggle';
    ready = el('input', wrap);
    ready.type = 'checkbox';
    ready.checked = !item.draft;
    ready.disabled = !item.title.trim() || !item.body.trim();
    if (ready.disabled)
      el(
        'small',
        form,
        t('Add a title and body first.', 'Preencha o título e o conteúdo primeiro.'),
      );
    if (source)
      el(
        'small',
        form,
        t(
          'Private changes leave the original article public.',
          'Com alterações privadas, o artigo original continua público.',
        ),
      );
  }
  const slug = !fixed && field('slug', t('Page slug', 'Endereço da página'), 80, item.slug);
  const address = field('address', t('URL after publication', 'URL após publicar'), 2048);
  address.readOnly = true;
  address.dir = 'ltr';
  address.onclick = () => address.select();
  const copy = act(
    form,
    t('Copy URL', 'Copiar URL'),
    async () => {
      try {
        await navigator.clipboard.writeText(address.value);
        copy.textContent = t('Copied', 'Copiado');
      } catch {
        address.focus();
        address.select();
      }
    },
    'outline',
  );
  function refresh() {
    const value = slug ? slug.value : source;
    const next = { ...item, slug: value || undefined };
    if (slug) {
      const duplicate = isPost
        ? customPosts().some((p) => p !== item && !p.page && p.slug === value)
        : isJob
          ? page.jobs.some((j) => j !== item && value && j.slug === value)
          : projectSlugTaken(item, value || item.id);
      slug.setCustomValidity(
        duplicate ? t('This address is in use.', 'Este endereço já está em uso.') : '',
      );
      feedback(slug, !slug.validity.valid ? slug.validationMessage : '');
    }
    const path = isPost
      ? native.articleLink(next)
      : isJob
        ? value && '/' + page.lang + '/experience/' + value + '/'
        : fixed
          ? '/' + page.lang + '/portfolio/' + source + '/'
          : (value || item.id) &&
            '/' + page.lang + '/portfolio/projects/' + (value || item.id) + '/';
    address.value = path && (!slug || slug.validity.valid) ? new URL(path, siteOrigin).href : '';
    address.placeholder = t('Generated when saved', 'Gerado ao salvar');
    copy.disabled = !address.value;
    copy.textContent = t('Copy URL', 'Copiar URL');
  }
  if (slug) {
    slug.dir = 'ltr';
    slug.pattern = '[a-z0-9]+(-[a-z0-9]+)*';
    slug.spellcheck = false;
    slug.autocapitalize = 'none';
    slug.required = isPost || (isJob && !!item.slug);
    slug.oninput = refresh;
  }
  refresh();
  const initialLink =
    project && fixed && native.pageSlug({ url: item.url }, siteOrigin, page.lang) === source
      ? ''
      : item.url;
  const link =
    project &&
    field(
      'link',
      t('External link (optional)', 'Link externo (opcional)'),
      2048,
      initialLink,
      'url',
    );
  if (link) {
    link.placeholder = 'https://';
    link.oninput = () => {
      checkProjectLink(link);
      link.setCustomValidity(
        link.getAttribute('aria-invalid') === 'true'
          ? link.parentElement.querySelector('small').textContent
          : '',
      );
    };
  }
  let icon = item.icon,
    image = item.image;
  if (isJob) {
    const area = el('div', form);
    area.className = 'job-item';
    iconUpload(
      area,
      () => icon,
      (value) => {
        icon = value;
      },
    );
  }
  const notice = el('small', form);
  notice.setAttribute('role', 'status');
  if (project) {
    const thumb = el('img', form);
    thumb.alt = '';
    const file = el('input', form);
    file.type = 'file';
    file.hidden = true;
    file.accept = 'image/png,image/jpeg,image/webp';
    const bar = el('div', form);
    bar.className = 'row';
    const pick = act(bar, t('Choose cover', 'Escolher capa'), () => file.click(), 'outline');
    const remove = act(bar, t('Remove cover', 'Remover capa'), () => setImage(''), 'outline');
    function setImage(value) {
      image = value;
      sampleImage(value);
      remove.hidden = thumb.hidden = !value;
      if (value) thumb.src = value;
      else thumb.removeAttribute('src');
    }
    setImage(image);
    file.onchange = async () => {
      const selected = file.files?.[0];
      if (!selected) return;
      file.value = '';
      pick.disabled = remove.disabled = save.disabled = true;
      notice.textContent = t('Preparing image…', 'Preparando imagem…');
      try {
        const value = await readImage(selected);
        if (modal.open) setImage(value);
        notice.textContent = '';
      } catch {
        notice.textContent = t(
          'Choose a PNG, JPEG or WebP up to 12 MB.',
          'Escolha um PNG, JPEG ou WebP de até 12 MB.',
        );
      } finally {
        pick.disabled = remove.disabled = save.disabled = false;
      }
    };
  }
  const seoTitle = !isPost && field('title', t('SEO title', 'Título SEO'), 120, item.seo?.title);
  const seoDescription =
    !isPost &&
    field(
      'description',
      t('SEO description', 'Descrição SEO'),
      320,
      item.seo?.description,
      'textarea',
    );
  if (isPost)
    el(
      'small',
      form,
      t(
        'Edit the title and summary on the page to update SEO.',
        'Edite o título e o resumo na página para atualizar o SEO.',
      ),
    );
  else {
    seoTitle.placeholder = [item.title, item.company, page.name].filter(Boolean).join(' — ');
    seoDescription.placeholder = item.description || '';
  }
  const controls = el('div', form);
  controls.className = 'row';
  act(controls, t('Cancel', 'Cancelar'), () => modal.close(), 'outline');
  const save = el('button', controls, t('Save', 'Salvar'));
  save.className = 'main';
  save.type = 'submit';
  const error = el('small', form);
  error.setAttribute('role', 'alert');
  controls.before(error);
  form.onsubmit = (e) => {
    e.preventDefault();
    if (currentPage() !== page || form.querySelector('.icon-upload button:disabled')) return;
    const patch = {};
    if (slug && slug.value !== (item.slug || '')) patch.slug = slug.value || undefined;
    if (company && company.value !== item.company) patch.company = company.value;
    if (icon !== item.icon) patch.icon = icon || undefined;
    if (image !== item.image) patch.image = image;
    if (project) {
      if (
        experience.value !== (item.experienceId || '') ||
        feature.checked !== !!item.showInExperience
      ) {
        patch.experienceId = experience.value || undefined;
        patch.showInExperience = experience.value ? feature.checked : undefined;
      }
      if (stack.value.trim() !== (item.stack || '')) patch.stack = stack.value.trim() || undefined;
    }
    if (motion && motion.value !== (item.cardMotion || 'auto'))
      patch.cardMotion = motion.value === 'auto' ? undefined : motion.value;
    if (link && link.value !== initialLink) patch.url = link.value;
    if (date && date.value !== item.date) patch.date = date.value;
    if (ready && ready.checked === item.draft) patch.draft = !ready.checked;
    if (
      !isPost &&
      (seoTitle.value !== (item.seo?.title || '') ||
        seoDescription.value !== (item.seo?.description || ''))
    )
      patch.seo =
        seoTitle.value.trim() || seoDescription.value.trim()
          ? { title: seoTitle.value, description: seoDescription.value }
          : undefined;
    if (!Object.keys(patch).length) {
      modal.close();
      return;
    }
    if (project && fixed) patch.page = source;
    else if (project && !item.id) {
      patch.id = crypto.randomUUID();
      if (!patch.slug) {
        const probe = { title: item.title };
        suggestProjectSlug(probe);
        if (probe.slug) patch.slug = probe.slug;
      }
    }
    const apply = (model, view) => {
      const list = isPost ? (model.posts ??= []) : isJob ? view.jobs : view.projects;
      const index = (isPost ? data.posts || [] : isJob ? page.jobs : page.projects).indexOf(item);
      if (index < 0) {
        if (
          !isPost ||
          !item.page ||
          list.some((post) => post.lang === item.lang && post.page === item.page)
        )
          throw Error(t('Reopen this page.', 'Reabra a página.'));
        list.push(model === data ? item : snapshot(item));
      }
      const target = list[index < 0 ? list.length - 1 : index];
      if (isPost && !item.standalone && patch.slug && view.listings?.blog?.order) {
        const blog = view.listings.blog;
        blog.order = blog.order.map((id) =>
          id === 'post/' + target.slug ? 'post/' + patch.slug : id,
        );
      }
      for (const [key, value] of Object.entries(patch))
        if (value === undefined) delete target[key];
        else target[key] = value;
      if (isJob || patch.experienceId) ensureJobAddresses(view.jobs);
      return target;
    };
    try {
      const trial = snapshot(data);
      const candidate = apply(trial, currentPage(trial));
      if (isJob && candidate.slug !== item.slug) patch.slug = candidate.slug;
      if (cloud && new Blob([JSON.stringify(normalize(trial))]).size > 3950000)
        throw Error(t('Reduce the image size first.', 'Reduza o tamanho da imagem primeiro.'));
      if (!cloud) normalize(trial);
    } catch (err) {
      error.textContent = err.message;
      error.scrollIntoView({ block: 'center' });
      return;
    }
    remember();
    apply(data, page);
    update(false, false);
    modal.close();
    after(patch);
    if (!$('composer')) {
      draw();
      paint(false, true);
    }
  };
  modal.onclose = () => modal.remove();
  modal.showModal();
}
let replacingDocument = false;
function editDocument(item, isPost = false, previewOnly = false, isJob = false) {
  if (isJob) ensureJobAddresses(currentPage().jobs);
  const lang = currentPage().lang;
  const slug = !isJob && !isPost && native.pageSlug(item, siteOrigin, lang);
  const original = slug && catalogs.get(lang)?.portfolio.find((x) => x.slug === slug);
  const entry =
    !isPost && item.body === undefined && original
      ? { ...item, body: original.body, mdx: true }
      : item;
  if (slug && item.body === undefined && !original && !catalogs.has(lang)) {
    syncMessage(
      t('Reload to fetch the original page.', 'Recarregue para obter a página original.'),
      true,
    );
    return;
  }
  const key = {};
  const returnTab = tab;
  const entryTitle = entry.title;
  // Legacy examples placed the workshop outside the document. Import it once.
  // The version bit distinguishes deliberate removal from a pre-block draft.
  const guide = isPost ? item.page : original?.slug;
  const inherited =
    guide && catalogs.get(lang)?.guides?.includes((isPost ? 'blog/' : 'portfolio/') + guide);
  const entryBody =
    inherited && !item.blockPreviews
      ? rich.withPreview(entry.body, guide, !entry.mdx)
      : entry.body || '';
  const initialDescription = entry.description || '';
  let initialDraft = item.draft;
  const initialBody = item.body;
  let id = item.id || crypto.randomUUID();
  const collection = isJob
    ? 'experience'
    : isPost
      ? item.standalone
        ? 'pages'
        : 'blog'
      : 'portfolio';
  const openedInDrawer = editorDrawer.open;
  let wasStored = !isPost || data.posts?.includes(item);
  const originalItem = snapshot(item);
  compose({
    pickDocumentBlock,
    collection,
    collectionLabel: sectionNames[collection],
    onNavigate(key) {
      if (key === 'pages') pageExplorer();
      else visitCollection(key);
    },
    entry: { ...entry, body: entryBody, mdx: inherited || entry.mdx },
    previewOnly,
    experience: isJob,
    onProperties() {
      if (previewOnly) return;
      openProperties(item, isPost, isJob, (patch) => {
        // Body undo may roll back the content override but must keep properties.
        wasStored = true;
        for (const [name, value] of Object.entries(patch)) {
          if (value === undefined) delete originalItem[name];
          else originalItem[name] = value;
        }
        if (patch.id) id = patch.id;
        if (composer)
          composer.dataset.route = 'edit/' + collection + '/' + documentKey(item, collection);
        if (isPost) {
          if ('draft' in patch) initialDraft = patch.draft;
          if (!entryTitle.trim() || !initialBody?.trim()) originalItem.draft = true;
        }
        const doc = document.querySelector('#composer .doc-surface')?.contentDocument;
        if (!doc) return;
        if (isJob) {
          const title = doc.querySelector('.doc-title');
          if (!title) return;
          title.dataset.company = item.company.trim();
          if (!title.dataset.company) delete title.dataset.company;
          if (!doc.getElementById('company-label')) {
            el(
              'style',
              doc.head,
              '#entry-title[data-company]:not(:empty)::after{content:" — " attr(data-company)}',
            ).id = 'company-label';
          }
          const icon = title.parentElement.querySelector(':scope > img');
          if (!item.icon) icon?.remove();
          else {
            const img = icon || doc.createElement('img');
            img.alt = '';
            img.src = item.icon;
            img.height = img.width = 48;
            if (!icon) title.before(img);
          }
        } else if (isPost) {
          const date = doc.querySelector('.entry-top time');
          if (date) {
            date.dateTime = item.date;
            date.textContent = new Intl.DateTimeFormat(lang, {
              dateStyle: 'medium',
              timeZone: 'UTC',
              calendar: 'gregory',
            }).format(new Date(item.date));
          }
        } else {
          const body = doc.querySelector('.prose');
          if (!body) return;
          if ('stack' in patch || 'experienceId' in patch) {
            doc.querySelector('[data-project-meta]')?.remove();
            const meta = native.projectMeta(
              native.elementFactory(doc),
              currentPage().jobs,
              item,
              lang,
            );
            if (meta) doc.querySelector('.deck')?.after(meta);
          }
          if ('image' in patch) {
            const old = body.parentElement.querySelector(':scope > .art');
            if (!item.image) old?.remove();
            else {
              const frame = old || doc.createElement('div');
              frame.className = 'art';
              const img = doc.createElement('img');
              img.alt = '';
              img.src = item.image;
              frame.replaceChildren(img);
              if (!old) body.before(frame);
            }
          }
          if ('url' in patch) {
            const summary = doc.querySelector('.deck');
            const old = summary?.parentElement.querySelector('a.button.secondary');
            if (old?.matches('a.button.secondary')) old.remove();
            if (item.url && summary) {
              const link = doc.createElement('a');
              link.href = item.url;
              link.rel = 'noopener noreferrer';
              link.className = 'button secondary';
              link.textContent = new URL(item.url).hostname + ' ↗';
              summary.after(link);
            }
          }
        }
      });
    },
    loadPage: () => (isJob ? experiencePage(entry) : documentPage(entry, isPost, original)),
    theme:
      (previewOnly && temporaryMode) ||
      previewTheme ||
      templates.get(lang)?.documentElement.dataset.theme ||
      'dark',
    setPreviewTheme: applyPreviewTheme,
    chooseSiteTheme,
    lang,
    t,
    origin: siteOrigin,
    kind: isJob
      ? t('Experience', 'Experiência')
      : item.standalone
        ? t('Page', 'Página')
        : isPost
          ? 'Blog'
          : tools[2],
    canAttach(media) {
      const existing = JSON.stringify(item.media || {}).length;
      const used = new Blob([JSON.stringify(data)]).size;
      return used - existing + JSON.stringify(media).length < 3950000;
    },
    onEdit(doc) {
      remember(key);
      // Undoing the entire edit should also remove a newly created override.
      if (
        doc.title === entryTitle &&
        doc.description === initialDescription &&
        doc.body === entryBody
      ) {
        if (!wasStored && data.posts?.includes(item))
          data.posts.splice(data.posts.indexOf(item), 1);
        for (const k of Object.keys(item)) delete item[k];
        Object.assign(item, originalItem);
        update(false, false);
        return;
      }
      if (isPost) adopt(item);
      item.title = doc.title;
      if (originalItem.description !== undefined || doc.description)
        item.description = doc.description;
      else delete item.description;
      // Editing metadata must not migrate the body or duplicate an inherited demo.
      if (doc.body === entryBody) {
        for (const field of ['body', 'mdx', 'media', 'blockPreviews', 'id']) {
          if (Object.hasOwn(originalItem, field)) item[field] = originalItem[field];
          else delete item[field];
        }
      } else {
        item.body = doc.body;
        if (inherited && doc.mdx) item.blockPreviews = true;
        if (doc.mdx) item.mdx = true;
        else delete item.mdx;
        if (doc.mdx && Object.keys(doc.media).length) item.media = doc.media;
        else delete item.media;
      }
      if (isPost) {
        item.draft = initialDraft || !item.title.trim() || !item.body.trim();
      } else if (!isJob) {
        if (original) item.page = original.slug;
        else if (item.body?.trim()) item.id = id;
        if (initialBody === undefined && !original && !item.body?.trim()) {
          if (!originalItem.id) delete item.id;
          delete item.body;
          delete item.mdx;
        }
      }
      update(false, false);
    },
    onClose() {
      if (
        !previewOnly &&
        !isJob &&
        !isPost &&
        item.id &&
        !item.page &&
        !item.slug &&
        item.title.trim() &&
        (!entryTitle.trim() || !originalItem.id)
      ) {
        suggestProjectSlug(item);
        if (item.slug) update(false, false);
      }
      group = null;
      tab = returnTab;
      if (isJob && !previewOnly) {
        if (!item.slug && (item.company.trim() || item.title.trim())) {
          ensureJobAddresses(currentPage().jobs);
          update(false, false);
        }
        profileSection = 'work';
      }
      if (openedInDrawer && touchMode() && !editorDrawer.open) editorDrawer.showModal();
      draw();
      if (isJob && !previewOnly) {
        const index = currentPage().jobs.indexOf(item);
        const row = panel.querySelector('[data-job="' + index + '"]');
        if (row) row.open = true;
      }
      paint(false, touchMode() && !editorDrawer.open);
    },
  });
  const composer = $('composer');
  // Stay inside the editor when navigating between projects and roles.
  composer?.querySelector('.doc-surface')?.addEventListener('load', (event) => {
    event.currentTarget.contentDocument?.addEventListener(
      'click',
      (e) => {
        const link = e.target.closest('[data-case-links] a,[data-project-meta] a');
        if (!link) return;
        const href = link.getAttribute('href');
        const page = currentPage();
        const job = !!link.closest('[data-project-meta]');
        const destination = job
          ? page.jobs?.find((j) => j.slug && '/' + lang + '/experience/' + j.slug + '/' === href)
          : page.projects.find((p) => native.projectLink(p, lang) === href);
        if (!destination) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        replacingDocument = true;
        composer.addEventListener(
          'close',
          () => {
            replacingDocument = false;
            editDocument(destination, false, previewOnly, job);
          },
          { once: true },
        );
        composer.close();
      },
      true,
    );
  });
  if (composer) composer.dataset.route = 'edit/' + collection + '/' + documentKey(item, collection);
}
function startTransfer() {
  sending = true;
  transfer = new Promise((resolve) => {
    finishTransfer = resolve;
  });
}
function endTransfer() {
  sending = false;
  finishTransfer();
}
const isPublished = document.documentElement.dataset.published === 'true';
const publishedURL = new URL('./published.json', import.meta.url);
function syncMessage(text, warning = false) {
  const line = $('syncMessage');
  line.textContent = text;
  line.hidden = !text;
  line.toggleAttribute('data-error', warning);
}
function warnConflict() {
  conflict = true;
  status(t('Review changes', 'Revisar alterações'), true);
  if (native) {
    syncMessage(
      t('Local and cloud drafts differ.', 'Os rascunhos local e da nuvem divergem.'),
      true,
    );
    act($('syncMessage'), t('Compare', 'Comparar'), () => files.click(), 'outline');
    return;
  }
  if (cloud)
    return syncMessage(
      t(
        'Compare the local and cloud drafts in Files.',
        'Compare os rascunhos local e da nuvem em Arquivos.',
      ),
      true,
    );
  syncMessage(
    t(
      'The site has changed. Your draft is safe. Compare versions in Files.',
      'O site mudou. Rascunho preservado. Compare em Arquivos.',
    ),
    true,
  );
}
if (isPublished) {
  try {
    const response = await fetch(publishedURL, {
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    if (!response.ok) throw Error();
    published = normalize(await response.json());
    data = snapshot(published);
    base = await fingerprint(published);
  } catch {
    status(
      t(
        'Cannot read published page. Reload or restore a backup.',
        'Falha ao ler a página publicada. Recarregue ou restaure um backup.',
      ),
      true,
    );
  }
}
try {
  const last = await load();
  if (last) {
    hasDraft = true;
    data = last;
    if (isPublished) {
      const action = published ? reconcile(lastBase(), await fingerprint(last), base) : 'local';
      if (action === 'pull' || action === 'equal') {
        data = snapshot(published);
        if (lastBase() !== base) await save(data, base);
      } else {
        base = lastBase();
        if (action === 'conflict') warnConflict();
      }
    }
  }
  if (last) status(t('Local draft restored', 'Rascunho local recuperado'));
  else if (published) status(t('Published version', 'Versão publicada'));
  else if (!document.documentElement.dataset.published) status(t('Local draft', 'Rascunho local'));
} catch {
  status(t('Storage unavailable · Keep a backup', 'Sem armazenamento · Faça backup'), true);
}
if (cloud) {
  base = lastBase();
  if (!hasDraft && native && document.documentElement.dataset.personal) {
    const initial = await fetch('./initial.json', { cache: 'no-store' });
    if (!initial.ok) throw Error('Missing initial profile');
    data = normalize(await initial.json());
  }
  await pullDraft(true);
}
if (native) {
  if (data.translations?.[requested]) edition = requested;
  try {
    if (!data.jobs) seeded = true;
    data = await prepareSite(data);
    await Promise.all([template(currentPage().lang), catalog(currentPage().lang)]);
    setPreviewTheme(frame.contentDocument, defaultMode());
  } catch {
    syncMessage(
      t(
        'Portfolio unavailable. Reload to retry.',
        'Portfólio indisponível. Atualize para tentar de novo.',
      ),
      true,
    );
  }
}
const requestedTheme = cloud ? null : new URLSearchParams(location.search).get('theme');
if (themes.includes(requestedTheme)) {
  if (data.theme !== requestedTheme) {
    past.push(historyEntry());
    data.theme = requestedTheme;
    status(t('Trying a theme · Edit to save', 'Testando tema · Edite para salvar'));
  }
  const url = new URL(location.href);
  url.searchParams.delete('theme');
  history.replaceState(null, '', url);
}
function snapshot(d) {
  return structuredClone(d);
}
function historyEntry() {
  return { data: snapshot(data), edition, postIndex, tab, inspected };
}
function remember(key) {
  if (!key || key !== group) {
    past.push(historyEntry());
    if (past.length > 35) past.shift();
  }
  group = key;
  future.length = 0;
}
function buttons() {
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  for (const id of ['undo', 'redo']) {
    const mobile = $('mobile-' + id);
    if (mobile) mobile.disabled = $(id).disabled;
  }
}
function update(rebuild = true, preview = true, remote = false) {
  if (cloud && !remote) {
    needsUpload = true;
    clearTimeout(cloudTimer);
  }

  buttons();
  if (rebuild) draw();
  if (preview) paint();
  dirty = true;
  if (!conflict) syncMessage('');
  const id = ++rev;
  let current;
  try {
    current = normalize(data);
  } catch (e) {
    error(e);
    return;
  }
  status(t('Saving…', 'Salvando…'));
  const atBase = base;
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (id !== rev) return;
      try {
        await save(current, atBase);
        if (id === rev) journal?.auto(current);
        hasDraft = true;
        if (id === rev) {
          dirty = false;
          if (conflict) status(t('Review changes', 'Revisar alterações'), true);
          else if (!cloud) status(t('Saved on this device', 'Salvo neste dispositivo'));
          else if (!needsUpload) status(t('Saved', 'Salvo'));
          else if (!conflict) {
            status(t('Saving…', 'Salvando…'));
            scheduleCloud();
          }
        }
      } catch (e) {
        if (id === rev) error(e);
      }
    });
}
window.addEventListener('beforeunload', (e) => {
  if (dirty || (cloud && needsUpload)) {
    e.preventDefault();
    e.returnValue = true;
  }
});
function change(fn, rebuild = true) {
  remember();
  fn();
  update(rebuild);
}
function timeTravel(from, to) {
  if (!from.length) return;
  group = null;
  to.push(historyEntry());
  const entry = from.pop();
  ({ data, edition, postIndex } = entry);
  if (native) setPreviewTheme(frame.contentDocument, defaultMode());
  inspected = entry.tab === tab ? entry.inspected : null;
  update();
}
for (const [id, text, from, to] of [
  ['undo', t('Undo', 'Desfazer'), past, future],
  ['redo', t('Redo', 'Refazer'), future, past],
]) {
  $(id).title = text;
  $(id).setAttribute('aria-label', text);
  $(id).onclick = () => timeTravel(from, to);
}
function paint(reset = false, showIndex = false) {
  clearTimeout(timer);
  if (!reset) scroll = frame.contentWindow?.scrollY || 0;
  else scroll = 0;
  if (native) {
    const view = currentPage();
    const lang = view.lang;
    const blog = !previewList && tab === 3;
    const post = blog && inspected !== null && !showIndex ? postsHere()[postIndex] : null;
    const route = previewList || (blog ? 'blog' : '');
    const key = lang + (route ? '/' + route : '');
    if (listSearch?.key !== key) listSearch = undefined;
    const icon = document.getElementById('studio-favicon');
    if (icon) icon.href = data.favicon || siteOrigin + '/mark.svg';
    if ($('studio-pages')) $('studio-pages').value = route;
    if (syncRoute) queueMicrotask(syncRoute);
    const stillCurrent = () =>
      currentPage() === view && (previewList || (tab === 3 ? 'blog' : '')) === route;
    if (!templates.has(key) || !view.jobs) {
      frame.srcdoc =
        '<body style="background:#101010;color:white;font:16px system-ui;padding:24px">' +
        t('Loading preview…', 'Carregando prévia…');
      Promise.all([template(lang, blog, route), preparePage(view)])
        .then(() => {
          if (stillCurrent()) paint(true, showIndex);
        })
        .catch(() => {
          if (stillCurrent())
            frame.srcdoc =
              '<body style="background:#101010;color:white;font:16px system-ui;padding:24px">' +
              t(
                'Preview unavailable. Reopen to retry.',
                'Prévia indisponível. Feche e abra a prévia para tentar novamente.',
              );
        });
      return;
    }
    const doc = templates.get(key).cloneNode(true);
    if (!document.body.classList.contains('wide') && defaultMode(view) !== previewTheme)
      setPreviewTheme(frame.contentDocument, defaultMode(view));
    if (previewTheme) doc.documentElement.dataset.theme = previewTheme;
    native.applyPage(
      doc,
      validEmail(view.email) ? view : { ...view, email: '' },
      data.posts,
      '/' + key + '/',
      !document.body.classList.contains('wide'),
      post,
      rich,
      siteOrigin,
    );
    native.applyPortrait(doc, view, data.portrait);
    frame.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
    return;
  }
  if (reader && (tab === 3 || data.posts?.length || data.translations)) {
    const post = tab === 3 && !showIndex ? postsHere()[postIndex] : null;
    const query = {
      lang: currentPage().lang,
      ...(post ? { post: post.slug } : tab === 3 ? { blog: '' } : {}),
    };
    // A private preview of a draft never changes its publication status.
    const model = {
      ...data,
      posts: (data.posts || []).map((item) => (item === post ? { ...item, draft: false } : item)),
    };
    // A temporarily empty date while typing must not interrupt the rest of the editor.
    if (model.posts.some((item) => !Number.isFinite(Date.parse(item.date + 'T00:00:00Z')))) return;
    const doc = reader.renderReader(model, new URLSearchParams(query), renderSite, languages);
    frame.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
  } else frame.srcdoc = renderSite(currentPage());
}
// Both the card and the page use the same block editor, with independent content.
// The catalog mounts the same sanitized templates as the visual editor.
function compareVersion(previous, next) {
  const modal = el('dialog', document.body);
  modal.id = 'visual-compare';
  modal.setAttribute('aria-label', t('Visual comparison', 'Comparação visual'));
  const bar = el('div', modal);
  const route = el('select', bar);
  route.setAttribute('aria-label', t('Page', 'Página'));
  for (const key of ['', 'experience', 'portfolio', 'blog'])
    route.add(new Option(sectionNames[key] || t('Home', 'Início'), key));
  route.value = previewList || '';
  const close = act(bar, t('Close', 'Fechar'), () => modal.close());
  const pair = el('div', modal);
  pair.className = 'version-pair';
  let revision = 0;
  const lang = currentPage().lang;
  function refresh() {
    pair.replaceChildren();
    const id = ++revision;
    for (const [model, label] of [
      [previous, t('Previous version', 'Versão anterior')],
      [next, t('Current draft', 'Rascunho atual')],
    ]) {
      const column = el('section', pair);
      el('strong', column, label);
      const preview = el('iframe', column);
      preview.title = label;
      preview.setAttribute('sandbox', '');
      canvasDocument(model, lang, route.value, false)
        .then((doc) => {
          if (revision === id && modal.open)
            preview.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
        })
        .catch(() => {
          preview.remove();
          el('p', column, t('No preview for this language.', 'Sem prévia neste idioma.'));
        });
    }
  }
  route.onchange = refresh;
  modal.onclose = () => {
    revision++;
    modal.remove();
  };
  modal.showModal();
  refresh();
  close.focus();
}
async function canvasDocument(model, lang, route = '', preview = true) {
  const page = model.lang === lang ? model : model.translations?.[lang];
  if (!page) throw Error(t('Language not available', 'Idioma indisponível'));
  const doc = (await template(lang, false, route)).cloneNode(true);
  if (preview) doc.documentElement.dataset.theme = previewTheme;
  doc.documentElement.dataset.root = siteOrigin + '/';
  native.applyPage(
    doc,
    page,
    model.posts,
    '/' + lang + '/' + (route ? route + '/' : ''),
    preview,
    null,
    rich,
    siteOrigin,
  );
  native.applyPortrait(doc, page, model.portrait);
  return doc;
}
function canFit(model) {
  return new Blob([JSON.stringify(model)]).size < 3950000;
}
function requireRoom(model) {
  if (!canFit(model))
    throw Error(
      t(
        'Use a smaller component or remove unused media.',
        'Use um componente menor ou remova mídias sem uso.',
      ),
    );
}
function saveOriginal(name, content, id) {
  const trial = snapshot(data);
  const saved = saveComponent(currentPage(trial), name, content, id);
  requireRoom(trial);
  change(() => {
    saveComponent(currentPage(), name, content, id);
  });
  return saved;
}
function storeInstance(content) {
  const modal = el('dialog', document.body);
  modal.className = 'component-picker';
  modal.id = 'save-original';
  const form = el('form', modal);
  const title = t('Save to library', 'Salvar na biblioteca');
  modal.setAttribute('aria-label', title);
  el('h2', form, title);
  const input = el('input', el('label', form, t('Name', 'Nome')));
  input.required = true;
  input.maxLength = 80;
  input.value = content.title || '';
  input.autofocus = true;
  const note = el(
    'small',
    form,
    t(
      'Private to this language. The current block stays independent.',
      'Privado neste idioma. O bloco atual continua independente.',
    ),
  );
  note.setAttribute('role', 'status');
  const save = el('button', form, t('Save', 'Salvar'));
  save.type = 'submit';
  save.className = 'main';
  act(form, t('Cancel', 'Cancelar'), () => modal.close());
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      saveOriginal(input.value, content);
      modal.close();
      openCatalog();
    } catch (err) {
      note.textContent = err.message;
    }
  };
  modal.onclose = () => modal.remove();
  modal.showModal();
}
function editOriginal(id) {
  const page = currentPage();
  const item = page.library?.find((entry) => entry.id === id);
  if (!item) return;
  const count = linkedOwners(page, id).length;
  if (
    count &&
    !confirm(
      t(
        'Changes also update linked instances: ',
        'As alterações também atualizam as instâncias vinculadas: ',
      ) + count,
    )
  )
    return;
  const key = {};
  compose({
    entry: { title: '', description: '', ...snapshot(item.content) },
    kind: item.name,
    lang: page.lang,
    origin: siteOrigin,
    t,
    theme: previewTheme,
    setPreviewTheme: applyPreviewTheme,
    chooseSiteTheme,
    loadPage: () => experiencePage({ company: '' }),
    canAttach: (media) => attachmentFits(item.content, media, count + 1),
    onEdit: ({ body, description, title, media }) => {
      if (page !== currentPage()) return;
      const next = { body, description, title, media, mdx: true };
      try {
        const trial = snapshot(data);
        saveComponent(currentPage(trial), item.name, next, id);
        requireRoom(trial);
        remember(key);
        saveComponent(page, item.name, next, id);
        update(false, false);
      } catch (e) {
        error(e);
      }
    },
    onClose: () => {
      group = null;
      draw();
      paint();
      openCatalog({ initialId: 'custom-' + id });
    },
  });
}
function linkedOwners(page, id) {
  return [
    ...(page.sections || []).map((s) => s.content),
    ...page.projects.map((p) => p.cardBlock),
  ].filter((c) => c?.libraryId === id);
}
function attachmentFits(entry, media, n = 1) {
  const bytes = (v) => new Blob([JSON.stringify(v)]).size;
  return bytes(data) + n * (bytes(media) - bytes(entry.media || {})) < 3900000;
}
function storyUsage(story) {
  const page = currentPage(),
    found = new Set();
  const tag = story.body?.match(/<([A-Z]\w*)\b/)?.[1];
  const type = story.body?.match(/\btype="([^"]+)"/)?.[1];
  function check(content, name) {
    if (!content) return;
    if (
      story.itemId
        ? content.libraryId === story.itemId
        : story.body &&
          (content.body?.includes(story.body) ||
            (tag &&
              content.body?.includes('<' + tag) &&
              (!type || content.body.includes('type="' + type + '"'))))
    )
      found.add(name);
  }
  for (const s of orderFor(page)) {
    if (story.section === s.id && !s.hidden)
      found.add(t('Home', 'Início') + ' / ' + sectionTitle(s));
    check(s.content, t('Home', 'Início') + ' / ' + (s.content?.title || sectionTitle(s)));
  }
  for (const item of page.projects) {
    check(item.cardBlock, t('Card', 'Card') + ' / ' + item.title);
    check(item, item.title);
  }
  for (const item of [...postsHere(), ...page.jobs]) check(item, item.title || item.company);
  if (story.selector && frame.contentDocument?.querySelector(story.selector))
    found.add(sectionNames[previewList] || t('Home', 'Início'));
  return [...found];
}
function jumpSection(id) {
  const page = currentPage(),
    items = orderFor(page),
    i = items.findIndex((s) => s.id === id);
  if (i < 0) {
    visitCollection(['experience', 'portfolio', 'blog'].includes(id) ? id : '');
    return;
  }
  if (items[i].hidden) toggleSection(page, i);
  visitCollection('', id);
}
function openInspector(i, part = '') {
  if (document.body.classList.contains('wide')) mode(false);
  if (touchMode()) showFields(i, part);
  else {
    tab = i;
    inspected = null;
    profileSection = part;
    draw();
    panel.scrollTop = 0;
    panel.querySelector('[open]')?.scrollIntoView({ block: 'nearest' });
  }
}
async function openCatalog({ insert, initialId, documentBlock = false } = {}) {
  const page = currentPage();
  try {
    const { openLibrary } = await import('./library.js');
    if (page !== currentPage()) return;
    const guard =
      (fn) =>
      (...args) => {
        if (page === currentPage())
          try {
            return fn(...args);
          } catch (e) {
            error(e);
            alert(e.message);
          }
      };
    openLibrary({
      t,
      page,
      lang: page.lang,
      theme: previewTheme,
      origin: siteOrigin,
      rich,
      native,
      initialId,
      loadPage: (route) => canvasDocument(data, page.lang, route),
      mountGuide: async (win) => (await import('./guide.js')).mountGuide(win),
      applyTokens: !insert
        ? (spec) =>
            change(() => {
              page.appearance = normalizeAppearance(spec);
              setPreviewTheme(frame.contentDocument, page.appearance.initial);
              page.accent = page.appearance.dark.accent;
            })
        : null,
      openRoute: (route) => visitCollection(route),
      onlyBlocks: !!insert,
      allowLinks: !documentBlock,
      items: page.library || [],
      usage: storyUsage,
      design: () => openInspector(0, 'color'),
      section: jumpSection,
      edit: editOriginal,
      remove: guard((id) => {
        change(() => removeComponent(page, id));
        openCatalog();
      }),
      save: guard((name, content) => {
        saveOriginal(name, content);
        openCatalog();
      }),
      insert: guard((content, mode) => {
        const next = mode && !documentBlock ? linkComponent(page, mode) : snapshot(content);
        if (insert) return insert(next);
        const items = orderFor(page);
        if (items.length >= homeSections.length + 12)
          throw Error(
            t(
              'Remove a section before inserting another.',
              'Remova uma seção antes de inserir outra.',
            ),
          );
        const item = {
          id: 'text-' + crypto.randomUUID(),
          title: next.title || '',
          body: '',
          content: next,
        };
        requireRoom([data, item]);
        const before = items.findIndex((s) => s.id === 'contact');
        if (document.body.classList.contains('wide')) mode(false);
        previewList = '';
        tab = 0;
        modifyLayout(
          page,
          (list) => list.splice(before < 0 ? list.length : before, 0, item),
          item.id,
        );
      }),
    });
  } catch (e) {
    error(e);
    alert(t('Could not open the library. ', 'Não foi possível abrir a biblioteca. ') + e.message);
  }
}
function pickDocumentBlock(insert) {
  return openCatalog({ insert, documentBlock: true });
}
// Legacy Studio used an origin-local bin. Migrate on demand while preserving
// local-only entries if a workspace is full or the save fails.
function trashStore(action, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('profolio-trash-' + (cloud ? 'sync' : 'browser'), 1);
    request.onupgradeneeded = () => request.result.createObjectStore('items', { keyPath: 'key' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('items', action === 'getAll' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('items');
      const result = action === 'getAll' ? store.getAll() : store[action](value);
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
function contents(model, key) {
  return key === 'blog' || key === 'pages'
    ? (model.posts ??= [])
    : key === 'experience'
      ? currentPage(model).jobs
      : currentPage(model).projects;
}
function trashSnapshot(entry) {
  const copy = snapshot(entry);
  // A deleted project keeps its own card snapshot if the original is removed or edited.
  if (copy.kind === 'portfolio' && copy.item.cardBlock) delete copy.item.cardBlock.libraryId;
  return copy;
}
function saveTrashChange(model) {
  const next = normalize(model);
  if (cloud) requireRoom(next);
  change(() => {
    data = next;
    inspected = null;
    postIndex = 0;
  });
}
function forgetTrash(model, key) {
  model.trash = model.trash.filter((row) => row.key !== key);
  if (!model.trash.length) delete model.trash;
}
function discardPage(key, item, done = () => {}) {
  const index = contents(data, key).indexOf(item);
  if (index < 0) return;
  const model = snapshot(data),
    page = currentPage(model);
  if (key === 'experience') preserveJobs(page);
  const [removed] = contents(model, key).splice(index, 1);
  const entry = trashSnapshot({
    key: crypto.randomUUID(),
    kind: key,
    lang: page.lang,
    at: Date.now(),
    index,
    item: removed,
  });
  (model.trash ??= []).push(entry);
  if (key === 'blog' && !item.page && page.listings?.blog?.order)
    page.listings.blog.order = page.listings.blog.order.filter((id) => id !== postKey(item));
  try {
    saveTrashChange(model);
  } catch (e) {
    alert(
      t(
        'Nothing deleted. Check the draft or clear space in Trash. ',
        'Nada foi removido. Confira o rascunho ou libere espaço na lixeira. ',
      ) + e.message,
    );
    return;
  }
  done();
}
async function openTrash() {
  open(t('Trash', 'Lixeira'));
  act(sheet, t('← Pages', '← Páginas'), pageExplorer, 'outline');
  const box = el('div', sheet);
  el(
    'p',
    box,
    cloud
      ? t(
          'Private to this workspace. Items sync with your draft and use its storage.',
          'Privada deste espaço. Os itens sincronizam com seu rascunho e usam o espaço dele.',
        )
      : t(
          'Stored on this device and in private backups.',
          'Itens deste dispositivo e dos backups privados.',
        ),
  );
  const rows = [...(data.trash || [])].sort((a, b) => b.at - a.at);
  if (rows.length) {
    const formatter = new Intl.NumberFormat(document.documentElement.lang, {
      style: 'unit',
      unit: 'kilobyte',
      maximumFractionDigits: 1,
    });
    const bytes = (value) => new Blob([JSON.stringify(value)]).size;
    const amount = formatter.format(bytes(rows) / 1000);
    el('strong', box, t('Trash', 'Lixeira') + ' · ' + rows.length + ' / 500 · ' + amount);
    if (cloud) {
      const limit = 3950000;
      const space = el('meter', box);
      space.style.cssText = 'display:block;width:100%;height:16px;accent-color:var(--accent)';
      space.min = 0;
      space.max = limit;
      space.high = limit * 0.85;
      space.optimum = 0;
      space.value = bytes(data);
      const caption = el(
        'small',
        box,
        t('Space left in the private draft', 'Espaço livre no rascunho privado') +
          ' · ' +
          formatter.format(Math.max(0, limit - space.value) / 1000),
      );
      space.setAttribute('aria-label', t('Private draft size', 'Tamanho do rascunho privado'));
      space.setAttribute('aria-valuetext', caption.textContent);
    }
  }
  const empty = el('p', box, t('Trash is empty.', 'A lixeira está vazia.'));
  empty.hidden = !!rows.length;
  const refresh = () => {
    if (box.isConnected && dialog.open) openTrash();
  };
  const render = (r, legacy = false) => {
    empty.hidden = true;
    const row = el('section', box);
    el('strong', row, r.item.title || r.item.company || sectionNames[r.kind]);
    el(
      'p',
      row,
      [
        languages[r.lang],
        sectionNames[r.kind],
        new Date(r.at).toLocaleString(document.documentElement.lang),
        legacy ? t('Only on this device', 'Só neste dispositivo') : '',
      ]
        .filter(Boolean)
        .join(' · '),
    );
    if (legacy)
      act(
        row,
        cloud
          ? t('Sync with draft', 'Sincronizar com o rascunho')
          : t('Move to draft', 'Mover para o rascunho'),
        async () => {
          try {
            const model = snapshot(data);
            (model.trash ??= []).push(r);
            saveTrashChange(model);
            await queue;
            if (!dirty && data.trash?.some((entry) => entry.key === r.key))
              await trashStore('delete', r.key);
            refresh();
          } catch (e) {
            alert(e.message);
          }
        },
        'outline',
      );
    if (r.lang !== currentPage().lang) {
      if (data.lang === r.lang || data.translations?.[r.lang]) {
        const switchLanguage = act(
          row,
          t('Switch to ', 'Mudar para ') + languages[r.lang],
          async () => {
            switchLanguage.disabled = true;
            try {
              await catalog(r.lang);
              if (!box.isConnected || !dialog.open) return;
              edition = data.lang === r.lang ? null : r.lang;
              inspected = null;
              postIndex = 0;
              tab = 0;
              group = null;
              draw();
              paint(true);
              refresh();
            } finally {
              switchLanguage.disabled = false;
            }
          },
          'outline',
        );
      } else
        el(
          'small',
          row,
          t(
            'Add this language again to restore.',
            'Adicione este idioma novamente para restaurar.',
          ),
        );
    } else
      act(
        row,
        t('Restore', 'Restaurar'),
        async () => {
          const model = snapshot(data),
            items = contents(model, r.kind);
          if (r.lang !== currentPage().lang) return;
          if (!legacy && !model.trash?.some((entry) => entry.key === r.key)) return refresh();
          if (r.kind === 'experience') preserveJobs(currentPage(model));
          if (
            items.some(
              (item) =>
                JSON.stringify(item) === JSON.stringify(r.item) ||
                (r.kind === 'portfolio' && r.item.page && item.page === r.item.page),
            )
          ) {
            alert(t('Already in Pages.', 'Este item já está em Páginas.'));
            return;
          }
          if (
            r.kind === 'portfolio' &&
            r.item.homeRank &&
            items.some((p) => p.homeRank === r.item.homeRank)
          )
            r.item.homeRank = 0;
          items.splice(r.index, 0, r.item);
          if (!legacy) forgetTrash(model, r.key);
          try {
            saveTrashChange(model);
            if (legacy) {
              await queue;
              if (!dirty) await trashStore('delete', r.key);
            }
            refresh();
          } catch (e) {
            alert(
              t(
                'Check addresses and collection limits. ',
                'Confira endereços e limites da coleção. ',
              ) + e.message,
            );
          }
        },
        'main',
      );
    act(
      row,
      t('Delete permanently', 'Excluir permanentemente'),
      async () => {
        if (
          !confirm(
            t(
              'Delete this copy from Trash? Older backups and versions are unchanged.',
              'Excluir esta cópia da lixeira? Backups e versões anteriores não mudam.',
            ),
          )
        )
          return;
        try {
          if (legacy) await trashStore('delete', r.key);
          else if (data.trash?.some((entry) => entry.key === r.key)) {
            const model = snapshot(data);
            forgetTrash(model, r.key);
            saveTrashChange(model);
          }
          refresh();
        } catch (e) {
          error(e);
        }
      },
      'outline',
    );
  };
  rows.forEach((row) => render(row));
  try {
    const legacy = await trashStore('getAll');
    if (!box.isConnected || !dialog.open) return;
    for (const value of legacy) {
      if (rows.some((r) => r.key === value.key)) continue;
      const r = normalize({ ...defaults(), trash: [trashSnapshot(value)] }).trash[0];
      render(r, true);
    }
  } catch {
    el(
      'p',
      box,
      t(
        'Some older items on this device could not be loaded.',
        'Alguns itens antigos deste dispositivo não puderam ser carregados.',
      ),
    );
  }
}
function duplicatePage(key, item) {
  const next = snapshot(data),
    items = contents(next, key),
    copy = snapshot(item);
  const job = key === 'experience',
    post = key === 'blog' || key === 'pages';
  copy.title = (t('Copy of ', 'Cópia de ') + item.title).slice(0, job ? 120 : 140);
  if (post) {
    copy.draft = true;
    delete copy.page;
    const slug = item.slug.slice(0, 65).replace(/-+$/, '') || 'post';
    let n = 1;
    do {
      copy.slug = slug + '-' + n++;
    } while (items.some((p) => p.lang === item.lang && p.slug === copy.slug));
  } else {
    copy.id = crypto.randomUUID();
    delete copy.slug;
    if (job) {
      preserveJobs(currentPage(next));
      copy.source = null;
    } else {
      const source = native.pageSlug(item, siteOrigin, currentPage().lang);
      const original = catalogs.get(currentPage().lang)?.portfolio.find((p) => p.slug === source);
      if (original && copy.body === undefined) {
        copy.body = original.body;
        copy.mdx = true;
      }
      if (source) copy.url = '';
      delete copy.page;
      delete copy.homeRank;
      delete copy.blockPreviews;
    }
  }
  items.unshift(copy);
  try {
    normalize(next);
    requireRoom(next);
  } catch (e) {
    alert(e.message);
    return;
  }
  dialog.close();
  change(() => {
    data = next;
    inspected = null;
  });
  editDocument(copy, post, false, job);
}
function translatePage(key, item) {
  const page = currentPage();
  open(t('Create translation', 'Criar tradução'));
  el(
    'p',
    sheet,
    t(
      'Copy this page to another language, then edit its text. Existing pages are preserved.',
      'Copie a página para outro idioma e edite os textos. As páginas existentes serão preservadas.',
    ),
  );
  const languagesList = [data, ...Object.values(data.translations || {})].filter((p) => p !== page);
  if (!languagesList.length) {
    act(sheet, t('Add a language first', 'Adicionar um idioma primeiro'), () => {
      files.click();
      $('sheet-edition')?.parentElement.querySelector('button')?.click();
    });
  }
  for (const target of languagesList) {
    const job = key === 'experience',
      post = key === 'pages' || key === 'blog';
    const trigger = act(sheet, languages[target.lang], async () => {
      try {
        const entries = await catalog(target.lang);
        if (!dialog.open || currentPage() !== page || !sheet.contains(trigger)) return;
        const next = snapshot(data),
          view = next.lang === target.lang ? next : next.translations[target.lang];
        const copy = snapshot(item);
        if (post) {
          copy.lang = target.lang;
          copy.draft = true;
          if (copy.page && !entries?.blog.some((p) => p.slug === copy.page)) delete copy.page;
          (next.posts ??= []).unshift(copy);
        } else if (job) {
          preserveJobs(view);
          copy.source = null;
          view.jobs.unshift(copy);
          ensureJobAddresses(view.jobs);
        } else {
          if (copy.page && view.projects.some((p) => p.page === copy.page))
            throw Error(t('Project already exists.', 'O projeto já existe.'));
          if (copy.cardBlock) delete copy.cardBlock.libraryId;
          if (copy.page)
            copy.url = new URL('/' + view.lang + '/portfolio/' + copy.page + '/', siteOrigin).href;
          delete copy.homeRank;
          view.projects.unshift(copy);
        }
        normalize(next);
        requireRoom(next);
        dialog.close();
        change(() => {
          data = next;
          edition = target.lang === data.lang ? null : target.lang;
          inspected = null;
          postIndex = 0;
        });
        editDocument(copy, post, false, job);
      } catch (e) {
        alert(t('Cannot create translation. ', 'Não foi possível criar a tradução. ') + e.message);
      }
    });
  }
  act(sheet, t('← Pages', '← Páginas'), pageExplorer, 'outline');
}
function pageActions(key, item, items) {
  const post = key === 'blog' || key === 'pages',
    job = key === 'experience',
    pos = items.indexOf(item);
  open(item.title || item.company || sectionNames[key]);
  act(sheet, t('← Pages', '← Páginas'), pageExplorer, 'outline');
  act(
    sheet,
    t('Edit content', 'Editar conteúdo'),
    () => {
      dialog.close();
      editDocument(item, post, false, job);
    },
    'main',
  );
  const form = el('form', sheet);
  form.className = 'map-rename';
  const name = el('input', form);
  name.setAttribute('aria-label', t('Page title', 'Título da página'));
  name.value = item.title;
  name.required = true;
  name.maxLength = job ? 120 : 140;
  const apply = el('button', form, t('Rename', 'Renomear'));
  apply.type = 'submit';
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    if (name.value !== item.title) {
      if (post && !data.posts?.includes(item) && (data.posts?.length || 0) >= 100) return;
      try {
        if (post && !data.posts?.includes(item)) requireRoom([data, item]);
      } catch (e) {
        alert(e.message);
        return;
      }
      change(() => {
        if (post) adopt(item);
        item.title = name.value.trim();
      });
    }
    pageExplorer();
  };
  act(sheet, t('Address and properties', 'Endereço e propriedades'), () => {
    dialog.close();
    openProperties(item, post, job);
  });
  act(sheet, t('Duplicate', 'Duplicar'), () => duplicatePage(key, item));
  act(sheet, t('Create translation', 'Criar tradução'), () => translatePage(key, item));
  if (key !== 'pages')
    for (const offset of [-1, 1]) {
      const target = pos + offset;
      act(
        sheet,
        offset < 0 ? t('Move earlier', 'Mover para antes') : t('Move later', 'Mover para depois'),
        () => {
          change(() => {
            if (job) preserveJobs(currentPage());
            if (!job && !post) pinCurrentOrder(items);
            items.splice(target, 0, items.splice(pos, 1)[0]);
            if (post) {
              const p = currentPage();
              p.listings ??= {};
              p.listings.blog ??= {};
              p.listings.blog.order = items.map(postKey);
            }
          });
          pageExplorer();
        },
      ).disabled = !items[target];
    }
  if (!post || data.posts?.includes(item))
    act(
      sheet,
      post && item.page
        ? t(
            'Restore example and move edits to trash',
            'Restaurar exemplo e mover alterações à lixeira',
          )
        : t('Move to trash', 'Mover para a lixeira'),
      () => discardPage(key, item, pageExplorer),
      'outline',
    );
}

// Keep browser history local to Studio. Never put titles, body text or draft data in URLs.
function documentKey(item, kind) {
  if (kind === 'pages') return item.slug;
  if (kind === 'blog') return postKey(item);
  const id =
    item.id ||
    item.page ||
    item.slug ||
    (kind === 'portfolio' && native.pageSlug(item, siteOrigin, currentPage().lang));
  if (id) return id;
  return 'row-' + contents(data, kind).indexOf(item);
}
function installNavigation() {
  const initial = location.hash.slice(1);
  const layers = [];
  const urlFor = (hash) => {
    const url = new URL(location.href);
    url.searchParams.set('lang', currentPage().lang);
    url.hash = hash;
    return url;
  };
  const root = () => (previewList ? 'edit/' + previewList : '');
  let syncing = false;
  const write = (push, hash) => {
    history[push ? 'pushState' : 'replaceState'](
      { studio: true, depth: layers.length, root: root() },
      '',
      urlFor(hash),
    );
  };
  const activePath = () => layers.at(-1)?.path || root();
  const sync = () => {
    // Replace a related document in the same history slot.
    if (syncing || replacingDocument) return;
    const opened = Array.from(document.querySelectorAll('body > dialog[open]'));
    const oldDepth = layers.length;
    for (let i = layers.length - 1; i >= 0; i--)
      if (!opened.includes(layers[i].node)) layers.splice(i, 1);
    for (const node of opened) {
      const existing = layers.find((x) => x.node === node);
      if (existing) {
        if (node.dataset.route) existing.path = node.dataset.route;
        continue;
      }
      const path =
        node.dataset.route ||
        (node.id === 'studio-library' && !layers.length ? 'components' : activePath());
      layers.push({ node, path });
    }
    if (
      oldDepth > layers.length &&
      history.state?.depth === oldDepth &&
      history.state.root === root() &&
      new URL(location.href).searchParams.get('lang') === currentPage().lang
    ) {
      history.go(layers.length - oldDepth);
      return;
    }
    if (
      oldDepth !== layers.length ||
      history.state?.root !== root() ||
      location.hash.slice(1) !== activePath() ||
      new URL(location.href).searchParams.get('lang') !== currentPage().lang
    )
      write(
        layers.length > oldDepth || (!oldDepth && root() !== history.state?.root),
        activePath(),
      );
  };
  const observer = new MutationObserver((mutations) => {
    if (
      mutations.some(
        (m) =>
          m.type === 'attributes' ||
          Array.from(m.addedNodes).some((n) => n.localName === 'dialog') ||
          Array.from(m.removedNodes).some((n) => n.localName === 'dialog'),
      )
    )
      sync();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'data-route'],
  });
  const restore = async (hash) => {
    const [action, key, ...parts] = hash.split('/');
    if (action === 'components') {
      await openCatalog();
      return;
    }
    if (action === 'pages') {
      pageExplorer();
      return;
    }
    if (action === 'settings') {
      files.click();
      return;
    }
    if (action !== 'edit' || !['experience', 'portfolio', 'blog', 'pages'].includes(key)) return;
    if (!parts.length) {
      if (key !== 'pages') visitCollection(key);
      return;
    }
    const items =
      key === 'blog'
        ? postsHere()
        : key === 'pages'
          ? customPosts().filter((p) => p.standalone)
          : contents(data, key);
    const entry = items.find((item) => documentKey(item, key) === parts.join('/'));
    if (entry) editDocument(entry, key === 'blog' || key === 'pages', false, key === 'experience');
    else pageExplorer();
  };
  write(false, '');
  if (initial) restore(initial).catch(error);
  window.addEventListener('popstate', async (event) => {
    const hash = location.hash.slice(1);
    syncing = true;
    const depth = event.state?.depth || 0;
    while (layers.length > depth) layers.pop().node.close();
    const lang = new URL(location.href).searchParams.get('lang');
    if (lang !== currentPage().lang && (lang === data.lang || data.translations?.[lang])) {
      edition = lang === data.lang ? null : lang;
      await catalog(lang).catch(error);
      draw();
      paint(true);
    }
    const target = event.state?.root || '';
    if (root() !== target) visitCollection(target.split('/')[1] || '');
    if (!layers.length && hash && hash !== root()) await restore(hash).catch(error);
    syncing = false;
    if (depth && document.querySelector('body > dialog[open]')) {
      // Restored forward entries already have their own history slot.
      for (const node of document.querySelectorAll('body > dialog[open]'))
        if (!layers.some((x) => x.node === node)) layers.push({ node, path: hash });
    }
    sync();
  });
  return sync;
}
let syncRoute;

function pageExplorer() {
  const page = currentPage();
  open(t('Pages', 'Páginas'));
  dialog.dataset.route = 'pages';

  const query = el('input', sheet);
  query.type = 'search';
  query.placeholder = t('Search title or URL', 'Buscar título ou URL');
  query.setAttribute('aria-label', query.placeholder);
  const tree = el('div', sheet);
  tree.className = 'page-map';
  function go(fn) {
    dialog.close();
    if (document.body.classList.contains('wide')) mode(false);
    fn();
  }
  const base = '/' + page.lang + '/';
  const row = (parent, name, url, open, props, more) => {
    const wrap = el('div', parent);
    wrap.className = 'map-item';
    const button = act(wrap, '', () => go(open));
    el('strong', button, name || t('Untitled', 'Sem título')).dir = 'auto';
    el('small', button, url).dir = 'ltr';
    if (props) {
      const opt = act(wrap, '', () => go(props));
      opt.innerHTML = lineIcon(penPath);
      opt.setAttribute('aria-label', t('Properties', 'Propriedades') + ' · ' + name);
    }
    if (more) {
      const btn = act(wrap, '•••', more);
      btn.setAttribute('aria-label', t('More actions', 'Mais ações') + ' · ' + name);
    }
  };
  row(tree, t('Home', 'Início'), base, () => visitCollection(''));
  for (const [key, items, add] of [
    ['experience', page.jobs, () => addExperience(page, true)],
    ['portfolio', page.projects, createProject],
    [
      'blog',
      native.orderBlogCards(postsHere(), page.listings?.blog?.order, native.articleLink),
      createArticle,
    ],
  ]) {
    const job = key === 'experience',
      post = key === 'blog';
    const group = el('section', tree);
    row(group, page.listings?.[key]?.title || sectionNames[key], base + key + '/', () =>
      visitCollection(key),
    );
    if (key === 'portfolio' && items.length)
      act(group, highlightsTitle(), editHighlights, 'map-add');
    for (const item of items) {
      const name = job ? [item.company, item.title].filter(Boolean).join(' · ') : item.title;
      const url = job
        ? item.slug
          ? base + 'experience/' + item.slug + '/'
          : ''
        : post
          ? native.articleLink(item)
          : native.projectLink(item, page.lang);
      row(
        group,
        name,
        (item.draft ? t('Draft · ', 'Rascunho · ') : '') +
          (url || t('Address pending', 'Endereço pendente')),
        () => editDocument(item, post, false, job),
        () => openProperties(item, post, job),
        () => pageActions(key, item, items),
      );
    }
    const plus = act(
      group,
      '+ ' + t('New', 'Criar') + ' · ' + sectionNames[key],
      () => go(add),
      'map-add',
    );
    plus.disabled = job
      ? items.length >= 36
      : post
        ? (data.posts?.length || 0) >= 100
        : items.length >= 12;
  }
  const pages = el('section', tree);
  el('strong', pages, sectionNames.pages);
  const personal = customPosts().filter((p) => p.standalone);
  for (const item of personal)
    row(
      pages,
      item.title,
      (item.draft ? t('Draft · ', 'Rascunho · ') : '') + native.articleLink(item),
      () => editDocument(item, true),
      () => openProperties(item, true),
      () => pageActions('pages', item, personal),
    );
  act(pages, t('+ New page', '+ Nova página'), () => go(createCustomPage), 'map-add').disabled =
    (data.posts?.length || 0) >= 100;
  const templates = el('div', pages);
  templates.className = 'map-templates';
  for (const [id, name] of [
    ['case', t('Case study', 'Estudo de caso')],
    ['services', t('Services', 'Serviços')],
    ['resume', t('Résumé', 'Currículo')],
  ]) {
    act(templates, name, () => go(() => createCustomPage(id, name)), 'outline').disabled =
      (data.posts?.length || 0) >= 100;
  }
  act(sheet, t('Trash', 'Lixeira'), openTrash, 'map-trash');
  query.oninput = () => {
    const q = query.value.trim().toLowerCase();
    for (const r of tree.querySelectorAll('.map-item'))
      r.hidden = !r.textContent.toLowerCase().includes(q);
    for (const g of tree.querySelectorAll('section'))
      g.hidden = !!q && !g.querySelector('.map-item:not([hidden])');
  };
}
function editorTools() {
  open(t('Edit this page', 'Editar esta página'));
  for (const [i, name] of tools.entries())
    act(sheet, name, () => {
      dialog.close();
      openInspector(i);
    });
  act(sheet, t('Arrange sections', 'Organizar seções'), () => {
    dialog.close();
    openInspector(0, 'sections');
  });
  act(sheet, t('Site icon', 'Ícone do site'), () => {
    dialog.close();
    editSiteIcon();
  });
}
function startGuide() {
  const page = currentPage();
  open(t('Getting started', 'Primeiros passos'));
  const guide = el('div', sheet);
  guide.className = 'studio-guide';
  const go = (run) => {
    dialog.close();
    if (document.body.classList.contains('wide')) mode(false);
    run();
  };
  const intro = () =>
    go(() => {
      visitCollection('');
      openInspector(0, 'profile');
    });
  const actions = el('div', guide);
  act(
    actions,
    page.name === 'Profolio Kit'
      ? t('Customize example', 'Personalizar exemplo')
      : t('Edit current profile', 'Editar perfil atual'),
    intro,
    'main',
  );
  act(actions, t('Import backup', 'Importar backup'), () => $('restore').click(), 'outline');
  const blank = act(actions, t('Start from scratch', 'Começar do zero'), async () => {
    if (currentPage() !== page || conflict) return;
    if (
      !confirm(
        languages[page.lang] +
          ' · ' +
          t(
            'Replace this profile, projects, experience, design and sections with a blank page? Articles will be hidden. Other languages, saved components and the site icon are preserved. A local version will be saved. You can undo this.',
            'Substituir o perfil, projetos, experiências, design e seções por uma página em branco? Os artigos serão ocultados. Outros idiomas, componentes salvos e ícone do site serão mantidos. Uma versão local será salva. É possível desfazer.',
          ),
      )
    )
      return;
    blank.disabled = true;
    try {
      const model = data;
      const next = normalize({
        ...defaults(),
        lang: page.lang,
        labels: labels(page.lang),
        name: '',
        role: '',
        bio: '',
        about: '',
        skills: [],
        projects: [],
        jobs: [],
        contactTitle: '',
        contactText: '',
        library: page.library,
        sections: homeSections.map((id) => ({ id, hidden: ['demo', 'blog'].includes(id) })),
        introBlocks: ['role', 'name', 'bio', 'actions', 'location', 'feature'].map((id) => ({
          id,
          hidden: ['actions', 'location', 'feature'].includes(id),
        })),
      });
      await journal.checkpoint(data, t('Before starting from scratch', 'Antes de começar do zero'));
      if (
        model !== data ||
        currentPage() !== page ||
        !guide.isConnected ||
        !dialog.open ||
        conflict
      )
        return;
      change(() => {
        if (edition && data.translations?.[edition]) data.translations[edition] = next;
        else
          data = {
            ...next,
            translations: data.translations,
            trash: data.trash,
            posts: data.posts,
            favicon: data.favicon,
            portrait: data.portrait,
          };
        inspected = null;
        postIndex = 0;
        tab = 0;
        previewList = '';
      });
      intro();
    } catch (err) {
      blank.disabled = false;
      el(
        'p',
        guide,
        t('Could not save a local version. ', 'Não foi possível salvar uma versão local. ') +
          err.message,
      ).setAttribute('role', 'alert');
    }
  });
  blank.disabled = conflict;
  const key = 'profolio.checklist.' + page.lang;
  const checks = [
    [
      'intro',
      t('Edit your introduction', 'Editar apresentação'),
      () => openInspector(0, 'profile'),
    ],
    [
      'cover',
      t('Add a featured image', 'Adicionar imagem de destaque'),
      () => openInspector(0, 'cover'),
    ],
    ['favicon', t('Set the site icon', 'Definir o ícone do site'), editSiteIcon],
    [
      'theme',
      t('Choose colors and fonts', 'Escolher cores e fontes'),
      () => openInspector(0, 'color'),
    ],
    ['work', t('Edit experience', 'Editar experiências'), () => openInspector(0, 'work')],
    ['projects', t('Review projects', 'Revisar projetos'), () => openInspector(2)],
    ['contact', t('Set up contact', 'Configurar contato'), () => openInspector(0, 'contact')],
    ['translation', t('Review languages', 'Revisar idiomas'), () => files.click()],
    ['seo', t('Check SEO', 'Conferir SEO'), journal.seo],
    [
      'publish',
      localStudio ? t('Export', 'Exportar') : t('Review and publish', 'Revisar e publicar'),
      () => publish.click(),
    ],
  ];
  let done = new Set();
  try {
    done = new Set(JSON.parse(localStorage.getItem(key)));
  } catch {}
  const progress = el('strong', guide);
  progress.setAttribute('role', 'status');
  function updateProgress() {
    progress.textContent =
      languages[page.lang] +
      ' · ' +
      checks.filter(([id]) => done.has(id)).length +
      ' / ' +
      checks.length;
  }
  updateProgress();
  const note = el(
    'small',
    guide,
    t(
      'Optional checklist. Mark completed tasks on this device.',
      'Lista opcional. Marque as etapas concluídas neste dispositivo.',
    ),
  );
  for (const [id, label, run] of checks) {
    const row = el('div', guide);
    row.className = 'guide-step';
    const toggle = el('label', row);
    const check = el('input', toggle);
    check.type = 'checkbox';
    check.checked = done.has(id);
    check.setAttribute('aria-label', label);
    check.onchange = () => {
      if (check.checked) done.add(id);
      else done.delete(id);
      try {
        localStorage.setItem(key, JSON.stringify([...done]));
      } catch {
        note.textContent = t('Storage unavailable', 'Armazenamento indisponível');
      }
      updateProgress();
    };
    act(row, label, () => go(run));
  }
}

function createActions() {
  const page = currentPage();
  const items = orderFor(page);
  const full = items.length >= homeSections.length + 12;
  return [
    [
      t('New page', 'Nova página'),
      () => createCustomPage(),
      (data.posts?.length || 0) >= 100,
      'custom personalizada',
    ],
    [t('New article', 'Novo artigo'), createArticle, (data.posts?.length || 0) >= 100, 'blog post'],
    [t('New project', 'Novo projeto'), createProject, page.projects.length >= 12, 'portfolio'],
    [
      t('New experience', 'Nova experiência'),
      () => addExperience(page, true),
      page.jobs.length >= 36,
      'job trabalho',
    ],
    [
      t('Section on home', 'Seção na página inicial'),
      () => {
        if (previewList) visitCollection('');
        const contact = items.findIndex((item) => item.id === 'contact');
        insertSection(page, (contact === -1 ? items.length : contact) - 1);
      },
      full,
      'text texto',
    ],
    [
      t('Component on home', 'Componente na página inicial'),
      () => openCatalog(),
      full,
      'block bloco',
    ],
  ];
}
function addToWorkspace() {
  open(t('Create', 'Criar'));
  const actions = el('div', sheet);
  actions.className = 'studio-actions';
  for (const [label, run, full] of createActions()) {
    const b = act(actions, label, () => {
      dialog.close();
      run();
    });
    b.disabled = full;
    if (full) el('small', b, t('Limit reached', 'Limite atingido'));
  }
}
const shortcutKey = 'profolio.studio.shortcuts';
function workspaceShortcuts() {
  const defaults = { editor: '1', pages: '2', add: '3', library: '4', settings: '5' };
  try {
    const saved = JSON.parse(localStorage.getItem(shortcutKey));
    if (
      saved &&
      Object.keys(defaults).every(
        (id) => typeof saved[id] === 'string' && /^[0-9]?$/.test(saved[id]),
      )
    ) {
      return Object.fromEntries(Object.keys(defaults).map((id) => [id, saved[id]]));
    }
  } catch {}
  return defaults;
}
function labelShortcuts() {
  for (const [id, key] of Object.entries(workspaceShortcuts())) {
    const b = $('workspace-' + id);
    const shortcut = key ? 'Alt+Shift+' + key : '';
    if (key) b.setAttribute('aria-keyshortcuts', shortcut);
    else b.removeAttribute('aria-keyshortcuts');
    b.title = [b.getAttribute('aria-label'), shortcut].filter(Boolean).join(' · ');
  }
}
function editShortcuts() {
  open(t('Keyboard shortcuts', 'Atalhos de teclado'));
  el('p', sheet, t('Find in Studio', 'Buscar no Studio') + ' · Ctrl / ⌘ K');
  const rows = el('div', sheet);
  rows.className = 'studio-shortcuts';
  const shortcuts = workspaceShortcuts();
  for (const [id, key] of Object.entries(shortcuts)) {
    const label = el('label', rows, $('workspace-' + id).getAttribute('aria-label'));
    const picker = el('select', label);
    picker.add(new Option(t('Off', 'Desativado'), ''));
    for (let n = 1; n <= 10; n++)
      picker.add(new Option('Alt + Shift + ' + (n % 10), String(n % 10)));
    picker.value = key;
    picker.onchange = () => {
      if (
        picker.value &&
        Object.keys(shortcuts).some((other) => other !== id && shortcuts[other] === picker.value)
      ) {
        picker.value = shortcuts[id];
        feedback.textContent = t(
          'Shortcut in use. Turn it off first.',
          'Atalho em uso. Desative-o primeiro.',
        );
        return;
      }
      shortcuts[id] = picker.value;
      try {
        localStorage.setItem(shortcutKey, JSON.stringify(shortcuts));
        labelShortcuts();
        feedback.textContent = t('Saved on this device', 'Salvo neste dispositivo');
      } catch {
        feedback.textContent = t('Storage unavailable', 'Armazenamento indisponível');
      }
    };
  }
  const feedback = el('p', sheet);
  feedback.setAttribute('role', 'status');
  act(sheet, t('Back to settings', 'Voltar aos ajustes'), () => files.click(), 'outline');
}
function workspaceNav() {
  const nav = el('nav', document.querySelector('aside'));
  nav.id = 'workspace-nav';
  nav.setAttribute('aria-label', t('Studio tools', 'Ferramentas do Studio'));
  for (const [id, label, icon, action] of [
    ['editor', t('Edit', 'Editar'), penPath, editorTools],
    ['pages', t('Pages', 'Páginas'), 'M6 3h8l5 5v13H6z M14 3v6h5M9 13h7M9 17h5', pageExplorer],
    ['add', t('Create', 'Criar'), 'M12 4v16M4 12h16', addToWorkspace],
    [
      'library',
      t('Library', 'Biblioteca'),
      'M12 2l5 5-5 5-5-5zM6 12l5 5-5 5-5-5zM18 12l5 5-5 5-5-5z',
      () => openCatalog(),
    ],
    [
      'settings',
      t('Settings', 'Ajustes'),
      'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
      () => files.click(),
    ],
  ]) {
    const button = act(nav, '', action);
    button.id = 'workspace-' + id;
    button.innerHTML = lineIcon(icon);
    el('span', button, label);
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-haspopup', 'dialog');
  }
  labelShortcuts();
  return nav;
}

function componentPicker(project, sectionID, insertAfter) {
  const page = currentPage();
  const existing = page.sections?.find((s) => s.id === sectionID);
  const content = project ? project.cardBlock : existing?.content;
  const choose = el('dialog', document.body);
  choose.className = 'component-picker';
  choose.id = 'component-picker';
  const heading = el(
    'h2',
    choose,
    insertAfter !== undefined
      ? t('Insert component', 'Inserir componente')
      : t('Replace component', 'Trocar componente'),
  );
  heading.id = 'pick-component-title';
  choose.setAttribute('aria-labelledby', heading.id);
  choose.onclose = () => choose.remove();
  const newID = sectionID || 'text-' + crypto.randomUUID();
  function commit(next) {
    if (page !== currentPage()) return;
    if (project) {
      if (next) project.cardBlock = next;
      else delete project.cardBlock;
    } else {
      page.sections = orderFor(page);
      let item = page.sections.find((s) => s.id === newID);
      if (!item) {
        item = { id: newID, title: '', body: '' };
        page.sections.splice(insertAfter + 1, 0, item);
      }
      if (next) item.content = next;
      else delete item.content;
      if (newID !== 'demo') item.title = next?.title || '';
    }
  }
  function edit(entry) {
    choose.close();
    const groupKey = {};
    compose({
      pickDocumentBlock,
      entry: { title: '', description: '', ...entry, mdx: true },
      lang: page.lang,
      origin: siteOrigin,
      kind: t('Component', 'Componente'),
      theme: previewTheme,
      t,
      setPreviewTheme: applyPreviewTheme,
      chooseSiteTheme,
      loadPage: async () => {
        const doc = await experiencePage({ company: '' });
        doc.querySelector('.entry-top')?.remove();
        return doc;
      },
      canAttach: (media) =>
        attachmentFits(
          entry,
          media,
          entry.libraryId ? 1 + linkedOwners(page, entry.libraryId).length : 1,
        ),
      onEdit: ({ title, description, body, media }) => {
        remember(groupKey);
        try {
          commit(updateComponent(page, entry, { title, description, body, mdx: true, media }));
        } catch (e) {
          error(e);
          return;
        }
        update(false, false);
      },
      onClose: () => {
        group = null;
        draw();
        paint();
      },
    });
  }
  act(
    choose,
    t('Browse components', 'Explorar componentes'),
    () => {
      choose.close();
      openCatalog({
        insert: (next) => {
          if (content && !confirm(t('Replace this instance?', 'Substituir esta instância?')))
            return;
          requireRoom([data, next]);
          if (!project) anchor = newID;
          change(() => commit(next));
        },
      });
    },
    'main',
  );
  if (content) {
    act(choose, t('Save a reusable copy', 'Salvar cópia reutilizável'), () => {
      choose.close();
      storeInstance(content);
    });
    if (content.libraryId) {
      el(
        'small',
        choose,
        t(
          'Linked · Editing updates all instances',
          'Vinculado · Editar atualiza todas as instâncias',
        ),
      );
      act(choose, t('Unlink this instance', 'Desvincular esta instância'), () => {
        const { libraryId, ...copy } = content;
        choose.close();
        change(() => commit(copy));
      });
    }
  }
  if (project)
    act(choose, t('Cover and animation', 'Capa e animação'), () => {
      choose.close();
      openProperties(project);
    });
  if (content)
    act(choose, t('Edit current blocks', 'Editar blocos atuais'), () => edit(content), 'main');
  act(choose, t('Custom blocks · type /', 'Blocos personalizados · digite /'), () =>
    edit({ body: '' }),
  );
  const options = el('div', choose);
  for (const [type, labels] of Object.entries(rich.previewTypes)) {
    act(options, labels[pt ? 1 : 0], () => {
      if (content && !confirm(t('Replace the current blocks?', 'Substituir os blocos atuais?')))
        return;
      const next = { body: rich.withPreview('', type), mdx: true };
      change(() => commit(next));
      edit(next);
    });
  }
  if (content)
    act(
      choose,
      project
        ? t('Restore cover', 'Restaurar capa')
        : newID === 'demo'
          ? t('Restore original player', 'Restaurar player original')
          : t('Remove section', 'Remover seção'),
      () => {
        choose.close();
        if (!project && newID !== 'demo')
          modifyLayout(page, (list) =>
            list.splice(
              list.findIndex((s) => s.id === newID),
              1,
            ),
          );
        else change(() => commit(null));
      },
    );
  act(choose, t('Cancel', 'Cancelar'), () => choose.close());
  choose.showModal();
}
function editPortrait() {
  if (!native || document.querySelector('#portrait-picker')) return;
  const page = currentPage(),
    doc = frame.contentDocument;
  const original =
    templates.get(page.lang)?.querySelector('.dev-photo img')?.getAttribute('src') ||
    doc?.querySelector('.dev-photo img')?.getAttribute('src') ||
    doc?.querySelector('.biography')?.dataset.originalPhoto;
  const current = data.portrait ?? { src: original ? 'original' : '', effect: 'inspect' };
  let src = current.src,
    effect = current.effect;
  const modal = el('dialog', document.body);
  modal.className = 'component-picker';
  modal.id = 'portrait-picker';
  const title = el('h2', modal, t('Profile photo', 'Foto de perfil'));
  title.id = 'portrait-title';
  modal.setAttribute('aria-labelledby', title.id);
  el(
    'style',
    modal,
    `
 #portrait-picker{inset:0;margin:auto;max-height:calc(100dvh - 16px);width:min(465px,calc(100% - 22px));color:var(--ink);background:var(--surface);overflow:auto}
 #portrait-picker .face-preview{display:grid;place-items:center;min-height:170px;padding:35px 0 16px;background:var(--soft);border-radius:14px}
 #portrait-picker .face-preview .studio-face{width:clamp(112px,18vh,166px);padding:0;border:0;border-radius:23%;overflow:visible}
 #portrait-picker .face-preview .studio-face[data-fx=orbit]{border-radius:50%}
 #portrait-picker .face-preview .studio-face[data-fx=pixel]{border-radius:10%}
 #portrait-picker .face-preview img{border-radius:inherit;object-fit:cover}
 #portrait-picker .face-options{grid-template-columns:repeat(auto-fit,minmax(106px,1fr))}
 #portrait-picker .face-options button{display:flex;align-items:center;justify-content:center;gap:5px;text-align:center;font-size:13px;padding:8px}
 #portrait-picker button[aria-pressed=true]{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 13%,transparent);color:var(--ink)}
 #portrait-picker .face-options button[aria-pressed=true]:before{content:'✓'}
 #portrait-picker .face-actions{display:grid;grid-template-columns:1fr 1fr;position:sticky;bottom:-16px;background:var(--surface);z-index:3;padding-block:6px}
 #portrait-picker .face-actions button{flex:auto;text-align:center}
 #portrait-picker .face-actions button.main{background:var(--accent);color:#171719} #portrait-picker button[hidden]{display:none}
 `,
  );
  const preview = el('div', modal);
  preview.className = 'face-preview';
  const controls = el('div', modal);
  const file = el('input', modal);
  file.type = 'file';
  file.hidden = true;
  file.accept = 'image/png,image/jpeg,image/webp';
  const pick = act(controls, '', () => file.click());
  const remove = act(controls, t('Remove photo', 'Remover foto'), () => {
    src = '';
    refresh();
  });
  const restore = act(controls, t('Restore original', 'Restaurar original'), () => {
    src = 'original';
    refresh();
  });
  el(
    'small',
    modal,
    t(
      'Shared across all languages. JPEG, PNG or WebP up to 12 MiB.',
      'Para todos os idiomas. JPEG, PNG ou WebP de até 12 MiB.',
    ),
  );
  const choices = el('div', modal);
  choices.className = 'face-options';
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', t('Photo effect', 'Efeito da foto'));
  for (const [id, text] of [
    ['inspect', t('Inspect', 'Inspetor')],
    ['orbit', t('Orbit', 'Órbita')],
    ['prism', t('Prism', 'Prisma')],
    ['pixel', 'Pixel'],
    ['none', t('No effect', 'Sem efeito')],
  ]) {
    const item = act(choices, text, () => {
      effect = id;
      refresh();
    });
    item.dataset.effect = id;
  }
  const note = el('small', modal);
  note.setAttribute('role', 'status');
  const actions = el('div', modal);
  actions.className = 'face-actions';
  act(actions, t('Cancel', 'Cancelar'), () => modal.close());
  const save = act(
    actions,
    t('Apply', 'Aplicar'),
    () => {
      if (currentPage() !== page || conflict) {
        note.textContent = t(
          'Reopen after reviewing the draft.',
          'Revise o rascunho e abra novamente.',
        );
        return;
      }
      const portrait = { src, effect };
      if (!canFit({ ...data, portrait })) {
        note.textContent = t(
          'Not enough draft space. Choose a smaller photo.',
          'Sem espaço no rascunho. Escolha uma foto menor.',
        );
        return;
      }
      if (src !== current.src || effect !== current.effect)
        change(() => {
          data.portrait = portrait;
        });
      modal.close();
    },
    'main',
  );
  function refresh() {
    pick.textContent = src ? t('Change photo', 'Trocar foto') : t('Add photo', 'Adicionar foto');
    remove.hidden = !src;
    restore.hidden = !original || src === 'original';
    for (const b of choices.children) {
      b.setAttribute('aria-pressed', String(b.dataset.effect === effect));
      b.disabled = !src;
    }
    preview.innerHTML = native.faceMarkup(
      { src, effect },
      page.name,
      original,
      t('Test effect', 'Testar efeito'),
    );
    const btn = preview.querySelector('button');
    if (btn) {
      native.bindFace(btn);
      btn.setAttribute('aria-pressed', 'true');
    }
    if (!src) preview.textContent = t('No photo', 'Sem foto');
    note.textContent =
      src && effect !== 'none'
        ? t('Tap the preview to replay the effect.', 'Toque na prévia para testar o efeito.')
        : '';
  }
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = '';
    save.disabled = pick.disabled = remove.disabled = restore.disabled = true;
    try {
      const image = await readImage(selected, 720);
      if (!modal.open) return;
      src = image;
      refresh();
    } catch {
      note.textContent = t(
        'Choose a valid JPEG, PNG or WebP.',
        'Escolha uma imagem JPEG, PNG ou WebP válida.',
      );
    } finally {
      save.disabled = pick.disabled = remove.disabled = restore.disabled = false;
    }
  };
  modal.onclose = () => modal.remove();
  refresh();
  modal.showModal();
  pick.focus();
}
function portraitTools(doc) {
  const box = doc.querySelector('#about .biography');
  if (!box) return;
  const photo = box.querySelector('.studio-face,.dev-photo');
  if (document.body.classList.contains('wide')) {
    native.bindFace(photo);
    return;
  }
  const bio = box.querySelector('.bio');
  if (!bio) return;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'studio-photo-edit';
  button.textContent = photo
    ? t('Edit photo', 'Editar foto')
    : t('+ Add photo', '+ Adicionar foto');
  button.style.cssText =
    'display:inline-flex;align-items:center;justify-content:center;justify-self:start;min-height:44px;padding:8px 15px;color:var(--hot);font-size:15px;font-weight:600;border:1px dashed currentColor;border-radius:12px;margin-top:15px;position:relative;z-index:3';
  bio.querySelector('h2')?.after(button);
  button.onclick = editPortrait;
  if (photo) {
    photo.style.cursor = 'pointer';
    photo.onclick = editPortrait;
    if (photo.tagName !== 'BUTTON') {
      photo.tabIndex = 0;
      photo.setAttribute('role', 'button');
      photo.onkeydown = (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          editPortrait();
        }
      };
    }
    photo.setAttribute('aria-label', button.textContent);
  }
}

function editSiteIcon() {
  const modal = el('dialog', document.body);
  modal.className = 'component-picker';
  modal.id = 'site-icon';
  const title = el('h2', modal, t('Site icon', 'Ícone do site'));
  title.id = 'icon-label';
  modal.setAttribute('aria-labelledby', title.id);
  let value = data.favicon;
  const preview = el('img', modal);
  preview.width = preview.height = 64;
  preview.alt = 'Favicon';
  const refresh = () => (preview.src = value || siteOrigin + '/mark.svg');
  refresh();
  const file = el('input', modal);
  file.type = 'file';
  file.accept = 'image/png,image/jpeg,image/webp';
  file.setAttribute('aria-label', t('Select image', 'Selecionar imagem'));
  const notice = el(
    'small',
    modal,
    t(
      'Shown in all languages. Square PNG, JPEG or WebP.',
      'Usado em todos os idiomas. PNG, JPEG ou WebP quadrado.',
    ),
  );
  file.onchange = async () => {
    if (!file.files[0]) return;
    save.disabled = true;
    try {
      value = await readImage(file.files[0], 192);
      refresh();
      save.disabled = false;
    } catch {
      notice.textContent = t('Choose a different image.', 'Selecione outra imagem.');
    }
  };
  act(modal, t('Use default', 'Usar padrão'), () => {
    value = null;
    file.value = '';
    refresh();
    save.disabled = false;
  });
  const save = act(
    modal,
    t('Save icon', 'Salvar ícone'),
    () => {
      change(() => {
        if (value) data.favicon = value;
        else delete data.favicon;
      });
      modal.close();
    },
    'main',
  );
  act(modal, t('Cancel', 'Cancelar'), () => modal.close());
  modal.onclose = () => modal.remove();
  modal.showModal();
}

function visitCollection(section, back = '') {
  previewList = section;
  tab = 0;
  inspected = null;
  anchor = back || null;
  if (editorDrawer.open) editorDrawer.close();
  draw();
  paint(true, true);
}
function preserveJobs(page) {
  ensureJobAddresses(page.jobs);
  page.jobs.forEach((job, i) => {
    if (job.source === undefined) job.source = i;
  });
}
function addExperience(page, listing = false) {
  if (page.jobs.length >= 36) return;
  if (!listing) {
    anchor = 'experience';
    focusJob = true;
  }
  change(() => {
    preserveJobs(page);
    page.jobs.unshift({
      id: crypto.randomUUID(),
      source: null,
      title: '',
      company: '',
      description: '',
    });
  });
  if (listing) editDocument(page.jobs[0], false, false, true);
}
function canvasField(node, label, max, commit, multi = false) {
  if (!node) return;
  node.contentEditable = 'plaintext-only';
  node.dataset.placeholder = label;
  node.classList.add('canvas-field');
  node.setAttribute('role', 'textbox');
  node.setAttribute('aria-label', label);
  node.setAttribute('aria-multiline', String(multi));
  node.onbeforeinput = (e) => {
    if (!multi && ['insertParagraph', 'insertLineBreak'].includes(e.inputType)) {
      e.preventDefault();
      node.blur();
    }
  };
  node.oninput = (e) => {
    if (e.isComposing) return;
    const raw = node.innerText.replace(/\r/g, '');
    const value = (multi ? raw : raw.replace(/\n+/g, ' ')).slice(0, max);
    if (value !== raw) node.textContent = value;
    remember(node);
    commit(value);
    update(false, false);
  };
  node.oncompositionend = () => node.oninput({});
  node.onblur = () => {
    group = null;
  };
}
const postKey = (item) => (item.page ? 'page/' : 'post/') + item.slug;
// Keep the home selection independent from the full portfolio order.
function setHighlights(projects, selected) {
  for (const project of projects) project.homeRank = selected.indexOf(project) + 1;
}
function pinCurrentOrder(projects) {
  if (!projects.some((p) => p.homeRank !== undefined))
    setHighlights(projects, native.homeProjects(projects, true));
}
function highlightsTitle() {
  return t('Homepage highlights', 'Destaques da página inicial');
}
function editHighlights() {
  const page = currentPage(),
    projects = page.projects;
  let selected = [...native.homeProjects(projects, true)];
  open(highlightsTitle());
  const root = el('div', sheet);
  root.className = 'home-highlights';
  el(
    'p',
    root,
    t(
      'Choose up to three projects in this language. Drag to reorder. The first one also appears in the introduction.',
      'Escolha até três projetos neste idioma. Arraste para ordenar. O primeiro também aparece na apresentação.',
    ),
  );
  const status = el('strong', root);
  status.setAttribute('role', 'status');
  const list = el('div', root);
  const other = el('div', root);
  const footer = el('div', root);
  footer.className = 'highlight-footer';
  act(footer, t('Automatic', 'Automático'), () => save(true), 'outline');
  act(footer, t('Apply', 'Aplicar'), () => save(false), 'main');
  function save(auto) {
    if (currentPage() !== page) return dialog.close();
    dialog.close();
    change(() => {
      if (auto) for (const project of projects) delete project.homeRank;
      else setHighlights(projects, selected);
    });
  }
  function move(_, from, to) {
    if (from === to || !selected[to]) return;
    selected.splice(to, 0, selected.splice(from, 1)[0]);
    render(to);
  }
  const title = (p) => p.title || t('Untitled project', 'Projeto sem título');
  function render(focus) {
    list.replaceChildren();
    other.replaceChildren();
    status.textContent = t('Featured', 'Em destaque') + ' · ' + selected.length + '/3';
    selected.forEach((project, i) => {
      const row = el('div', list);
      row.dataset.cardIndex = i;
      row.className = 'highlight-row';
      const grip = el('span', row);
      grip.innerHTML = lineIcon(sectionPaths.move);
      grip.title = t('Drag to move', 'Arraste para mover');
      dragSection(grip, page, i, () => Array.from(list.children), move);
      const name = el('b', row, i + 1 + '. ' + title(project));
      name.dir = 'auto';
      name.tabIndex = -1;
      const icon = (hint, path, action) =>
        iconAction(row, hint + ' · ' + title(project), path, action);
      icon(t('Move up', 'Subir'), 'M5 15l7-7 7 7', () => move(page, i, i - 1)).disabled = i === 0;
      icon(t('Move down', 'Descer'), 'M5 9l7 7 7-7', () => move(page, i, i + 1)).disabled =
        i === selected.length - 1;
      icon(t('Unfeature', 'Retirar dos destaques'), 'M6 6l12 12M6 18L18 6', () => {
        selected.splice(i, 1);
        render(Math.min(i, selected.length - 1));
      });
    });
    const available = projects.filter((p) => !selected.includes(p));
    if (available.length) {
      el(
        'p',
        other,
        selected.length === 3
          ? t('Remove one to choose another.', 'Retire um destaque para escolher outro.')
          : t('More projects', 'Outros projetos'),
      );
      for (const project of available) {
        const button = act(
          other,
          '+ ' + title(project),
          () => {
            if (selected.length >= 3) return;
            selected.push(project);
            render(selected.length - 1);
          },
          'highlight-add',
        );
        button.disabled = selected.length === 3;
      }
    }
    if (!selected.length)
      el(
        'p',
        list,
        t(
          'Only the link to all projects will appear.',
          'Apenas o link para todos os projetos será exibido.',
        ),
      );
    if (focus !== undefined)
      (list.children[focus]?.querySelector('b') || other.querySelector('button'))?.focus();
  }
  render();
}
function decorateCollection(doc, page, section, listing) {
  const job = section === 'experience',
    post = section === 'blog';
  const container = doc.querySelector(
    listing ? '#results' : '#' + section + ' ' + (job ? '.timeline' : '.story-list'),
  );
  if (!container) return;
  const make = () => (job ? addExperience(page, true) : post ? createArticle() : createProject());
  const label = job
    ? t('New experience', 'Nova experiência')
    : post
      ? t('New article', 'Novo artigo')
      : t('New project', 'Novo projeto');
  const posts = post ? postsHere() : [];
  const source = job ? page.jobs : post ? posts : page.projects;
  if (!listing && !job && !post && source.length) {
    const toolbar = el('div', doc.body);
    toolbar.className = 'collection-insert';
    act(toolbar, highlightsTitle(), editHighlights);
    container.before(toolbar);
  }
  const ordered = [];
  if (listing) {
    const title = doc.getElementById('list-title');
    const defaultTitle =
      templates.get(page.lang + '/' + section)?.querySelector('#list-title')?.textContent ||
      sectionNames[section];
    for (const [node, key, hint, max] of [
      [title, 'title', defaultTitle, 140],
      [
        doc.querySelector('.listing-intro'),
        'description',
        t('Add a description…', 'Adicionar descrição…'),
        500,
      ],
    ]) {
      canvasField(
        node,
        hint,
        max,
        (value) => {
          page.listings ??= {};
          const settings = (page.listings[section] ??= {});
          if (value.trim()) settings[key] = value;
          else delete settings[key];
        },
        key === 'description',
      );
    }
    const bar = el('div', doc.body);
    bar.className = 'collection-insert';
    const add = act(bar, '+ ' + label, make);
    if (!job && !post && source.length) act(bar, highlightsTitle(), editHighlights);
    add.disabled = job
      ? page.jobs.length >= 36
      : post
        ? (data.posts || []).length >= 100
        : page.projects.length >= 12;
    el(
      'small',
      bar,
      t('Edit the titles here or open the content.', 'Edite os títulos aqui ou abra o conteúdo.'),
    );
    (doc.querySelector('.list-filter') || container).before(bar);
    doc.addEventListener('keydown', (e) => {
      if (
        e.key !== '/' ||
        e.defaultPrevented ||
        e.isComposing ||
        e.target.closest('input,select,textarea,dialog,button') ||
        (e.target.isContentEditable && e.target.textContent.trim() && !e.ctrlKey && !e.metaKey)
      )
        return;
      e.preventDefault();
      add.focus();
      add.scrollIntoView({ block: 'nearest' });
    });
  }
  for (let card of Array.from(container.querySelectorAll(job ? '.position' : '.story'))) {
    const index = Number(job ? card.dataset.jobIndex : card.dataset.project);
    const item = post
      ? posts.find((p) => native.articleLink(p) === card.getAttribute('href'))
      : source[index];
    if (!item) continue;
    if (!job && card.tagName === 'A') {
      // An editable card cannot be an anchor containing other controls.
      const article = doc.createElement('article');
      article.className = card.className;
      Object.assign(article.dataset, card.dataset);
      article.append(...card.childNodes);
      card.replaceWith(article);
      card = article;
      card.querySelector('.card-action')?.remove();
    }
    const at = ordered.length;
    ordered.push({ card, item });
    card.dataset.cardIndex = at;
    const controls = el('div', job ? card.querySelector('.description') : card);
    controls.className = 'canvas-row-tools';
    controls.dir = 'ltr';
    const edit = () => editDocument(item, post, false, job);
    const drag = el('span', controls);
    drag.title = t('Drag to move', 'Arraste para mover');
    drag.innerHTML = lineIcon(sectionPaths.move);
    dragSection(drag, page, at, () => ordered.map((r) => r.card).filter((c) => !c.hidden), move);
    if (job) card.querySelector('.experience-link')?.remove();
    act(controls, t('Edit content', 'Editar conteúdo'), edit, 'open-body');
    if (!post && !job) act(controls, t('Visual', 'Visual'), () => componentPicker(item));
    const more = act(controls, t('Actions', 'Ações'), () => showMenu(more, at));
    more.setAttribute('aria-haspopup', 'dialog');
    if (post && item.draft)
      el('small', controls, t('Draft', 'Rascunho')).className = 'draft-marker';
    if (!job) {
      const art = card.querySelector(':scope > .art');
      if (art) {
        art.style.cursor = 'pointer';
        art.onclick = edit;
      }
      card.onclick = (e) => {
        if (!e.target.closest('button,[contenteditable],.canvas-row-tools,.art,.card-block,a'))
          edit();
      };
    }
    if (!job || listing) {
      const fields = job
        ? [
            ['.company bdi', 'company', 120, fieldNames.company],
            ['.description > :is(h3,h4)', 'title', 120, t('Position', 'Cargo')],
            ['.description > p', 'description', 1200, t('Summary', 'Resumo')],
          ]
        : [
            [':scope > h2,:scope > h3', 'title', 140, t('Title', 'Título')],
            [':scope > p', 'description', 600, t('Summary', 'Resumo')],
          ];
      for (const [selector, key, max, hint] of fields) {
        const node = card.querySelector(selector);
        if (node?.querySelector('a.card-link')) node.replaceChildren(node.textContent);
        canvasField(
          node,
          hint,
          max,
          (value) => {
            if (post) {
              adopt(item);
              if (key === 'title' && !value.trim()) item.draft = true;
            }
            item[key] = value;
            if (job) native.applyJob(card, item, key);
          },
          key === 'description',
        );
        if (job)
          node?.addEventListener('blur', () => {
            if (!item.slug && (item.title.trim() || item.company.trim())) {
              ensureJobAddresses(page.jobs);
              update(false, false);
            }
          });
      }
    }
  }
  function move(model, from, to) {
    if (currentPage() !== model || !ordered[from] || !ordered[to] || from === to) return;
    change(() => {
      if (post) {
        const all = ordered.map(({ item }) => postKey(item));
        const previous = page.listings?.blog?.order || [];
        const rest = [...new Set([...previous, ...posts.map(postKey)])].filter(
          (key) => !all.includes(key),
        );
        all.splice(to, 0, all.splice(from, 1)[0]);
        page.listings ??= {};
        page.listings.blog ??= {};
        page.listings.blog.order = [...all, ...rest];
      } else {
        if (!job && !listing) {
          const pinned = ordered.map((r) => r.item);
          pinned.splice(to, 0, pinned.splice(from, 1)[0]);
          setHighlights(source, pinned);
          return;
        }
        if (job) preserveJobs(page);
        else pinCurrentOrder(source);
        const start = source.indexOf(ordered[from].item),
          end = source.indexOf(ordered[to].item);
        source.splice(end, 0, source.splice(start, 1)[0]);
      }
    });
  }
  function showMenu(trigger, at) {
    const { item } = ordered[at];
    doc.querySelector('.canvas-menu')?.remove();
    const menu = el('div', doc.body);
    menu.className = 'canvas-menu';
    menu.popover = 'auto';
    menu.dir = 'ltr';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', trigger.textContent);
    const option = (title, fn) =>
      act(menu, title, () => {
        menu.hidePopover();
        fn();
      });
    option(
      !job && !post
        ? t('Experience & properties', 'Experiência e propriedades')
        : t('Page properties', 'Propriedades da página'),
      () => openProperties(item, post, job),
    );
    if (!job && !post)
      option(t('Change component', 'Trocar componente'), () => componentPicker(item));
    if (!job && !post) option(highlightsTitle(), editHighlights);
    const previous = ordered.findLastIndex(({ card }, i) => i < at && !card.hidden);
    const next = ordered.findIndex(({ card }, i) => i > at && !card.hidden);
    option(t('Move earlier', 'Mover para antes'), () => move(page, at, previous)).disabled =
      previous < 0;
    option(t('Move later', 'Mover para depois'), () => move(page, at, next)).disabled = next < 0;
    if (!listing)
      option(t('Edit full list', 'Editar lista completa'), () => visitCollection(section));
    const original = post && item.page;
    option(t('Duplicate', 'Duplicar'), () => duplicatePage(section, item));
    const remove = option(
      original
        ? t('Restore example', 'Restaurar exemplo')
        : t('Move to trash', 'Mover para a lixeira'),
      () => discardPage(section, item),
    );
    remove.disabled = !!original && !data.posts?.includes(item);
    menu.showPopover();
    function position() {
      const box = trigger.getBoundingClientRect();
      menu.style.left =
        Math.max(
          8,
          Math.min(
            box.right - menu.offsetWidth,
            doc.documentElement.clientWidth - menu.offsetWidth - 8,
          ),
        ) + 'px';
      menu.style.top =
        Math.max(
          8,
          box.bottom + menu.offsetHeight < doc.documentElement.clientHeight
            ? box.bottom + 4
            : box.top - menu.offsetHeight - 4,
        ) + 'px';
    }
    position();
    doc.defaultView.addEventListener('resize', position);
    menu.querySelector('button')?.focus({ preventScroll: true });
    menu.ontoggle = () => {
      if (!menu.matches(':popover-open')) {
        doc.defaultView?.removeEventListener('resize', position);
        menu.remove();
      }
    };
  }
}
function editLabels(doc, page) {
  const targets = native.labelTargets(doc);
  for (const { node, key } of targets) {
    const initial = node.textContent;
    const owner = node.closest('a,button,summary');
    const nav = key.endsWith('Nav');
    const start = () => {
      canvasField(node, t('Button label', 'Texto do botão'), 80, (value) => {
        page.uiText ??= {};
        if (value.trim()) page.uiText[key] = value;
        else delete page.uiText[key];
        for (const other of targets)
          if (other.node !== node && other.key === key) other.node.textContent = value;
      });
      node.addEventListener(
        'blur',
        () => {
          if (!node.textContent.trim()) {
            node.textContent = initial;
            paint();
          }
          if (nav) {
            node.removeAttribute('contenteditable');
            node.removeAttribute('role');
            node.removeAttribute('aria-label');
          }
        },
        { once: nav },
      );
    };
    if (!nav) start();
    node.addEventListener('click', (event) => {
      if (node.isContentEditable) {
        event.preventDefault();
        event.stopPropagation();
      }
    });
    if (key.endsWith('More') || key === 'back') {
      const button = act(
        doc.body,
        '',
        () => {
          node.focus();
          doc.getSelection().selectAllChildren(node);
        },
        'caption-pen',
      );
      button.title = t('Edit label', 'Editar texto') + ' · ' + initial;
      button.setAttribute('aria-label', button.title);
      button.innerHTML = lineIcon(penPath);
      owner.after(button);
      if (key.endsWith('More'))
        owner.querySelector('.go')?.setAttribute('title', t('Open list', 'Abrir lista'));
    }
  }
  const header = doc.querySelector('header .header-inner');
  const brand = header?.querySelector('.brand');
  if (brand) {
    brand.title = t('Site icon · Favicon', 'Ícone do site · Favicon');
    brand.setAttribute('aria-label', brand.title);
    brand.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      editSiteIcon();
    });
  }
  if (header && targets.some((item) => item.key.endsWith('Nav'))) {
    const edit = act(
      header,
      '',
      () => {
        const modal = el('dialog', document.body);
        modal.className = 'nav-editor';
        el('h2', modal, t('Navigation', 'Navegação'));
        const fields = new Map();
        for (const { node, key } of targets) {
          if (!key.endsWith('Nav') || fields.has(key)) continue;
          const input = el(
            'input',
            el('label', modal, sectionNames[key.slice(0, -3)] || t('Home', 'Início')),
          );
          input.defaultValue = node.textContent;
          input.maxLength = 80;
          fields.set(key, input);
        }
        act(modal, t('Cancel', 'Cancelar'), () => modal.close());
        act(
          modal,
          t('Save', 'Salvar'),
          () => {
            change(() => {
              page.uiText ??= {};
              for (const [key, input] of fields) {
                const value = input.value.trim();
                if (!value) delete page.uiText[key];
                else if (value !== input.defaultValue) page.uiText[key] = value;
              }
            });
            modal.close();
          },
          'main',
        );
        modal.onclose = () => modal.remove();
        modal.showModal();
      },
      'caption-pen',
    );
    edit.title = t('Edit navigation', 'Editar navegação');
    edit.setAttribute('aria-label', edit.title);
    edit.innerHTML = lineIcon(penPath);
  }
}
function editContact(doc, page) {
  const actions = doc.querySelector('#contact .contact-actions');
  if (!actions) return;
  const field = el('label', doc.body, t('Contact email', 'E-mail de contato'));
  field.className = 'canvas-email';
  const email = el('input', field);
  email.type = 'email';
  email.dir = 'ltr';
  email.maxLength = 254;
  email.value = page.email;
  email.placeholder = t('Add email', 'Adicionar e-mail');
  email.autocomplete = 'section-portfolio-contact email';
  email.spellcheck = false;
  email.autocapitalize = 'none';
  const warning = el('small', field);
  warning.id = 'contact-email-warning';
  warning.setAttribute('role', 'status');
  email.setAttribute('aria-describedby', warning.id);
  function syncEmail() {
    const valid = validEmail(page.email);
    if (email.value !== page.email) email.value = page.email;
    email.setAttribute('aria-invalid', String(!valid));
    warning.textContent = valid ? '' : t('Enter a valid email.', 'Informe um e-mail válido.');
    if (valid) native.applyField(doc, page, 'email', true);
  }
  email.addEventListener('studio-contact', syncEmail);
  syncEmail();
  email.oninput = () => {
    if (page !== currentPage() || page.email === email.value) return;
    remember(email);
    page.email = email.value;
    syncEmail();
    const other = $('input-email');
    if (other) {
      other.value = page.email;
      feedback(other, validEmail(page.email) ? '' : warning.textContent);
    }
    update(false, false);
  };
  email.onblur = () => {
    group = null;
  };
  actions.before(field);
}

frame.onload = () => {
  const doc = frame.contentDocument;
  if (!doc) return;
  if (doc.body?.children.length || doc.body?.textContent.trim())
    document.body.removeAttribute('data-opening');
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href');
    if (native && a.closest('[data-case-links],[data-case-feature]')) {
      const page = currentPage();
      const project = page.projects.find((p) => native.projectLink(p, page.lang) === href);
      if (project) editDocument(project, false, document.body.classList.contains('wide'));
      return;
    }
    if (native && a.matches('a.experience-link')) {
      const job = currentPage().jobs?.[Number(a.dataset.jobIndex)];
      if (job) editDocument(job, false, document.body.classList.contains('wide'), true);
      return;
    }
    if (
      native &&
      href &&
      /^\/[\w-]+\/(portfolio|blog|experience)\/$/.test(href) &&
      !document.body.classList.contains('wide')
    ) {
      visitCollection(href.split('/')[2]);
      return;
    }
    if (native && !document.body.classList.contains('wide')) {
      if (a.dataset.project !== undefined || a.classList.contains('hero-project')) {
        const p = currentPage().projects[Number(a.dataset.project || 0)];
        if (p) editDocument(p);
        return;
      }
      const idx = postsHere().findIndex((item) => native.articleLink(item) === href);
      if (idx !== -1) {
        postIndex = idx;
        editDocument(postsHere()[idx], true);
        return;
      }
    }
    if (!href) return;
    if (native && document.body.classList.contains('wide')) {
      const root = '/' + currentPage().lang + '/';
      const list = ['blog', 'portfolio', 'experience'].find((id) => href === root + id + '/');
      if (list) {
        previewList = list;
        paint(true, true);
        return;
      }
      if (href === root || href.startsWith(root + '#')) {
        previewList = '';
        tab = 0;
        inspected = null;
        anchor = href.split('#')[1] || 'home';
        draw();
        paint(true);
        return;
      }
      const project =
        currentPage().projects[a.dataset.project] ||
        currentPage().projects.find((p) => native.projectLink(p, currentPage().lang) === href);
      const article = postsHere().find((p) => native.articleLink(p) === href);
      if (project || article) {
        editDocument(project || article, !!article, true);
        return;
      }
      // Never navigate the sandbox away from the draft. Only follow explicit user clicks.
      if (e.isTrusted && !a.hasAttribute('download') && /^(https:\/\/|mailto:|tel:)/i.test(href)) {
        window.open(href, '_blank', 'noopener,noreferrer');
        return;
      }
    }
    if (native && href.includes('/blog/?post=')) {
      const slug = new URL(href, siteOrigin).searchParams.get('post');
      const idx = postsHere().findIndex((item) => !item.page && item.slug === slug);
      if (idx >= 0) {
        postIndex = idx;
        tab = 3;
        draw();
        paint(true);
      }
      return;
    }
    if (native && href.endsWith('/blog/')) {
      paint(true, true);
      return;
    }
    if (native && href === '/' + currentPage().lang + '/') {
      visitCollection('');
      return;
    }
    if (native && href.startsWith('/' + currentPage().lang + '/#')) {
      previewList = '';
      doc.querySelector('dialog[open]')?.close();
      tab = 0;
      inspected = null;
      anchor = href.split('#')[1];
      draw();
      paint(true);
      return;
    }
    if (href.startsWith('#')) {
      doc.querySelector('dialog[open]')?.close();
      doc.getElementById(href.slice(1))?.scrollIntoView();
    }
    if (reader && href.startsWith('?lang=')) {
      const target = new URL(href, location.href);
      const params = target.searchParams;
      const lang = params.get('lang');
      edition = data.translations?.[lang] ? lang : null;
      postIndex = Math.max(
        0,
        postsHere().findIndex((item) => item.slug === params.get('post')),
      );
      tab = params.has('post') || params.has('blog') ? 3 : target.hash === '#projects' ? 2 : 1;
      anchor = target.hash.slice(1);
      draw();
      panel.scrollTop = 0;
      paint(true, params.has('blog'));
    }
  });
  if (native && doc.querySelector('.hero-copy')) {
    // A pending iframe load may finish after the user has typed in the panel.
    const page = currentPage();
    for (const field of doc.querySelectorAll('[data-edit]'))
      native.applyField(doc, page, field.dataset.edit, true);
    if (validEmail(page.email)) native.applyField(doc, page, 'email');
    doc.querySelectorAll('.position').forEach((item, i) => native.applyJob(item, page.jobs?.[i]));
  }
  if (anchor) {
    if (anchor === 'web-audio')
      doc
        .querySelector('main > .sample-demo')
        ?.scrollIntoView({ block: 'center', behavior: 'instant' });
    else doc.getElementById(anchor)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    anchor = null;
  } else frame.contentWindow.scrollTo({ top: scroll, behavior: 'instant' });
  if (native) {
    const editing = !document.body.classList.contains('wide');
    applyPreviewTheme(doc, editing ? previewTheme : (temporaryMode ?? previewTheme));
    if (editing) {
      const page = currentPage();
      if (doc.querySelector('#results')) {
        const section = previewList || 'blog';
        decorateCollection(doc, page, section, true);
      } else if (doc.querySelector('.hero-copy')) {
        for (const section of ['experience', 'portfolio', 'blog'])
          decorateCollection(doc, page, section, false);
        editContact(doc, page);
      }
      editLabels(doc, page);
    }
    if (doc.querySelector('#results') && doc.querySelector('.list-filter')) {
      rich.mountFilter(doc);
      const query = doc.getElementById('list-query');
      const filter = doc.getElementById('list-tag');
      const key = currentPage().lang + '/' + (previewList || 'blog');
      if (listSearch?.key === key) {
        query.value = listSearch.words;
        if (filter && Array.from(filter.options).some((o) => o.value === listSearch.tag))
          filter.value = listSearch.tag;
        query.dispatchEvent(new Event('input'));
      }
      const rememberSearch = () => {
        listSearch = { key, words: query.value, tag: filter?.value };
      };
      query.addEventListener('input', rememberSearch);
      filter?.addEventListener('change', rememberSearch);
      doc.querySelector('.list-empty button')?.addEventListener('click', rememberSearch);
    }
    rich.mountLabs(doc);
    rich.mountPreviews(doc, siteOrigin);
    if (doc.querySelector('main > .sample-demo')) bindAudio(doc);
    doc.querySelector('.theme-button')?.addEventListener('click', () => {
      const mode = doc.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      if (editing) chooseSiteTheme(doc, mode);
      else {
        temporaryMode = mode;
        applyPreviewTheme(doc, mode);
      }
    });
    for (const el of doc.querySelectorAll('button[data-dialog]'))
      el.onclick = () => {
        if (el.dataset.dialog === 'languages') {
          open(t('Editing language', 'Idioma em edição'));
          editions(sheet);
          return;
        }
        doc.getElementById(el.dataset.dialog)?.showModal?.();
      };
    for (const close of doc.querySelectorAll('dialog button'))
      if (!close.matches('[data-file]'))
        close.onclick = (event) => {
          event.preventDefault();
          close.closest('dialog').close();
        };
    doc.querySelector('[data-print]')?.addEventListener('click', (e) => {
      if (!e.target.closest('[contenteditable]')) window.open(publicURL(), '_blank', 'noopener');
    });
  }
  if (native) {
    doc.addEventListener('keydown', studioKey);
    if (!document.body.classList.contains('wide')) {
      const style = el('style', doc.head);
      style.textContent =
        '[data-edit]:hover,[data-edit]:focus{outline:1px dashed var(--hot);outline-offset:5px;border-radius:4px;cursor:text}[data-edit]:empty{min-height:1em}';
    }
  }
  if (native) portraitTools(doc);
  if (native && document.body.classList.contains('wide')) return;
  if (touchMode() && doc.querySelector('.hero-copy')) enableVisualEditing(doc);
  if (tab === 3) return;
  if (native && doc.querySelector('.hero-copy')) editInline(doc, currentPage());
  for (const e of doc.querySelectorAll('[data-edit]')) {
    const k = e.dataset.edit;
    if (!['name', 'role', 'bio', 'about', 'contactTitle', 'contactText'].includes(k)) continue;
    e.contentEditable = 'plaintext-only';
    if (native) {
      e.dataset.placeholder = fieldNames[k];
      e.onfocus = () => {
        if (touchMode()) return;
        const part = k.startsWith('contact') ? 'contact' : k === 'about' ? 'about' : 'profile';
        if (tab !== 0) {
          tab = 0;
          inspected = null;
          draw();
        }
        const section = panel.querySelector('[data-part="' + part + '"]');
        if (section) section.open = true;
      };
      if (['name', 'role', 'contactTitle'].includes(k))
        e.onbeforeinput = (event) => {
          if (['insertParagraph', 'insertLineBreak'].includes(event.inputType))
            event.preventDefault();
        };
    }
    e.setAttribute('aria-label', fieldNames[k]);
    e.setAttribute('role', 'textbox');
    e.setAttribute('aria-multiline', String(!['name', 'role', 'contactTitle'].includes(k)));
    e.oninput = (event) => {
      if (event?.isComposing) return;
      const value = e.innerText;
      const text = (
        ['name', 'role', 'contactTitle'].includes(k) ? value.replace(/[\n\r]+/g, ' ') : value
      ).slice(0, max[k]);
      if (native && k === 'name') {
        const page = currentPage();
        const next = native.splitHeading(value.replace(/[\n\r]+/g, ' '));
        const heading = next.name + next.nameSuffix;
        if (value !== heading) e.textContent = heading;
        if (page.name === next.name && native.nameSuffix(page) === next.nameSuffix) return;
        remember(e);
        Object.assign(page, next);
      } else {
        if (value !== text) e.textContent = text;
        if (currentPage()[k] === text) return;
        remember(e);
        currentPage()[k] = text;
      }
      if (native && (k === 'name' || k === 'role')) native.applyField(doc, currentPage(), k, true);
      if (!native && k === 'name') doc.querySelector('.brand').textContent = currentPage().name;
      const field = $('input-' + k);
      if (field) field.value = currentPage()[k];
      update(false, false);
    };
    e.oncompositionend = () => e.oninput();
    e.onblur = () => {
      if (native && k === 'name') native.applyField(doc, currentPage(), k, true);
      group = null;
    };
  }
};
function feedback(input, message) {
  let note = input.parentElement.querySelector('.input-feedback');
  if (!note) {
    note = el('small', input.parentElement);
    note.className = 'input-feedback';
    note.id = 'feedback-' + (input.id || input.name);
    note.setAttribute('role', 'status');
    input.setAttribute('aria-describedby', note.id);
  }
  note.hidden = !message;
  if (note.textContent !== message) note.textContent = message;
  input.setAttribute('aria-invalid', String(!!message));
}
function checkProjectLink(input) {
  const url = input.value;
  let valid = !url;
  if (URL.canParse(url)) {
    const parsed = new URL(url);
    valid =
      /^https:\/\/[^/]/i.test(url) &&
      !/[\s\\]/.test(url) &&
      !parsed.username &&
      !parsed.password &&
      parsed.href.length <= 2048;
  }
  feedback(
    input,
    valid
      ? ''
      : t(
          'Use a full HTTPS link without credentials.',
          'Use um endereço https:// completo e sem credenciais.',
        ),
  );
}
function input(parent, model, key, edited) {
  const wrap = el(
    'label',
    parent,
    native && model === currentPage()
      ? {
          role: t('Text above the name', 'Texto acima do nome'),
          bio: t('Short description', 'Descrição curta'),
          name: t('Name', 'Nome'),
        }[key] || fieldNames[key]
      : fieldNames[key],
  );
  const e = el(
    ['bio', 'about', 'contactText', 'description'].includes(key) ? 'textarea' : 'input',
    wrap,
  );
  if (native && currentPage().jobs?.includes(model)) {
    if (key === 'title') wrap.firstChild.textContent = t('Position', 'Cargo');
    e.maxLength = key === 'description' ? 1200 : 120;
  } else e.maxLength = max[key];
  // Content fields aren't an address form. Keep browser autofill in the
  // dedicated email group and give repeated rows independent field names.
  const profile = model === currentPage();
  const job = currentPage().jobs?.indexOf(model) ?? -1;
  const project = currentPage().projects.indexOf(model);
  if (profile) e.id = 'input-' + key;
  e.name = (profile ? 'profile' : job >= 0 ? 'job-' + job : 'project-' + project) + '-' + key;
  e.autocomplete = key === 'email' ? 'section-portfolio-contact email' : 'off';
  if (key === 'email' || key === 'url') {
    e.spellcheck = false;
    e.autocapitalize = 'none';
    e.dir = 'ltr';
  }
  if (key === 'email' || key === 'url') e.type = key;
  e.value = model[key];
  function validate() {
    if (key === 'email')
      feedback(
        e,
        validEmail(e.value)
          ? ''
          : t(
              'Enter a valid address, e.g. name@example.com.',
              'Use um e-mail válido, como nome@exemplo.com.',
            ),
      );
    if (key === 'url') checkProjectLink(e);
  }
  validate();
  e.oninput = () => {
    validate();
    remember(e);
    model[key] = e.value;
    edited?.();
    update(false, false);
    const doc = frame.contentDocument;
    if (native && doc && (profile || job >= 0)) {
      if (profile) {
        if (key === 'email') {
          const inline = doc.querySelector('.canvas-email input');
          if (inline) {
            inline.dispatchEvent(new Event('studio-contact'));
            return;
          }
          if (!validEmail(e.value)) return;
        }
        native.applyField(doc, model, key, true);
      } else native.applyJob(doc.querySelectorAll('.position')[job], model, key);
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => paint(), 130);
  };
  e.onblur = () => {
    group = null;
  };
}
function upload(parent, model, edited) {
  if (native) {
    const page = currentPage();
    const project = model === page ? native.homeProjects(page.projects, true)[0] : model;
    const slug = project && native.pageSlug(project, siteOrigin, page.lang);
    const current =
      model.image ||
      project?.image ||
      (project?.cover && new URL(project.cover, siteOrigin).href) ||
      (slug &&
        templates
          .get(page.lang)
          ?.querySelector(
            '#portfolio .story[href="/' + page.lang + '/portfolio/' + slug + '/"] .art img',
          )?.src);
    if (current) {
      const thumb = el('img', parent);
      thumb.src = current;
      thumb.alt = '';
      thumb.className = 'current-image';
    }
  }
  const wrap = el('div', parent);
  wrap.className = 'media-upload';
  const pick = act(
    wrap,
    model.image ? t('Replace image', 'Trocar imagem') : t('Upload image', 'Enviar imagem'),
    () => file.click(),
    'outline',
  );
  const file = el('input', wrap);
  file.hidden = true;
  const note = el(
    'small',
    wrap,
    t('PNG, JPG or WebP · up to 12 MB', 'PNG, JPG ou WebP · até 12 MB'),
  );
  note.setAttribute('role', 'status');
  file.type = 'file';
  file.accept = 'image/jpeg,image/png,image/webp';
  file.onchange = async () => {
    if (!file.files.length) return;
    const selected = file.files[0];
    file.value = '';
    pick.disabled = true;
    note.textContent = t('Preparing image…', 'Preparando imagem…');
    try {
      const image = await readImage(selected);
      if (!wrap.isConnected || (model !== currentPage() && !currentPage().projects.includes(model)))
        return;
      if (
        cloud &&
        new Blob([JSON.stringify(data)]).size - (model.image?.length || 0) + image.length > 3950000
      ) {
        note.textContent = t(
          'Not enough space. Choose a smaller image.',
          'Sem espaço. Escolha uma imagem menor.',
        );
        return;
      }
      change(() => {
        model.image = image;
        edited?.();
      });
    } catch {
      note.textContent = t(
        'Try a smaller PNG, JPG or WebP up to 12 MB.',
        'Tente uma imagem PNG, JPG ou WebP menor, de até 12 MB.',
      );
    } finally {
      pick.disabled = false;
    }
  };
  if (model.image)
    act(
      parent,
      t('Remove image', 'Remover imagem'),
      () =>
        change(() => {
          model.image = '';
          edited?.();
        }),
      'outline',
    );
}
function composition() {
  el('h2', panel, t('Composition', 'Composição'));
  for (const [key, label, values, names] of [
    [
      'hero',
      t('Opening', 'Abertura'),
      ['auto', 'split', 'reverse', 'center', 'banner', 'text', 'poster'],
      t(
        ['Theme default', 'Split', 'Image first', 'Centered', 'Banner', 'Text only', 'Poster'],
        [
          'Padrão do tema',
          'Dividida',
          'Imagem à esquerda',
          'Centralizada',
          'Faixa',
          'Só texto',
          'Pôster',
        ],
      ),
    ],
    [
      'grid',
      t('Project layout', 'Grade de projetos'),
      ['auto', 'cards', 'list', 'mosaic', 'stack', 'compact', 'gallery'],
      t(
        ['Theme default', 'Cards', 'List', 'Mosaic', 'Stack', 'Compact', 'Gallery'],
        ['Padrão do tema', 'Cartões', 'Lista', 'Mosaico', 'Empilhado', 'Compacto', 'Galeria'],
      ),
    ],
  ]) {
    const select = el('select', el('label', panel, label));
    select.id = key;
    values.forEach((v, i) => select.add(new Option(names[i], v)));
    select.value = currentPage()[key];
    select.onchange = () => {
      change(() => {
        currentPage()[key] = select.value;
      }, false);
      scrollToSection(key === 'hero' ? 'home' : 'projects');
    };
  }
  for (const [key, name] of [
    ['skillsFirst', t('Skills before projects', 'Habilidades antes dos projetos')],
    ['motion', t('Motion effects', 'Animações')],
  ]) {
    const label = el('label', panel, name);
    const input = el('input', label);
    input.type = 'checkbox';
    input.checked = currentPage()[key];
    label.className = 'toggle';
    input.onchange = () => {
      change(() => {
        currentPage()[key] = input.checked;
      }, false);
      scrollToSection(
        key === 'motion' ? 'home' : currentPage().skillsFirst ? 'skills' : 'projects',
      );
    };
  }
}
let anchor;
function scrollToSection(id) {
  anchor = id;
}

// In the synced Studio the same four sections are available in the sidebar and on mobile.
let profileSection = '';
const searchText = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function iconAction(parent, label, path, fn) {
  const button = act(parent, '', fn, 'icon-action');
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = lineIcon(path);
  return button;
}
function panelGroup(label, id, icon) {
  const group = el('details', panel);
  group.className = 'project-edit profile-part';
  group.dataset.part = id;
  const summary = el('summary', group);
  const sign = el('span', summary);
  sign.innerHTML = lineIcon(icon);
  el('b', summary, label);
  group.open = profileSection === id;
  group.ontoggle = () => {
    if (!group.isConnected) return;
    if (group.open) {
      profileSection = id;
      for (const other of panel.querySelectorAll('.profile-part'))
        if (other !== group) other.open = false;
      group.scrollIntoView({ block: 'nearest' });
    } else if (profileSection === id) profileSection = '';
  };
  return group;
}
function collectionTitle(head, title, count) {
  const name = el('h2', head, title + (count === undefined ? '' : ' · ' + count));
  name.className = 'collection-name';
  const caption = el(
    'span',
    head,
    count === undefined
      ? t('Language', 'Idioma')
      : count + (count === 1 ? t(' item', ' item') : t(' items', ' itens')),
  );
  caption.className = 'collection-caption';
}
function iconUpload(parent, current, commit) {
  const row = el('div', parent);
  row.className = 'icon-upload';
  const thumbnail = parent.classList.contains('job-item') ? el('span', row) : null;
  const pick = act(row, '', () => file.click(), 'outline');
  const remove = act(
    row,
    t('Remove', 'Remover'),
    () => {
      commit('');
      refresh();
    },
    'outline',
  );
  const file = el('input', row);
  file.type = 'file';
  file.hidden = true;
  file.accept = 'image/png,image/jpeg,image/webp';
  const note = el('small', row);
  note.setAttribute('role', 'status');
  function refresh() {
    const custom = current()?.startsWith('data:image/');
    if (thumbnail) {
      thumbnail.hidden = !custom;
      thumbnail.replaceChildren();
      if (custom) thumbnail.append(native.skillIcon(document, '', current()));
    }
    pick.textContent = custom
      ? t('Replace icon', 'Trocar ícone')
      : t('Upload icon', 'Enviar ícone');
    remove.hidden = !custom;
    note.textContent = t('PNG, JPG or WebP · up to 12 MB', 'PNG, JPG ou WebP · até 12 MB');
  }
  file.onchange = async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    file.value = '';
    pick.disabled = remove.disabled = true;
    try {
      const image = await readImage(selected, 192);
      if (!row.isConnected) return;
      if (
        new Blob([JSON.stringify(data)]).size - (current()?.length || 0) + image.length >
        3950000
      ) {
        note.textContent = t(
          'The draft is too large. Free up space before uploading.',
          'O rascunho está cheio. Libere espaço antes de enviar.',
        );
        return;
      }
      commit(image);
      refresh();
    } catch {
      note.textContent = t(
        'Choose a valid PNG, JPEG or WebP up to 12 MB.',
        'Escolha uma imagem PNG, JPG ou WebP válida de até 12 MB.',
      );
    } finally {
      pick.disabled = remove.disabled = false;
    }
  };
  refresh();
  return refresh;
}
function setAudio(page, patch) {
  change(() => {
    page.webAudio = { ...page.webAudio, ...patch };
    const items = page.sections;
    const i = items?.findIndex((s) => s.id === 'demo') ?? -1;
    if (i >= 0) {
      if (patch.hidden !== undefined) items[i].hidden = patch.hidden;
      if (patch.after) {
        const [demo] = items.splice(i, 1);
        items.splice(
          items.findIndex((s) => s.id === (patch.after === 'home' ? 'intro' : patch.after)) + 1,
          0,
          demo,
        );
      }
    }
  });
}
function editAudioValue(page, key, value, field) {
  remember(field);
  page.webAudio ??= {};
  if (value === undefined) delete page.webAudio[key];
  else page.webAudio[key] = value;
  const section = frame.contentDocument.querySelector('main > .sample-demo');
  if (section) native.applyAudio(section, page.webAudio);
  update(false, false);
}
function systemsFields(parent, t, values, onInput) {
  const fields = el('div', parent);
  fields.className = 'audio-fields';
  for (const [key, label] of [
    ['caption', t('Label', 'Rótulo')],
    ['title', t('Title', 'Título')],
    ['summary', t('Description', 'Descrição')],
  ]) {
    const input = el(key === 'summary' ? 'textarea' : 'input', el('label', fields, label));
    input.maxLength = key === 'summary' ? 500 : audioLimits[key];
    input.value = values[key] || '';
    input.dataset.audioField = key;
    input.oninput = () => onInput(key, input.value, input);
  }
}
function audioPanel(page) {
  const doc = templates.get(page.lang);
  const sample = doc?.querySelector('main > .sample-demo');
  if (!sample) return;
  const group = panelGroup(
    'Design Systems',
    'web-audio',
    'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  );
  const options = page.webAudio || {};
  const show = () => {
    const section = frame.contentDocument?.querySelector('main > .sample-demo');
    section?.scrollIntoView({ block: 'center', behavior: 'instant' });
  };
  if (options.hidden) {
    el('p', group, t('Removed from the homepage.', 'Removida da página inicial.'));
    act(
      group,
      t('Restore demo', 'Restaurar demonstração'),
      () => {
        anchor = 'web-audio';
        setAudio(page, { hidden: false });
      },
      'outline',
    );
    return;
  }
  group.addEventListener('toggle', () => {
    if (group.open && group.isConnected) show();
  });
  const select = el('select', el('label', group, t('Show after', 'Exibir depois de')));
  const sections = {
    home: t('Introduction', 'Apresentação'),
    experience: t('Experience', 'Experiência'),
    portfolio: t('Portfolio', 'Portfólio'),
    blog: 'Blog',
    about: t('About', 'Sobre'),
    contact: t('Contact', 'Contato'),
  };
  for (const node of native.audioSlots(doc)) {
    const key = node.matches('.hero') ? 'home' : node.id;
    el('option', select, sections[key]).value = key;
  }
  const layout = orderFor(page);
  const previous = layout[layout.findIndex((s) => s.id === 'demo') - 1]?.id;
  const chosen = previous === 'intro' ? 'home' : previous;
  if (!Object.hasOwn(sections, chosen))
    el('option', select, t('Custom position', 'Posição personalizada')).value = '';
  select.value = Object.hasOwn(sections, chosen) ? chosen : '';
  select.onchange = () => {
    anchor = 'web-audio';
    if (select.value) setAudio(page, { after: select.value });
  };
  const values = { ...native.audioDefaults(sample), ...options };
  systemsFields(group, t, values, (key, value, field) => editAudioValue(page, key, value, field));
  act(
    group,
    t('Remove demo', 'Remover demonstração'),
    () => setAudio(page, { hidden: true }),
    'outline',
  );
}
function bindAudio(doc) {
  const section = doc.querySelector('main > .sample-demo');
  const page = currentPage();
  doc.documentElement.dataset.root = siteOrigin + '/';
  if (document.body.classList.contains('wide')) return;
  const actions = el('div', section.firstElementChild);
  actions.className = 'demo-edit-tools';
  actions.dir = 'ltr';
  section.firstElementChild.prepend(actions);
  const layout = orderFor(page);
  const position = layout.findIndex((s) => s.id === 'demo');
  const grip = el('span', actions);
  grip.title = t('Drag to reorder', 'Arraste para reordenar');
  grip.innerHTML = lineIcon(sectionPaths.move);
  dragSection(grip, page, position, () =>
    Array.from(doc.querySelectorAll('main > [data-layout-index]:not([hidden])')),
  );
  const edit = act(
    actions,
    t('Edit section', 'Editar seção'),
    () => {
      settings.hidden = !settings.hidden;
      edit.setAttribute('aria-expanded', String(!settings.hidden));
    },
    'edit-audio',
  );
  const settings = el('div', section.firstElementChild);
  settings.className = 'player-settings';
  settings.hidden = true;
  edit.setAttribute('aria-expanded', 'false');
  const values = { ...native.audioDefaults(section), ...page.webAudio };
  systemsFields(settings, t, values, (key, value, field) =>
    editAudioValue(page, key, value, field),
  );
  act(actions, t('Replace component', 'Trocar componente'), () => componentPicker(null, 'demo'));
  act(actions, t('Remove', 'Remover'), () => setAudio(page, { hidden: true }), 'remove-audio');
  for (const [key, selector] of [
    ['caption', '.eyebrow'],
    ['title', 'h2'],
    ['summary', '.systems-summary'],
  ]) {
    const node = section.querySelector(selector);
    if (!node) continue;
    node.contentEditable = 'plaintext-only';
    node.setAttribute(
      'aria-label',
      key === 'summary'
        ? t('Description', 'Descrição')
        : key === 'title'
          ? t('Demo title', 'Título da demonstração')
          : t('Demo label', 'Rótulo da demonstração'),
    );
    node.dataset.placeholder = node.getAttribute('aria-label');
    node.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        node.blur();
      }
    };
    node.oninput = () => {
      const value = node.innerText
        .replace(/[\r\n]+/g, ' ')
        .slice(0, key === 'summary' ? 500 : audioLimits[key]);
      if (value !== node.textContent) node.textContent = value;
      const input = panel.querySelector('[data-audio-field="' + key + '"]');
      if (input) input.value = value;
      const local = settings.querySelector('[data-audio-field="' + key + '"]');
      if (local) local.value = value;
      editAudioValue(page, key, value, node);
    };
  }
}
// Section tools share a single state model with the published reader.
const sectionNames = {
  pages: t('Custom pages', 'Páginas personalizadas'),
  intro: t('Introduction', 'Apresentação'),
  demo: 'Design Systems',
  tech: t('Skills', 'Habilidades'),
  experience: t('Experience', 'Experiência'),
  portfolio: t('Projects', 'Projetos'),
  blog: 'Blog',
  about: t('About me', 'Sobre mim'),
  contact: t('Contact', 'Contato'),
};
const orderFor = sectionOrder;
const sectionTitle = (item) =>
  item.title || sectionNames[item.id] || t('Text section', 'Seção de texto');
const sectionPaths = {
  move: 'M8 5h1m6 0h1M8 12h1m6 0h1M8 19h1m6 0h1',
  up: 'M12 20V4M5 11l7-7 7 7',
  down: 'M12 4v16M5 13l7 7 7-7',
  show: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide: 'M3 3l18 18M2 12Q5 7 8 6M12 5q6 0 10 7l-3 4M2 12q6 9 14 6',
  copy: 'M8 8h12v12H8z M4 15V4h11',
  add: 'M12 4v16M4 12h16',
  close: 'M6 6l12 12M18 6L6 18',
};
function modifyLayout(page, action, selected) {
  if (page !== currentPage()) return;
  if (selected) anchor = selected;
  profileSection = 'sections';
  change(() => {
    page.sections = orderFor(page);
    action(page.sections);
    const demo = page.sections.find((s) => s.id === 'demo');
    if (!!demo?.hidden !== !!page.webAudio?.hidden)
      page.webAudio = { ...page.webAudio, hidden: !!demo.hidden };
  });
}
function moveSection(page, index, to) {
  const items = orderFor(page);
  if (index === to || to < 0 || to >= items.length) return;
  const selected = items[index];
  modifyLayout(
    page,
    (items) => items.splice(to, 0, items.splice(index, 1)[0]),
    selected.hidden ? null : selected.id,
  );
  panel.querySelectorAll('.section-row')[to]?.querySelector('button')?.focus();
}
function insertSection(page, index, copy = false) {
  const items = orderFor(page);
  if (items.length >= homeSections.length + 12) return;
  const original = items[index];
  const id = 'text-' + crypto.randomUUID();
  const item = {
    id,
    title: copy ? original.title : t('New section', 'Nova seção'),
    body: copy ? original.body : '',
    ...(copy && original.content ? { content: snapshot(original.content) } : {}),
  };
  modifyLayout(page, (items) => items.splice(index + 1, 0, item), id);
  if (editorDrawer.open) editorDrawer.close();
  focusSection = id;
}
function toggleSection(page, index) {
  const item = orderFor(page)[index];
  modifyLayout(page, (items) => (items[index].hidden = !item.hidden), item.hidden ? item.id : null);
  panel
    .querySelectorAll('.section-row')
    [index]?.querySelector('.section-more summary')
    ?.focus({ preventScroll: true });
}
// Pointer capture lets a single handle work with a mouse, touch or a pen.
// The data changes only on release; cancellation leaves the order untouched.
function dragSection(handle, page, index, rows, move = moveSection) {
  handle.classList.add('move-grip');
  handle.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const origin = event.clientY,
      originX = event.clientX;
    const nodes = rows();
    let candidate = null,
      tick,
      point;
    const view = handle.ownerDocument.defaultView;
    const scroller = handle.closest('#panel, #dialog') || handle.ownerDocument.scrollingElement;
    function hit() {
      candidate?.removeAttribute('data-drop');
      const y = point.clientY,
        x = point.clientX;
      let distance = Infinity;
      candidate = null;
      for (const node of nodes) {
        const box = node.getBoundingClientRect();
        if (!box.height) continue;
        const delta =
          Math.max(0, box.top - y, y - box.bottom) + Math.max(0, box.left - x, x - box.right);
        if (delta < distance) {
          candidate = node;
          distance = delta;
        }
      }
      const target = Number(
        candidate?.dataset.cardIndex ??
          candidate?.dataset.introIndex ??
          candidate?.dataset.layoutIndex,
      );
      if (candidate && target !== index)
        candidate.dataset.drop = target < index ? 'before' : 'after';
    }
    function edge() {
      if (!point || !handle.isConnected) return;
      const bounds =
        scroller === handle.ownerDocument.scrollingElement
          ? { top: 0, bottom: view.innerHeight }
          : scroller.getBoundingClientRect();
      const dy =
        point.clientY < bounds.top + 56 ? -12 : point.clientY > bounds.bottom - 56 ? 12 : 0;
      if (dy) {
        scroller.scrollTop += dy;
        hit();
      }
      tick = requestAnimationFrame(edge);
    }
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = (next) => {
      if (Math.hypot(next.clientY - origin, next.clientX - originX) < 6 && !candidate) return;
      point = next;
      hit();
      if (!tick) tick = requestAnimationFrame(edge);
    };
    handle.onpointerup =
      handle.onpointercancel =
      handle.onlostpointercapture =
        (end) => {
          cancelAnimationFrame(tick);
          point = null;
          handle.onpointermove =
            handle.onpointerup =
            handle.onpointercancel =
            handle.onlostpointercapture =
              null;
          candidate?.removeAttribute('data-drop');
          if (end.type === 'pointerup' && candidate)
            move(
              page,
              index,
              Number(
                candidate.dataset.cardIndex ??
                  candidate.dataset.introIndex ??
                  candidate.dataset.layoutIndex,
              ),
            );
        };
  };
}
const introNames = {
  role: t('Role', 'Cargo'),
  name: t('Name', 'Nome'),
  bio: t('Short bio', 'Descrição curta'),
  actions: t('Buttons', 'Botões'),
  location: t('Location', 'Localização'),
  feature: t('Featured image', 'Imagem de destaque'),
};
const introOrder = (page) => page.introBlocks ?? Object.keys(introNames).map((id) => ({ id }));
function changeIntro(page, index, apply) {
  if (page !== currentPage()) return;
  const item = introOrder(page)[index];
  if (!item) return;
  const inPanel = panel.contains(document.activeElement);
  profileSection = 'intro-blocks';
  anchor = 'intro';
  change(() => {
    page.introBlocks ??= introOrder(page);
    apply(page.introBlocks);
  });
  if (inPanel) panel.querySelector('[data-intro-id="' + item.id + '"] .intro-label')?.focus();
}
function moveIntro(page, index, to) {
  if (to === index || !introOrder(page)[to]) return;
  changeIntro(page, index, (items) => items.splice(to, 0, items.splice(index, 1)[0]));
}
function toggleIntro(page, index) {
  changeIntro(page, index, (items) => (items[index].hidden = !items[index].hidden));
}
function introPanel(page) {
  const box = panelGroup(
    t('Introduction blocks', 'Blocos da apresentação'),
    'intro-blocks',
    sectionPaths.copy,
  );
  const sectionIndex = orderFor(page).findIndex((item) => item.id === 'intro');
  if (orderFor(page)[sectionIndex]?.hidden) {
    act(
      box,
      t('Restore introduction', 'Restaurar apresentação'),
      () => toggleSection(page, sectionIndex),
      'outline',
    );
    return;
  }
  el(
    'p',
    box,
    t(
      'Drag to reorder. Select a block to edit it.',
      'Arraste para reordenar. Selecione um bloco para editá-lo.',
    ),
  );
  const list = el('div', box);
  const blocks = introOrder(page);
  blocks.forEach(({ id, hidden, text }, index) => {
    const row = el('div', list);
    const name = introNames[id] || t('Text', 'Texto');
    row.className = 'intro-row';
    row.dataset.introId = id;
    row.dataset.layoutIndex = index;
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', name);
    const grip = el('span', row);
    grip.title = t('Drag to reorder', 'Arraste para reordenar');
    grip.innerHTML = lineIcon(sectionPaths.move);
    dragSection(grip, page, index, () => Array.from(list.children), moveIntro);
    const edit = () => {
      if (hidden) return toggleIntro(page, index);
      if (id.startsWith('note-')) {
        if (editorDrawer.open) editorDrawer.close();
        frame.contentDocument.querySelector('[data-intro-block="' + id + '"]')?.focus();
        return;
      }
      if (id === 'location' || id === 'actions') {
        settings.hidden = false;
        more.setAttribute('aria-expanded', 'true');
        settings.querySelector('input').focus();
        return;
      }
      const group = panel.querySelector(
        id === 'feature' ? '[data-part="cover"]' : '[data-part="profile"]',
      );
      group.open = true;
      group.querySelector(id === 'feature' ? '.media-upload button' : '#input-' + id)?.focus();
    };
    const label = act(row, name, edit, 'intro-label');
    label.title = (hidden ? t('Restore ', 'Restaurar ') : t('Edit ', 'Editar ')) + name;
    label.setAttribute('aria-label', label.title);
    if (hidden) {
      row.classList.add('is-hidden');
      act(row, t('+ Restore', '+ Restaurar'), edit);
      return;
    }
    const more = act(row, t('Actions', 'Ações'), () => {
      settings.hidden = !settings.hidden;
      more.setAttribute('aria-expanded', String(!settings.hidden));
    });
    more.setAttribute('aria-label', t('Actions for ', 'Ações de ') + name);
    more.setAttribute('aria-expanded', 'false');
    const settings = el('div', row);
    settings.className = 'intro-settings';
    settings.hidden = true;
    if (id === 'location' || id === 'actions') {
      const location = id === 'location';
      const wrap = el(
        'label',
        settings,
        location ? name : t('Primary button label', 'Texto do botão principal'),
      );
      const field = el('input', wrap);
      field.maxLength = location ? 160 : 80;
      field.placeholder = t('Automatic', 'Automático');
      field.value = text ?? '';
      field.oninput = () => {
        if (currentPage() !== page) return;
        remember(field);
        page.introBlocks ??= introOrder(page);
        const block = page.introBlocks[index];
        if (field.value.trim()) block.text = field.value;
        else delete block.text;
        update(false, false);
        clearTimeout(timer);
        timer = setTimeout(() => paint(), 130);
      };
      field.onblur = () => {
        group = null;
      };
    }
    act(settings, t('Move up', 'Subir'), () => moveIntro(page, index, index - 1)).disabled =
      index === 0;
    act(settings, t('Move down', 'Descer'), () => moveIntro(page, index, index + 1)).disabled =
      index === blocks.length - 1;
    act(settings, t('Remove', 'Remover'), () => toggleIntro(page, index), 'remove-page');
  });
}
function sectionPanel(page) {
  const box = panelGroup(
    t('Page sections', 'Seções da página'),
    'sections',
    'M3 4h18v6H3zM3 14h18v6H3z',
  );
  const items = orderFor(page);
  const list = el('div', box);
  list.className = 'section-order';
  items.forEach((item, index) => {
    const row = el('div', list);
    row.className = 'section-row';
    row.dataset.layoutIndex = index;
    const title = sectionTitle(item);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', title);
    row.classList.toggle('is-hidden', !!item.hidden);
    const grip = el('span', row);
    grip.title = t('Drag to reorder', 'Arraste para reordenar');
    grip.innerHTML = lineIcon(sectionPaths.move);
    dragSection(grip, page, index, () => Array.from(list.children));
    const name = act(
      row,
      title,
      () => {
        if (item.hidden) return toggleSection(page, index);
        if (editorDrawer.open) editorDrawer.close();
        const section = frame.contentDocument.getElementById(item.id);
        section?.scrollIntoView({ block: 'center', behavior: 'instant' });
        if (item.id.startsWith('text-'))
          section?.querySelector('h2')?.focus({ preventScroll: true });
      },
      'section-label',
    );
    name.title = title;
    const more = el('details', row);
    more.className = 'section-more';
    el('summary', more, t('Actions', 'Ações')).setAttribute(
      'aria-label',
      t('Actions for ', 'Ações de ') + title,
    );
    const choices = el('div', more);
    act(choices, t('Move up', 'Subir'), () => moveSection(page, index, index - 1)).disabled =
      !items[index - 1];
    act(choices, t('Move down', 'Descer'), () => moveSection(page, index, index + 1)).disabled =
      !items[index + 1];
    act(choices, item.hidden ? t('Show', 'Mostrar') : t('Hide', 'Ocultar'), () =>
      toggleSection(page, index),
    );
    if (item.id.startsWith('text-')) {
      act(choices, t('Duplicate', 'Duplicar'), () => insertSection(page, index, true)).disabled =
        items.length >= homeSections.length + 12;
      act(
        choices,
        t('Delete', 'Excluir'),
        () => {
          if (confirm(t('Delete this section?', 'Excluir esta seção?')))
            modifyLayout(page, (items) => items.splice(index, 1));
        },
        'remove-page',
      );
    }
  });
  const add = act(
    box,
    t('+ Text section', '+ Seção de texto'),
    () => insertSection(page, items.length - 1),
    'outline add-section',
  );
  add.disabled = items.length >= homeSections.length + 12;
  el('p', box, t('Hidden sections stay in your draft.', 'Seções ocultas ficam no rascunho.'));
}
let focusSection, focusJob, focusNote;
function editInline(doc, page) {
  const items = orderFor(page);
  const toolbar = el('div', doc.body);
  toolbar.className = 'studio-context';
  toolbar.dir = 'ltr';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', t('Section controls', 'Controles da seção'));
  toolbar.hidden = true;
  const sections = [];
  let activeBlock, previousFocus;
  function addItem(id) {
    toolbar.hidden = true;
    const section = items.find((item) => item.id === id);
    if (section?.hidden) toggleSection(page, items.indexOf(section));
    if (id === 'experience') return addExperience(page);
    if (id === 'tech') return skillPanel({ pick: true });
    if (id === 'blog') return createArticle();
    if (id === 'portfolio') return createProject();
  }
  function insertAt(button, index, block) {
    previousFocus = button;
    toolbar.hidden = true;
    show(index, block);
    toolbar.querySelector('.context-add').click();
    const box = button.getBoundingClientRect();
    const menu = toolbar.querySelector('.studio-options');
    const width = doc.documentElement.clientWidth;
    const height = doc.documentElement.clientHeight;
    if (width > 620 && menu) {
      const x = Math.max(12, Math.min(width - menu.offsetWidth - 12, box.right + 8));
      const y = Math.max(8, Math.min(height - menu.offsetHeight - 78, box.top - 20));
      const parent = toolbar.getBoundingClientRect();
      menu.style.cssText =
        'bottom:auto;transform:none;top:' +
        (y - parent.top) +
        'px;left:' +
        (x - parent.left) +
        'px';
    }
  }

  function show(index, blockID) {
    if (toolbar.dataset.index === String(index) && !toolbar.hidden && blockID === activeBlock)
      return;
    activeBlock = blockID;
    const blocks = introOrder(page);
    const blockIndex = blocks.findIndex((b) => b.id === blockID);
    const block = blocks[blockIndex];
    const item = items[index];
    toolbar.dataset.index = index;
    toolbar.replaceChildren();
    toolbar.hidden = false;
    if (item) {
      const grip = el('span', toolbar);
      grip.title = block ? t('Drag block', 'Arrastar bloco') : t('Drag section', 'Arrastar seção');
      grip.innerHTML = lineIcon(sectionPaths.move);
      if (block) {
        dragSection(
          grip,
          page,
          blockIndex,
          () => Array.from(doc.querySelectorAll('[data-intro-block]:not([hidden])')),
          moveIntro,
        );
      } else dragSection(grip, page, index, () => sections);
    }
    const title = block
      ? introNames[block.id] || t('Text', 'Texto')
      : item
        ? sectionTitle(item)
        : t('Page', 'Página');
    el('strong', toolbar, title).className = 'context-name';
    function openPanel(id, part = '', selector) {
      toolbar.hidden = true;
      if (touchMode()) showFields(id, part);
      else {
        tab = id;
        inspected = null;
        profileSection = part;
        draw();
        panel.scrollTop = 0;
      }
      if (selector) panel.querySelector(selector)?.click();
      else if (part)
        panel.querySelector('[data-part="' + part + '"]')?.scrollIntoView({ block: 'nearest' });
    }
    function toggle(button, insert) {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      toolbar
        .querySelectorAll('[aria-expanded]')
        .forEach((b) => b.setAttribute('aria-expanded', 'false'));
      toolbar.querySelector('.studio-options')?.remove();
      if (expanded) return;
      button.setAttribute('aria-expanded', 'true');
      const menu = el('div', toolbar);
      menu.className = 'studio-options';
      el('small', menu, insert ? t('Insert', 'Inserir') : title);
      if (insert) {
        const search = el('input', menu);
        search.type = 'search';
        search.placeholder = t('Find a block…', 'Buscar bloco…');
        search.setAttribute('aria-label', search.placeholder);
        search.autocomplete = 'off';
        if (item?.id === 'intro' && block) {
          act(menu, t('Introduction text', 'Texto na apresentação'), () => {
            focusNote = 'note-' + crypto.randomUUID();
            anchor = 'intro';
            change(() => {
              page.introBlocks = blocks;
              blocks.splice(block ? blockIndex + 1 : blocks.length, 0, { id: focusNote, text: '' });
            });
          }).disabled = blocks.length >= 14;
        }
        act(menu, t('Component library', 'Biblioteca de componentes'), () => {
          toolbar.hidden = true;
          openCatalog({
            insert: (next) => {
              requireRoom([data, next]);
              const id = 'text-' + crypto.randomUUID();
              modifyLayout(
                page,
                (list) =>
                  list.splice(index + 1, 0, {
                    id,
                    title: next.title || '',
                    body: '',
                    content: next,
                  }),
                id,
              );
            },
          });
        }).disabled = items.length >= homeSections.length + 12;
        act(menu, t('Interactive component', 'Componente interativo'), () =>
          componentPicker(null, null, index),
        ).disabled = items.length >= homeSections.length + 12;
        act(menu, t('Text section below', 'Seção de texto abaixo'), () =>
          insertSection(page, index),
        ).disabled = items.length >= homeSections.length + 12;
        act(menu, t('New experience', 'Nova experiência'), () => addItem('experience')).disabled =
          page.jobs.length >= 36;
        act(menu, t('New project', 'Novo projeto'), () => addItem('portfolio')).disabled =
          page.projects.length >= 12;
        act(menu, t('New article', 'Novo artigo'), () => addItem('blog')).disabled =
          (data.posts?.length || 0) >= 100;
        act(menu, t('New skill', 'Nova habilidade'), () => addItem('tech')).disabled =
          page.skills.length >= 32;
        act(menu, t('Manage skills', 'Gerenciar habilidades'), () => openPanel(1));
        const introIndex = items.findIndex((i) => i.id === 'intro');
        for (const [i, b] of blocks.entries()) {
          if (!b.hidden) continue;
          act(menu, '+ ' + (introNames[b.id] || t('Text', 'Texto')), () => {
            anchor = 'intro';
            change(() => {
              page.sections = orderFor(page);
              page.sections[introIndex].hidden = false;
              page.introBlocks = blocks;
              b.hidden = false;
              if (block && i !== blockIndex) {
                blocks.splice(i, 1);
                blocks.splice(blocks.indexOf(block) + 1, 0, b);
              }
            });
          });
        }
        for (const section of [...items].sort((a, b) => Number(!!b.hidden) - Number(!!a.hidden))) {
          if (!section.hidden && (section === item || section.id.startsWith('text-'))) continue;
          const label = section.hidden ? '+ ' : t('Move here · ', 'Mover para cá · ');
          act(menu, label + sectionTitle(section), () => {
            modifyLayout(
              page,
              (list) => {
                const from = list.findIndex((s) => s.id === section.id);
                const [restored] = list.splice(from, 1);
                restored.hidden = false;
                const destination = item ? list.findIndex((s) => s.id === item.id) : -1;
                list.splice(destination + 1, 0, restored);
              },
              section.id,
            );
          });
        }
        act(menu, t('Introduction blocks', 'Blocos da apresentação'), () =>
          openPanel(0, 'intro-blocks'),
        );
        const none = el('small', menu, t('No matches', 'Nenhum bloco encontrado'));
        none.hidden = true;
        const clean = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
        search.oninput = () => {
          const q = clean(search.value);
          for (const option of menu.querySelectorAll('button'))
            option.hidden = !clean(option.textContent).includes(q);
          none.hidden = !menu.querySelector('button:not([hidden])');
        };
        menu.onkeydown = (e) => {
          if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key) || e.isComposing) return;
          const options = Array.from(menu.querySelectorAll('button:enabled:not([hidden])'));
          if (!options.length) return;
          if (e.key === 'Enter') {
            if (e.target === search) {
              e.preventDefault();
              options[0].click();
            }
            return;
          }
          e.preventDefault();
          const current = options.indexOf(e.target);
          options[
            e.key === 'ArrowDown'
              ? (current + 1) % options.length
              : current <= 0
                ? options.length - 1
                : current - 1
          ].focus();
        };
        search.focus({ preventScroll: true });
        return;
      } else {
        if (block) {
          act(menu, t('Edit block', 'Editar bloco'), () =>
            openPanel(0, 'intro-blocks', '[data-intro-id="' + block.id + '"] .intro-label'),
          );
          act(menu, t('Move block up', 'Subir bloco'), () =>
            moveIntro(page, blockIndex, blockIndex - 1),
          ).disabled = blockIndex === 0;
          act(menu, t('Move block down', 'Descer bloco'), () =>
            moveIntro(page, blockIndex, blockIndex + 1),
          ).disabled = blockIndex === blocks.length - 1;
          act(menu, t('Remove block', 'Remover bloco'), () => toggleIntro(page, blockIndex));
          el('small', menu, sectionTitle(item));
        }
        const part = item?.id || 'profile';
        act(menu, t('Edit properties', 'Editar propriedades'), () =>
          openPanel(
            { tech: 1, portfolio: 2, blog: 3 }[part] || 0,
            part.startsWith('text-')
              ? 'sections'
              : { experience: 'work', intro: 'intro-blocks', demo: 'web-audio' }[part] || part,
          ),
        );
        if (item) {
          act(menu, t('Move up', 'Mover para cima'), () =>
            moveSection(page, index, index - 1),
          ).disabled = !items[index - 1];
          act(menu, t('Move down', 'Mover para baixo'), () =>
            moveSection(page, index, index + 1),
          ).disabled = !items[index + 1];
          act(menu, t('Remove from page', 'Remover da página'), () => toggleSection(page, index));
          if (item.id.startsWith('text-')) {
            act(menu, t('Duplicate section', 'Duplicar seção'), () =>
              insertSection(page, index, true),
            ).disabled = items.length >= homeSections.length + 12;
            act(menu, t('Delete section', 'Excluir seção'), () => {
              if (confirm(t('Delete this section?', 'Excluir esta seção?')))
                modifyLayout(page, (items) => items.splice(index, 1));
            });
          }
        }
      }
      menu.querySelector('button:enabled')?.focus({ preventScroll: true });
    }
    for (const insert of [true, false]) {
      const button = act(
        toolbar,
        insert ? t('+ Insert', '+ Inserir') : t('Actions', 'Ações'),
        () => toggle(button, insert),
        insert ? 'context-add' : '',
      );
      button.setAttribute('aria-expanded', 'false');
    }
    act(
      toolbar,
      t('Done', 'Concluir'),
      () => {
        doc.activeElement?.blur();
        toolbar.hidden = true;
      },
      'context-done',
    );
  }
  function editable(node, key, model, limit, multiline, handle, label) {
    if (!node) return;
    node.contentEditable = 'plaintext-only';
    node.setAttribute('role', 'textbox');
    node.setAttribute('aria-label', label);
    node.setAttribute('aria-multiline', String(multiline));
    node.dataset.placeholder = label;
    node.onbeforeinput = (e) => {
      if (!multiline && ['insertParagraph', 'insertLineBreak'].includes(e.inputType)) {
        e.preventDefault();
        node.blur();
      }
    };
    node.oninput = (e) => {
      if (e.isComposing) return;
      const raw = node.innerText.replace(/\r/g, '');
      const content = (multiline ? raw : raw.replace(/\n+/g, ' ')).slice(0, limit);
      if (raw !== content) node.textContent = content;
      if (model[key] === content) return;
      remember(node);
      model[key] = content;
      handle(content);
      update(false, false);
    };
    node.oncompositionend = () => node.oninput({});
    node.onblur = () => {
      group = null;
    };
  }
  items.forEach((item, index) => {
    const section = doc.getElementById(item.id);
    if (!section || item.hidden) return;
    const collection = {
      experience: [t('Experience', 'Experiência'), page.jobs?.length, 36],
      portfolio: [t('Project', 'Projeto'), page.projects.length, 12],
      tech: [t('Skill', 'Habilidade'), page.skills.length, 32],
      blog: [t('Article', 'Artigo'), data.posts?.length || 0, 100],
    }[item.id];
    if (collection && !collection[1]) section.hidden = false;
    if (section.hidden) return;
    sections.push(section);
    const heading =
      ['experience', 'portfolio', 'blog', 'about'].includes(item.id) && section.querySelector('h2');
    if (heading) {
      const initial = heading.textContent.trim();
      heading.replaceChildren(...heading.querySelectorAll(':scope > svg'));
      const title = el('span', heading, initial);
      title.dir = 'auto';
      editable(
        title,
        'title',
        item,
        140,
        false,
        (value) => {
          if (!page.sections?.includes(item)) page.sections = items;
          const row = panel.querySelectorAll('.section-label')[index];
          if (row) row.textContent = value || sectionNames[item.id];
        },
        t('Section title', 'Título da seção'),
      );
      title.addEventListener('blur', () => {
        if (!title.textContent.trim()) {
          title.textContent = sectionNames[item.id];
          if (item.title !== undefined) {
            delete item.title;
            update(false, false);
          }
        }
      });
    }
    if (collection) {
      const [label, count, limit] = collection;
      const add = act(section, '+ ' + label, () => addItem(item.id), 'studio-add-item');
      add.disabled = count >= limit;
      add.setAttribute('aria-label', t('Add ', 'Adicionar ') + label);
      if (heading) heading.after(add);
    }
    if (item.id === 'tech') {
      section.querySelectorAll('.technologies li').forEach((skill, index) => {
        skill.tabIndex = 0;
        skill.setAttribute('role', 'button');
        skill.setAttribute('aria-label', t('Edit ', 'Editar ') + page.skills[index]);
        const open = () => skillPanel({ pick: true, index });
        skill.onclick = open;
        skill.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        };
      });
    }
    function insertion(after) {
      const row = el('div', doc.body);
      row.className = 'studio-insert';
      if (after) section.after(row);
      else section.before(row);
      const label = after
        ? t('Insert after ', 'Inserir após ')
        : t('Insert before ', 'Inserir antes de ');
      const add = act(row, '+', () => insertAt(add, after ? index : -1));
      add.innerHTML = lineIcon(sectionPaths.add);
      add.title = label + sectionTitle(item);
      add.setAttribute('aria-label', add.title);
      if (after) {
        const grip = el('span', row);
        grip.innerHTML = lineIcon(sectionPaths.move);
        grip.title = t('Drag ', 'Arrastar ') + sectionTitle(item);
        dragSection(grip, page, index, () => sections);
      }
    }
    if (sections.length === 1) insertion(false);
    insertion(true);
    section.dataset.layoutIndex = index;
    if (item.content) {
      const tools = el('div', section);
      tools.className = 'canvas-row-tools';
      section.prepend(tools);
      act(tools, t('Edit or replace component', 'Editar ou trocar componente'), () =>
        componentPicker(null, item.id),
      );
    }
    if (item.id.startsWith('text-') && !item.content) {
      for (const [sel, key, limit, label] of [
        ['h2', 'title', 140, t('Section title', 'Título da seção')],
        ['p', 'body', 5000, t('Section text', 'Texto da seção')],
      ]) {
        editable(
          section.querySelector(sel),
          key,
          item,
          limit,
          key === 'body',
          () => {
            const row = panel.querySelectorAll('.section-label')[index];
            if (row && key === 'title') row.textContent = row.title = sectionTitle(item);
          },
          label,
        );
      }
    }
  });

  doc.querySelectorAll('#experience .position').forEach((job, i) => {
    const model = page.jobs?.[i];
    if (model && !model.id) ensureJobAddresses(page.jobs);
    if (!model) return;
    for (const [selector, key, label] of [
      ['.company bdi', 'company', fieldNames.company],
      ['.description > :is(h3,h4)', 'title', t('Position', 'Cargo')],
      ['.description > p', 'description', fieldNames.description],
    ]) {
      const node = job.querySelector(selector);
      node?.addEventListener('blur', () => {
        if (!model.slug && (model.company.trim() || model.title.trim())) {
          ensureJobAddresses(page.jobs);
          update(false, false);
        }
        panel.querySelector('[data-job="' + i + '"]')?.dispatchEvent(new Event('jobcommit'));
      });
      editable(
        node,
        key,
        model,
        key === 'description' ? 1200 : 120,
        key === 'description',
        (value) => {
          const field = panel.querySelector('[name="job-' + i + '-' + key + '"]');
          if (field) {
            field.value = value;
            field.closest('.job-item')?.oninput?.({ target: field });
          }
          native.applyJob(job, model, key);
        },
        label,
      );
      node?.addEventListener('focus', () => {
        if (touchMode()) return;
        if (tab !== 0) {
          tab = 0;
          inspected = null;
          profileSection = 'work';
          draw();
        }
        const row = panel.querySelector('[data-job="' + i + '"]');
        if (row) {
          row.closest('.profile-part').open = true;
          row.open = true;
        }
      });
    }
  });
  for (const node of doc.querySelectorAll('[data-intro-block]'))
    node.dataset.introIndex = introOrder(page).findIndex((b) => b.id === node.dataset.introBlock);
  const hero = doc.querySelector('#intro:not([hidden])');
  if (hero) {
    const copy = hero.querySelector('.hero-copy');
    const btn = act(
      copy,
      t('+ Block', '+ Bloco'),
      () =>
        insertAt(
          btn,
          Number(hero.dataset.layoutIndex),
          Array.from(copy.querySelectorAll('[data-intro-block]:not([hidden])')).at(-1)?.dataset
            .introBlock,
        ),
      'intro-add',
    );
    btn.title = t('Insert in introduction', 'Inserir na apresentação');
  }
  for (const block of introOrder(page)) {
    if (!block.id.startsWith('note-') || block.hidden) continue;
    const note = doc.querySelector('[data-intro-block="' + block.id + '"]');
    editable(
      note,
      'text',
      block,
      1200,
      true,
      () => {},
      t('Write or type /', 'Escreva ou digite /'),
    );
    if (note && block.id === focusNote) {
      focusNote = null;
      requestAnimationFrame(() => {
        note.focus();
        note.scrollIntoView({ block: 'center' });
      });
    }
  }
  if (focusJob) {
    focusJob = false;
    requestAnimationFrame(() => doc.querySelector('#experience .company bdi')?.focus());
  }
  const select = (e) => {
    if (
      toolbar.contains(e.target) ||
      e.target.closest('.studio-insert,.intro-add,.studio-add-item')
    )
      return;
    toolbar.querySelector('.studio-options')?.remove();
    toolbar
      .querySelectorAll('[aria-expanded]')
      .forEach((b) => b.setAttribute('aria-expanded', 'false'));
    const section = e.target.closest('[data-layout-index]');
    if (
      section &&
      !e.target.closest(
        'button,a,summary,.studio-pencil,.canvas-field,.canvas-email,.card-block,.component-body',
      )
    )
      show(
        Number(section.dataset.layoutIndex),
        e.target.closest('[data-intro-block]')?.dataset.introBlock,
      );
    else toolbar.hidden = true;
  };
  doc.addEventListener('focusin', select);
  doc.addEventListener('click', select);
  const slash = (e) => {
    if (
      (e.key === '/' || (e.data === '/' && e.inputType === 'insertText')) &&
      !e.isComposing &&
      !e.defaultPrevented &&
      !e.target.closest('input,textarea,select,dialog,.studio-context') &&
      (!e.target.isContentEditable ||
        !e.target.textContent.trim() ||
        e.ctrlKey ||
        e.metaKey ||
        doc.getSelection()?.anchorOffset === 0 ||
        /\s/.test(
          doc
            .getSelection()
            ?.anchorNode?.textContent?.charAt(doc.getSelection().anchorOffset - 1) || '',
        ))
    ) {
      e.preventDefault();
      previousFocus = doc.activeElement;
      if (toolbar.hidden) {
        const near =
          e.target.closest('[data-layout-index]') ||
          sections.find((n) => n.getBoundingClientRect().bottom > 80);
        show(near ? Number(near.dataset.layoutIndex) : -1);
      }
      toolbar.querySelector('.context-add')?.click();
      return;
    }
  };
  doc.addEventListener('beforeinput', slash);
  doc.addEventListener('keydown', (e) => {
    slash(e);
    if (e.key === 'Escape' && !toolbar.hidden) {
      const open = toolbar.querySelector('[aria-expanded=true]');
      if (open) {
        open.click();
        (previousFocus?.isConnected ? previousFocus : open).focus({ preventScroll: true });
        previousFocus = null;
        return;
      }
      toolbar.hidden = true;
      doc.activeElement?.blur();
    }
  });
  if (!sections.length) {
    const add = act(
      doc.querySelector('main'),
      t('+ Insert block', '+ Inserir bloco'),
      () => {
        show(-1);
        toolbar.querySelector('.context-add').click();
      },
      'button primary',
    );
    add.style.margin = '2rem';
  }
  if (focusSection) {
    const title = doc.getElementById(focusSection)?.querySelector('h2');
    focusSection = null;
    if (title) {
      title.focus({ preventScroll: true });
      const range = doc.createRange();
      range.selectNodeContents(title);
      doc.getSelection().removeAllRanges();
      doc.getSelection().addRange(range);
    }
  }
}

function identity() {
  const page = currentPage();
  const head = el('div', panel);
  head.className = 'collection-head';
  collectionTitle(head, tools[0]);
  act(head, languages[page.lang] + ' ⌄', () => files.click(), 'outline');
  sectionPanel(page);
  introPanel(page);
  const intro = panelGroup(t('Introduction', 'Apresentação'), 'profile', navIcons[0]);
  for (const k of ['name', 'role', 'bio']) input(intro, page, k);
  upload(
    panelGroup(
      t('Featured image', 'Imagem de destaque'),
      'cover',
      'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15 8h1',
    ),
    page,
  );
  if (page.jobs) {
    input(
      panelGroup(t('About me', 'Sobre mim'), 'about', 'M4 5h16M4 10h16M4 15h11M4 20h8'),
      page,
      'about',
    );
    if (native)
      act(
        panel.querySelector('[data-part=about]'),
        t('Profile photo and effects', 'Foto de perfil e efeitos'),
        editPortrait,
        'outline',
      );
    ensureJobAddresses(page.jobs);
    const experience = panelGroup(
      t('Experience', 'Experiência'),
      'work',
      'M3 7h18v13H3zM9 7V4h6v3M3 11l9 3 9-3',
    );
    const addJob = act(
      experience,
      t('+ Add experience', '+ Adicionar experiência'),
      () => {
        reviseJobs(
          (jobs) =>
            jobs.unshift({
              id: crypto.randomUUID(),
              company: '',
              title: '',
              description: '',
              source: null,
            }),
          0,
          true,
        );
      },
      'outline add-job',
    );
    addJob.disabled = page.jobs.length >= 36;
    function reviseJobs(action, target, focus = false) {
      profileSection = 'work';
      change(() => {
        // Keep the original row identity when moving an older draft.
        page.jobs.forEach((item, index) => {
          if (item.source === undefined) item.source = index;
        });
        ensureJobAddresses(page.jobs);
        action(page.jobs);
      });
      const row = panel.querySelectorAll('.job-item')[target];
      if (row) {
        row.open = true;
        row.querySelector(focus ? 'input' : 'summary').focus();
      } else panel.querySelector('.add-job')?.focus();
    }
    for (const [i, job] of page.jobs.entries()) {
      const group = el('details', experience);
      group.className = 'job-item';
      const label = el('summary', group);
      group.ontoggle = () => {
        if (!group.open || !group.isConnected) return;
        for (const other of experience.querySelectorAll('.job-item[open]'))
          if (other !== group) other.open = false;
      };
      group.dataset.job = String(i);
      for (const k of ['company', 'title', 'description']) input(group, job, k);
      const showName = () => {
        label.replaceChildren();
        if (job.icon) label.append(native.skillIcon(document, job.company, job.icon));
        else el('span', label, String(i + 1).padStart(2, '0')).className = 'job-number';
        const text = el('span', label);
        el('b', text, job.company || t('New experience', 'Nova experiência'));
        if (job.title) el('small', text, job.title);
      };
      const refreshJob = jobSettings(group, page, job, i);
      group.oninput = (event) => {
        if (event.target.parentElement?.parentElement !== group) return;
        refreshJob();
        if (event.target.type === 'text') showName();
      };
      showName();
      iconUpload(
        group,
        () => job.icon,
        (value) => {
          change(() => {
            if (value) job.icon = value;
            else delete job.icon;
          }, false);
          showName();
        },
      );
      const actions = el('div', group);
      actions.className = 'job-actions';
      for (const delta of [-1, 1]) {
        const to = i + delta;
        const button = iconAction(
          actions,
          delta < 0
            ? t('Move experience up', 'Subir experiência')
            : t('Move experience down', 'Descer experiência'),
          delta < 0 ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6',
          () => reviseJobs((jobs) => jobs.splice(to, 0, jobs.splice(i, 1)[0]), to),
        );
        button.disabled = !page.jobs[to];
      }
      act(
        actions,
        t('Remove', 'Remover'),
        () => {
          if (!confirm(t('Remove this experience?', 'Remover esta experiência?'))) return;
          discardPage('experience', job);
        },
        'remove-page',
      );
    }
    audioPanel(page);
    const contact = panelGroup(t('Contact', 'Contato'), 'contact', 'M3 5h18v14H3zM3 6l9 7 9-7');
    for (const k of ['contactTitle', 'contactText', 'email']) input(contact, page, k);
  }
  appearancePanel(page);
}

function appearancePanel(page) {
  const groupBox = panelGroup(
    t('Appearance', 'Aparência'),
    'color',
    'M12 3C9 8 5 11 5 15a7 7 0 1 0 14 0c0-4-4-7-7-12Z',
  );
  const host = el('div', groupBox);
  host.className = 'appearance-edit';
  const ui = (name, parent = host) => {
    const node = el('div', parent);
    node.className = 'design-' + name;
    return node;
  };
  act(
    host,
    t('Preview component library', 'Ver biblioteca de componentes'),
    () => {
      if (editorDrawer.open) editorDrawer.close();
      openCatalog({ initialId: 'colors' });
    },
    'outline',
  );
  const modes = ui('modes');
  const view = () =>
    page.appearance || { ...native.defaultAppearance(page.accent), initial: defaultMode(page) };
  for (const mode of ['dark', 'light']) {
    const label = mode === 'light' ? t('Light', 'Claro') : t('Dark', 'Escuro');
    const button = act(modes, label, () => {
      chooseSiteTheme(frame.contentDocument, mode);
      refresh();
    });
    button.dataset.mode = mode;
    const icon = el('span', button);
    icon.innerHTML = lineIcon(
      mode === 'light'
        ? 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1'
        : 'M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10',
    );
    button.prepend(icon);
  }
  const notice = el(
    'small',
    host,
    t(
      'The selected mode opens the site in all languages after publishing the theme. Use Preview to try another mode.',
      'O modo escolhido abre o site em todos os idiomas após publicar o tema. Para testar outro modo, use Prévia.',
    ),
  );
  notice.className = 'design-note';
  const initial = act(
    host,
    '',
    () => chooseSiteTheme(frame.contentDocument, previewTheme),
    'design-initial',
  );
  const section = (text) => el('h3', host, text);
  section(t('Palettes', 'Paletas'));
  const presets = ui('palettes');
  const names = {
    Carbon: t('Carbon', 'Carvão'),
    Cobalto: t('Cobalt', 'Cobalto'),
    Duna: t('Dune', 'Duna'),
    Lima: t('Lime', 'Lima'),
    Neblina: t('Mist', 'Neblina'),
  };
  for (const preset of native.palettes) {
    const button = act(presets, '', () =>
      changeSpec((theme, spec) => {
        const { bg, text, accent } = preset[previewTheme];
        Object.assign(spec, { bg, text, accent });
      }),
    );
    const sample = el('span', button, 'Aa');
    sample.setAttribute('aria-hidden', 'true');
    el('span', button, names[preset.name] || preset.name);
  }
  function resetToken(parent, key, label) {
    const reset = act(
      parent,
      '↺',
      (e) => {
        e.preventDefault();
        changeSpec((_, spec) => {
          spec[key] = native.defaultAppearance()[previewTheme][key];
        });
      },
      'token-reset',
    );
    reset.title = t('Reset ', 'Restaurar ') + label;
    reset.setAttribute('aria-label', reset.title);
  }
  const paints = ui('colors');
  const colorLabels = {
    accent: t('Accent', 'Destaque'),
    bg: t('Background', 'Fundo'),
    text: t('Text', 'Texto'),
  };
  for (const [key, title] of Object.entries(colorLabels)) {
    const row = ui('color', paints);
    const pick = el('input', row);
    pick.type = 'color';
    pick.setAttribute('aria-label', title);
    pick.dataset.paint = key;
    pick.oninput = () =>
      changeSpec((_, spec) => {
        spec[key] = pick.value;
      }, pick);
    pick.onchange = () => {
      group = null;
    };
    const label = el('label', row, title);
    const hex = el('input', row);
    label.htmlFor = hex.id = 'theme-' + key;
    resetToken(row, key, title);
    hex.autocomplete = 'off';
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.dir = 'ltr';
    hex.setAttribute('aria-label', title + ' · HEX');
    hex.oninput = () => {
      const value = hex.value.trim().replace(/^#/, '');
      const valid = /^[a-f0-9]{6}$/i.test(value);
      hex.setAttribute('aria-invalid', String(!valid));
      if (valid)
        changeSpec((_, spec) => {
          spec[key] = '#' + value.toLowerCase();
        }, hex);
    };
    hex.onblur = () => {
      group = null;
      refresh();
    };
    hex.onkeydown = (event) => {
      if (event.key === 'Enter') hex.blur();
    };
  }
  const report = el('output', host);
  report.className = 'design-contrast';
  // The drawer covers the canvas on a phone. Keep a sample of the real
  // profile next to the typography and surface controls.
  const preview = ui('sample');
  preview.setAttribute('aria-hidden', 'true');
  const tile = el('div', preview);
  const copy = el('div', tile);
  el('strong', copy, page.name || t('My portfolio', 'Meu portfólio'));
  el('span', copy, page.role || t('Selected work', 'Projetos em destaque'));
  el('span', tile, '↗');
  section(t('Typography', 'Tipografia'));
  const fonts = ui('fonts');
  const fontsById = {
    inter: 'Inter',
    serif: 'Georgia',
    system: t('System', 'Sistema'),
    mono: 'DM Mono',
  };
  for (const [key, title] of [
    ['heading', t('Headings', 'Títulos')],
    ['body', t('Body', 'Corpo')],
  ]) {
    const select = el('select', el('label', fonts, title));
    select.dataset.font = key;
    resetToken(select.parentElement, key, title);
    for (const font of appearanceFonts) select.add(new Option(fontsById[font], font));
    select.onchange = () =>
      changeSpec((_, spec) => {
        spec[key] = select.value;
      });
  }
  const sliders = {
    scale: [t('Font size', 'Tamanho do texto'), '%'],
    space: [t('Section spacing', 'Espaço entre seções'), '%'],
    radius: [t('Corners', 'Arredondamento'), 'px'],
    border: [t('Borders', 'Bordas'), 'px'],
    shadow: [t('Shadow', 'Sombra'), ''],
  };
  const depths = t(
    ['None', 'Soft', 'Medium', 'Deep', 'Bold'],
    ['Sem sombra', 'Suave', 'Média', 'Intensa', 'Forte'],
  );
  for (const [key, [title]] of Object.entries(sliders)) {
    if (key === 'space') section(t('Layout & surfaces', 'Espaçamento e formas'));
    const label = el('label', host, title);
    label.className = 'design-slider';
    const output = el('span', label);
    output.setAttribute('aria-hidden', 'true');
    const range = el('input', label);
    range.type = 'range';
    range.dataset.size = key;
    resetToken(label, key, title);
    [range.min, range.max] = appearanceRanges[key];
    range.oninput = () =>
      changeSpec((_, spec) => {
        spec[key] = range.valueAsNumber;
      }, range);
    range.onchange = () => {
      group = null;
    };
  }
  section(t('Reuse theme', 'Reutilizar tema'));
  el(
    'small',
    host,
    t('Both modes, without your content.', 'Inclui os dois modos, sem os seus dados.'),
  ).className = 'design-note';
  const themeClipboard = 'profolio.theme.clipboard';
  const actions = ui('files');
  act(
    actions,
    t('Copy styles', 'Copiar estilos'),
    () => {
      try {
        sessionStorage.setItem(themeClipboard, JSON.stringify(themeFile(view())));
        paste.disabled = false;
        message.textContent = t(
          'Copied. Switch languages in Settings and paste here.',
          'Copiado. Troque o idioma em Ajustes e cole aqui.',
        );
      } catch {
        message.textContent = t(
          'Storage unavailable. Download the theme instead.',
          'Armazenamento indisponível. Baixe o tema.',
        );
      }
    },
    'outline',
  );
  const paste = act(
    actions,
    t('Paste styles', 'Colar estilos'),
    () => {
      try {
        const copied = readThemeFile(JSON.parse(sessionStorage.getItem(themeClipboard)));
        changeSpec((theme) => Object.assign(theme, copied));
        message.textContent = t(
          'Styles applied. Undo to restore.',
          'Estilos aplicados. Use Desfazer para voltar.',
        );
      } catch {
        message.textContent = t('Copy a valid theme first.', 'Copie um tema válido primeiro.');
      }
    },
    'outline',
  );
  paste.disabled = true;
  try {
    paste.disabled = !sessionStorage.getItem(themeClipboard);
  } catch {}
  const files = ui('files');
  act(
    files,
    t('Download', 'Baixar tema'),
    () => download(backup(themeFile(view())), 'profolio-theme.json'),
    'outline',
  );
  const file = el('input', files);
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  act(files, t('Import', 'Importar'), () => file.click(), 'outline');
  const message = el('small', host);
  message.setAttribute('role', 'status');
  message.className = 'design-note';
  file.onchange = async () => {
    const picked = file.files?.[0];
    if (!picked) return;
    file.value = '';
    try {
      if (picked.size > 16384) throw Error();
      const imported = readThemeFile(JSON.parse(await picked.text()));
      if (!host.isConnected || page !== currentPage()) return;
      changeSpec((theme) => Object.assign(theme, imported));
      message.textContent = t(
        'Theme imported. Undo to restore.',
        'Tema importado. Use Desfazer para voltar.',
      );
    } catch {
      message.textContent = t(
        'Choose a valid Profolio theme file.',
        'Escolha um arquivo de tema válido do Profolio.',
      );
    }
  };
  const reset = act(
    host,
    t('Reset this mode', 'Restaurar este modo'),
    () =>
      changeSpec((theme) => {
        theme[previewTheme] = native.defaultAppearance()[previewTheme];
      }),
    'design-reset',
  );
  function changeSpec(change, key) {
    if (page !== currentPage()) return;
    remember(key);
    const next = snapshot(view());
    change(next, next[previewTheme]);
    const switched = next.initial !== defaultMode(page);
    page.appearance = next;
    if (switched) setPreviewTheme(frame.contentDocument, next.initial);
    page.accent = next.dark.accent;
    native.applyAppearance(frame.contentDocument, page);
    update(false, false);
    message.textContent = '';
    refresh();
  }
  function refresh() {
    const theme = view();
    const mode = previewTheme;
    const spec = theme[mode];
    for (const button of modes.children)
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    const preferred = theme.initial === mode;
    initial.textContent = preferred
      ? t('Default when opening the site', 'Padrão ao abrir o site')
      : t('Make default', 'Usar como padrão do site');
    initial.disabled = preferred;
    initial.setAttribute('aria-pressed', String(preferred));
    native.palettes.forEach((preset, index) => {
      const p = preset[mode],
        button = presets.children[index],
        sample = button.firstChild;
      const selected = Object.keys(colorLabels).every(
        (key) => p[key].toLowerCase() === spec[key].toLowerCase(),
      );
      button.setAttribute('aria-pressed', String(selected));
      sample.style.background = p.bg;
      sample.style.color = p.text;
      sample.style.setProperty('--tone', p.accent);
    });
    for (const row of paints.children) {
      const [pick, , hex] = row.children;
      pick.value = spec[pick.dataset.paint];
      if (document.activeElement !== hex) {
        hex.value = pick.value.toUpperCase();
        hex.removeAttribute('aria-invalid');
      }
    }
    preview.style.cssText = native.appearanceStyle(spec, mode);
    const { ratio, adjusted } = native.appearanceColors(spec, mode);
    report.textContent =
      (adjusted ? t('Contrast adjusted', 'Contraste ajustado') : t('Contrast', 'Contraste')) +
      ' · ' +
      ratio.toLocaleString(pt ? 'pt-BR' : 'en', { maximumFractionDigits: 1 }) +
      ':1';
    for (const node of fonts.querySelectorAll('select')) node.value = spec[node.dataset.font];
    for (const range of host.querySelectorAll('[data-size]')) {
      const key = range.dataset.size;
      range.value = spec[key];
      const value = key === 'shadow' ? depths[spec[key]] : spec[key] + sliders[key][1];
      range.previousElementSibling.textContent = value;
      range.setAttribute('aria-valuetext', value);
    }
    reset.disabled = !page.appearance;
  }
  host.refreshMode = refresh;
  refresh();
}
function skillPanel({ pick = false, index } = {}) {
  const page = currentPage();
  const items = page.skills.map((name, i) => ({ name, symbol: page.skillIcons?.[i] || '' }));
  if (pick) return pickSkill(index);
  const heading = el('div', panel);
  heading.className = 'collection-head';
  collectionTitle(heading, tools[1], items.length);
  const add = act(heading, t('+ Add', '+ Adicionar'), () => pickSkill(), 'main');
  add.disabled = items.length >= 32;
  const guide = el(
    'p',
    panel,
    items.length
      ? t(
          'Select a skill to edit its name or icon.',
          'Toque em uma habilidade para mudar o nome ou o ícone.',
        )
      : t('Add your first skill.', 'Adicione sua primeira habilidade.'),
  );
  guide.className = 'section-guide';
  const list = el('div', panel);
  list.className = 'skills-list';
  function commit() {
    change(() => {
      page.skills = items.map((x) => x.name);
      page.skillIcons = items.map((x) => x.symbol);
    });
  }
  function move(i, to) {
    if (to < 0 || to >= items.length) return;
    items.splice(to, 0, items.splice(i, 1)[0]);
    commit();
    panel.querySelectorAll('.skill-row')[to]?.querySelector('button')?.focus();
  }
  let drag = null;
  items.forEach(({ name, symbol }, i) => {
    const entry = el('div', list);
    entry.className = 'skill-row';
    const edit = act(entry, '', () => pickSkill(i), 'skill-name');
    edit.append(native.skillIcon(document, name, symbol));
    el('span', edit, name);
    edit.setAttribute('aria-label', t('Edit ', 'Editar ') + name);
    edit.draggable = true;
    edit.ondragstart = (e) => {
      drag = i;
      e.dataTransfer.setData('text/plain', String(i));
    };
    edit.ondragend = () => {
      drag = null;
    };
    entry.ondragover = (e) => {
      if (drag !== null) e.preventDefault();
    };
    entry.ondrop = (e) => {
      e.preventDefault();
      if (drag !== null) move(drag, i);
    };
    iconAction(entry, t('Move up', 'Subir') + ' · ' + name, 'M6 15l6-6 6 6', () =>
      move(i, i - 1),
    ).disabled = !i;
    iconAction(entry, t('Move down', 'Descer') + ' · ' + name, 'M6 9l6 6 6-6', () =>
      move(i, i + 1),
    ).disabled = i === items.length - 1;
    iconAction(entry, t('Remove', 'Remover') + ' · ' + name, 'M6 6l12 12M6 18 18 6', () => {
      items.splice(i, 1);
      commit();
    });
  });
  function pickSkill(i) {
    const original = items[i];
    const modal = el('dialog', document.body);
    modal.id = 'skill-picker';
    modal.setAttribute('aria-labelledby', 'skill-heading');
    const head = el('div', modal);
    head.className = 'collection-head';
    el(
      'h2',
      head,
      original ? t('Edit skill', 'Editar habilidade') : t('Add skill', 'Adicionar habilidade'),
    ).id = 'skill-heading';
    iconAction(head, t('Close', 'Fechar'), 'M6 6l12 12M6 18 18 6', () => modal.close());
    const current = el('div', modal);
    current.className = 'picked-skill';
    const badge = el('span', current);
    const name = el('input', current);
    name.placeholder = t('Skill name', 'Nome da habilidade');
    name.setAttribute('aria-label', name.placeholder);
    name.maxLength = 60;
    name.value = original?.name || '';
    let selected = original?.symbol || (original ? native.symbolFor(original.name).id : '');
    const refreshUpload = iconUpload(
      modal,
      () => selected,
      (value) => {
        selected = value;
        mark();
      },
    );
    const filter = el('input', modal);
    filter.type = 'search';
    filter.placeholder = t('Find an icon', 'Buscar ícone');
    filter.setAttribute('aria-label', filter.placeholder);
    const grid = el('div', modal);
    grid.className = 'symbol-grid';
    const note = el('small', modal);
    note.setAttribute('role', 'status');
    const save = act(
      modal,
      original ? t('Save skill', 'Salvar habilidade') : t('Add skill', 'Adicionar habilidade'),
      () => {
        const entry = {
          name: name.value.trim(),
          symbol: selected || native.symbolFor(name.value).id,
        };
        if (original) items[i] = entry;
        else items.push(entry);
        modal.close();
        commit();
      },
      'main',
    );
    const localNames = {
      briefcase: 'Maleta',
      laptop: 'Computador',
      braces: 'Chaves',
      star: 'Estrela',
      sparkle: 'Brilho',
      arrow: 'Seta',
      send: 'Enviar',
      heart: 'Coração',
      map: 'Mapa',
      pen: 'Caneta',
      stack: 'Grade',
      badge: 'Medalha',
      bolt: 'Raio',
      coffee: 'Café',
      document: 'Documento',
      code: 'Código',
    };
    const title = (x) => t(x.title, localNames[x.id] || x.title);
    function mark() {
      const icon = selected.startsWith('data:image/')
        ? { id: selected, title: t('My image', 'Minha imagem') }
        : native.symbolFor(name.value, selected);
      badge.replaceChildren(native.skillIcon(document, name.value, icon.id));
      for (const b of grid.children)
        b.setAttribute('aria-pressed', String(b.dataset.id === icon.id));
      const duplicate = items.some(
        (item, j) => i !== j && searchText(item.name) === searchText(name.value.trim()),
      );
      save.disabled = duplicate || !name.value.trim();
      note.textContent = duplicate
        ? t('Already on your list.', 'Esta habilidade já está na lista.')
        : t('Icon · ', 'Ícone · ') + title(icon);
    }
    function results() {
      grid.replaceChildren();
      for (const x of native.symbols.filter((x) =>
        searchText(x.id + ' ' + x.title + ' ' + title(x)).includes(searchText(filter.value.trim())),
      )) {
        const b = act(grid, '', () => {
          if (!name.value.trim() || name.value === name.dataset.suggestion)
            name.value = name.dataset.suggestion = title(x);
          selected = x.id;
          refreshUpload();
          mark();
        });
        b.dataset.id = x.id;
        b.title = title(x);
        b.setAttribute('aria-label', title(x));
        b.append(native.skillIcon(document, x.title, x.id));
        el('span', b, title(x));
      }
      if (!grid.children.length) el('p', grid, t('No icons found.', 'Nenhum ícone encontrado.'));
      mark();
    }
    filter.oninput = () => {
      results();
      grid.scrollTop = 0;
    };
    filter.onkeydown = (event) => {
      if (event.isComposing) return;
      const first = grid.querySelector('button');
      if (event.key === 'Enter' && first && grid.children.length === 1) first.click();
      if (event.key === 'ArrowDown' && first) {
        event.preventDefault();
        first.focus();
      }
    };
    name.oninput = mark;
    name.onkeydown = (e) => {
      if (!e.isComposing && e.key === 'Enter') save.click();
    };
    modal.onclose = () => modal.remove();
    results();
    modal.showModal();
    if (original) grid.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
  }
}
function showLibrary(entries, isPost) {
  const lang = currentPage().lang;
  const section = isPost ? 'blog' : 'portfolio';
  const filter = el('input', panel);
  filter.type = 'search';
  filter.className = 'page-filter';
  filter.placeholder = isPost
    ? t('Search articles', 'Buscar artigos')
    : t('Search projects', 'Buscar projetos');
  filter.setAttribute('aria-label', filter.placeholder);
  let scope = 'all';
  if (isPost && entries.some((item) => item.draft)) {
    const choices = el('div', panel);
    choices.className = 'article-scope';
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', t('Article status', 'Estado do artigo'));
    for (const [id, caption] of [
      ['all', t('All', 'Todos')],
      ['draft', t('Drafts', 'Rascunhos')],
      ['ready', t('Included', 'Incluídos')],
    ]) {
      const option = act(choices, caption, () => {
        scope = id;
        for (const node of choices.children)
          node.setAttribute('aria-pressed', String(node === option));
        filter.oninput();
      });
      option.setAttribute('aria-pressed', String(id === scope));
    }
  }
  const list = el('div', panel);
  list.className = 'page-list';
  const empty = el('p', panel, t('No results.', 'Nenhum resultado.'));
  empty.hidden = true;
  empty.setAttribute('role', 'status');
  const cards = Array.from(templates.get(lang)?.querySelectorAll('#' + section + ' .story') || []);
  const format = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' });
  entries.forEach((item, i) => {
    const row = el('div', list);
    row.className = 'page-row';
    row.dataset.status = item.draft ? 'draft' : 'ready';
    const slug = isPost ? item.page : native.pageSlug(item, siteOrigin, lang);
    const cover =
      item.image ||
      (slug &&
        cards
          .find(
            (card) => card.getAttribute('href') === '/' + lang + '/' + section + '/' + slug + '/',
          )
          ?.querySelector('img')?.src);
    const title =
      item.title ||
      (isPost
        ? t('Untitled article', 'Artigo sem título')
        : t('Untitled project', 'Projeto sem título'));
    row.dataset.search = searchText(
      [title, item.description, slug, item.slug, item.url].filter(Boolean).join(' '),
    );
    const open = act(
      row,
      '',
      () => {
        if (isPost) postIndex = i;
        editDocument(item, isPost);
      },
      'open-page',
    );
    open.setAttribute('aria-label', t('Edit content', 'Editar conteúdo') + ' · ' + title);
    if (cover) {
      const image = el('img', open);
      image.src = cover;
      image.alt = '';
    } else {
      const sign = el('span', open);
      sign.className = 'page-sign';
      sign.innerHTML = lineIcon(navIcons[isPost ? 3 : 2]);
    }
    const label = el('span', open);
    el('b', label, title);
    const byline = el('small', label);
    if (isPost) {
      const date = Date.parse(item.date);
      byline.textContent =
        (item.draft
          ? t('Draft', 'Rascunho')
          : item.page && !data.posts?.includes(item)
            ? t('On site', 'No site')
            : t('Include on publish', 'Na próxima publicação')) +
        (Number.isFinite(date) ? ' · ' + format.format(date) : '');
      if (item.draft) byline.className = 'draft-label';
    } else byline.textContent = item.description || t('Edit content', 'Editar conteúdo');
    iconAction(
      row,
      t('Settings', 'Configurar') + ' · ' + title,
      'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
      () => {
        inspected = i;
        if (isPost) postIndex = i;
        draw();
        panel.scrollTop = 0;
        paint(true);
      },
    );
  });
  filter.oninput = () => {
    const query = searchText(filter.value.trim());
    let shown = 0;
    for (const row of list.children) {
      row.hidden =
        !row.dataset.search.includes(query) || (scope !== 'all' && scope !== row.dataset.status);
      if (!row.hidden) shown++;
    }
    empty.hidden = !!shown;
  };
  filter.onkeydown = (event) => {
    if (event.isComposing) return;
    const rows = list.querySelectorAll('.page-row:not([hidden]) .open-page');
    if (event.key === 'Enter' && rows.length === 1) rows[0].click();
    if (event.key === 'ArrowDown' && rows.length) {
      event.preventDefault();
      rows[0].focus();
    }
  };
}
function backToList() {
  act(
    panel,
    '← ' +
      t('All ', 'Todos os ') +
      tools[tab].toLowerCase().replace('blog', t('articles', 'artigos')),
    () => {
      inspected = null;
      draw();
      panel.scrollTop = 0;
      paint(true, true);
    },
    'back-list',
  );
}
function projectSlugTaken(item, value) {
  return currentPage().projects.some(
    (other) => other !== item && other.id && !other.page && (other.slug || other.id) === value,
  );
}
function suggestProjectSlug(item) {
  const base = item.title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-|-$/g, '');
  if (!base) return;
  let candidate = base;
  for (let n = 2; projectSlugTaken(item, candidate); n++) {
    const suffix = '-' + n;
    candidate = base.slice(0, 80 - suffix.length).replace(/-$/, '') + suffix;
  }
  item.slug = candidate;
}
function projectPublication(item) {
  const page = currentPage();
  const source = native.pageSlug(item, siteOrigin, page.lang);
  const internal =
    source && (item.page || catalogs.get(page.lang)?.portfolio.some((p) => p.slug === source));
  const groupBox = el('section', panel);
  groupBox.className = 'project-publication';
  let slug;
  if (!internal) {
    slug = el('input', el('label', groupBox, t('Project slug', 'Endereço do projeto')));
    slug.id = 'project-slug';
    slug.autocapitalize = 'none';
    slug.spellcheck = false;
    slug.autocomplete = 'off';
    slug.maxLength = 80;
    slug.dir = 'ltr';
    slug.placeholder = item.id || t('my-project', 'meu-projeto');
    slug.value = item.slug || '';
  }
  const label = el(
    'label',
    groupBox,
    t('Project URL after publication', 'URL do projeto após publicar'),
  );
  const address = el('textarea', label);
  address.readOnly = true;
  address.id = 'project-address';
  address.rows = 3;
  address.dir = 'ltr';
  address.onclick = () => address.select();
  const copy = act(
    groupBox,
    t('Copy URL', 'Copiar URL'),
    async () => {
      try {
        await navigator.clipboard.writeText(address.value);
        notice.textContent = t('URL copied.', 'URL copiada.');
      } catch {
        address.focus();
        address.select();
        notice.textContent = t('Copy the selected address.', 'Copie o endereço selecionado.');
      }
    },
    'outline',
  );
  const notice = el('small', groupBox);
  notice.setAttribute('role', 'status');
  const link = el(
    'input',
    el('label', panel, t('External link (optional)', 'Link externo (opcional)')),
  );
  link.autocomplete = 'off';
  link.placeholder = 'https://';
  link.type = 'url';
  link.dir = 'ltr';
  link.maxLength = 2048;
  link.value =
    internal && native.pageSlug({ url: item.url }, siteOrigin, page.lang) === source
      ? ''
      : item.url;
  link.name = 'external-project';
  checkProjectLink(link);
  const seo = el('details', panel);
  seo.className = 'project-search';
  el('summary', seo, 'SEO · ' + languages[page.lang]);
  el(
    'p',
    seo,
    t(
      'Leave blank to use the project title and description.',
      'Deixe em branco para usar o título e a descrição do projeto.',
    ),
  );
  const title = el('input', el('label', seo, t('SEO title', 'Título SEO')));
  const desc = el('textarea', el('label', seo, t('SEO description', 'Descrição SEO')));
  title.id = 'project-seo-title';
  desc.id = 'project-seo-description';
  title.maxLength = 120;
  desc.maxLength = 320;
  title.value = item.seo?.title || '';
  desc.value = item.seo?.description || '';
  const preview = el('section', seo);
  preview.className = 'project-snippet';
  preview.dir = ['ar', 'fa', 'he'].includes(page.lang) ? 'rtl' : 'ltr';
  preview.lang = page.lang;
  const heading = el('strong', preview);
  const summary = el('span', preview);
  function refresh() {
    title.placeholder = item.title;
    desc.placeholder = item.description;
    heading.textContent = title.value.trim() || [item.title, page.name].filter(Boolean).join(' — ');
    summary.textContent = desc.value.trim() || item.description || item.title;
    const valid = internal || (item.id && item.title.trim());
    address.value = valid
      ? new URL(
          internal
            ? '/' + page.lang + '/portfolio/' + source + '/'
            : native.projectLink(item, page.lang),
          siteOrigin,
        ).href
      : '';
    address.placeholder = item.title.trim()
      ? t('Edit to create a project page.', 'Edite para criar a página do projeto.')
      : t('Add a title first.', 'Adicione um título primeiro.');
    notice.textContent = '';
    copy.disabled = !address.value;
  }
  function ensurePage() {
    if (internal) item.page = source;
    else if (!item.id) {
      item.id = crypto.randomUUID();
      suggestProjectSlug(item);
      slug.value = item.slug || '';
      slug.placeholder = item.id;
    }
  }
  if (slug) {
    slug.oninput = () => {
      const value = slug.value;
      const duplicate = projectSlugTaken(item, value || item.id);
      const invalid = value && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
      feedback(
        slug,
        duplicate
          ? t('This address is in use.', 'Este endereço já está em uso.')
          : invalid
            ? t('Use lowercase letters, digits and hyphens.', 'Use minúsculas, números e hífens.')
            : '',
      );
      if (duplicate || invalid) {
        copy.disabled = true;
        address.value = '';
        address.placeholder = t('Last valid URL retained.', 'Última URL válida mantida.');
        return;
      }
      remember(slug);
      ensurePage();
      slug.value = value;
      if (value) item.slug = value;
      else delete item.slug;
      refresh();
      update(false, false);
    };
    slug.onblur = () => {
      group = null;
      if (slug.value !== (item.slug || '')) {
        slug.value = item.slug || '';
        feedback(slug, '');
        refresh();
        notice.textContent = t('Restored the last valid URL.', 'Última URL válida restaurada.');
      }
      paint();
    };
  }
  for (const field of [title, desc, link]) {
    field.autocomplete = 'off';
    if (field !== link) {
      field.dir = 'auto';
      field.lang = page.lang;
    }
    field.oninput = () => {
      remember(field);
      ensurePage();
      if (field === link) {
        checkProjectLink(link);
        item.url = link.value;
      } else if (!title.value.trim() && !desc.value.trim()) delete item.seo;
      else item.seo = { title: title.value, description: desc.value };
      refresh();
      update(false, false);
    };
    field.onblur = () => {
      group = null;
      if (field === link) paint();
    };
  }
  refresh();
  return () => {
    ensurePage();
    refresh();
  };
}

function createProject() {
  const items = currentPage().projects;
  if (items.length >= 12) return;
  change(() => {
    items.unshift({
      id: crypto.randomUUID(),
      title: '',
      description: '',
      url: '',
      image: '',
    });
    if (tab === 2) inspected = 0;
  });
  editDocument(items[0]);
}
function projectLibrary() {
  const items = currentPage().projects;
  if (inspected === null || !items[inspected]) {
    inspected = null;
    const heading = el('div', panel);
    heading.className = 'collection-head';
    collectionTitle(heading, tools[2], items.length);
    const add = act(heading, t('+ New project', '+ Novo projeto'), createProject, 'main');
    add.disabled = items.length >= 12;
    if (items.length) act(panel, highlightsTitle(), editHighlights, 'outline');
    if (items.length) showLibrary(items, false);
    else el('p', panel, t('Create your first project.', 'Crie seu primeiro projeto.'));
    return;
  }
  const item = items[inspected];
  backToList();
  act(panel, t('Edit content', 'Editar conteúdo'), () => editDocument(item), 'edit-document');
  for (const k of ['title', 'description']) input(panel, item, k, () => edited());
  const edited = projectPublication(item);
  upload(panel, item, edited);
  const row = el('div', panel);
  row.className = 'row';
  for (const delta of [-1, 1]) {
    const to = inspected + delta;
    act(
      row,
      delta === -1 ? t('Move up', 'Subir') : t('Move down', 'Descer'),
      () =>
        change(() => {
          pinCurrentOrder(items);
          items.splice(to, 0, items.splice(inspected, 1)[0]);
          inspected = to;
        }),
      'outline',
    ).disabled = !items[to];
  }
  act(
    row,
    t('Remove', 'Remover'),
    () => {
      if (confirm(t('Remove this project?', 'Remover este projeto?')))
        discardPage('portfolio', items[inspected]);
    },
    'remove-page',
  );
}

function designs() {
  el('h2', panel, t('Visual identity', 'Identidade visual'));
  el(
    'p',
    panel,
    t('Switch layouts without losing your work.', 'Troque o layout sem perder seu conteúdo.'),
  );
  const grid = el('div', panel);
  grid.className = 'grid';
  for (const id of themes) {
    const tile = act(
      grid,
      '',
      () => {
        change(() => {
          currentPage().theme = id;
        }, false);
        for (const b of grid.children) b.setAttribute('aria-pressed', String(b === tile));
        paint(true);
      },
      'tile',
    );
    tile.setAttribute('aria-pressed', String(id === currentPage().theme));
    const thumb = el('div', tile);
    thumb.className = 'thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const f = el('iframe', thumb);
    f.setAttribute('sandbox', '');
    f.tabIndex = -1;
    f.title = id;
    f.inert = true;
    f.srcdoc = renderSite({
      ...defaults(),
      theme: id,
      accent: currentPage().accent,
      motion: false,
    });
    el('span', tile, id[0].toUpperCase() + id.slice(1));
  }
  composition();
  el('h2', panel, t('Accent color', 'Cor de destaque'));
  const row = el('div', panel);
  row.className = 'row';
  const picker = el('input', row);
  picker.type = 'color';
  picker.value = currentPage().accent;
  picker.setAttribute('aria-label', t('Custom color', 'Cor personalizada'));
  const hex = el('output', row, currentPage().accent.toUpperCase());
  const colors = el('div', panel);
  colors.className = 'row';
  function mark() {
    picker.value = currentPage().accent;
    hex.value = currentPage().accent.toUpperCase();
    for (const b of colors.children)
      b.setAttribute('aria-pressed', String(b.title === currentPage().accent));
  }
  picker.oninput = () => {
    remember(picker);
    currentPage().accent = picker.value;
    mark();
    update(false);
  };
  picker.onchange = () => {
    group = null;
  };
  for (const code of palette) {
    const b = act(
      colors,
      '',
      () => {
        change(() => {
          currentPage().accent = b.title;
        }, false);
        mark();
      },
      'swatch',
    );
    b.title = '#' + code;
    b.style.backgroundColor = b.title;
    b.setAttribute('aria-label', b.title);
  }
  mark();
  el(
    'p',
    panel,
    t(
      'Click the name, headline or introduction in the preview to edit.',
      'Clique no nome, título ou apresentação na prévia para editar.',
    ),
  );
}
function profile() {
  el('h2', panel, t('Your profile', 'Seu perfil'));
  if (!edition) {
    const chooser = el(
      'select',
      el('label', panel, t('Page labels', 'Idioma dos títulos de seção')),
    );
    for (const [id, lang] of Object.entries(languages))
      if (!data.translations?.[id]) chooser.add(new Option(lang, id));
    chooser.value = currentPage().lang;
    chooser.onchange = () =>
      change(() => {
        for (const post of data.posts || []) if (post.lang === data.lang) post.lang = chooser.value;
        currentPage().lang = chooser.value;
        currentPage().labels = labels(currentPage().lang);
      }, cloud || !!data.translations);
  }
  for (const k of ['name', 'role', 'bio', 'email']) input(panel, currentPage(), k);
  const page = currentPage();
  el('h2', panel, fieldNames.skills);
  page.skills.forEach((skill, i) => {
    const row = el('div', panel);
    row.className = 'row';
    const name = el('input', row);
    name.value = skill;
    name.maxLength = 60;
    name.style.cssText = 'flex:1;margin:0';
    name.setAttribute('aria-label', fieldNames.skills + ' ' + (i + 1));
    name.oninput = () => {
      remember(name);
      page.skills[i] = name.value;
      update(false);
    };
    act(
      row,
      '×',
      () =>
        change(() => {
          page.skills.splice(i, 1);
          page.skillIcons?.splice(i, 1);
        }),
      'outline',
    ).setAttribute('aria-label', t('Remove ', 'Remover ') + skill);
  });
  act(
    panel,
    t('+ Add skill', '+ Habilidade'),
    () =>
      change(() => {
        page.skills.push('');
        page.skillIcons?.push('');
      }),
    'outline',
  ).disabled = page.skills.length >= 32;
  upload(panel, page);
  if (edition) {
    const remove = act(
      panel,
      t('Remove translation', 'Remover tradução'),
      () =>
        change(() => {
          delete data.translations[edition];
          edition = null;
        }),
      'outline',
    );
    remove.disabled = customPosts().length > 0;
    if (remove.disabled)
      el(
        'p',
        panel,
        t('Remove posts in this language first.', 'Remova os artigos neste idioma primeiro.'),
      );
  }
}
function projects() {
  el('h2', panel, tools[2]);
  const add = act(
    panel,
    t('+ Add project', '+ Adicionar projeto'),
    () =>
      change(() => {
        currentPage().projects.unshift({ title: '', description: '', url: '', image: '' });
      }),
    'outline',
  );
  add.disabled = currentPage().projects.length >= 12;
  let source;
  currentPage().projects.forEach((p, i) => {
    const groupBox = el('details', panel);
    groupBox.className = 'project-edit';
    groupBox.open = i === 0 && (!touchMode() || !p.title);
    const summary = el('summary', groupBox);
    el('span', summary, String(i + 1).padStart(2, '0'));
    const label = el('b', summary, p.title || t('Untitled project', 'Projeto sem título'));
    const box = el('fieldset', groupBox);
    box.oninput = () =>
      (label.textContent = p.title || t('Untitled project', 'Projeto sem título'));
    const row = el('div', box);
    row.className = 'row';
    const handle = el('strong', row, '⠿ ' + (i + 1));
    handle.draggable = true;
    handle.style.cursor = 'grab';
    handle.ondragstart = (e) => {
      source = i;
      e.dataTransfer.setData('text/plain', String(i));
    };
    handle.ondragend = () => {
      source = undefined;
    };
    box.ondragover = (e) => {
      if (source != null) e.preventDefault();
    };
    box.ondrop = (e) => {
      if (source == null) return;
      e.preventDefault();
      move(source, i);
    };
    function move(a, b) {
      change(() => {
        currentPage().projects.splice(b, 0, currentPage().projects.splice(a, 1)[0]);
      });
    }
    for (const delta of [-1, 1]) {
      const b = act(
        row,
        delta < 0 ? t('Move up', 'Subir') : t('Move down', 'Descer'),
        () => move(i, i + delta),
        'outline',
      );
      b.disabled = !currentPage().projects[i + delta];
      b.setAttribute(
        'aria-label',
        delta < 0 ? t('Move up', 'Mover para cima') : t('Move down', 'Mover para baixo'),
      );
    }
    act(row, t('Remove', 'Remover'), () => {
      if (confirm(t('Remove this project?', 'Remover este projeto?')))
        change(() => currentPage().projects.splice(i, 1));
    });
    for (const k of ['title', 'description', 'url']) input(box, p, k);
    upload(box, p);
  });
}
function editions(parent = panel) {
  const row = el('div', parent);
  row.className = 'edition';
  const picker = el('select', row);
  picker.id = parent === sheet ? 'sheet-edition' : 'edition';
  picker.setAttribute('aria-label', t('Editing language', 'Idioma em edição'));
  for (const id of [data.lang, ...Object.keys(data.translations || {})])
    picker.add(
      new Option(languages[id] + (id === data.lang ? t(' · Main', ' · Principal') : ''), id),
    );
  picker.value = currentPage().lang;
  picker.onchange = async () => {
    if (native) {
      picker.disabled = true;
      try {
        await catalog(picker.value);
      } catch (e) {
        picker.value = currentPage().lang;
        error(e);
        return;
      } finally {
        picker.disabled = false;
      }
      if (!picker.isConnected || (parent === sheet && !dialog.open)) return;
    }
    edition = picker.value === data.lang ? null : picker.value;
    postIndex = 0;
    inspected = null;
    group = null;
    draw();
    paint(true);
    if (native) {
      if (dialog.open) dialog.close();
      if (!editorDrawer.open) $('workspace-settings')?.focus();
    } else $('edition').focus();
  };
  const add = act(
    row,
    t('+ Language', '+ Idioma'),
    () => {
      open(t('Add language', 'Adicionar idioma'));
      el(
        'p',
        sheet,
        t(
          'Copy the current profile and projects. Section labels are translated automatically. Edit your texts in each language before publishing.',
          'Copie o perfil e os projetos atuais. Os títulos de seção são traduzidos automaticamente. Edite seus textos em cada idioma antes de publicar.',
        ),
      );
      const select = el('select', el('label', sheet, t('New language', 'Novo idioma')));
      for (const [id, lang] of Object.entries(languages))
        if (id !== data.lang && !data.translations?.[id]) select.add(new Option(lang, id));
      act(
        sheet,
        t('Create translation', 'Criar tradução'),
        async () => {
          const lang = select.value;
          if (native) await catalog(lang);
          dialog.close();
          change(() => {
            data.translations ??= {};
            if (native) ensureJobAddresses(currentPage().jobs);
            data.translations[lang] = {
              ...snapshot(profileOnly(data)),
              lang,
              labels: labels(lang),
            };
            // Derive search copy from the translated profile until reviewed.
            delete data.translations[lang].seo;
            for (const job of data.translations[lang].jobs || []) delete job.seo;
            if (native)
              for (const p of data.translations[lang].projects) {
                delete p.seo;
                const slug = native.pageSlug({ url: p.url }, siteOrigin, currentPage().lang);
                if (
                  slug &&
                  !p.id &&
                  (!p.page || p.page === slug) &&
                  catalogs.get(lang)?.portfolio.some((item) => item.slug === slug)
                )
                  p.url = new URL('/' + lang + '/portfolio/' + slug + '/', siteOrigin).href;
              }
            edition = lang;
            postIndex = 0;
            tab = native ? 0 : 1;
            inspected = null;
            profileSection = 'profile';
          });
          panel.scrollTop = 0;
          $('input-name')?.focus();
        },
        'main',
      );
      select.focus();
    },
    'outline',
  );
  add.disabled = picker.length >= Object.keys(languages).length;
}
function createCustomPage(kind = '', name = '') {
  if ((data.posts?.length || 0) >= 100) return;
  const page = currentPage();
  let n = 1;
  while (customPosts().some((p) => p.slug === 'page-' + n)) n++;
  const item = {
    standalone: true,
    lang: page.lang,
    slug: 'page-' + n,
    date: new Date().toISOString().slice(0, 10),
    title: '',
    body: '',
    mdx: true,
    draft: true,
  };
  const outline = {
    case: [
      [
        t('The challenge', 'O desafio'),
        t('Describe the problem and who it affected.', 'Descreva o problema e quem ele afetava.'),
      ],
      [
        t('My contribution', 'Minha contribuição'),
        t('Explain a key decision.', 'Explique uma decisão importante.'),
      ],
      [
        t('Results', 'Resultados'),
        t(
          'Show what changed and how you measured it.',
          'Mostre o que mudou e como mediu o resultado.',
        ),
      ],
    ],
    services: [
      [t('What I offer', 'O que ofereço'), page.bio],
      [t('How I work', 'Como trabalho'), page.about],
      [t('Contact', 'Contato'), page.email],
    ],
    resume: [
      [page.name, page.role],
      [sectionNames.about, page.bio],
      [
        sectionNames.experience,
        page.jobs.map((j) => '- ' + [j.company, j.title].filter(Boolean).join(' · ')).join('\n'),
      ],
      [sectionNames.tech, page.skills.join(' · ')],
      [sectionNames.contact, page.email],
    ],
  };
  if (outline[kind]) {
    item.title = name;
    item.body = outline[kind]
      .map(([heading, text]) => '## ' + heading + '\n\n' + (text || ''))
      .join('\n\n');
  }
  try {
    normalize({ ...data, posts: [item, ...(data.posts || [])] });
    requireRoom([data, item]);
  } catch (e) {
    alert(e.message);
    return;
  }
  change(() => {
    (data.posts ??= []).unshift(item);
  });
  editDocument(item, true);
}
function createArticle() {
  if ((data.posts?.length || 0) >= 100) return;
  const entries = postsHere();
  change(() => {
    const now = new Date();
    const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
    let n = entries.length + 1;
    while ([...entries, ...customPosts()].some((p) => p.slug === 'post-' + n)) n++;
    data.posts ??= [];
    data.posts.unshift({
      lang: currentPage().lang,
      slug: 'post-' + n,
      title: '',
      date,
      body: '',
      ...(native ? { mdx: true } : {}),
      draft: true,
    });
    postIndex = 0;
    if (native && tab === 3) inspected = 0;
  });
  if (native) editDocument(postsHere()[0], true);
  else $('post-title').focus();
}
function blog() {
  const entries = postsHere();
  if (native && !catalogs.has(currentPage().lang)) {
    act(
      panel,
      t('Retry loading pages', 'Carregar páginas novamente'),
      async () => {
        if (await catalog(currentPage().lang)) {
          draw();
          paint();
        }
      },
      'outline',
    );
  }
  if (!entries[postIndex]) postIndex = 0;
  const post = entries[postIndex];
  const row = el('div', panel);
  row.className = native ? 'collection-head' : 'blog-heading';
  if (native) collectionTitle(row, tools[3], entries.length);
  else el('h2', row, 'Blog');
  const add = act(row, t('+ New post', '+ Novo artigo'), createArticle, 'outline');
  add.disabled = (data.posts?.length || 0) >= 100;
  if (native) {
    add.className = 'main';
    if (inspected === null || !entries[inspected]) {
      inspected = null;
      if (entries.length) {
        showLibrary(entries, true);
        return;
      }
    } else {
      row.remove();
      backToList();
    }
  }
  if (!post) {
    el(
      'p',
      panel,
      t(
        'Create your first article in this language. New posts start as private drafts.',
        'Crie seu primeiro artigo neste idioma. Novos artigos começam como rascunhos privados.',
      ),
    );
    return;
  }
  if (reader && entries.some((item) => !item.draft)) {
    act(panel, t('Preview blog index', 'Ver lista de artigos'), () => paint(true, true), 'outline');
  }
  const picker = native ? null : el('select', el('label', panel, t('Article', 'Artigo')));
  if (picker) {
    picker.id = 'post-picker';
    function caption(item) {
      return (item.draft ? t('Draft · ', 'Rascunho · ') : '') + (item.title || item.slug);
    }
    entries.forEach((item, i) => picker.add(new Option(caption(item), String(i))));
    picker.selectedIndex = postIndex;
    picker.onchange = () => {
      postIndex = picker.selectedIndex;
      group = null;
      draw();
      paint(true);
      $('post-picker').focus();
    };
  }
  if (native)
    act(
      panel,
      t('Edit content', 'Editar conteúdo'),
      () => editDocument(post, true),
      'edit-document',
    );
  const wrap = el(
    'label',
    panel,
    t('Include on next publication', 'Incluir na próxima publicação'),
  );
  wrap.className = 'toggle';
  const ready = el('input', wrap);
  ready.type = 'checkbox';
  let includeOnPublish = !post.draft;
  ready.checked = includeOnPublish;
  const note = el('p', panel);
  let discard;
  function availability() {
    if (discard) discard.hidden = !data.posts?.includes(post);
    const complete = !!(post.title.trim() && post.body.trim());
    ready.disabled = !complete && post.draft;
    note.textContent = !complete
      ? t(
          'Fill in the title and text to enable publication.',
          'Preencha o título e o texto para liberar a publicação.',
        )
      : post.draft
        ? post.page
          ? t(
              'Private changes. The original page remains public.',
              'Alterações privadas. A página original continua pública.',
            )
          : t(
              'Private draft. Publishing the site will hide this article.',
              'Rascunho privado. Publicar o site ocultará este artigo.',
            )
        : t(
            'This article will appear when you publish the site.',
            'Este artigo aparecerá ao publicar o site.',
          );
    if (picker)
      picker.options[postIndex].text =
        (post.draft ? t('Draft · ', 'Rascunho · ') : '') + (post.title || post.slug);
  }
  ready.onchange = () => {
    change(() => {
      adopt(post);
      includeOnPublish = ready.checked;
      post.draft = !includeOnPublish;
    }, false);
    availability();
  };
  availability();
  for (const [key, label, limit] of [
    ['title', t('Title', 'Título'), 140],
    ['slug', t('Link slug · a-z, 0-9, -', 'Endereço · a-z, 0-9, -'), 80],
    ['date', t('Date', 'Data'), 10],
    ...(native
      ? [['description', t('Description', 'Descrição'), 600]]
      : [['body', t('Article text', 'Texto do artigo'), 30000]]),
  ]) {
    if (native && key === 'slug' && post.page) {
      const address = el('input', el('label', panel, t('Internal page', 'Página interna')));
      address.readOnly = true;
      address.value = native.articleLink(post);
      continue;
    }
    const field = el(
      ['body', 'description'].includes(key) ? 'textarea' : 'input',
      el('label', panel, label),
    );
    if (key === 'slug' && post.page) field.readOnly = true;
    if (key === 'date') field.type = 'date';
    if (key === 'slug') {
      field.pattern = '[a-z0-9]+(-[a-z0-9]+)*';
      field.required = true;
      field.spellcheck = false;
      field.autocapitalize = 'none';
    }
    if (key === 'body') field.rows = 10;
    if (key === 'title' || key === 'body') field.dir = 'auto';
    field.id = 'post-' + key;
    field.autocomplete = 'off';
    field.maxLength = limit;
    field.value = post[key] ?? '';
    const address =
      native && key === 'slug' && !post.page
        ? el(
            'input',
            el('label', panel, t('Article URL after publication', 'URL do artigo após publicar')),
          )
        : null;
    if (address) {
      address.readOnly = true;
      address.dir = 'ltr';
      address.onclick = () => address.select();
    }
    function validate() {
      if (address)
        address.value = field.validity.valid
          ? new URL(native.articleLink({ ...post, slug: field.value }), siteOrigin).href
          : '';
      if (key === 'date')
        feedback(
          field,
          /^\d{4}-\d{2}-\d{2}$/.test(field.value)
            ? ''
            : t('Choose a valid date.', 'Escolha uma data válida.'),
        );
      if (key === 'slug' && !post.page) {
        const duplicate = entries.some(
          (item) => item !== post && !item.page && item.slug === field.value,
        );
        feedback(
          field,
          duplicate
            ? t('This address is in use.', 'Este endereço já está em uso.')
            : field.validity.valid
              ? ''
              : t(
                  'Use lowercase letters, digits and hyphens, e.g. my-article.',
                  'Use minúsculas, números e hífens, como meu-artigo.',
                ),
        );
      }
    }
    validate();
    field.oninput = () => {
      validate();
      remember(field);
      adopt(post);
      post[key] = field.value;
      // Replacing a title can briefly empty it. Keep the author's choice while editing.
      post.draft = !includeOnPublish || !post.title.trim() || !post.body.trim();
      ready.checked = !post.draft;
      availability();
      update(false, false);
      clearTimeout(timer);
      timer = setTimeout(() => paint(), 150);
    };
    field.onblur = () => {
      group = null;
    };
  }
  discard = act(
    panel,
    post.page ? t('Restore original', 'Restaurar original') : t('Remove article', 'Remover artigo'),
    () => {
      if (
        !data.posts?.includes(post) ||
        !confirm(
          post.page
            ? t(
                'Discard changes and restore the original article?',
                'Descartar as alterações e restaurar o artigo original?',
              )
            : t('Remove this article?', 'Remover este artigo?'),
        )
      )
        return;
      if (native) discardPage('blog', post);
      else
        change(() => {
          data.posts.splice(data.posts.indexOf(post), 1);
          postIndex = 0;
        });
    },
    'outline remove-page',
  );
  discard.hidden = !data.posts?.includes(post);
}
function draw() {
  if (native) {
    document.querySelector('.brand').href = publicURL();
    const mode = defaultMode();
    if (mode !== previewTheme && (currentPage().appearance || templates.has(currentPage().lang)))
      setPreviewTheme(frame.contentDocument, mode);
  }
  const y = panel.scrollTop;
  panel.replaceChildren();
  if (!data.translations?.[edition]) edition = null;
  const multilingual = native || cloud || !!data.translations || !!data.posts;
  $('tabs').children[3].hidden = !multilingual;
  if (!multilingual && tab === 3) tab = 1;
  if (multilingual && !native) editions();
  for (const [i, b] of [...$('tabs').children].entries())
    b.setAttribute('aria-pressed', String(i === tab));
  if (native) {
    if (tab === 3 && inspected !== null) postIndex = inspected;
    [identity, skillPanel, projectLibrary, blog][tab]();
  } else [designs, profile, projects, blog][tab]();
  panel.scrollTop = y;
}
if (native) {
  tools[0] = t('Profile', 'Perfil');
  tools[1] = t('Skills', 'Habilidades');
  document
    .querySelector('.brand')
    .setAttribute(
      'aria-label',
      t('Open published site in a new tab', 'Abrir site publicado em outra aba'),
    );
  document.querySelector('.brand').target = '_blank';
  document.querySelector('.brand').rel = 'noopener noreferrer';
}
tools.forEach((name, i) =>
  act($('tabs'), name, () => {
    if (touchMode()) {
      showFields(i);
      return;
    }
    inspected = null;
    profileSection = '';
    const repaint = tab === 3 || i === 3;
    tab = i;
    draw();
    if (repaint) paint(true);
    panel.scrollTop = 0;
    frame.contentDocument
      ?.getElementById(
        i === 2 ? (native ? 'portfolio' : 'projects') : native && i === 1 ? 'tech' : 'home',
      )
      ?.scrollIntoView();
  }),
);
let device =
  native && matchMedia('(pointer: coarse) and (max-width: 1024px)').matches
    ? '768px'
    : window.innerWidth <= 780
      ? '390px'
      : '100%';
function resizePreview() {
  const box = frame.parentElement;
  const css = getComputedStyle(box);
  const available = box.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  if (available <= 0) return;
  const width =
    native && narrow.matches
      ? available
      : device === '100%'
        ? Math.max(1000, available)
        : device === '390px'
          ? narrow.matches
            ? available
            : Math.min(390, available)
          : parseInt(device);
  const ratio = Math.min(1, Math.max(1, available) / width);
  frame.style.width = width + 'px';
  frame.style.height = (box.clientHeight - parseFloat(css.paddingBottom)) / ratio + 'px';
  frame.style.transform = 'scale(' + ratio + ')';
}
new ResizeObserver(resizePreview).observe(frame.parentElement);
for (const [name, size] of [
  ['Desktop', '100%'],
  ['Tablet', '768px'],
  [t('Phone', 'Celular'), '390px'],
]) {
  const btn = act($('sizes'), name, () => {
    for (const b of $('sizes').children) b.setAttribute('aria-pressed', String(b === btn));
    device = size;
    resizePreview();
  });
  btn.setAttribute('aria-pressed', String(size === device));
}

const full = $('fullscreen');
const narrow = matchMedia(
  '(max-width: 780px), (pointer: coarse) and (max-width: 1024px) and (max-height: 500px)',
);
const switchView = el('button', document.querySelector('.tools'));
switchView.id = 'view-mode';
const eye =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
$('publish').before(switchView);
let canvasOnly = !!native;
try {
  if (localStorage.getItem('studio-sidebar') === 'shown') canvasOnly = false;
} catch {}
const touchMode = () => native && (narrow.matches || canvasOnly);
const toggleSidebar = act(
  document.querySelector('.bar'),
  '',
  () => {
    canvasOnly = !canvasOnly;
    try {
      localStorage.setItem('studio-sidebar', canvasOnly ? 'hidden' : 'shown');
    } catch {}
    mode(false);
  },
  'toggle-sidebar',
);
toggleSidebar.hidden = !native;
document.querySelector('.bar').prepend(toggleSidebar);
const editorDrawer = el('dialog', document.body);
editorDrawer.id = 'edit-drawer';
const drawerBar = el('div', editorDrawer);
drawerBar.className = 'drawer-bar';
const drawerTitle = el('strong', drawerBar);
drawerTitle.id = 'drawer-title';
editorDrawer.setAttribute('aria-labelledby', 'drawer-title');
const historyTools = el('div', drawerBar);
historyTools.className = 'history-actions';
// Desktop canvas mode opens the inspector as a dialog, making the header inert.
if (native)
  new MutationObserver(() => {
    if (narrow.matches) return;
    if (editorDrawer.open) historyTools.append($('undo'), $('redo'));
    else $('files').before($('undo'), $('redo'));
  }).observe(editorDrawer, { attributes: true, attributeFilter: ['open'] });
const done = act(drawerBar, t('Done', 'Concluir'), () => editorDrawer.close(), 'main');
done.autofocus = true;
const aside = document.querySelector('aside');
const hint = el(
  'button',
  document.querySelector('.studio-header'),
  t('Find in Studio', 'Buscar no Studio'),
);
hint.className = 'tap-hint';
const navIcons = [
  'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9M4 21a8 7 0 0 1 16 0',
  'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  'M3 6h7l2 2h9v12H3z',
  'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4',
];
const penPath = 'M4 20l4-1L21 6l-3-3L5 16z M15 6l3 3';
function lineIcon(path) {
  return (
    '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="' +
    path +
    '"/></svg>'
  );
}
if (native) {
  Array.from($('tabs').children).forEach((button, i) =>
    button.insertAdjacentHTML('afterbegin', lineIcon(navIcons[i])),
  );
}
function findContent() {
  if (!native || document.querySelector('dialog[open]')) return;
  open(t('Find in Studio', 'Buscar no Studio'));
  const query = el('input', sheet);
  query.type = 'search';
  query.placeholder = t(
    'Search actions, pages or components',
    'Buscar ações, páginas ou componentes',
  );
  query.setAttribute('aria-label', query.placeholder);
  const results = el('div', sheet);
  results.className = 'studio-results';
  const options = [];
  const page = currentPage();
  const command = t('Action', 'Ação');
  const library = t('Library', 'Biblioteca');
  for (const [label, run, disabled, aliases] of createActions()) {
    if (!disabled)
      options.push([
        2,
        label,
        run,
        false,
        t('Create', 'Criar'),
        aliases + ' adicionar criar inserir add insert',
      ]);
  }
  options.push(
    [3, t('Explore pages', 'Explorar páginas'), pageExplorer, false, command],
    [
      1,
      t('Component library', 'Biblioteca de componentes'),
      () => openCatalog(),
      false,
      command,
      'storybook design system',
    ],
    [0, t('Site icon · Favicon', 'Ícone do site · Favicon'), editSiteIcon, false, command],
    [
      0,
      t('Customize theme', 'Personalizar tema'),
      () => openInspector(0, 'color'),
      false,
      command,
      'design tokens cores fonts paleta',
    ],
    [
      0,
      t('Settings', 'Ajustes'),
      () => files.click(),
      false,
      command,
      'backup configuração configurações',
    ],
    [0, t('Keyboard shortcuts', 'Atalhos de teclado'), editShortcuts, false, command],
    [0, t('Getting started', 'Primeiros passos'), () => startGuide(), false, command],
    [
      0,
      t('Restore backup', 'Restaurar backup'),
      () => $('restore').click(),
      false,
      command,
      'json import importar',
    ],
    [
      0,
      localStudio ? t('Export', 'Exportar') : t('Review and publish', 'Revisar e publicar'),
      () => publish.click(),
      false,
      command,
    ],
  );
  if (!conflict)
    options.push(
      [3, 'SEO · ' + languages[page.lang], journal.seo, false, command],
      [3, t('Trash', 'Lixeira'), openTrash, false, command],
      [
        3,
        t('Version history', 'Histórico de versões'),
        journal.history,
        false,
        command,
        'comparar restaurar compare restore',
      ],
      [
        3,
        t('Editing language', 'Idioma em edição'),
        () => {
          files.click();
          $('sheet-edition')?.focus();
        },
        false,
        command,
        'translate traduzir traduções',
      ],
    );
  for (const item of customPosts().filter((item) => item.standalone))
    options.push([
      3,
      item.title || item.slug,
      () => editDocument(item, true),
      item.draft,
      t('Pages', 'Páginas'),
      item.slug,
    ]);
  for (const job of page.jobs)
    options.push([
      0,
      [job.company, job.title].filter(Boolean).join(' · ') || t('Untitled', 'Sem título'),
      () => editDocument(job, false, false, true),
      job.draft,
      t('Experience', 'Experiência'),
    ]);
  for (const item of page.library || [])
    options.push([
      1,
      item.name,
      () => openCatalog({ initialId: 'custom-' + item.id }),
      false,
      library,
    ]);
  import('./stories.js')
    .then(({ stories }) => {
      if (!query.isConnected || !dialog.open) return;
      for (const story of stories) {
        options.push([
          1,
          t(...story.name),
          () => openCatalog({ initialId: story.id }),
          false,
          library,
          story.name.join(' ') + ' storybook insert inserir adicionar',
        ]);
      }
      if (query === document.activeElement && query.value.trim()) render();
    })
    .catch(() => {});
  const section = (i, part = '') => {
    if (touchMode()) return showFields(i, part);
    $('tabs').children[i].click();
    const group = panel.querySelector('[data-part="' + part + '"]');
    if (group) {
      group.open = true;
      group.querySelector('summary')?.focus();
      const target =
        { work: 'experience', contact: 'contact', about: 'about', 'web-audio': 'web-audio' }[
          part
        ] || 'home';
      const node =
        target === 'web-audio'
          ? frame.contentDocument.querySelector('main > .sample-demo')
          : frame.contentDocument.getElementById(target);
      if (node) node.scrollIntoView({ behavior: 'instant', block: 'center' });
      else anchor = target;
    }
  };
  for (const [part, label] of [
    ['sections', t('Page sections', 'Seções da página')],
    ['intro-blocks', t('Introduction blocks', 'Blocos da apresentação')],
    ['profile', t('Introduction', 'Apresentação')],
    ['work', t('Experience', 'Experiência')],
    ['contact', t('Contact', 'Contato')],
    ['about', t('About me', 'Sobre mim')],
    ['web-audio', 'Design Systems'],
    ['cover', t('Featured image', 'Imagem de destaque')],
    ['color', t('Appearance · Colors and fonts', 'Aparência · Cores e fontes')],
  ])
    options.push([0, label, () => section(0, part)]);
  for (const i of [1, 2, 3]) options.push([i, tools[i], () => section(i)]);
  for (const [i, list] of [
    [2, currentPage().projects],
    [3, postsHere()],
  ])
    for (const [index, item] of list.entries())
      options.push([
        i,
        item.title || t('Untitled', 'Sem título'),
        () => {
          if (i === 3) postIndex = index;
          editDocument(item, i === 3);
        },
        item.draft,
      ]);
  function render() {
    results.replaceChildren();
    const words = searchText(query.value.trim()).split(/\s+/);
    for (const [i, label, choose, draft, group = tools[i], aliases = ''] of options) {
      if (!query.value.trim() && group === library) continue;
      const haystack = searchText([label, group, aliases].join(' '));
      if (!words.every((word) => haystack.includes(word))) continue;
      const b = act(results, '', () => {
        dialog.close();
        if (document.body.classList.contains('wide')) mode(false);
        choose();
      });
      b.innerHTML = lineIcon(navIcons[i]);
      el('span', b, label);
      if (label !== group) el('small', b, draft ? t('Draft', 'Rascunho') : group);
    }
    if (!results.children.length) el('p', results, t('No matches', 'Nenhum resultado'));
    results.scrollTop = 0;
  }
  query.oninput = render;
  sheet.onkeydown = (e) => {
    if (!query.isConnected || e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      dialog.close();
      return;
    }
    if (e.key === 'Enter' && e.target === query) {
      e.preventDefault();
      results.querySelector('button')?.click();
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const nodes = [query, ...results.querySelectorAll('button')];
      nodes[
        (nodes.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length
      ].focus();
    }
  };
  render();
  query.focus();
}
function studioKey(e) {
  if (
    e.defaultPrevented ||
    document.querySelector('dialog[open]') ||
    e.target.ownerDocument?.querySelector('dialog[open]')
  )
    return;
  if (
    e.altKey &&
    e.shiftKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.repeat &&
    /^Digit[0-9]$/.test(e.code)
  ) {
    const shortcuts = workspaceShortcuts();
    const id = Object.keys(shortcuts).find((key) => shortcuts[key] === e.code.slice(-1));
    if (id) {
      e.preventDefault();
      if (document.body.classList.contains('wide')) mode(false);
      $('workspace-' + id).click();
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    findContent();
  }
  if (e.key === 'Escape' && document.body.classList.contains('wide')) mode(false);
}
if (native) {
  document.addEventListener('keydown', studioKey);
  const searchIcon = lineIcon('M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6');
  hint.insertAdjacentHTML('afterbegin', searchIcon);
  hint.onclick = findContent;
  const search = act(
    document.querySelector('.tools'),
    t('Search', 'Buscar'),
    findContent,
    'outline',
  );
  search.id = 'studio-search';
  search.insertAdjacentHTML('afterbegin', searchIcon);
  search.setAttribute('aria-keyshortcuts', 'Control+k Meta+k');
  search.title = 'Ctrl / ⌘ K';
  $('undo').before(search);
  for (const [id, path] of [
    ['undo', 'M9 5l-6 6 6 6M3 11h11a6 6 0 0 1 6 6'],
    ['redo', 'M15 5l6 6-6 6M21 11H10a6 6 0 0 0-6 6'],
  ])
    $(id).innerHTML = lineIcon(path);
}
const pagePicker = el('select', document.querySelector('.bar'));
pagePicker.id = 'studio-pages';
pagePicker.hidden = !native;
pagePicker.setAttribute('aria-label', t('Edit page', 'Editar página'));
for (const key of ['', 'experience', 'portfolio', 'blog'])
  el('option', pagePicker, key ? sectionNames[key] : t('Home', 'Início')).value = key;
pagePicker.onchange = () => visitCollection(pagePicker.value);
const quickTools = el('div', document.querySelector('.studio-header'));
quickTools.className = 'mobile-tools';
if (native) {
  quickTools.append(hint);
  for (const id of ['undo', 'redo']) {
    const source = $(id);
    const button = act(quickTools, '', () => source.click());
    button.id = 'mobile-' + id;
    button.setAttribute('aria-label', source.title);
    button.innerHTML = source.innerHTML;
    button.disabled = source.disabled;
  }
}
const workspace = native ? workspaceNav() : null;
function placeEditor() {
  const phone = touchMode();
  if (native) {
    if (narrow.matches) {
      aside.append(workspace);
      hint.before(pagePicker);
      quickTools.append($('status'));
    } else {
      document.querySelector('.bar').insertBefore(pagePicker, $('sizes'));
      pagePicker.after(workspace);
      document.querySelector('.tools').before($('status'));
    }
  }
  if (canvasOnly && !narrow.matches) $('stage').prepend($('syncMessage'));
  else aside.prepend($('syncMessage'));
  document.body.classList.toggle('canvas-only', !!(canvasOnly && !narrow.matches));
  toggleSidebar.textContent = canvasOnly
    ? t('Show sidebar', 'Mostrar painel')
    : t('Hide sidebar', 'Ocultar painel');
  toggleSidebar.setAttribute('aria-expanded', String(!canvasOnly));
  document.body.classList.toggle('visual-mobile', !!phone);
  if (phone) {
    editorDrawer.append(panel);
    if (narrow.matches || editorDrawer.open) historyTools.append($('undo'), $('redo'));
    else $('files').before($('undo'), $('redo'));
  } else {
    if (editorDrawer.open) editorDrawer.close();
    aside.append(panel);
    $('files').before($('undo'), $('redo'));
  }
}
if (native) {
  const grip = el('div', editorDrawer);
  editorDrawer.prepend(grip);
  grip.className = 'drawer-grip';
  grip.tabIndex = 0;
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-label', t('Resize panel', 'Redimensionar painel'));
  grip.setAttribute('aria-orientation', 'horizontal');
  grip.setAttribute('aria-valuemin', '25');
  grip.setAttribute('aria-valuemax', '92');
  const height = () => window.visualViewport?.height || window.innerHeight;
  const size = () => Math.round((100 * editorDrawer.getBoundingClientRect().height) / height());
  function resize(value) {
    const amount = Math.round(Math.max(25, Math.min(92, value)));
    editorDrawer.style.setProperty('--drawer-percent', amount + 'dvh');
    grip.setAttribute('aria-valuenow', String(amount));
  }
  grip.setAttribute('aria-valuenow', '83');
  grip.onkeydown = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    resize(
      e.key === 'Home' ? 25 : e.key === 'End' ? 92 : size() + (e.key === 'ArrowUp' ? 10 : -10),
    );
  };
  grip.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const start = e.clientY;
    const initial = size();
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove = (next) => resize(initial + ((start - next.clientY) * 100) / height());
    grip.onpointercancel =
      grip.onlostpointercapture =
      grip.onpointerup =
        () => {
          grip.onpointermove =
            grip.onpointerup =
            grip.onlostpointercapture =
            grip.onpointercancel =
              null;
        };
  };
  function fitKeyboard() {
    const viewport = window.visualViewport;
    if (!viewport || viewport.scale !== 1) return;
    const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    const typing = inset > 90 && narrow.matches;
    document.body.classList.toggle('keyboard-open', typing);
    document.body.style.setProperty('--keyboard-inset', typing ? inset + 'px' : '0px');
    if (typing && document.activeElement === frame) {
      const focused = frame.contentDocument?.activeElement;
      if (focused?.isContentEditable || focused?.matches('input,textarea'))
        requestAnimationFrame(() =>
          focused.scrollIntoView({ block: 'nearest', behavior: 'instant' }),
        );
    }
    editorDrawer.style.setProperty('--drawer-inset', inset + 'px');
    if (
      editorDrawer.open &&
      editorDrawer.contains(document.activeElement) &&
      document.activeElement.matches('input,textarea,select')
    )
      document.activeElement.scrollIntoView({ block: 'nearest' });
  }
  window.visualViewport?.addEventListener('resize', fitKeyboard);
  window.visualViewport?.addEventListener('scroll', fitKeyboard);
  fitKeyboard();
}

function showFields(index, section = '', item = 0) {
  if (!touchMode()) return;
  const previous = tab;
  tab = index;
  inspected = section === 'project' ? item : null;
  profileSection = section === 'job' ? 'work' : section;
  draw();
  if (previous === 3 || tab === 3) paint(true, true);
  drawerTitle.textContent = section === 'color' ? 'Design' : tools[index];
  if (!editorDrawer.open) editorDrawer.showModal();
  panel.scrollTop = 0;
  if (section === 'job') {
    const job = panel.querySelector('[data-job="' + item + '"]');
    if (job) job.open = true;
  }
  if (section && index === 0)
    requestAnimationFrame(() => {
      const target =
        panel.querySelector('.job-item[open]') || panel.querySelector('.profile-part[open]');
      target?.scrollIntoView({ block: 'start' });
    });
}
editorDrawer.onclick = (e) => {
  if (e.target === editorDrawer && e.clientY < editorDrawer.getBoundingClientRect().top)
    editorDrawer.close();
};
editorDrawer.onclose = () => {
  if (!touchMode()) return;
  if (tab === 3) {
    tab = 0;
    inspected = null;
    draw();
    paint(true, true);
  }
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', 'false');
};
function enableVisualEditing(doc) {
  const css = el('style', doc.head);
  css.textContent =
    '.studio-target{position:relative;cursor:pointer}.studio-pencil{position:absolute!important;inset-inline-end:6px;top:6px;z-index:5;display:grid!important;place-items:center;background:var(--panel)!important;color:var(--text)!important;border:1px solid var(--outline)!important;box-shadow:0 2px 10px #0003;width:40px;height:40px;border-radius:50%;padding:0!important;line-height:1}.studio-pencil svg{width:19px;height:19px}.studio-target:focus-visible{outline:2px solid #ff743d}.hero-copy>.studio-pencil{top:18px}.hero-copy .eyebrow{padding-inline-end:42px}.hero-project>.studio-pencil{inset-inline-end:16px;top:16px}.studio-pencil:before{content:"";position:absolute;inset:-4px}';
  function bind(selector, index, section, label) {
    doc.querySelectorAll(selector).forEach((node, i) => {
      if (section === 'cover' && node.dataset.project !== undefined)
        i = Number(node.dataset.project);
      node.classList.add('studio-target');
      const pen = doc.createElement('span');
      pen.className = 'studio-pencil';
      pen.tabIndex = 0;
      pen.setAttribute('role', 'button');
      pen.setAttribute('aria-label', t('Edit ', 'Editar ') + label);
      pen.innerHTML = lineIcon(penPath);
      node.prepend(pen);
      const openTarget = () =>
        section === 'cover' && currentPage().projects[i]
          ? componentPicker(currentPage().projects[i])
          : showFields(index, section, i);
      const edit = (e) => {
        if (
          e.target.closest(
            '[contenteditable],.card-block,.component-body,.player-settings,.studio-context,.studio-insert,.studio-add-item,.intro-add,.canvas-email,.caption-pen,.technologies li[role=button]',
          )
        )
          return;
        if (!narrow.matches && !e.target.closest('.studio-pencil')) return;
        if (
          e.target.closest('button,a,summary') &&
          !e.target.closest('.studio-pencil') &&
          node.tagName !== 'A'
        )
          return;
        e.preventDefault();
        e.stopPropagation();
        if (
          (section === 'project' || section === 'cover') &&
          currentPage().projects[i] &&
          !e.target.closest('.studio-pencil')
        )
          editDocument(currentPage().projects[i]);
        else openTarget();
      };
      pen.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openTarget();
        }
      };
      node.addEventListener('click', edit, true);
    });
  }
  bind('.hero-copy', 0, 'intro-blocks', t('introduction', 'apresentação'));
  bind(
    '.hero-project:not([data-case-feature])',
    0,
    'cover',
    t('featured component', 'componente em destaque'),
  );

  bind('.bio', 0, 'about', t('about', 'sobre'));
  bind('#contact .wrap', 0, 'contact', t('contact', 'contato'));
  css.textContent +=
    '#contact .studio-target > h2{padding-inline-end:54px}#contact .studio-target > .studio-pencil{top:0}';
  bind('#tech', 1, 'skills', t('skills', 'habilidades'));
}

function mode(wide) {
  if (!wide) temporaryMode = undefined;
  placeEditor();
  document.body.classList.toggle('wide', wide);
  if (native && !narrow.matches && frame.srcdoc) paint(false);
  if (native && narrow.matches && frame.srcdoc) {
    paint(false, true);
  }
  $('stage').inert = !native && narrow.matches && !wide;
  document.querySelector('aside').inert = wide;
  full.textContent = wide ? t('← Edit', '← Editar') : t('Expand', 'Ampliar');
  switchView.innerHTML = wide ? t('← Edit', '← Editar') : eye + t('Preview', 'Prévia');
  switchView.title = switchView.textContent;
  switchView.setAttribute('aria-label', switchView.title);
  switchView.setAttribute('aria-expanded', String(wide));
  switchView.setAttribute('aria-controls', 'stage');
  switchView.hidden = !narrow.matches;
  requestAnimationFrame(resizePreview);
}
mode(false);
narrow.addEventListener('change', () => mode(document.body.classList.contains('wide')));
full.onclick = switchView.onclick = () => mode(!document.body.classList.contains('wide'));
document.addEventListener('keydown', (e) => {
  if (!native && e.key === 'Escape' && !document.querySelector('dialog[open]')) mode(false);
});
$('dialog').querySelector('.close').setAttribute('aria-label', t('Close', 'Fechar'));
$('tabs').setAttribute('aria-label', t('Editor sections', 'Seções do editor'));
function open(title) {
  delete dialog.dataset.route;
  sheet.onkeydown = null;
  sheet.replaceChildren();
  el('h2', sheet, title).id = 'sheet-title';
  dialog.setAttribute('aria-labelledby', 'sheet-title');
  dialog.showModal();
  dialog.scrollTop = 0;
}
function validated(fn) {
  const invalid = invalidContact();
  if (native && invalid) {
    dialog.close();
    status(contactError(invalid), true);
    const field = frame.contentDocument?.querySelector('.canvas-email input');
    if (invalid === currentPage() && field?.getClientRects().length) {
      field.scrollIntoView({ block: 'center' });
      field.focus({ preventScroll: true });
    } else {
      edition = invalid === data ? null : invalid.lang;
      visitCollection('');
      openInspector(0, 'contact');
      $('input-email')?.focus();
    }
    return;
  }
  try {
    fn(normalize(data));
  } catch (e) {
    dialog.close();
    error(e);
  }
}
const files = $('files');
files.textContent = native ? t('Settings', 'Ajustes') : t('Files', 'Arquivos');
files.hidden = !!native;
if (native) {
  const guide = act(files.parentElement, '?', startGuide);
  guide.id = 'studio-guide';
  guide.title = t('Getting started', 'Primeiros passos');
  guide.setAttribute('aria-label', guide.title);
  guide.setAttribute('aria-haspopup', 'dialog');
  files.after(guide);
}
files.onclick = () => {
  open(
    conflict
      ? t('Compare drafts', 'Comparar rascunhos')
      : native
        ? t('Settings', 'Ajustes')
        : t('Local draft', 'Rascunho local'),
  );
  const heading = (title) => {
    el('h3', sheet, title).className = 'setting-heading';
  };
  if (native) {
    dialog.dataset.route = 'settings';
    if (!conflict) {
      heading(t('Website', 'Site'));
      act(sheet, t('Design · Colors and typography', 'Design · Cores e tipografia'), () => {
        dialog.close();
        openInspector(0, 'color');
      });
      act(sheet, t('Site icon · Favicon', 'Ícone do site · Favicon'), () => {
        dialog.close();
        editSiteIcon();
      });
      heading(t('Languages and SEO', 'Idiomas e SEO'));
      editions(sheet);
      if (Object.keys(data.translations || {}).length)
        act(
          sheet,
          t('Compare translations', 'Comparar traduções'),
          journal.translations,
          'outline',
        );
      act(sheet, 'SEO · ' + languages[currentPage().lang], journal.seo, 'outline');
      heading('Studio');
      act(sheet, t('Getting started', 'Primeiros passos'), () => {
        dialog.close();
        startGuide();
      });
      act(sheet, t('Keyboard shortcuts', 'Atalhos de teclado'), editShortcuts);
    }
    const light = previewTheme === 'light';
    act(
      sheet,
      light
        ? t('Set site to dark', 'Usar tema escuro no site')
        : t('Set site to light', 'Usar tema claro no site'),
      () => {
        chooseSiteTheme(frame.contentDocument, light ? 'dark' : 'light');
        dialog.close();
      },
      'outline',
    );
    const visit = el('a', sheet, t('Open live website ↗', 'Abrir site publicado ↗'));
    visit.className = 'link';
    visit.href = publicURL();
    visit.target = '_blank';
    visit.rel = 'noopener noreferrer';
    if (!conflict) {
      heading(t('History and backups', 'Histórico e backups'));
      act(sheet, t('Version history', 'Histórico de versões'), journal.history, 'outline');
    }
    if (cloud && !conflict)
      act(
        sheet,
        t('Sync now', 'Sincronizar agora'),
        () => {
          dialog.close();
          $('syncButton')?.click();
        },
        'outline',
      );
  }
  el(
    'p',
    sheet,
    t(
      cloud
        ? 'Your draft is private to this Vercel workspace. Keep a backup.'
        : 'Your draft stays in this browser. Keep a private backup before switching devices or clearing browser data.',
      cloud
        ? 'Seu rascunho é privado neste espaço da Vercel. Guarde um backup.'
        : 'Seu rascunho fica neste navegador. Guarde um backup privado antes de mudar de dispositivo ou limpar os dados.',
    ),
  );
  act(
    sheet,
    t('Download JSON backup', 'Baixar backup JSON'),
    () => validated((d) => download(backup(d), 'profolio.json')),
    'main',
  );
  act(sheet, t('Restore backup', 'Restaurar backup'), () => $('restore').click());
  if (conflict && published) {
    el(
      'p',
      sheet,
      t(
        cloud
          ? 'Compare the other draft before choosing which to keep.'
          : 'Compare with the live version. Loading it replaces the draft and can be undone.',
        cloud
          ? 'Compare com o outro rascunho e escolha qual manter.'
          : 'Compare com o site. Carregar a versão publicada substitui o rascunho e pode ser desfeito.',
      ),
    );
    const comparison = el('div', sheet);
    comparison.className = 'draft-comparison';
    sheet.querySelector('#sheet-title')?.after(comparison);
    if (native) {
      import('./editorial.js').then(({ changes }) => {
        if (!comparison.isConnected) return;
        const list = el('ul', comparison);
        for (const label of changes(comparableDraft(published), comparableDraft(data), t))
          el('li', list, label);
      });
    }
    const previews = el('div', comparison);
    previews.className = 'draft-previews';
    for (const [model, label] of [
      [data, t('This browser', 'Neste navegador')],
      [
        published,
        cloud ? t('Cloud draft', 'Na nuvem') : t('Published version', 'Versão publicada'),
      ],
    ]) {
      const column = el('div', previews);
      el('strong', column, label);
      const preview = el('iframe', column);
      preview.setAttribute('sandbox', '');
      preview.title = label;
      preview.style.width = '100%';
      if (native) {
        const view = currentPage(model);
        template(view.lang)
          .then((page) => {
            if (!preview.isConnected) return;
            const doc = page.cloneNode(true);
            native.applyPage(
              doc,
              view,
              model.posts,
              '/' + view.lang + '/',
              true,
              null,
              rich,
              siteOrigin,
            );
            native.applyPortrait(doc, view, model.portrait);
            doc.documentElement.dataset.theme =
              view.appearance?.initial ?? page.documentElement.dataset.theme;
            preview.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
          })
          .catch(() => preview.remove());
      } else preview.srcdoc = renderSite(model);
    }
    act(
      sheet,
      cloud
        ? t('Replace cloud draft with mine', 'Substituir rascunho da nuvem pelo meu')
        : t('Keep this draft', 'Manter este rascunho'),
      async () => {
        base = await fingerprint(cloud ? comparableDraft(published) : published);
        conflict = false;
        syncMessage('');
        dialog.close();
        update(false, false);
      },
    );
  }
  if (published && (!native || conflict))
    act(
      sheet,
      cloud
        ? t('Use cloud draft', 'Usar rascunho da nuvem')
        : t('Load published version', 'Carregar versão publicada'),
      async () => {
        base = await fingerprint(cloud ? comparableDraft(published) : published);
        conflict = false;
        syncMessage('');
        dialog.close();
        remember();
        data = snapshot(published);
        needsUpload = false;
        update(true, true, true);
      },
    );
  if (native) return;
  act(sheet, t('Start over with sample', 'Voltar ao exemplo'), () => {
    dialog.close();
    change(() => {
      data = sample();
    });
  });
};
$('restore').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw Error(t('File too large', 'Arquivo muito grande'));
    const next = await prepareSite(normalize(JSON.parse(await file.text())));
    dialog.close();
    change(() => {
      data = next;
    });
  } catch (err) {
    alert(err.message);
  }
};
const publish = $('publish');
publish.textContent = localStudio ? t('Export', 'Exportar') : t('Publish', 'Publicar');
publish.onclick = () =>
  validated((documentData) => {
    const d = profileOnly(documentData);
    open(
      localStudio
        ? t('Local Studio', 'Studio local')
        : cloud
          ? t('Publish site', 'Publicar site')
          : t('Publish a page', 'Publicar uma página'),
    );
    if (localStudio) {
      el(
        'p',
        sheet,
        t(
          'Saved in this browser. Import your backup in a synced Studio to publish.',
          'Salvo neste navegador. Para publicar, restaure o backup em um Studio sincronizado.',
        ),
      );
      act(
        sheet,
        t('Download private backup', 'Baixar backup privado'),
        () => download(backup(documentData), 'profolio.json'),
        'main',
      );
      act(sheet, t('Export public data', 'Exportar dados públicos'), () =>
        download(backup(publicContent(documentData)), 'portfolio.json'),
      );
      const old = el(
        'a',
        sheet,
        t('Open standalone ZIP editor ↗', 'Abrir editor de página ZIP ↗'),
      );
      old.className = 'link';
      old.href = '?standalone=1&lang=' + encodeURIComponent(requested);
      return;
    }
    if (cloud) {
      if (native) {
        const pages = [documentData, ...Object.values(documentData.translations || {})];
        const posts = documentData.posts || [];
        const stats = el('dl', sheet);
        stats.className = 'publish-summary';
        for (const [label, count] of [
          [
            t('Selected theme', 'Tema escolhido'),
            defaultMode() === 'light' ? t('Light', 'Claro') : t('Dark', 'Escuro'),
          ],
          [t('Languages', 'Idiomas'), pages.length],
          [
            t('Projects across languages', 'Projetos nos idiomas'),
            pages.reduce((n, v) => n + v.projects.length, 0),
          ],
          [t('Articles and pages', 'Artigos e páginas'), posts.filter((p) => !p.draft).length],
          [t('Private drafts', 'Rascunhos privados'), posts.filter((p) => p.draft).length],
        ]) {
          el('dt', stats, label);
          el('dd', stats, count);
        }
      }
      el(
        'p',
        sheet,
        t(
          'A full release includes email addresses, visible images and all languages. Draft articles and pages stay private.',
          'A publicação completa inclui e-mails, imagens visíveis e todos os idiomas. Artigos e páginas em rascunho ficam privados.',
        ),
      );
      const scope = journal?.review(documentData, { preview: publishItem, parse: rich?.parse });
      const reviewed = rev;
      const progress = el('p', sheet);
      progress.setAttribute('role', 'status');
      progress.hidden = true;
      function announce(message) {
        progress.hidden = false;
        progress.textContent = message;
        progress.scrollIntoView({ block: 'nearest' });
      }
      const send = act(
        sheet,
        t('Save and publish on Vercel', 'Salvar e publicar na Vercel'),
        async () => {
          if (scope && !scope.valid()) return;
          const selection = scope?.selection();
          if (
            selection &&
            !confirm(
              selection.kind === 'theme'
                ? t(
                    'Publish only the theme and keep all current content?',
                    'Publicar só o tema e manter o conteúdo atual do site?',
                  )
                : t('Publish only the selected pages?', 'Publicar apenas as páginas selecionadas?'),
            )
          )
            return;
          if (publish.disabled) return;
          const live = publicURL();
          const theme = selection?.kind === 'theme';
          const done = theme
            ? t('Theme published', 'Tema publicado')
            : selection
              ? t('Selection published', 'Seleção publicada')
              : t('Site published', 'Site publicado');
          publish.disabled = true;
          open(t('Publishing…', 'Publicando…'));
          const heading = $('sheet-title');
          const panel = el('div', sheet);
          panel.className = 'release-flow';
          const active = () => dialog.open && panel.isConnected;
          const list = el('ol', panel);
          const steps = [
            t('Save draft', 'Salvar rascunho'),
            theme
              ? t('Publish theme', 'Publicar tema')
              : t('Publish changes', 'Publicar alterações'),
            t('Verify live site', 'Conferir no site'),
          ].map((label) => el('li', list, label));
          const note = el('p', panel);
          note.setAttribute('role', 'status');
          note.setAttribute('aria-live', 'polite');
          const actions = el('div', panel);
          function phase(index, message, state = 'current') {
            steps.forEach((step, i) => {
              step.dataset.state = i < index ? 'done' : i === index ? state : 'waiting';
              if (i === index) step.setAttribute('aria-current', 'step');
              else step.removeAttribute('aria-current');
            });
            note.textContent = message;
          }
          function finish(verify) {
            const visit = el('a', actions, t('Open live site ↗', 'Abrir site publicado ↗'));
            visit.href = live;
            visit.className = 'link';
            visit.target = '_blank';
            visit.rel = 'noopener noreferrer';
            if (verify) act(actions, t('Check again', 'Conferir novamente'), verify, 'main');
            act(actions, t('Back to editing', 'Voltar à edição'), () => dialog.close(), 'outline');
          }
          let stage = 0;
          const pending = t(
            'Publication accepted. Waiting for the site to update.',
            'Publicação aceita. Aguardando a atualização do site.',
          );
          async function verify() {
            actions.replaceChildren();
            heading.textContent = t('Updating site…', 'Atualizando site…');
            phase(
              2,
              pending +
                ' ' +
                t(
                  'This can take a minute. You can close this window.',
                  'Pode levar um minuto. Você já pode fechar esta janela.',
                ),
            );
            for (const delay of [0, 2000, 5000, 10000, 18000, 30000]) {
              if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
              if (!active()) return;
              try {
                const response = await fetch(live, {
                  method: 'HEAD',
                  credentials: 'omit',
                  cache: 'no-store',
                  signal: AbortSignal.timeout(6000),
                });
                if (!active()) return;
                if (
                  response.ok &&
                  edition &&
                  response.headers.get('X-Profolio-Edition') === edition
                ) {
                  heading.textContent = done;
                  phase(
                    3,
                    t(
                      'The public site is serving this version.',
                      'O site já está exibindo esta versão.',
                    ),
                  );
                  finish();
                  return;
                }
              } catch {
                /* A delayed reader cannot invalidate an accepted write. */
              }
            }
            if (!active()) return;
            heading.textContent = t('Awaiting confirmation', 'Aguardando confirmação');
            phase(
              2,
              t(
                'Publication accepted. We could not verify the live version yet. Check again without republishing.',
                'Publicação aceita. Ainda não conseguimos confirmar a versão no site. Confira novamente sem republicar.',
              ),
              'pending',
            );
            finish(verify);
          }
          let edition;
          phase(0, t('Checking the saved version…', 'Conferindo a versão salva…'));
          try {
            clearTimeout(cloudTimer);
            await queue;
            await transfer;
            if (!active()) return;
            if (sending || !cloudReady || conflict || dirty || rev !== reviewed)
              throw Error('busy');
            if (needsUpload || !remoteTag || seeded) await pushDraft(true);
            if (!active()) return;
            if (
              needsUpload ||
              !remoteTag ||
              conflict ||
              dirty ||
              !cloudReady ||
              seeded ||
              rev !== reviewed
            )
              throw Error('busy');
            stage = 1;
            phase(
              1,
              theme
                ? t(
                    'Applying only the theme. Your other drafts stay private.',
                    'Aplicando apenas o tema. Os demais rascunhos continuam privados.',
                  )
                : t('Sending the reviewed version…', 'Enviando a versão revisada…'),
            );
            const result = await studioRequest('publish', remoteTag, selection);
            if (!result.published) throw Error('failed');
            edition = result.edition;
            journal
              ?.checkpoint(documentData, t('Draft at publication', 'Rascunho ao publicar'))
              .catch(() => {});
            if (!active()) {
              syncMessage(pending);
              return;
            }
            await verify();
          } catch (e) {
            const stale = e.code === 'stale-live';
            const changed = e.message === '409' || e.message === 'busy';
            const message = stale
              ? t(
                  'The live version changed. Review it before publishing again.',
                  'A versão do site mudou. Revise a publicação antes de enviar de novo.',
                )
              : changed
                ? t(
                    'The draft could not be verified. Return to the editor to check the saved version.',
                    'Não foi possível validar o rascunho. Volte à edição para conferir a versão salva.',
                  )
                : t(
                    'No confirmation received. Check the live site before trying again.',
                    'Sem confirmação do servidor. Confira o site antes de tentar novamente.',
                  );
            if (!active()) {
              syncMessage(message, true);
              return;
            }
            heading.textContent = changed
              ? t('Review required', 'Revisão necessária')
              : t('Awaiting confirmation', 'Aguardando confirmação');
            phase(stage, message, 'paused');
            if (stale)
              act(
                actions,
                t('Review publication', 'Revisar publicação'),
                () => publish.click(),
                'main',
              );
            finish();
            if (changed && !stale)
              dialog.addEventListener(
                'close',
                () => {
                  void pullDraft();
                },
                { once: true },
              );
          } finally {
            publish.disabled = false;
          }
        },
        'main',
      );
      if (!conflict && cloudReady) scope?.bind(send);
      else {
        send.disabled = true;
        announce(
          conflict
            ? t('Compare the drafts before publishing.', 'Compare os rascunhos antes de publicar.')
            : t('Sync the draft before publishing.', 'Sincronize o rascunho antes de publicar.'),
        );
        act(
          sheet,
          conflict
            ? t('Compare drafts', 'Comparar rascunhos')
            : t('Retry sync', 'Tentar sincronizar'),
          () => {
            dialog.close();
            $('syncButton').click();
          },
          'outline',
        );
      }
    }
    if (native) return;
    el(
      'p',
      sheet,
      t(
        'Check your email and images. ZIP files include only the selected profile, without blog posts.',
        'Confira o e-mail e as imagens. Os ZIPs incluem apenas o perfil selecionado, sem artigos do blog.',
      ),
    );
    const wrap = el(
      'label',
      sheet,
      t('Include Studio at /designer/', 'Incluir Studio em /designer/'),
    );
    wrap.className = 'toggle';
    const include = el('input', wrap);
    include.type = 'checkbox';
    include.checked = Boolean(published);
    el(
      'p',
      sheet,
      t(
        'Anyone can open a local copy of the published content. Only someone with access to your Vercel project can replace the live site. Keep a JSON backup of private edits.',
        'Qualquer pessoa poderá abrir uma cópia local do conteúdo publicado. Só quem tem acesso ao projeto na Vercel pode atualizar o site online. Guarde o backup JSON das edições privadas.',
      ),
    );
    act(
      sheet,
      t('1. Download site ZIP', '1. Baixar site ZIP'),
      async () => {
        if (!include.checked) {
          download(zipSite(renderSite(d)), 'profolio.zip');
          return;
        }
        const publicPage = publicContent(d);
        if (d.hero === 'text') publicPage.image = '';
        if (d.grid === 'compact')
          publicPage.projects.forEach((p) => {
            p.image = '';
          });
        try {
          const file = await zipEditable(renderSite(publicPage), publicPage);
          download(file, 'profolio-studio.zip');
        } catch {
          alert(
            t(
              'Could not package Studio. Retry or export just the page.',
              'Não foi possível incluir o Studio. Tente novamente ou exporte somente a página.',
            ),
          );
        }
      },
      'main',
    );
    el(
      'p',
      sheet,
      t(
        'For a new site, drop the ZIP on Vercel Drop and confirm. For updates, drop the ZIP on the existing project without Git.',
        'Para um novo site, solte o ZIP no Vercel Drop e confirme. Para atualizar, solte o ZIP no projeto existente sem Git.',
      ),
    );
    for (const [title, url] of [
      [
        t('2. New site · Vercel Drop ↗', '2. Novo site · Vercel Drop ↗'),
        'https://vercel.com/drop',
      ],
      [
        t('Update · Vercel dashboard ↗', 'Atualizar · Painel da Vercel ↗'),
        'https://vercel.com/dashboard',
      ],
    ]) {
      const a = el('a', sheet, title);
      a.className = 'link';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noreferrer';
    }
  });
buttons();
draw();
paint();
if (native) syncRoute = installNavigation();

if (isPublished)
  watchPublished(
    publishedURL,
    async (remote) => {
      const incoming = normalize(remote);
      const revision = rev;
      const [hash, local] = await Promise.all([
        fingerprint(incoming),
        fingerprint(normalize(data)),
      ]);
      if (revision !== rev || dirty || dialog.open) return false;
      const action = reconcile(base, local, hash);
      published = incoming;
      if (action === 'conflict') {
        warnConflict();
        return true;
      }
      if (action === 'local') {
        syncMessage('');
        return true;
      }
      const changed = base !== hash;
      base = hash;
      conflict = false;
      if (action === 'pull') {
        data = snapshot(incoming);
        past.length = future.length = 0;
        group = null;
        buttons();
        draw();
        paint();
      }
      if (changed && hasDraft) update(false, false);
      syncMessage(t('Up to date with the published site', 'Em dia com o site publicado'));
      return true;
    },
    () => {
      if (!conflict)
        syncMessage(
          t(
            'Offline or unable to check the site. Retrying.',
            'Site indisponível. Nova tentativa em breve.',
          ),
          true,
        );
    },
  );

function cloudError(e) {
  const message =
    e.message === '413'
      ? t('Cloud limit 4 MB. Reduce images.', 'Limite de 4 MB. Reduza as imagens.')
      : e.message === '409'
        ? t('Newer version found. Checking…', 'Versão mais recente encontrada. Verificando…')
        : t(
            'Sync incomplete. Keep a backup and retry.',
            'Sincronização incompleta. Guarde um backup e tente novamente.',
          );
  status(message, true);
  if (e.message === '409') {
    cloudReady = false;
    status(t('Checking changes…', 'Conferindo alterações…'));
    setTimeout(async () => {
      if (!dialog.open && !document.hidden) await pullDraft();
      if (!cloudReady) status(t('Retry sync', 'Tentar sincronizar'), true);
    }, 400);
  }
}
function scheduleCloud() {
  clearTimeout(cloudTimer);
  if (needsUpload && !conflict) cloudTimer = setTimeout(() => pushDraft(), 5000);
}
// Compare the same representation the editor uses. Opening an old timeline
// assigns missing addresses without changing the user's content.
function comparableDraft(value) {
  const result = normalize(value);
  if (native)
    for (const view of [result, ...Object.values(result.translations || {})]) {
      if (view.jobs) ensureJobAddresses(view.jobs);
    }
  return normalize(result);
}
async function pullDraft(initial = false) {
  if (
    sending ||
    dirty ||
    dialog.open ||
    document.hidden ||
    conflict ||
    (!initial &&
      (editorDrawer.open ||
        $('composer') ||
        $('doc-properties') ||
        $('component-picker') ||
        $('studio-library') ||
        $('save-original') ||
        $('site-icon')))
  )
    return;
  startTransfer();
  const id = rev;
  try {
    const remote = await studioRequest('read', cloudReady ? remoteTag : null);
    if (
      id !== rev ||
      dirty ||
      dialog.open ||
      $('composer') ||
      $('doc-properties') ||
      $('component-picker') ||
      $('studio-library') ||
      $('save-original') ||
      $('site-icon')
    )
      return;
    if (remote.unchanged) {
      if (!needsUpload) status(t('Saved', 'Salvo'));
      if (needsUpload) scheduleCloud();
      return;
    }
    const legacy = remote.data && native && !remote.data.jobs;
    const fresh = remote.data ? await prepareSite(normalize(remote.data)) : null;
    const localDraft = normalize(data);
    const [hash, local, previousRemote, previousLocal] = await Promise.all([
      fingerprint(fresh && comparableDraft(fresh)),
      fingerprint(comparableDraft(localDraft)),
      fingerprint(fresh),
      fingerprint(localDraft),
    ]);
    if (
      id !== rev ||
      dirty ||
      dialog.open ||
      $('composer') ||
      $('doc-properties') ||
      $('component-picker') ||
      $('studio-library') ||
      $('save-original') ||
      $('site-icon')
    )
      return;
    seeded = !!legacy;
    remoteTag = remote.revision;
    cloudReady = true;
    published = fresh;
    if (!fresh) {
      if (!needsUpload && !hasDraft) status(t('Connected · New draft', 'Novo rascunho'));
      if (hasDraft || needsUpload) {
        needsUpload = true;
        scheduleCloud();
      }
      return;
    }
    // Accept bases written before automatic experience addresses were introduced.
    const previous =
      base && base === previousRemote ? hash : base && base === previousLocal ? local : base;
    const action = !hasDraft && !needsUpload && !rev ? 'pull' : reconcile(previous, local, hash);
    if (action === 'conflict') {
      warnConflict();
      return;
    }
    if (action === 'local') {
      // A stale revision can still describe the same cloud content. Retry with
      // the newly read revision, retaining the server's conditional write.
      needsUpload = true;
      scheduleCloud();
      return;
    }
    base = hash;
    needsUpload = false;
    if (action === 'pull') {
      data = snapshot(fresh);
      past.length = future.length = 0;
      group = null;
      if (!initial) {
        buttons();
        draw();
        paint();
      }
    }
    if (hasDraft && lastBase() !== base) await save(data, base);
    status(t('Saved', 'Salvo'));
  } catch (e) {
    cloudError(e);
  } finally {
    endTransfer();
    if (needsUpload && id !== rev && !dirty) scheduleCloud();
  }
}
async function pushDraft(force = false) {
  if (sending || conflict || dirty || (!force && !needsUpload)) return;
  if (native && !currentPage().jobs) {
    status(t('Reload the portfolio', 'Recarregue o portfólio'), true);
    return;
  }
  if (!cloudReady) {
    await pullDraft();
    return;
  }
  startTransfer();
  const id = rev;
  try {
    const current = await prepareSite(normalize(data));
    status(t('Syncing…', 'Sincronizando…'));
    const result = await studioRequest('save', remoteTag, current);
    if (!result.revision) throw Error('missing revision');
    remoteTag = result.revision;
    seeded = false;
    published = current;
    base = await fingerprint(comparableDraft(current));
    if (id === rev) needsUpload = false;
    // If typing continued during the request, persist the newer local text
    // against the acknowledged base. Never replace it with the sent snapshot.
    const acknowledged = base;
    queue = queue
      .catch(() => {})
      .then(() => save(id === rev ? current : normalize(data), acknowledged));
    await queue;
    hasDraft = true;
    if (id === rev) status(t('Saved', 'Salvo'));
  } catch (e) {
    cloudError(e);
  } finally {
    endTransfer();
    if (id !== rev && !dirty) scheduleCloud();
  }
}
if (cloud) {
  const refresh = () => {
    if (document.hidden || !navigator.onLine || dialog.open || dirty || conflict || sending) return;
    if (needsUpload && cloudReady) {
      clearTimeout(cloudTimer);
      pushDraft();
    } else pullDraft();
  };
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 120000);
  const manual = act(
    $('status').parentElement,
    t('Sync', 'Sincronizar'),
    async () => {
      clearTimeout(cloudTimer);
      await queue;
      if (conflict) {
        files.click();
        return;
      }
      if (needsUpload && cloudReady) await pushDraft();
      else await pullDraft();
    },
    'outline',
  );
  manual.id = 'syncButton';
  const state = $('status');
  state.setAttribute('role', 'button');
  state.setAttribute('aria-live', 'polite');
  state.tabIndex = 0;
  status(state.textContent, state.hasAttribute('data-error'));
  state.onclick = () => manual.click();
  state.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      manual.click();
    }
  };
  $('files').before(manual);
}
