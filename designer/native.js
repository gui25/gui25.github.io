import { skillIcon, palettes, contrast } from './skills.js';
export { palettes } from './skills.js';
export { skillIcon, symbolFor, symbols } from './skills.js';
// Shared DOM bindings for the generated portfolio and its sandboxed editor preview.
const all = (d, s) => Array.from(d.querySelectorAll(s));
function write(el, value) {
  if (el && value != null && el.textContent !== value) el.textContent = value;
}
// The reader uses the same label mapping on parse5 nodes as the Studio does
// on live DOM nodes. Never replace a control's icons, links or hidden context.
const uiAttr = (node, key) =>
  node?.getAttribute?.(key) ?? node?.attrs?.find((a) => a.name === key)?.value;
const uiClass = (node, name) => uiAttr(node, 'class')?.split(/\s+/).includes(name);
export function uiLabelKey(node) {
  const parent = node.parentNode;
  if (node.tagName?.toLowerCase() === 'button' && uiAttr(node, 'data-print') != null)
    return 'print';
  if (node.tagName?.toLowerCase() === 'span') {
    if (uiClass(node, 'when-closed')) return 'detailsOpen';
    if (uiClass(node, 'when-open')) return 'detailsClose';
    if (
      uiClass(parent?.parentNode, 'hero-project') &&
      !uiClass(parent, 'art') &&
      Array.from(parent.childNodes)
        .filter((child) => child.tagName)
        .at(-1) === node
    )
      return 'featured';
  }
  if (node.tagName?.toLowerCase() !== 'a') return;
  if (uiClass(node, 'card-link') && uiClass(parent?.parentNode, 'hero-project')) return 'featured';
  const href = uiAttr(node, 'href') || '';
  if (uiClass(node, 'list-back') && uiClass(parent, 'listing') && !uiClass(parent, 'live-article'))
    return 'back';
  const list = href.match(/\/(experience|portfolio|blog)\/$/)?.[1];
  if (list && uiClass(parent, 'browse')) return list + 'More';
  if (list && uiClass(parent, 'list-links')) return list + 'Nav';
  if (
    uiClass(parent, 'wide-nav') ||
    uiAttr(parent?.parentNode, 'id') === 'navigation' ||
    uiAttr(parent?.parentNode?.parentNode, 'id') === 'navigation'
  ) {
    const section = href.match(/#(home|experience|portfolio|blog|about|contact)$/)?.[1];
    if (section) return section + 'Nav';
  }
}

export function labelTargets(doc) {
  const targets = [];
  for (const control of all(
    doc,
    '.browse a,button[data-print],.hero-project > div:last-child > :is(span,a.card-link):last-child,.when-closed,.when-open,.listing > .list-back,.wide-nav a,#navigation nav a,.list-links a',
  )) {
    const key = uiLabelKey(control);
    if (!key) continue;
    let node = control.querySelector(':scope > [data-ui-label]');
    if (!node) {
      const text = Array.from(control.childNodes).find(
        (n) => n.nodeType === 3 && n.textContent.trim(),
      );
      if (!text) continue;
      node = doc.createElement('span');
      node.dataset.uiLabel = key;
      node.dir = 'auto';
      node.textContent = text.textContent.trim();
      text.replaceWith(node);
    }
    targets.push({ node, key });
  }
  return targets;
}

function applyLabels(doc, labels) {
  if (!labels) return;
  for (const { node, key } of labelTargets(doc)) {
    const value = labels[key]?.trim();
    if (!value) continue;
    write(node, value);
    if (key === 'print') node.parentNode.setAttribute('aria-label', value);
  }
}

export function fromExample(doc, page) {
  const get = (s) => doc.querySelector(s)?.textContent.trim() || '';
  const view = {
    ...page,
    role: get('.hero-copy .eyebrow span'),
    bio: get('.hero-copy .intro'),
    name: get('#name'),
    accent: '#ff6929',
    about: get('.bio p'),
    contactTitle: get('#contact-heading'),
    contactText: get('#contact .wrap > p'),
    skills: all(doc, '.technologies li').map((n) => n.textContent.trim()),
    jobs: all(doc, '.position').map((n) => ({
      ...(n.querySelector('.company-page')
        ? { slug: n.querySelector('.company-page').getAttribute('href').split('/').at(-2) }
        : {}),
      company: n.querySelector('.company bdi').textContent,
      title: n.querySelector('.description h4,.description h3').textContent,
      description: n.querySelector('.description > p').textContent,
    })),
    projects: all(doc, '#portfolio .story').map((n) => ({
      title: n.querySelector('h3').textContent,
      description: n.querySelector('p').textContent,
      url: new URL(
        n.getAttribute('href'),
        doc.querySelector('link[rel=stylesheet]')?.href || location.origin,
      ).href,
      image: '',
    })),
  };
  return view;
}
// Only a site's own detail URL can identify a legacy card. Newer entries
// keep their page identity separate from an optional external link.
export function pageSlug(project, origin = globalThis.location?.origin, lang) {
  if (project.page) return project.page;
  if (project.id || !origin || !URL.canParse(project.url, origin)) return;
  const url = new URL(project.url, origin);
  if (url.origin !== new URL(origin).origin || url.search || url.hash) return;
  const match = url.pathname.match(/^\/([a-z]{2}(?:-[A-Z]{2})?)\/portfolio\/([a-z0-9-]+)\/?$/);
  if (match && (!lang || match[1] === lang)) return match[2];
}
function externalURL(value) {
  if (!URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol === 'https:' && !url.username && !url.password) return url;
}
// An absent preference follows the collection. Explicit zeroes mean no highlights.
// Preserve references so editing a reordered card updates the original project.
export function homeProjects(projects, preview = false) {
  const visible = preview ? projects : projects.filter((p) => p.title?.trim());
  if (!projects.some((p) => p.homeRank !== undefined)) return visible.slice(0, 3);
  return visible
    .filter((p) => p.homeRank > 0 && p.homeRank <= 3)
    .sort((a, b) => a.homeRank - b.homeRank)
    .slice(0, 3);
}

export function projectLink(project, lang) {
  if (project.page) return '/' + lang + '/portfolio/' + project.page + '/';
  if (project.id && project.title?.trim())
    return '/' + lang + '/portfolio/projects/' + (project.slug || project.id) + '/';
  return externalURL(project.url)?.href || '';
}
export function articleLink(post) {
  if (post.standalone) return '/' + post.lang + '/pages/' + encodeURIComponent(post.slug) + '/';
  return (
    '/' +
    post.lang +
    '/blog/' +
    (post.page ? post.page + '/' : 'posts/' + encodeURIComponent(post.slug) + '/')
  );
}

// Source articles and independent posts may share a slug. Use the same
// identity in Studio and the public HTML, and retain date order for new posts.
export function orderBlogCards(cards, order, href) {
  if (!order?.length) return cards;
  const ranks = new Map(order.map((key, index) => [key, index]));
  const rank = (card) => {
    const parts = href(card)?.match(/^\/[^/]+\/blog\/(posts\/)?([^/]+)\/$/);
    const key = parts && (parts[1] ? 'post/' : 'page/') + parts[2];
    return ranks.get(key) ?? order.length;
  };
  return cards.sort((a, b) => rank(a) - rank(b));
}

function listingHeader(doc, settings, preview) {
  const title = doc.getElementById('list-title');
  if (!title) return;
  if (settings?.title?.trim()) write(title, settings.title.trim());
  const description = settings?.description || '';
  let intro = doc.querySelector('.listing-intro');
  if (!preview && !description.trim()) {
    intro?.remove();
    return;
  }
  if (!intro) {
    intro = doc.createElement('p');
    intro.className = 'listing-intro';
    intro.dir = 'auto';
    (title.closest('.list-heading') || title).after(intro);
  }
  write(intro, description);
}

export function audioDefaults(section) {
  if (section.classList.contains('systems'))
    return {
      caption: section.querySelector('.eyebrow').textContent,
      title: section.querySelector('h2').textContent,
      summary: section.querySelector('.systems-summary').textContent,
    };
  const tracks = JSON.parse(section.querySelector('.track-name').dataset.tracks);
  return {
    caption: section.querySelector('.eyebrow').textContent,
    title: section.querySelector('h2').textContent,
    address: section.querySelector('.address').textContent,
    artist: section.querySelector('.artist').textContent,
    track1: tracks[0],
    track2: tracks[1],
    track3: tracks[2],
  };
}
export function applyAudio(section, options) {
  const q = (sel) => section.querySelector(sel);
  const demo = q('.demo');
  if (demo) demo.style.setProperty('--tone', options.accent || '');
  const cover = q('.cover');
  if (cover) {
    if (options.cover)
      cover.style.background = 'center / cover no-repeat url("' + options.cover + '")';
    else cover.style.removeProperty('background');
  }
  const set = (sel, value) => {
    const node = q(sel);
    if (value === undefined || node.textContent === value) return;
    const icon = node.querySelector('svg');
    node.replaceChildren(...(icon ? [icon] : []), value);
  };
  set('.eyebrow', options.caption);
  set('h2', options.title);
  if (section.classList.contains('systems')) {
    set('.systems-summary', options.summary);
    return;
  }
  if (options.title) {
    section.setAttribute('aria-label', options.title);
    q('.demo').setAttribute('aria-label', options.title);
    q('.demo-tools').setAttribute('aria-label', options.title);
  }
  set('.address', options.address);
  set('.artist', options.artist);
  const name = q('.track-name');
  const tracks = JSON.parse(name.dataset.tracks).map(
    (value, i) => options['track' + (i + 1)] ?? value,
  );
  name.dataset.tracks = JSON.stringify(tracks);
  set('.track-name', tracks[Number(q('.demo').dataset.track || 0)]);
}
export function audioSlots(doc) {
  return [
    ...doc.querySelectorAll('main > :is(.hero,#experience,#portfolio,#blog,#about,#contact)'),
  ];
}

// Keep editable text, actions and structural markup independent. Only the
// mail control belongs to the email field, even when other links share its row.
function applyEmail(doc, email) {
  for (const actions of all(doc, '#contact .contact-actions, #reach .contact-actions')) {
    const placeholder =
      actions.querySelector('[data-studio-placeholder]') ||
      (actions.hasAttribute('data-setup') &&
        actions.querySelector('.setup-command, a[href^="/designer/"]'));
    if (placeholder) {
      placeholder.dataset.studioPlaceholder = '';
      placeholder.hidden = !!email;
      actions.toggleAttribute('data-setup', !email);
    }
    let mail = actions.querySelector('a[href^="mailto:"], a[data-contact-email]');
    const pair = mail?.closest('.mail-pair');
    const copy = pair?.querySelector('[data-copy]');
    if (pair && !mail.dataset.label) {
      const label = mail.getAttribute('aria-label');
      const previous = mail.getAttribute('href')?.slice(7);
      if (previous && label?.endsWith(previous))
        mail.dataset.label = label.slice(0, -previous.length);
    }
    if (!email) {
      if (pair) {
        pair.hidden = true;
        mail.dataset.contactEmail = '';
        mail.removeAttribute('href');
        mail.removeAttribute('aria-label');
        write(mail.querySelector('bdi'), '');
        if (copy) copy.dataset.copy = '';
      } else mail?.remove();
      continue;
    }
    if (!mail) {
      mail = doc.createElement('a');
      mail.className = 'button primary';
      mail.dataset.contactEmail = '';
      mail.dir = 'ltr';
      actions.prepend(mail);
    }
    if (pair) {
      pair.hidden = false;
      if (copy) copy.dataset.copy = email;
      if (mail.dataset.label) mail.setAttribute('aria-label', mail.dataset.label + email);
    }
    mail.href = 'mailto:' + email;
    write(mail.querySelector('bdi') || mail, email);
  }
}

// Keep the original CTA mounted so clearing an address or undoing a rename
// restores the starter without rebuilding the page or losing the caret.
function profileActions(doc, page) {
  if (page.name === undefined) return;
  const starter = doc.querySelector('.hero-copy .actions a[href^="/designer/"]');
  if (!starter) return;
  const custom = page.name.trim() !== 'Profolio Kit' || !!page.email;
  const label = page.introBlocks?.find((item) => item.id === 'actions')?.text?.trim();
  if (label) {
    const arrow = starter.querySelector('span');
    starter.replaceChildren(label, ...(arrow ? [' ', arrow] : []));
  }
  const visible = (id) => !page.sections?.some((item) => item.id === id && item.hidden);
  const section =
    page.email && visible('contact')
      ? 'contact'
      : page.projects?.length && visible('portfolio')
        ? 'portfolio'
        : '';
  const destination = section && doc.querySelector('header nav a[href="#' + section + '"]');
  let action = starter.parentElement.querySelector('[data-profile-action]');
  starter.hidden = custom;
  if (custom && destination) {
    if (!action) {
      action = doc.createElement('a');
      action.className = 'button primary';
      action.dataset.profileAction = '';
      starter.after(action);
    }
    action.href = '#' + section;
    write(action, label || destination.textContent);
  } else action?.remove();
  const location = doc.querySelector('.hero-copy .location');
  if (location) {
    const info = page.introBlocks?.find((item) => item.id === 'location');
    const text = info?.text?.trim();
    location.hidden = info?.hidden ?? (custom && !text);
    if (text) {
      const [first, ...rest] = all(location, ':scope > span');
      if (first) {
        const globe = first.querySelector('svg');
        first.replaceChildren(...(globe ? [globe] : []), text);
        first.dir = 'auto';
        for (const node of rest) node.hidden = true;
      } else write(location, text);
    }
  }
  const credits = doc.querySelector('#about .credentials');
  if (credits?.querySelector('h3[translate=no]')?.textContent === 'Profolio Kit')
    credits.hidden = custom;
  const setup = doc.querySelector('#contact .contact-actions a[href^="/designer/"]');
  if (setup) setup.hidden = custom;
}

const profileFields = {
  name: '.hero-copy #name',
  role: '.hero-copy .eyebrow > span',
  bio: '.hero-copy .intro',
  about: '#about .bio > p',
  contactTitle: '#contact #contact-heading',
  contactText: '#contact .wrap > p',
};
// Older profiles relied on an empty square after the name. Keep the mark
// editable without adding decoration to metadata, author labels or the footer.
export function nameSuffix(page) {
  if (!page.name) return '';
  return page.nameSuffix ?? (/[.!?…。！？؟]$/.test(page.name) ? '' : '.');
}
export function splitHeading(value) {
  const nameSuffix = value.match(/[.!?…。！？؟]$/)?.[0] ?? '';
  return { name: value.slice(0, value.length - nameSuffix.length).slice(0, 100), nameSuffix };
}
export function applyField(doc, page, key, preview = false) {
  if (key === 'email') {
    applyEmail(doc, page.email);
    profileActions(doc, page);
    return;
  }
  const node = doc.querySelector(profileFields[key]);
  if (node) {
    if (key === 'name') {
      // Replacing children during input would reset Android's caret and selection.
      if (doc.activeElement !== node || !node.isContentEditable) {
        node.textContent = page.name;
        const suffix = nameSuffix(page);
        if (suffix) {
          const mark = doc.createElement('span');
          mark.style.color = 'var(--accent)';
          mark.textContent = suffix;
          node.append(mark);
        }
      }
    } else write(node, page[key]);
    if (preview) node.dataset.edit = key;
  }
  if (key === 'name') {
    profileActions(doc, page);
    write(doc.querySelector('footer .footer-inner > span'), '© ' + page.name);
    const brand = doc.querySelector('header .brand');
    if (brand) {
      const label = brand.getAttribute('aria-label');
      if (label?.includes(' · '))
        brand.setAttribute('aria-label', page.name + label.slice(label.lastIndexOf(' · ')));
    }
  }
  if ((key === 'name' || key === 'role') && doc.querySelector('.hero-copy #name'))
    doc.title = page.name + ' — ' + page.role;
  if (key === 'contactTitle') write(doc.querySelector('#reach-title'), page.contactTitle);
  if (key === 'contactText') write(doc.querySelector('#reach .modal > p'), page.contactText);
}

// A row's optional "source" identifies its layout and original details, not its
// current position. Older drafts are still in the order of their source page.
export function experienceLinkLabel(lang) {
  return (
    {
      en: 'View experience',
      'pt-BR': 'Ver experiência',
      es: 'Ver experiencia',
      fr: 'Voir l’expérience',
      de: 'Erfahrung ansehen',
      it: 'Vedi esperienza',
      nl: 'Ervaring bekijken',
      sv: 'Visa erfarenhet',
      da: 'Se erfaring',
      fi: 'Näytä työkokemus',
      nb: 'Vis erfaring',
      pl: 'Zobacz doświadczenie',
      cs: 'Zobrazit zkušenosti',
      ro: 'Vezi experiența',
      uk: 'Переглянути досвід',
      ru: 'Посмотреть опыт',
      tr: 'Deneyimi görüntüle',
      ar: 'عرض الخبرة',
      fa: 'مشاهده تجربه',
      he: 'הצגת ניסיון',
      hi: 'अनुभव देखें',
      bn: 'অভিজ্ঞতা দেখুন',
      'zh-CN': '查看工作经历',
      'zh-TW': '查看工作經歷',
      ja: '職歴を見る',
      ko: '경력 보기',
      id: 'Lihat pengalaman',
      ms: 'Lihat pengalaman',
      th: 'ดูประสบการณ์',
      vi: 'Xem kinh nghiệm',
    }[lang] || 'View experience'
  );
}
function jobSource(job, index) {
  return job.source === undefined ? index : job.source;
}

function matchesJob(item, job) {
  return (
    item.querySelector('.company bdi')?.textContent === job.company &&
    item.querySelector('.description > :is(h3,h4)')?.textContent === job.title &&
    item.querySelector('.description > p')?.textContent === job.description
  );
}

function clearJobExtras(item, fresh = false) {
  // Preserve real dated records when changing only a title or summary.
  if (!fresh && !item.querySelector('.company .dates:not(:has(time))')) return;
  item.querySelector('.company .dates')?.remove();
  item.querySelector('.description details')?.remove();
  if (item.hasAttribute('data-tags')) item.dataset.tags = '[]';
}

// Use the same relationship rules in the Studio, the live page and server HTML.
export function relatedProjects(el, projects, job, lang) {
  if (!job?.id || job.draft) return;
  const cards = (projects || []).flatMap((project) => {
    if (
      project.experienceId !== job.id ||
      !project.showInExperience ||
      !project.title?.trim() ||
      project.draft
    )
      return [];
    const href = projectLink(project, lang);
    if (!href) return [];
    return [
      el('a', { href }, [
        el('b', { dir: 'auto' }, [project.title]),
        ...(project.stack ? [el('small', { dir: 'auto' }, [project.stack])] : []),
        el('span', { 'aria-hidden': 'true' }, ['↗']),
      ]),
    ];
  });
  if (cards.length)
    return el(
      'section',
      { role: 'group', 'data-case-links': '', 'aria-label': job.company || job.title || '' },
      [el('div', {}, cards)],
    );
}

export function stackTags(project) {
  return (
    project.stack
      ?.split(/[,·]/)
      .map((tag) => tag.trim())
      .filter(Boolean) || []
  );
}

export function projectMeta(el, jobs, project, lang) {
  const job =
    project.experienceId &&
    jobs?.find(
      (j) =>
        j.id === project.experienceId &&
        j.slug &&
        !j.draft &&
        (j.company?.trim() || j.title?.trim()),
    );
  if (!project.stack && !job) return;
  return el('div', { 'data-project-meta': '' }, [
    ...(project.stack ? [el('bdi', {}, [project.stack])] : []),
    ...(job
      ? [
          el('a', { href: '/' + lang + '/experience/' + job.slug + '/', dir: 'auto' }, [
            job.company || job.title,
          ]),
        ]
      : []),
  ]);
}

export function elementFactory(doc) {
  return (tag, attributes, children) => {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
}

function renderJobs(doc, jobs, preview, projects) {
  const timeline = doc.querySelector('#experience .timeline, .listing .timeline');
  if (!timeline || !jobs) return;
  const showProjects = (item, job) => {
    if (!projects) return;
    item.querySelector('[data-case-links]')?.remove();
    const links = relatedProjects(elementFactory(doc), projects, job, doc.documentElement.lang);
    if (links) item.querySelector('.description')?.append(links);
  };
  const originals = all(timeline, '.position');
  if (timeline.hasAttribute('data-experience-list')) {
    for (const item of originals) {
      const job = jobs[Number(item.dataset.jobIndex)];
      applyJob(item, job, 'icon');
      showProjects(item, job);
    }
    return;
  }
  const home = !!timeline.closest('#experience');
  if (!originals.length) return;
  timeline.replaceChildren(
    ...jobs.map((job, index) => {
      const source = jobSource(job, index);
      const original = source === null ? null : originals[source];
      const item = (original || originals[0]).cloneNode(true);
      if (!original || !matchesJob(item, job)) clearJobExtras(item, !original);
      if (preview) item.dataset.jobIndex = String(index);
      item.toggleAttribute('data-print-only', home && index >= 3);
      applyJob(item, job);
      showProjects(item, job);
      if (job.slug || preview) {
        const link = doc.createElement('a');
        link.dataset.jobIndex = index;
        link.className = 'experience-link';
        const lang = doc.documentElement.lang;
        link.href = job.slug ? '/' + lang + '/experience/' + job.slug + '/' : '#experience';
        link.textContent = preview
          ? globalThis.document?.documentElement.lang === 'pt-BR'
            ? 'Editar conteúdo'
            : 'Edit content'
          : experienceLinkLabel(lang);
        item.querySelector('.description > p')?.after(link);
      }
      return item;
    }),
  );
}

export function applyJob(item, job, key) {
  if (!job || !item) return;
  if (key && key !== 'icon' && !matchesJob(item, job)) clearJobExtras(item);
  const company = item.querySelector('.company');
  if (!key || key === 'icon') {
    company?.querySelector('.custom-icon')?.remove();
    if (job.icon) company?.prepend(skillIcon(item.ownerDocument, job.company, job.icon));
  }
  if (!key || key === 'company') {
    write(company?.querySelector('bdi'), job.company);
    write(item.querySelector('.description summary .sr-only'), ' · ' + job.company);
  }
  if (!key || key === 'title') write(item.querySelector('.description > :is(h3,h4)'), job.title);
  if (!key || key === 'description') write(item.querySelector('.description > p'), job.description);
}

const typefaces = {
  inter: 'Inter, Arial, sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", serif',
  system: 'system-ui, sans-serif',
  mono: '"DM Mono", ui-monospace, monospace',
};
export function defaultAppearance(accent = palettes[0].dark.accent) {
  function mode(name) {
    const { bg, text } = palettes[0][name];
    return {
      bg,
      text,
      accent: accent.toLowerCase() === palettes[0].dark.accent ? palettes[0][name].accent : accent,
      heading: 'inter',
      body: 'inter',
      scale: 100,
      space: 100,
      radius: 9,
      border: 1,
      shadow: 2,
    };
  }
  return { initial: 'dark', dark: mode('dark'), light: mode('light') };
}

function blend(a, b, k) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const x = parseInt(a.slice(i, i + 2), 16);
        const y = parseInt(b.slice(i, i + 2), 16);
        return Math.round(x + (y - x) * k)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

// Adapt text against all surfaces in the same mode. User-selected brand colors
// stay untouched for decoration and can be recovered after a background edit.
export function appearanceColors(spec, mode) {
  const { bg, accent } = spec;
  const ink = contrast('#ffffff', bg, mode) > contrast('#000000', bg, mode) ? '#ffffff' : '#000000';
  const ratio = (color, background) => contrast(color, background, mode);
  const surface = (weight) => {
    const candidate = blend(bg, ink, weight);
    return ratio(ink, candidate) >= 4.5 ? candidate : bg;
  };
  const panel = surface(0.055),
    strip = surface(0.025),
    subtle = surface(0.042);
  const score = (color) =>
    Math.min(...[bg, panel, strip, subtle].map((surface) => ratio(color, surface)));
  function legible(color) {
    if (score(color) >= 4.5) return color;
    for (let i = 1; i < 32; i++) {
      const candidate = blend(color, ink, i / 32);
      if (score(candidate) >= 4.5) return candidate;
    }
    return ink;
  }
  const text = legible(spec.text);
  const hot = legible(accent);
  const colors = {
    bg,
    text,
    panel,
    strip,
    subtle,
    accent,
    hot,
    muted: legible(blend(bg, text, 0.75)),
    dim: legible(blend(bg, text, 0.64)),
    line: blend(bg, text, 0.14),
    outline: blend(bg, text, 0.24),
    'head-bg': bg + 'f2',
    soft: hot + '1a',
    hover: text + '12',
    grid: hot + '13',
    selection: hot,
    'on-selection': bg,
    glow: accent + '22',
  };
  return {
    colors,
    ratio: Math.min(score(text), score(hot)),
    adjusted: text !== spec.text || hot !== accent,
  };
}

export function appearanceStyle(spec, mode) {
  const { colors } = appearanceColors(spec, mode);
  const vars = Object.entries(colors)
    .map(([key, value]) => '--' + key + ':' + value)
    .join(';');
  const depth = spec.shadow;
  const shadow = depth
    ? '0 ' +
      depth * 5 +
      'px ' +
      depth * 14 +
      'px -' +
      depth * 4 +
      'px rgb(0 0 0 / ' +
      (mode === 'dark' ? 0.15 : 0.055) * depth +
      ')'
    : 'none';
  return (
    vars +
    ';--radius:' +
    spec.radius +
    'px;--section-scale:' +
    spec.space / 100 +
    ';--page-border:' +
    spec.border +
    'px;--page-shadow:' +
    shadow +
    ';--page-heading:' +
    typefaces[spec.heading] +
    ';font-family:' +
    typefaces[spec.body] +
    ';font-size:' +
    spec.scale +
    '%'
  );
}
export function modeCSS(spec, mode) {
  return ':root[data-theme="' + mode + '"]{' + appearanceStyle(spec, mode) + '}';
}

// The same two CSS rules are used by the public page, the preview and MDX
// editor. Changing modes therefore works without a repaint or a network call.
export function applyAppearance(doc, page) {
  const root = doc.documentElement;
  if (!root || !doc.head) return;
  let style = doc.getElementById('portfolio-appearance');
  if (!page.appearance) {
    style?.remove();
    root.removeAttribute('data-styled');
    root.style.setProperty('--accent', page.accent);
    if (root.dataset.theme === 'light') root.style.removeProperty('--hot');
    else root.style.setProperty('--hot', page.accent);
    return;
  }
  root.style.removeProperty('--accent');
  root.style.removeProperty('--hot');
  root.dataset.styled = '';
  if (!style) {
    style = doc.createElement('style');
    style.id = 'portfolio-appearance';
    doc.head.append(style);
  }
  write(style, modeCSS(page.appearance.dark, 'dark') + modeCSS(page.appearance.light, 'light'));
  const mode = root.dataset.theme === 'light' ? 'light' : 'dark';
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', page.appearance[mode].bg);
}

function initialMode(doc, appearance) {
  // Boot already resolved the visitor's choice against this edition.
  if (doc.documentElement.dataset.siteTheme === appearance.initial) return;
  const mode = appearance.initial;
  doc.documentElement.dataset.theme = mode;
  const button = doc.querySelector('.theme-button');
  if (button)
    button.setAttribute(
      'aria-label',
      mode === 'light' ? button.dataset.dark : button.dataset.light,
    );
}

// The two-column presentation is preserved at either edge. Placing the
// project among text blocks switches to one column in reading order.
export function introPosition(blocks) {
  const visible = blocks.filter((block) => !block.hidden);
  const index = visible.findIndex((block) => block.id === 'feature');
  if (index === -1) return '';
  if (visible.length === 1) return 'only';
  if (index === 0) return 'start';
  return index === visible.length - 1 ? '' : 'inline';
}

function arrangeIntro(home, page) {
  home.id = 'intro';
  const inner = home.querySelector('.hero-inner');
  const copy = home.querySelector('.hero-copy');
  if (!inner || !copy) return;
  const nodes = {
    role: copy.querySelector('.eyebrow'),
    name: copy.querySelector('#name'),
    bio: copy.querySelector('.intro'),
    actions: copy.querySelector('.actions'),
    location: copy.querySelector('.location'),
    feature: inner.querySelector('.hero-project'),
  };
  for (const [id, node] of Object.entries(nodes)) if (node) node.dataset.introBlock = id;
  if (!page.introBlocks) return;
  for (const block of page.introBlocks) {
    if (!block.id.startsWith('note-')) continue;
    const node =
      copy.querySelector('[data-intro-block="' + block.id + '"]') ||
      home.ownerDocument.createElement('p');
    node.className = 'intro-text';
    node.dir = 'auto';
    node.dataset.introBlock = block.id;
    node.textContent = block.text || '';
    nodes[block.id] = node;
  }
  const blocks = page.introBlocks.map(({ id, hidden }) => {
    const node = nodes[id];
    if (node && id !== 'location') node.hidden = !!hidden || (id === 'feature' && node.hidden);
    return { id, hidden: !node || node.hidden };
  });
  const position = introPosition(blocks);
  inner.dataset.featurePosition = position;
  inner.classList.toggle('no-player', !nodes.feature || nodes.feature.hidden);
  copy.hidden = !blocks.some((block) => block.id !== 'feature' && !block.hidden);
  if (nodes.name?.hidden) home.removeAttribute('aria-labelledby');
  else if (nodes.name) home.setAttribute('aria-labelledby', 'name');
  if (copy.hidden && (!nodes.feature || nodes.feature.hidden)) home.hidden = true;
  for (const { id } of blocks) {
    const node = nodes[id];
    if (!node) continue;
    if (id !== 'feature' || position === 'inline') copy.append(node);
    else if (position === 'start') copy.before(node);
    else copy.after(node);
  }
}

function audioSlot(node) {
  return node.classList.contains('hero') ? 'home' : node.id;
}

function arrangeSections(doc, page) {
  const home = doc.querySelector('main > .hero');
  const hidden = new Set(page.sections?.filter((item) => item.hidden).map((item) => item.id));
  if (hidden.has('portfolio')) {
    const feature = doc.querySelector('.hero-project');
    if (feature) feature.hidden = true;
    doc.querySelector('.hero-inner')?.classList.add('no-player');
  }
  if (home) arrangeIntro(home, page);
  if (!page.sections) return;
  // Old releases left the introduction outside the customizable section order.
  const sections = page.sections.some((item) => item.id === 'intro')
    ? page.sections
    : [{ id: 'intro' }, ...page.sections];
  let last;
  for (const { id, title, body, hidden: hide } of sections) {
    if (!home) continue;
    let section = doc.getElementById(id);
    if (id.startsWith('text-') && !hide) {
      if (!section) {
        section = doc.createElement('section');
        section.id = id;
        section.className = 'section studio-text-section';
        const wrap = doc.createElement('div');
        wrap.className = 'wrap';
        const heading = doc.createElement('h2');
        heading.id = id + '-title';
        const text = doc.createElement('p');
        for (const node of [heading, text]) node.dir = 'auto';
        wrap.append(heading, text);
        section.append(wrap);
        section.setAttribute('aria-labelledby', heading.id);
      }
      write(section.querySelector('h2'), title);
      write(section.querySelector('p'), body);
    }
    if (!section) continue;
    if (title && !id.startsWith('text-')) {
      const h = section.querySelector('h2');
      if (h) h.replaceChildren(...h.querySelectorAll(':scope > svg'), title);
    }
    if (hide) section.hidden = true;
    const main = home.parentElement;
    const next = last ? last.nextElementSibling : main.firstElementChild;
    if (next !== section) main.insertBefore(section, next);
    last = section;
  }
  for (const nav of all(doc, 'header nav, #navigation nav')) {
    const links = all(nav, 'a');
    let prev = links.find((link) => link.hash === '#home');
    for (const { id, hidden } of page.sections) {
      const link = links.find((link) => link.hash === '#' + id);
      if (!link) continue;
      if (hidden) link.hidden = true;
      if (prev && prev.parentNode === link.parentNode && prev.nextElementSibling !== link)
        prev.after(link);
      prev = link;
    }
  }
  if (hidden.has('contact')) {
    doc.querySelector('#reach')?.remove();
    for (const link of all(doc, 'a[data-dialog="reach"]')) link.hidden = true;
  }
  if (home && !sections.some((item) => item.id === 'demo')) {
    const audio = doc.querySelector('main > .sample-demo');
    const slot = audioSlots(doc).find(
      (node) => audioSlot(node) === (page.webAudio?.after || 'portfolio'),
    );
    if (audio && slot && slot.nextElementSibling !== audio) slot.after(audio);
  }
}

export function applyPage(
  doc,
  page,
  posts,
  path,
  preview = false,
  previewPost = null,
  rich,
  origin = '',
) {
  const q = (s) => doc.querySelector(s);
  const lang = page.lang;
  const audio = q('main > .sample-demo');
  if (audio) audio.id = 'demo';
  if (audio && page.webAudio) {
    if (page.webAudio.hidden) {
      audio.remove();
      q('body > #source')?.remove();
    } else {
      applyAudio(audio, page.webAudio);
      const slot = audioSlots(doc).find((node) => audioSlot(node) === page.webAudio.after);
      if (
        !page.sections?.some((item) => item.id === 'demo') &&
        slot &&
        slot.nextElementSibling !== audio
      )
        slot.after(audio);
    }
  }
  const root = '/' + lang + '/';
  const listing = ['experience', 'portfolio', 'blog'].find((id) => path === root + id + '/');
  if (listing) listingHeader(doc, page.listings?.[listing], preview);
  if (!preview && page.appearance) initialMode(doc, page.appearance);
  applyAppearance(doc, page);
  for (const key of Object.keys(profileFields)) applyField(doc, page, key, preview);
  applyField(doc, page, 'email');
  const stack = q('.technologies');
  if (stack) {
    const items = all(stack, 'li');
    stack.replaceChildren(
      ...page.skills.map((skill, index) => {
        const item = items.find((n) => n.textContent.trim() === skill);
        const symbol = page.skillIcons?.[index];
        if (item && !symbol) return item.cloneNode(true);
        const li = doc.createElement('li');
        const label = doc.createElement('bdi');
        label.textContent = skill;
        li.append(skillIcon(doc, skill, symbol), label);
        return li;
      }),
    );
    stack.parentElement.hidden = !page.skills.length;
  }
  renderJobs(doc, page.jobs, preview, page.projects);
  // Removing the final row must not leave dead links or template content.
  for (const [id, rows] of [
    ['experience', page.jobs],
    ['portfolio', page.projects],
  ]) {
    if (!rows || rows.length) continue;
    const section = doc.getElementById(id);
    if (section) section.hidden = true;
    for (const link of all(doc, 'nav a, .list-back')) {
      const href = link.getAttribute('href');
      if (href === '#' + id || href === root + '#' + id || href === root + id + '/') {
        if (link.classList.contains('list-back')) link.href = root;
        else link.hidden = true;
      }
    }
  }
  const art = (node, p) => {
    if (!node) return;
    if (p.image || p.cover) {
      const img = doc.createElement('img');
      img.src = p.image || origin + p.cover;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      node.replaceChildren(img);
    } else {
      const label = node.querySelector('.art-title');
      if (label)
        for (const child of label.childNodes)
          if (child.nodeType === 3 && child.textContent.trim()) child.textContent = p.title;
    }
  };
  const list = q('#portfolio .story-list') || (path === root + 'portfolio/' ? q('#results') : null);
  const cards = list ? all(list, '.story') : [];
  const site = origin || location.origin;
  const projectPath = (p) => {
    const slug = pageSlug(p, site, lang);
    return slug ? root + 'portfolio/' + slug + '/' : p.id ? projectLink(p, lang) : null;
  };
  const cardFor = (p) =>
    cards.find(
      (c) =>
        (c.getAttribute('href') ||
          c.querySelector(':scope > :is(h2,h3) > .card-link')?.getAttribute('href')) ===
        projectPath(p),
    );
  function projectVisual(node, project, target, index) {
    node.dataset.cardMotion = page.motion === false ? 'none' : project?.cardMotion || 'auto';
    const block = project?.cardBlock;
    const panel = node.querySelector(':scope > .art, :scope > .card-block');
    if (
      !panel ||
      !block?.mdx ||
      ![block.title, block.description, block.body].some((value) => value?.trim())
    )
      return node;
    // Interactive controls cannot be descendants of the project link.
    const article = doc.createElement('article');
    for (const attr of node.attributes)
      if (attr.name !== 'href') article.setAttribute(attr.name, attr.value);
    article.append(...node.childNodes);
    node.replaceWith(article);
    const host = doc.createElement('div');
    host.className = 'card-block prose';
    host.dir = 'auto';
    if (rich?.renderBody) {
      try {
        if (block.body?.trim()) rich.renderBody(host, block, site);
        for (const el of all(host, '[id^="story-heading-"]')) el.id = 'card-' + index + '-' + el.id;
        for (const el of all(host, 'a[href^="#story-heading-"]'))
          el.setAttribute('href', '#card-' + index + '-' + el.getAttribute('href').slice(1));
      } catch {
        host.textContent = project.title;
      }
    } else if (!panel.classList.contains('card-block') && block.body?.trim()) {
      host.textContent = project.title;
    }
    if (rich?.renderBody || !panel.classList.contains('card-block')) {
      for (const [tag, text] of [
        ['p', block.description],
        ['h3', block.title],
      ]) {
        if (!text?.trim()) continue;
        const label = doc.createElement(tag);
        label.textContent = text;
        host.prepend(label);
      }
      panel.replaceWith(host);
    }
    if (target) {
      const link = doc.createElement('a');
      link.className = 'card-link';
      link.setAttribute('href', target);
      if (index === 'hero') {
        const action = article.querySelector(
          ':scope > div:last-child > :is(span,a.card-link):last-child',
        );
        if (action) {
          link.append(...action.childNodes);
          action.replaceWith(link);
        } else {
          link.textContent = project.title;
          article.append(link);
        }
      } else {
        link.textContent = project.title;
        const heading = article.querySelector(':scope > :is(h2,h3)');
        if (heading) heading.replaceChildren(link);
        else article.append(link);
      }
    }
    return article;
  }
  const cover = (node, source, project) => {
    const target = node.querySelector(':scope > .art, :scope > .card-block');
    if (!target) return;
    const panel =
      source?.querySelector(':scope > .art')?.cloneNode(true) || doc.createElement('div');
    if (!panel.classList.contains('art')) {
      panel.className = 'art';
      panel.setAttribute('aria-hidden', 'true');
      const label = doc.createElement('span');
      label.className = 'art-title';
      label.dir = 'auto';
      label.textContent = project.title || '';
      panel.append(label);
    }
    art(panel, project);
    target.replaceWith(panel);
  };
  const feature = q('.hero-project');
  const highlights = homeProjects(page.projects, preview);
  const displayedProjects =
    path === root
      ? highlights
      : preview
        ? page.projects
        : page.projects.filter((item) => item.title.trim());
  const first = highlights[0];
  if (feature && preview) feature.dataset.project = String(page.projects.indexOf(first));
  const keepCase =
    feature?.hasAttribute('data-case-feature') &&
    first?.page === 'neon' &&
    !page.image &&
    !first?.cardBlock &&
    !first.image;
  if (keepCase) write(feature.querySelector('bdi'), first.title);
  if (feature && !keepCase) {
    feature.removeAttribute('data-case-feature');
    feature.hidden = !first && !page.image;
    feature.closest('.hero-inner')?.classList.toggle('no-player', feature.hidden);
    const caption = feature.querySelector(':scope > div:last-child:not(.art)');
    if (caption) caption.hidden = !first;
    write(caption?.querySelector('bdi'), first?.title || '');
    const target = first && projectLink(first, lang);
    const action = caption?.querySelector(':scope > :is(span,a.card-link):last-child');
    if (action) action.hidden = !target;
    if (target) feature.href = target;
    else feature.removeAttribute('href');
    if (!first?.cardBlock?.body?.trim())
      cover(feature, first && cardFor(first), { ...first, image: page.image || first?.image });
    const img = feature.querySelector('.art img');
    if (img) img.loading = 'eager';
    projectVisual(feature, first, target, 'hero');
  }
  if (cards.length) {
    list.replaceChildren(
      ...displayedProjects.map((p, i) => {
        const target = projectLink(p, lang);
        const old = cardFor(p);
        const node = (old || cards[0]).cloneNode(true);
        if (!old) {
          node.querySelector('.byline')?.remove();
          node.querySelector('.story-tags')?.remove();
          node.dataset.tags = '[]';
          cover(node, null, p);
        } else art(node.querySelector('.art'), p);
        if (target) node.href = target;
        else node.removeAttribute('href');
        write(node.querySelector(':scope > :is(h2,h3)'), p.title);
        write(node.querySelector(':scope > p'), p.description);
        if (p.stack !== undefined) {
          node.querySelector('.story-tags')?.remove();
          const tags = stackTags(p);
          node.dataset.tags = JSON.stringify(tags);
          if (tags.length) {
            const el = elementFactory(doc);
            node.append(
              el(
                'span',
                { class: 'story-tags' },
                tags.map((tag) => el('bdi', {}, [tag])),
              ),
            );
          }
        }
        if (preview) node.dataset.project = String(page.projects.indexOf(p));
        return projectVisual(node, p, target, i);
      }),
    );
  }
  const entries = (posts || [])
    .filter(
      (p) => !p.standalone && p.lang === lang && (!p.draft || (preview && listing === 'blog')),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  function dateLabel(node, date) {
    if (!node || node.dateTime === date || !Number.isFinite(Date.parse(date))) return;
    node.dateTime = date;
    write(
      node,
      new Intl.DateTimeFormat(lang, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
        calendar: 'gregory',
      }).format(new Date(date)),
    );
  }
  const blog = q('#blog .story-list') || (path === root + 'blog/' ? q('#results') : null);
  if (blog)
    for (const entry of [...entries].reverse()) {
      const link = articleLink(entry);
      const old = all(blog, '.story').find((c) => c.getAttribute('href') === link);
      const card = old || doc.createElement('a');
      if (!old) {
        card.className = 'story';
        card.dataset.tags = '[]';
        card.href = link;
        for (const tag of ['time', q('#results') ? 'h2' : 'h3', 'p'])
          card.append(doc.createElement(tag));
        blog.prepend(card);
      }
      if (preview && listing === 'blog' && entry.draft) card.dataset.draft = 'true';
      else delete card.dataset.draft;
      dateLabel(card.querySelector('time'), entry.date);
      write(card.querySelector('h2,h3'), entry.title);
      write(
        card.querySelector('p'),
        entry.description ?? (entry.body || '').replace(/<[^>]*>|[#*`]/g, '').slice(0, 140),
      );
    }
  if (blog && page.listings?.blog?.order?.length) {
    const ordered = orderBlogCards(all(blog, '.story'), page.listings.blog.order, (card) =>
      card.getAttribute('href'),
    );
    blog.append(...ordered);
  }
  if (blog && path === root) for (const extra of all(blog, '.story').slice(3)) extra.remove();
  const params = new URLSearchParams(location.search);
  const project =
    path.startsWith(root + 'portfolio/') && page.projects.find((p) => projectPath(p) === path);
  const article = path.startsWith(root + 'pages/')
    ? posts?.find((p) => p.standalone && !p.draft && articleLink(p) === path)
    : entries.find((p) => path === articleLink(p));
  const detail = project || article;
  const paintBody = (body, item) => {
    if (!body) return;
    body.lang = lang;
    body.dir = doc.documentElement.dir || 'auto';
    if (rich && item.mdx) rich.renderBody(body, item, origin);
    else write(body, item.body);
  };
  if (q('[data-studio-experience]')) {
    const job = page.jobs?.find((j) => j.slug && path === root + 'experience/' + j.slug + '/');
    if (job?.body) paintBody(q('.prose'), job);
    q('[data-case-links]')?.remove();
    const links = relatedProjects(elementFactory(doc), page.projects, job, lang);
    if (links) q('[data-studio-experience]').append(links);
  }
  if (detail && q('#entry-title')) {
    write(q('#entry-title'), detail.title);
    write(q('.deck'), detail.description);
    if (project) {
      art(q('.reading > .art'), project);
      q('[data-project-meta]')?.remove();
      const meta = projectMeta(elementFactory(doc), page.jobs, project, lang);
      if (meta) (q('.deck') || q('#entry-title')).after(meta);
      const external = externalURL(project.url);
      if (
        project.page &&
        external &&
        !q('[data-project-url]') &&
        pageSlug({ url: project.url }, site, lang) !== project.page
      ) {
        const link = doc.createElement('a');
        link.className = 'button secondary';
        link.href = project.url;
        link.rel = 'noopener noreferrer';
        link.textContent = external.hostname + ' ↗';
        q('.deck')?.after(link);
      }
    }
    if (article) {
      dateLabel(q('.entry-top time'), article.date);
    }
    if (detail.blockPreviews) {
      for (const el of all(doc, '.reading > .workshop, .reading > #source, .reading > .ws-links'))
        el.remove();
    }
    if (detail.body !== undefined) paintBody(q('.prose'), detail);
    doc.title = detail.seo?.title?.trim() || detail.title + ' — ' + page.name;
    const meta = q('meta[name="description"]');
    if (meta && (detail.seo?.description?.trim() || detail.description))
      meta.content = detail.seo?.description?.trim() || detail.description;
  }
  const next = q('.sibling');
  if (next) {
    const href = next.getAttribute('href');
    const sibling =
      entries.find((p) => articleLink(p) === href) ||
      page.projects.find((p) => projectPath(p) === href);
    if (sibling) write(next.querySelector('bdi'), sibling.title);
  }
  const portfolio = path === root + 'portfolio/';
  const selected = preview
    ? previewPost
    : portfolio
      ? page.projects.find((p) => p.id && p.id === params.get('project'))
      : entries.find((p) => !p.page && p.slug === params.get('post'));
  if (selected && (portfolio || path === root + 'blog/') && q('.listing')) {
    const pane = q('.listing');
    const back = doc.createElement('a');
    back.className = 'list-back';
    back.href = selected.standalone ? root : root + (portfolio ? 'portfolio/' : 'blog/');
    back.textContent =
      '← ' +
      (selected.standalone
        ? q('a[href="/' + lang + '/#home"]')?.textContent || page.name
        : q('#list-title')?.textContent || (portfolio ? page.labels.projects : 'Blog'));
    const title = doc.createElement('h1');
    title.id = 'list-title';
    title.textContent = selected.title;
    const body = doc.createElement('div');
    body.className = 'prose';
    paintBody(body, selected);
    const top = doc.createElement('div');
    top.className = 'entry-top';
    top.append(back);
    if (!portfolio && !selected.standalone && selected.date) {
      const time = doc.createElement('time');
      time.className = 'byline';
      dateLabel(time, selected.date);
      top.append(time);
    }
    pane.replaceChildren(top, title);
    if (selected.description) {
      const deck = doc.createElement('p');
      deck.className = 'deck';
      deck.textContent = selected.description;
      pane.append(deck);
    }
    if (portfolio) {
      const meta = projectMeta(elementFactory(doc), page.jobs, selected, lang);
      if (meta) pane.append(meta);
    }
    if (portfolio && externalURL(selected.url)) {
      const link = doc.createElement('a');
      link.className = 'button secondary';
      link.href = selected.url;
      link.rel = 'noopener noreferrer';
      link.textContent = new URL(selected.url).hostname + ' ↗';
      pane.append(link);
    }
    if (portfolio && selected.image) {
      const cover = doc.createElement('div');
      cover.className = 'art';
      art(cover, selected);
      pane.append(cover);
    }
    pane.append(body);
    pane.classList.add('live-article');
    doc.title = selected.title + ' — ' + page.name;
  }
  arrangeSections(doc, page);
  if (rich && q('main > .hero'))
    for (const { id, hidden, content } of page.sections || []) {
      if (!content || hidden) continue;
      const slot = doc.getElementById(id);
      if (!slot) continue;
      slot.className = 'section wrap studio-component';
      slot.removeAttribute('aria-labelledby');
      slot.replaceChildren();
      if (id === 'demo') q('body > #source')?.remove();
      for (const [tag, value] of [
        ['h2', content.title],
        ['p', content.description],
      ]) {
        if (!value) continue;
        const node = doc.createElement(tag);
        node.dir = 'auto';
        node.textContent = value;
        slot.append(node);
      }
      const body = doc.createElement('div');
      body.className = 'prose component-body';
      slot.append(body);
      rich.renderBody(body, content, origin);
    }
  applyLabels(doc, page.uiText);
}

// The editor, server and hydrated page all use the same portrait markup.
const faceCSS = `
@media screen{
.biography:has(.studio-face){display:grid;grid-template-columns:clamp(165px,17vw,240px) minmax(0,1.2fr) minmax(0,1fr);gap:clamp(35px,4vw,72px);align-items:start}
@media(max-width:1100px){.biography:has(.studio-face){grid-template-columns:clamp(155px,24vw,215px) minmax(0,1fr);column-gap:7%;row-gap:38px}.biography:has(.studio-face) .credentials{grid-column:1/-1}}
@media(max-width:680px){.biography:has(.studio-face){grid-template-columns:minmax(0,1fr);gap:0}.biography:has(.studio-face) .bio{display:contents}.biography:has(.studio-face) h2{grid-row:1}.biography .studio-face{width:min(62%,200px);margin:46px auto 14px}.biography:has(.studio-face) .credentials{margin-top:2rem}}
}
.studio-face{--glow:var(--accent,#ff7838);direction:ltr;display:block;position:relative;isolation:isolate;align-self:center;width:100%;aspect-ratio:1;border-radius:23%;border:0;padding:0;background:transparent;box-shadow:0 12px 32px #0002;container-type:inline-size}
.studio-face img{position:absolute;inset:0;width:100%;height:100%;display:block;border-radius:inherit;object-fit:cover;object-position:center;pointer-events:none}
.studio-face:focus-visible{outline:3px solid var(--glow);outline-offset:9px}
.studio-face i,.studio-face span,.studio-face b{pointer-events:none;position:absolute;display:block;font:600 13px/1.2 ui-monospace,monospace;z-index:1}
.studio-face i{inset:-4px;border:2px solid var(--glow);border-radius:inherit}
.studio-face span{bottom:100%;left:5%;padding:6px 9px;color:white;white-space:nowrap;background:#18181c;border:1px solid var(--glow);border-radius:8px 8px 0 0;opacity:0}
.studio-face b{right:-4%;bottom:4%;width:24%;aspect-ratio:1;display:grid;place-items:center;font-size:10cqi;border-radius:35%;box-shadow:0 5px 14px #0004;background:#191921;color:#ff955d;border:1px solid #ffffff35}
.studio-face:is([data-over],[aria-pressed=true]){box-shadow:0 0 32px color-mix(in srgb,var(--glow) 42%,transparent)}
.studio-face[data-fx=inspect]:is([data-over],[aria-pressed=true]) i{border-radius:0;border-width:1px;background:radial-gradient(circle at center,#fff 2px,var(--glow) 3px 4px,transparent 5px) -5px -5px / calc(100% + 10px) calc(100% + 10px);background-size:10px 10px;background-repeat:no-repeat}
.studio-face[data-fx=inspect]:is([data-over],[aria-pressed=true]) i:after{content:'';position:absolute;inset:-4px;background:linear-gradient(var(--glow) 0 0) left top,linear-gradient(var(--glow) 0 0) right top,linear-gradient(var(--glow) 0 0) left bottom,linear-gradient(var(--glow) 0 0) right bottom;background-repeat:no-repeat;background-size:8px 8px}
.studio-face[data-fx=inspect]:is([data-over],[aria-pressed=true]) span{opacity:1}
.studio-face[data-fx=inspect]:is([data-over],[aria-pressed=true]) b{transform:translate(12%,-265%) rotate(-10deg)}
.studio-face[data-fx=inspect]:is([data-over],[aria-pressed=true]):after{content:'';position:absolute;bottom:9%;right:9%;width:13%;height:14%;background:var(--glow);clip-path:polygon(0 0,100% 56%,52% 62%,31% 100%);filter:drop-shadow(0 0 4px #fff)}
.studio-face[data-fx=orbit]{border-radius:50%;--glow:#9b81ff}
.studio-face[data-fx=orbit] i{inset:-6%;border:1px solid #a591ffaa}
.studio-face[data-fx=orbit] i:after,.studio-face[data-fx=orbit] i:before{content:'';position:absolute;top:46%;left:-4%;width:8%;aspect-ratio:1;background:radial-gradient(circle at 32% 28%,white,#c297ff 30%,#7152da 75%);border-radius:50%;box-shadow:0 0 12px #9062ff}
.studio-face[data-fx=orbit] i:after{left:97%;top:47%;width:6%;background:#55dfff}
.studio-face[data-fx=orbit] b{border-radius:50%;color:#c7aeff}
.studio-face[data-fx=prism] i{border:0;z-index:-1;inset:-3%;overflow:hidden}
.studio-face[data-fx=prism] i:before{content:'';position:absolute;inset:-30%;background:conic-gradient(#fc458e,#9b51ff,#53dfff,#73ffd3,#ffe266,#fc458e)}
.studio-face[data-fx=prism] b{color:#55f8dc}
.studio-face[data-fx=pixel]{border-radius:9%;--glow:#23da9b}
.studio-face[data-fx=pixel] i{border-style:dashed}
.studio-face[data-fx=pixel] b{color:#63ffaf;border-radius:5px}
.studio-face[data-fx=pixel]:is([data-over],[aria-pressed=true]) i:before{content:'';position:absolute;inset:0;border-radius:inherit;background:repeating-linear-gradient(#00362922 0 1px,transparent 1px 5px),linear-gradient(transparent 40%,#50ffca66 50%,transparent 60%) 0 50%/100% 200%}
@media(prefers-reduced-motion:no-preference){
.studio-face:not([data-fx=none]){transform:perspective(800px) rotateX(var(--pitch,0deg)) rotateY(var(--yaw,0deg));transition:transform .18s,box-shadow .3s}
.studio-face b,.studio-face span,.studio-face i{transition:transform .45s cubic-bezier(.2,.85,.25,1.18),opacity .25s,border-radius .32s}
.studio-face[data-fx=orbit]:is([data-over],[aria-pressed=true]) i,.studio-face[data-fx=prism]:is([data-over],[aria-pressed=true]) i:before{animation:face-orbit 2.3s ease-in-out 2}
.studio-face[data-fx=pixel]:is([data-over],[aria-pressed=true]) i:before{animation:face-scan 1.3s steps(24) 3}
.studio-face[data-fx=prism]:is([data-over],[aria-pressed=true]) b{transform:rotate(15deg) scale(1.15)}
}
@keyframes face-orbit{to{transform:rotate(360deg)}}
@keyframes face-scan{from{background-position:0 0,0 100%}to{background-position:0 0,0 0}}
@media print{.studio-face{display:none}}
`;
export function faceMarkup(config, name, original, label) {
  const src = config.src === 'original' ? original : config.src;
  if (
    !src ||
    (config.src !== 'original' &&
      !/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(src))
  )
    return '';
  const effect = ['inspect', 'orbit', 'prism', 'pixel'].includes(config.effect)
    ? config.effect
    : 'none';
  const escape = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const interactive = effect !== 'none';
  const tag = interactive ? 'button' : 'div';
  const symbol = { inspect: '&lt;/&gt;', orbit: '✦', prism: '✧', pixel: '&gt;_' }[effect];
  return `<style data-face-css>${faceCSS}</style><${tag} class="studio-face" data-fx="${effect}" ${interactive ? 'type="button" aria-pressed="false" aria-label="' + escape(label || name || 'Profile') + '"' : ''}><img width="480" height="480" loading="lazy" decoding="async" alt="${escape(name)}" src="${escape(src)}">${interactive ? `<i aria-hidden="true"></i><span aria-hidden="true">&lt;${escape(name.trim().split(/\s+/)[0].slice(0, 12) || 'Profile')} /&gt;</span><b aria-hidden="true">${symbol}</b>` : ''}</${tag}>`;
}
export function bindFace(node) {
  if (!node?.matches('button.studio-face')) return;
  const clear = () => {
    delete node.dataset.over;
    node.style.removeProperty('--pitch');
    node.style.removeProperty('--yaw');
  };
  node.onpointermove = (e) => {
    if (e.pointerType !== 'mouse' || node.getAttribute('aria-pressed') === 'true') return;
    node.dataset.over = '';
    if (node.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const r = node.getBoundingClientRect();
    node.style.setProperty('--pitch', ((e.clientY - r.top) / r.height - 0.5) * -13 + 'deg');
    node.style.setProperty('--yaw', ((e.clientX - r.left) / r.width - 0.5) * 13 + 'deg');
  };
  node.onpointerleave = clear;
  node.onpointercancel = clear;
  node.onclick = () => {
    clear();
    node.setAttribute('aria-pressed', String(node.getAttribute('aria-pressed') !== 'true'));
  };
  node.onkeydown = (e) => {
    if (e.key === 'Escape') {
      clear();
      node.setAttribute('aria-pressed', 'false');
    }
  };
}
export function applyPortrait(doc, page, config) {
  const box = doc.querySelector('#about .biography');
  if (!box || !config) return;
  const old = box.querySelector('.dev-photo');
  const original = old?.querySelector('img')?.getAttribute('src') || box.dataset.originalPhoto;
  if (original) box.dataset.originalPhoto = original;
  box.querySelectorAll('.dev-photo,.studio-face,[data-face-css]').forEach((n) => n.remove());
  if (page.sections?.some((x) => x.id === 'about' && x.hidden)) return;
  box.insertAdjacentHTML(
    'afterbegin',
    faceMarkup(config, page.name, original, faceLabel(page.lang, page.name)),
  );
}
export function faceLabel(lang, name) {
  const labels = {
    en: 'Portrait effect',
    'pt-BR': 'Efeito da foto',
    es: 'Efecto de la foto',
    fr: 'Effet du portrait',
    de: 'Porträteffekt',
    it: 'Effetto ritratto',
    nl: 'Portreteffect',
    pl: 'Efekt portretu',
    sv: 'Porträtteffekt',
    nb: 'Portretteffekt',
    da: 'Portræteffekt',
    fi: 'Kuvatehoste',
    cs: 'Efekt portrétu',
    ro: 'Efect portret',
    uk: 'Ефект портрета',
    ru: 'Эффект портрета',
    tr: 'Portre efekti',
    ar: 'تأثير الصورة',
    fa: 'جلوه عکس',
    he: 'אפקט תמונה',
    hi: 'फ़ोटो प्रभाव',
    bn: 'ছবির ইফেক্ট',
    ja: '写真の効果',
    ko: '사진 효과',
    'zh-CN': '照片效果',
    'zh-TW': '相片效果',
    id: 'Efek foto',
    ms: 'Kesan gambar',
    th: 'เอฟเฟกต์รูปภาพ',
    vi: 'Hiệu ứng ảnh',
  };
  return (labels[lang] || labels.en) + ' · ' + name;
}
