import {
  parse,
  splitListItem,
  blockKinds,
  blockUrl,
  portfolioNode,
  readPortfolio,
  updateContents,
  highlight,
  previewNode,
  readPreview,
  mountPreview,
  previewTypes,
  previewTemplates,
  paragraph,
  renderNode,
  renderBody,
  joinBlocks,
  blockUnits,
  safeTarget,
  mountLabs,
} from './rich.js';
import { readImage, audioLimits } from './state.js';
import { audioDefaults, applyAudio } from './native.js';

function accentControl(parent, t, current, fallback, onInput) {
  const row = el(parent, 'div', 'block-accent');
  const label = el(row, 'label', '', t('Accent color', 'Cor de destaque'));
  const input = el(label, 'input');
  input.type = 'color';
  input.dataset.audioField = 'accent';
  input.value = current || fallback;
  const reset = btn(row, t('Reset color', 'Restaurar cor'), () => {
    input.value = fallback;
    reset.disabled = true;
    onInput(undefined, input);
  });
  reset.disabled = !current;
  input.oninput = () => {
    reset.disabled = false;
    onInput(input.value, input);
  };
}

export function audioFields(parent, t, values, onInput, includeTitle = false) {
  const fields = el(parent, 'div', 'audio-fields');
  const inputs = {};
  for (const [key, label] of [
    ['caption', t('Label above the title', 'Texto acima do título')],
    ...(includeTitle ? [['title', t('Title', 'Título')]] : []),
    ['address', t('Player header', 'Cabeçalho do player')],
    ['artist', t('Artist', 'Artista')],
    ...[1, 2, 3].map((i) => ['track' + i, t('Track ', 'Faixa ') + i]),
  ]) {
    const input = el(el(fields, 'label', '', label), 'input');
    input.type = 'text';
    input.maxLength = audioLimits[key];
    input.value = values[key] || '';
    input.dataset.audioField = key;
    input.oninput = () => onInput?.(key, input.value, input);
    inputs[key] = input;
  }
  let accent = values.accent;
  accentControl(fields, t, accent, '#ff743d', (value, input) => {
    accent = value;
    onInput?.('accent', value, input);
  });
  return {
    fields,
    inputs,
    read: () => ({
      ...Object.fromEntries(
        Object.entries(inputs).map(([key, input]) => [key, input.value.trim()]),
      ),
      ...(accent ? { accent } : {}),
    }),
  };
}

function el(parent, tag, css = '', text) {
  const node = parent.ownerDocument.createElement(tag);
  node.className = css;
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}
function btn(parent, label, action, css = '', symbol = label) {
  const button = el(parent, 'button', css, symbol);
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.onclick = action;
  return button;
}
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const cell = () => ({ type: 'tableCell', children: [] });
const row = (n = 2) => ({ type: 'tableRow', children: Array.from({ length: n }, cell) });
function make(kind) {
  if (kind === 'text') return paragraph();
  if (/^h[23]$/.test(kind)) return { type: 'heading', depth: Number(kind[1]), children: [] };
  if (kind === 'quote') return { type: 'blockquote', children: [paragraph()] };
  if (['bullet', 'ordered', 'task'].includes(kind))
    return {
      type: 'list',
      ordered: kind === 'ordered',
      start: kind === 'ordered' ? 1 : null,
      spread: false,
      children: [
        {
          type: 'listItem',
          checked: kind === 'task' ? false : null,
          spread: false,
          children: [paragraph()],
        },
      ],
    };
  if (kind === 'rule') return { type: 'thematicBreak' };
  if (kind === 'table')
    return { type: 'table', align: [null, null], children: [row(), row(), row()] };
  if (kind === 'image')
    return { type: 'paragraph', children: [{ type: 'image', alt: '', url: '' }] };
  if (kind === 'code') return { type: 'code', lang: '', value: '' };
  return {
    type: 'mdxJsxFlowElement',
    name: kind,
    attributes: [],
    children: kind === 'Callout' ? [paragraph()] : [],
  };
}
// Read only supported inline formatting. Never save browser-generated HTML.
function inline(root) {
  const children = [];
  for (const child of root.childNodes) {
    if (child.nodeType === 3) {
      if (child.data) children.push({ type: 'text', value: child.data.replace(/\u00a0/g, ' ') });
      continue;
    }
    const tag = child.localName;
    if (!child.textContent && !['br', 'img'].includes(tag) && !child.querySelector('img')) continue;
    const type = {
      b: 'strong',
      strong: 'strong',
      em: 'emphasis',
      i: 'emphasis',
      strike: 'delete',
      s: 'delete',
      del: 'delete',
    }[tag];
    if (tag === 'br') {
      if (child.nextSibling) children.push({ type: 'break' });
    } else if (tag === 'code') children.push({ type: 'inlineCode', value: child.textContent });
    else if (tag === 'img')
      children.push({ type: 'image', url: child.dataset.path, alt: child.alt });
    else if (tag === 'a' && safeTarget(child.getAttribute('href')))
      children.push({ type: 'link', url: child.getAttribute('href'), children: inline(child) });
    else if (type) children.push({ type, children: inline(child) });
    else children.push(...inline(child));
  }
  return children;
}
function caret(field, end = false) {
  if (!field) return;
  field.focus({ preventScroll: true });
  if (field.isContentEditable) {
    const range = field.ownerDocument.createRange();
    range.selectNodeContents(field);
    range.collapse(!end);
    const selection = field.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  if (field.localName === 'textarea')
    field.setSelectionRange(end ? field.value.length : 0, end ? field.value.length : 0);
  field.scrollIntoView({ block: 'nearest' });
}

// The editor owns the controls. The original document supplies the entire page,
// including its responsive layout, typography, theme and optional workshop.
// Only the current Studio tab may transfer private blocks between documents.
let blockClipboard;
export async function compose(options) {
  const { t, loadPage, onClose, origin, lang, kind, theme, setPreviewTheme } = options;
  if (document.getElementById('composer')) return;
  const modal = el(document.body, 'dialog', 'composer');
  modal.id = 'composer';
  modal.setAttribute('aria-label', t('Edit content', 'Editar conteúdo'));
  modal.dataset.theme = theme;
  const waiting = el(modal, 'div', 'doc-loading');
  const message = el(waiting, 'span', '', t('Opening page…', 'Abrindo página…'));
  message.setAttribute('role', 'status');
  btn(waiting, t('Back', 'Voltar'), () => modal.close());
  const iframe = el(modal, 'iframe', 'doc-surface');
  iframe.title = t('Page content', 'Conteúdo da página');
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.hidden = true;
  modal.onclose = () => {
    modal.remove();
    onClose();
  };
  modal.showModal();
  let source;
  try {
    source = await loadPage();
  } catch {
    // A cached catalog can still be edited when a particular route is offline.
    source = document.implementation.createHTMLDocument();
    source.documentElement.lang = lang;
    source.documentElement.dir = ['ar', 'fa', 'he'].includes(lang) ? 'rtl' : 'ltr';
    for (const path of ['/style.css', '/reader.css', '/live.css']) {
      const link = el(source.head, 'link');
      link.rel = 'stylesheet';
      link.href = origin + path;
    }
    const article = el(source.body, 'article', 'reading wrap');
    const head = el(article, 'div', 'measure');
    el(head, 'div', 'section-link', kind);
    el(head, 'h1').id = 'entry-title';
    el(head, 'p', 'deck');
    el(article, 'div', 'prose measure');
  }
  if (!modal.open) return;
  const style = el(source.head, 'link');
  style.rel = 'stylesheet';
  style.href = new URL('./composer.css', import.meta.url).href;
  source.documentElement.dataset.editing = 'true';
  setPreviewTheme(source, theme);
  // Nested workshop previews inherit the same script restrictions.
  for (const node of source.querySelectorAll('iframe')) {
    node.removeAttribute('src');
    node.removeAttribute('srcdoc');
    node.setAttribute('sandbox', 'allow-same-origin');
  }
  iframe.onload = () => {
    if (!modal.open) return;
    iframe.onload = null;
    const doc = iframe.contentDocument;
    if (!doc?.querySelector('.prose')) {
      message.textContent = t('Page unavailable.', 'Página indisponível.');
      return;
    }
    waiting.remove();
    iframe.hidden = false;
    const win = iframe.contentWindow;
    const root = doc.documentElement;
    const toggle = doc.querySelector('.theme-button');
    toggle?.addEventListener('click', () => {
      modal.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      if (!root.classList.contains('reading-doc') && options.chooseSiteTheme)
        options.chooseSiteTheme(doc, modal.dataset.theme);
      else setPreviewTheme(doc, modal.dataset.theme);
    });
    for (const button of doc.querySelectorAll('[data-dialog]'))
      button.addEventListener('click', () =>
        doc.getElementById(button.dataset.dialog)?.showModal(),
      );
    for (const box of doc.querySelectorAll('dialog')) {
      box
        .querySelectorAll('form[method=dialog] button')
        .forEach((button) => (button.onclick = () => box.close()));
      box.onclick = (e) => {
        if (e.target === box) box.close();
      };
    }
    doc.addEventListener('click', (e) => {
      const link = e.target.closest('a');
      if (!link) return;
      e.preventDefault();
      if (
        link.closest('.prose') &&
        !root.classList.contains('reading-doc') &&
        !link.closest('[data-kind=toc]')
      )
        return;
      if (link.hash && link.getAttribute('href')?.startsWith('#')) {
        doc.getElementById(link.hash.slice(1))?.scrollIntoView();
      } else if (link.matches('.section-link,.list-back,.brand,.live-article > a:first-child')) {
        modal.close();
      } else {
        const href = link.getAttribute('href');
        if (href && safeTarget(href))
          window.open(new URL(href, origin).href, '_blank', 'noopener,noreferrer');
      }
    });
    const header = doc.querySelector('header');
    if (header) {
      const meter = el(header, 'div', 'reading-progress');
      const progress = () => {
        const bottom =
          doc.querySelector('.prose').getBoundingClientRect().bottom +
          win.scrollY -
          win.innerHeight;
        meter.style.transform = 'scaleX(' + Math.min(1, win.scrollY / Math.max(bottom, 1)) + ')';
      };
      win.addEventListener('scroll', progress, { passive: true });
    }
    editPage(modal, doc, options);
  };
  iframe.srcdoc = '<!doctype html>' + source.documentElement.outerHTML;
}

function editPage(
  modal,
  doc,
  {
    previewOnly = false,
    experience = false,
    kind,
    t,
    onNavigate,
    collection = experience ? 'experience' : kind === 'Blog' ? 'blog' : 'portfolio',
    collectionLabel = collection === 'blog'
      ? 'Blog'
      : collection === 'experience'
        ? t('Experience', 'Experiências')
        : collection === 'pages'
          ? t('Pages', 'Páginas')
          : t('Projects', 'Projetos'),
    entry,
    origin,
    canAttach,
    onEdit,
    onClose,
    onProperties,
    pickDocumentBlock,
  },
) {
  const win = doc.defaultView;
  const root = doc.documentElement;
  let blocks = parse(entry.body || '', !entry.mdx);
  let media = { ...entry.media };
  let preview = previewOnly,
    active,
    cancelMove,
    menuAnchor,
    selected = 0,
    group;
  const undo = [],
    redo = [];
  const top = el(doc.body, 'div', 'doc-dock');
  top.setAttribute('role', 'group');
  top.setAttribute('aria-label', t('Editor', 'Editor'));
  const tools = el(top, 'div', 'doc-tools');
  const view = btn(
    top,
    t('Preview', 'Prévia'),
    () => {
      // Keep the current passage in view, including when editing far down the page.
      const y = win.scrollY;
      preview = !preview;
      draw();
      win.scrollTo({ top: y, behavior: 'instant' });
    },
    'doc-view',
  );
  btn(top, previewOnly ? t('Back', 'Voltar') : t('Done', 'Concluir'), () => modal.close(), 'main');
  const add = btn(
    tools,
    t('Insert block', 'Inserir bloco'),
    () => menuAt(active || blocks.at(-1), add),
    'doc-insert',
    '＋',
  );
  btn(
    tools,
    t('Insert code', 'Inserir código'),
    () => insert(active || blocks.at(-1), 'code'),
    'doc-code-shortcut',
    '</>',
  );
  const format = (command, label, symbol) => {
    const button = btn(
      tools,
      label,
      () => {
        const sel = doc.getSelection();
        const field =
          sel.anchorNode?.parentElement?.closest('[contenteditable]') || doc.activeElement;
        if (!field?.isContentEditable || !paper.contains(field)) return;
        let url;
        if (command === 'createLink') {
          url = prompt(t('Paste an HTTPS link', 'Cole um link HTTPS'), 'https://');
          if (!url) return;
          if (!safeTarget(url)) {
            warn(t('Check the link.', 'Confira o link.'));
            return;
          }
        }
        doc.execCommand(command, false, url);
      },
      'doc-' + command,
      symbol,
    );
    button.onmousedown = (e) => e.preventDefault();
    if (command !== 'createLink') {
      doc.addEventListener('selectionchange', () => {
        button.setAttribute(
          'aria-pressed',
          String(paper.contains(doc.activeElement) && doc.queryCommandState(command)),
        );
      });
    }
  };
  format('bold', t('Bold', 'Negrito'), 'B');
  format('italic', t('Italic', 'Itálico'), 'I');
  format('createLink', t('Link', 'Link'), '↗');
  const back = btn(tools, t('Undo', 'Desfazer'), () => travel(undo, redo), 'doc-undo', '↶');
  const next = btn(tools, t('Redo', 'Refazer'), () => travel(redo, undo), 'doc-redo', '↷');
  const drawIcon = (button, path) => {
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>';
  };
  drawIcon(
    tools.querySelector('.doc-createLink'),
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  );
  drawIcon(back, 'M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12h-2');
  drawIcon(next, 'M15 4 20 9l-5 5M20 9H10a6 6 0 0 0 0 12h2');
  const jump = btn(
    tools,
    t('Edit text', 'Editar texto'),
    () => {
      const first = paper.querySelector('[contenteditable], textarea');
      first?.focus({ preventScroll: true });
      (first || paper).scrollIntoView({ block: 'start', behavior: 'instant' });
    },
    'doc-jump',
    t('Edit text ↓', 'Editar texto ↓'),
  );
  el(
    tools,
    'small',
    'doc-tip',
    t('Type / on a new line to insert a block', 'Digite / em uma nova linha para inserir um bloco'),
  );
  const saved = el(tools, 'small', 'doc-status');
  saved.setAttribute('role', 'status');
  const status = document.getElementById('status');
  function syncStatus() {
    saved.textContent = status.textContent;
    saved.toggleAttribute('data-error', status.hasAttribute('data-error'));
  }
  const observer = new MutationObserver(syncStatus);
  observer.observe(status, { childList: true, attributes: true, subtree: true });
  syncStatus();
  const notice = el(doc.body, 'div', 'doc-warn');
  notice.setAttribute('role', 'alert');
  function warn(text) {
    notice.textContent = text;
  }
  const paper = doc.querySelector('.prose');
  paper.classList.add('blocks');
  function locateText() {
    const first = paper.querySelector('[contenteditable],textarea');
    const below =
      !!first && first.getBoundingClientRect().top > top.getBoundingClientRect().top - 32;
    jump.hidden = !below;
    tools.classList.toggle('before-content', below);
  }
  const layout = new ResizeObserver(locateText);
  layout.observe(doc.body);
  win.addEventListener('scroll', locateText, { passive: true });
  win.addEventListener('resize', locateText);
  const page = paper.parentElement;
  const title = page.querySelector('#entry-title, #list-title');
  title.classList.add('doc-title');
  title.textContent = entry.title;
  const description = page.querySelector('.deck') || doc.createElement('p');
  if (!description.parentElement) {
    description.className = 'deck';
    title.after(description);
  }
  description.textContent = entry.description || '';
  title.dataset.placeholder = t('Untitled', 'Sem título');
  description.dataset.placeholder = t('Add a summary', 'Escreva um resumo');
  title.dir = description.dir = 'auto';
  let crumb, destination;
  if (onNavigate) {
    const trail = el(page, 'div', 'doc-trail');
    trail.setAttribute('role', 'navigation');
    trail.setAttribute('aria-label', t('Page path', 'Caminho da página'));
    const exit = (route) => {
      destination = route;
      modal.close();
    };
    btn(trail, t('Home', 'Início'), () => exit(''));
    el(trail, 'span', '', '/').setAttribute('aria-hidden', 'true');
    btn(trail, collectionLabel, () => exit(collection));
    el(trail, 'span', '', '/').setAttribute('aria-hidden', 'true');
    crumb = el(trail, 'span', '', title.textContent || title.dataset.placeholder);
    crumb.setAttribute('aria-current', 'page');
    title.before(trail);
  }
  if (onProperties && !previewOnly) {
    const properties = btn(
      page,
      t('Page properties', 'Propriedades da página'),
      () => {
        if (preview) return;
        keepLiteral();
        group = null;
        onProperties();
      },
      'doc-properties',
    );
    properties.setAttribute('aria-haspopup', 'dialog');
    title.before(properties);
    page.addEventListener('click', (event) => {
      if (preview || paper.contains(event.target)) return;
      if (
        event.target.closest(
          '.entry-top time, .measure > img, .reading > .art, .listing > .art, .measure > .art',
        )
      ) {
        event.preventDefault();
        event.stopPropagation();
        properties.click();
      }
    });
  }
  const append = btn(
    page,
    t('Add a block', 'Adicionar bloco'),
    () => menuAt(blocks.at(-1), append),
    'doc-append',
    t('＋  Add a block', '＋  Adicionar bloco'),
  );
  paper.after(append);
  const pop = el(doc.body, 'div', 'doc-menu');
  pop.hidden = true;
  pop.id = 'block-menu';
  pop.setAttribute('role', 'group');
  const choices = [
    ['text', 'T', t('Text', 'Texto'), 'paragraph parágrafo'],
    ['h2', 'H2', t('Heading', 'Título'), 'section seção'],
    ['h3', 'H3', t('Subheading', 'Subtítulo'), 'heading'],
    [
      'LivePreview',
      '◫',
      t('Live preview', 'Prévia ao vivo'),
      'demo exemplo interativo workshop live preview',
    ],
    [
      'WebAudio',
      '♫',
      t('Web Audio demo', 'Demonstração Web Audio'),
      'audio web demo player music música som exemplo',
    ],
    ['MotionLab', '◉', t('Interactive motion', 'Animação interativa'), 'motion lab'],
    ['ButtonLab', 'Aa', t('Interactive button', 'Botão interativo'), 'button lab'],
    ['GridLab', '⊞', t('Interactive grid', 'Grade interativa'), 'grid lab'],
    ['code', '</>', t('Code', 'Código'), 'code snippet syntax destaque highlight'],
    ...Object.entries(blockKinds).map(([key, [en, pt, symbol, terms]]) => [
      key,
      symbol,
      t(en, pt),
      en + ' ' + pt + ' ' + terms,
    ]),
    ['image', '▧', t('Image', 'Imagem'), 'foto upload photo'],
    ['bullet', '•', t('Bulleted list', 'Lista'), 'bullet marcadores'],
    ['ordered', '1.', t('Numbered list', 'Lista numerada'), 'number'],
    ['task', '☑', t('To-do list', 'Lista de tarefas'), 'checklist'],
    ['quote', '❝', t('Quote', 'Citação'), 'quote'],
    ['Callout', '!', t('Callout', 'Destaque'), 'aviso nota'],
    ['table', '▦', t('Table', 'Tabela'), 'table'],
    ['rule', '―', t('Divider', 'Divisor'), 'linha line'],
  ];
  const groups = [
    [
      t('Writing', 'Escrita'),
      ['text', 'h2', 'h3', 'bullet', 'ordered', 'task', 'quote', 'Callout', 'rule'],
    ],
    [
      t('Media and links', 'Mídia e links'),
      ['image', 'gallery', 'carousel', 'compare', 'video', 'demo', 'figma', 'github'],
    ],
    [t('Structure', 'Estrutura'), ['toc', 'columns', 'table', 'timeline', 'metrics', 'accordion']],
    [
      t('Code and interactions', 'Código e interações'),
      [
        'code',
        'terminal',
        'layers',
        'LivePreview',
        'WebAudio',
        'MotionLab',
        'ButtonLab',
        'GridLab',
      ],
    ],
  ];
  const catalog = new Map(choices.map((choice) => [choice[0], choice]));
  const announcement = el(doc.body, 'div', 'doc-announcement');
  announcement.setAttribute('role', 'status');
  function announce(block) {
    announcement.textContent =
      t('Block ', 'Bloco ') + (blocks.indexOf(block) + 1) + t(' of ', ' de ') + blocks.length;
  }
  let previous = {
    body: entry.body || '',
    mdx: !!entry.mdx,
    title: entry.title,
    description: entry.description || '',
    media,
  };
  function availability() {
    back.disabled = !undo.length;
    next.disabled = !redo.length;
  }
  function emit(key) {
    if (crumb && key === title) crumb.textContent = title.textContent || title.dataset.placeholder;
    if (key?.matches?.('h2,h3,h4')) updateContents(paper);
    let body;
    try {
      body = key === title || key === description ? previous.body : joinBlocks(blocks);
    } catch {
      warn(t('Check this block.', 'Confira este bloco.'));
      return;
    }
    if (Object.keys(media).some((key) => !body.includes('](' + key + ')')))
      media = Object.fromEntries(
        Object.entries(media).filter(([key]) => body.includes('](' + key + ')')),
      );
    const current = {
      body,
      mdx: body === previous.body ? previous.mdx : true,
      title: title.textContent,
      description: description.textContent,
      media,
    };
    if (
      body === previous.body &&
      current.title === previous.title &&
      current.description === previous.description &&
      previous.media === media
    )
      return;
    if (!key || group !== key) {
      undo.push(previous);
      if (undo.length > 60) undo.shift();
    }
    redo.length = 0;
    group = key;
    previous = current;
    warn('');
    availability();
    onEdit(current);
  }
  function travel(from, to) {
    if (!from.length || preview) return;
    const index = blocks.indexOf(active);
    const focus = [title, description].includes(doc.activeElement) ? doc.activeElement : null;
    to.push(previous);
    previous = from.pop();
    media = previous.media;
    title.textContent = previous.title;
    if (crumb) crumb.textContent = title.textContent || title.dataset.placeholder;
    description.textContent = previous.description;
    blocks = parse(previous.body, !previous.mdx);
    group = null;
    onEdit(previous);
    draw();
    if (focus) caret(focus, true);
    else if (index >= 0) focusBlock(blocks[Math.min(index, blocks.length - 1)], true);
  }
  for (const field of [title, description]) {
    const limit = field === title ? (experience ? 120 : 140) : experience ? 1200 : 600;
    field.oninput = (e) => {
      if (e.isComposing) return;
      const value = field.textContent.replace(/[\r\n]+/g, ' ').slice(0, limit);
      if (field.textContent !== value || !value) {
        field.textContent = value;
        caret(field, true);
      }
      emit(field);
    };
    field.oncompositionend = () => field.oninput({});
    const advance = () => (field === title ? caret(description) : focusBlock(blocks[0]));
    field.onbeforeinput = (e) => {
      if (!e.isComposing && ['insertParagraph', 'insertLineBreak'].includes(e.inputType)) {
        e.preventDefault();
        advance();
      }
    };
    field.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        advance();
      }
    };
  }
  function closeMenu(clear = true) {
    const trigger = menuAnchor?.slash;
    const owner = menuAnchor?.trigger;
    if (owner) {
      owner.removeAttribute('aria-controls');
      owner.removeAttribute('aria-expanded');
      owner.removeAttribute('aria-activedescendant');
      if (trigger) {
        owner.setAttribute('role', 'textbox');
        owner.removeAttribute('aria-autocomplete');
      }
    }
    menuAnchor = null;
    pop.hidden = true;
    pop.replaceChildren();
    if (trigger && clear && trigger.textContent.startsWith('/')) trigger.replaceChildren();
  }
  function place(trigger) {
    const rect = trigger.getBoundingClientRect();
    const bottom = Math.min(win.innerHeight, top.getBoundingClientRect().top) - 6;
    const below = bottom - rect.bottom - 6;
    const above = rect.top - 12;
    const available = Math.max(0, bottom - 6);
    // A mobile keyboard can leave room for just the sticky search bar on
    // either side. Use the full area above the dock in that case.
    const expand = Math.max(above, below) < 205 && !menuAnchor.slash;
    const down = below > 290 || below >= above;
    const maxHeight = expand ? available : Math.min(available, Math.max(110, down ? below : above));
    pop.style.maxHeight = Math.min(370, maxHeight) + 'px';
    pop.style.left =
      Math.max(6, Math.min(rect.left, root.clientWidth - pop.offsetWidth - 8)) + 'px';
    const y = down ? rect.bottom + 5 : rect.top - pop.offsetHeight - 5;
    pop.style.top = Math.max(6, Math.min(y, bottom - pop.offsetHeight)) + 'px';
  }
  // Keep the editor flat: each child remains directly editable, while a
  // saved group moves, copies and selects as one unit.
  function unit(block) {
    return block?.group ? blocks.filter((b) => b.group === block.group) : [block];
  }
  function changeGroup() {
    const items = chosen();
    if (!items.length) return;
    if (items[0].group && items.every((b) => b.group === items[0].group)) {
      for (const item of items) delete item.group;
    } else {
      const start = blocks.indexOf(items[0]);
      if (items.length < 2 || blocks.indexOf(items.at(-1)) - start + 1 !== items.length) return;
      const identity = {};
      const candidate = items.map((item) => ({ ...item, group: identity }));
      const text = joinBlocks(candidate);
      const check = parse(text);
      if (
        check.length !== items.length ||
        !check[0]?.group ||
        !check.every((item) => item.group === check[0].group)
      )
        return warn(
          t(
            'Choose filled, separate blocks to group.',
            'Selecione blocos preenchidos e separados para agrupar.',
          ),
        );
      if (
        joinBlocks([...blocks.slice(0, start), ...candidate, ...blocks.slice(start + items.length)])
          .length > 240000
      )
        return warn(t('Document too long.', 'Documento muito longo.'));
      for (const item of items) item.group = identity;
    }
    moved(items[0]);
  }
  const picked = new Set();
  const batch = el(top, 'div', 'doc-batch');
  const count = el(batch, 'span');
  count.setAttribute('role', 'status');
  const all = btn(
    batch,
    t('Select all blocks', 'Selecionar todos os blocos'),
    () => {
      for (const block of blocks) picked.add(block);
      mark();
    },
    '',
    t('All', 'Todos'),
  );
  const up = btn(
    batch,
    t('Move selection up', 'Mover seleção para cima'),
    () => shift(-1),
    '',
    '↑',
  );
  const down = btn(
    batch,
    t('Move selection down', 'Mover seleção para baixo'),
    () => shift(1),
    '',
    '↓',
  );
  btn(
    batch,
    t('Copy blocks', 'Copiar blocos'),
    () => copyBlocks(chosen()),
    '',
    t('Copy', 'Copiar'),
  );
  btn(
    batch,
    t('Duplicate blocks', 'Duplicar blocos'),
    () => pasteBlocks(chosen().at(-1), snapshot(chosen())),
    '',
    t('Duplicate', 'Duplicar'),
  );
  btn(batch, t('Delete blocks', 'Excluir blocos'), deletePicked, 'danger', t('Delete', 'Excluir'));
  btn(
    batch,
    t('End selection', 'Encerrar seleção'),
    () => clearPicked(true),
    'main',
    t('Done', 'Concluir'),
  );
  const bundle = btn(batch, t('Group blocks', 'Agrupar blocos'), changeGroup, 'doc-group');
  batch.insertBefore(bundle, batch.querySelector('.danger'));
  const chosen = () => blocks.filter((block) => picked.has(block));
  function mark() {
    batch.hidden = !picked.size;
    paper.classList.toggle('picking', !!picked.size);
    const label = picked.size + t(' selected', ' selecionados');
    count.textContent = label;
    all.disabled = blocks.length === picked.size;
    up.disabled = picked.has(blocks[0]);
    down.disabled = picked.has(blocks.at(-1));
    const items = chosen();
    const single = items[0]?.group && items.every((item) => item.group === items[0].group);
    bundle.textContent = single ? t('Ungroup', 'Desagrupar') : t('Group', 'Agrupar');
    bundle.disabled =
      items.length < 2 ||
      blocks.indexOf(items.at(-1)) - blocks.indexOf(items[0]) + 1 !== items.length;
    bundle.title = bundle.disabled
      ? t('Select consecutive blocks', 'Selecione blocos consecutivos')
      : single
        ? t('Ungroup blocks', 'Desagrupar blocos')
        : t('Group blocks', 'Agrupar blocos');
    bundle.setAttribute('aria-label', bundle.title);
    for (const [index, row] of Array.from(paper.children).entries()) {
      const grip = row.querySelector('.doc-grip');
      if (!grip) continue;
      const on = picked.has(blocks[index]);
      row.toggleAttribute('data-picked', on);
      const content = row.querySelector('.doc-content');
      for (const child of content.children) {
        if (!child.classList.contains('preview-actions')) child.inert = !!picked.size;
      }
      if (picked.size) grip.setAttribute('aria-pressed', String(on));
      else grip.removeAttribute('aria-pressed');
      grip.setAttribute(
        'aria-label',
        picked.size
          ? t('Select block ', 'Selecionar bloco ') + (index + 1)
          : blocks[index].group
            ? t('Group actions', 'Ações do grupo')
            : t('Block actions', 'Ações do bloco'),
      );
    }
  }
  function clearPicked(focus = false) {
    if (!picked.size) return;
    picked.clear();
    mark();
    if (focus) rowFor(active)?.querySelector('.doc-grip')?.focus({ preventScroll: true });
  }
  function togglePick(block, range = false) {
    if (range && active && picked.size) {
      const a = blocks.indexOf(active),
        b = blocks.indexOf(block);
      const rangeItems = blocks.slice(Math.min(a, b), Math.max(a, b) + 1);
      for (const item of [...unit(active), ...rangeItems, ...unit(block)]) picked.add(item);
    } else
      for (const item of unit(block)) {
        if (picked.has(item)) picked.delete(item);
        else picked.add(item);
      }
    active = block;
    mark();
    rowFor(block).querySelector('.doc-grip').focus({ preventScroll: true });
  }
  function snapshot(items) {
    const body = joinBlocks(items);
    return {
      body,
      media: Object.fromEntries(
        Object.entries(media).filter(([key]) => body.includes('](' + key + ')')),
      ),
    };
  }
  function copyBlocks(items) {
    const value = snapshot(items);
    if (!value.body)
      return warn(t('Add content before copying.', 'Adicione conteúdo antes de copiar.'));
    blockClipboard = value;
    active = items.at(-1);
    clearPicked(true);
    announceCopy.textContent = t('Copied. Use + → Paste blocks.', 'Copiado. Use + → Colar blocos.');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (announceCopy.textContent = ''), 3300);
  }
  const announceCopy = el(doc.body, 'div', 'doc-copied');
  announceCopy.setAttribute('role', 'status');
  let copyTimer;
  function pasteBlocks(after, content = blockClipboard) {
    if (!content?.body || preview) return;
    let text = content.body;
    const updated = { ...media };
    for (const [key, value] of Object.entries(content.media)) {
      if (updated[key] === value) continue;
      const url = '/media/studio-' + crypto.randomUUID() + '.webp';
      text = text.replaceAll('](' + key + ')', '](' + url + ')');
      updated[url] = value;
    }
    if (after?.group) after = unit(after).at(-1);
    const added = parse(text);
    if (!added.length) return;
    const empty = after?.node.type === 'paragraph' && !after.node.children.length;
    const at = blocks.indexOf(after);
    const next = [...blocks];
    next.splice(empty ? at : at + 1, empty ? 1 : 0, ...added);
    if (joinBlocks(next).length > 240000 || !canAttach(updated))
      return warn(t('Not enough room. Copy fewer blocks.', 'Sem espaço. Copie menos blocos.'));
    blocks = next;
    media = updated;
    announceCopy.textContent = '';
    redraw(added[0]);
    announce(added[0]);
  }
  function deletePicked() {
    const at = blocks.indexOf(chosen()[0]);
    blocks = blocks.filter((item) => !picked.has(item));
    if (!blocks.length) blocks.push({ node: paragraph() });
    redraw(blocks[Math.min(at, blocks.length - 1)]);
  }
  function shift(delta) {
    if (picked.has(delta < 0 ? blocks[0] : blocks.at(-1))) return;
    const units = blockUnits(blocks);
    const selected = units.filter((items) => picked.has(items[0]));
    if (delta > 0) selected.reverse();
    for (const items of selected) {
      const i = units.indexOf(items);
      [units[i + delta], units[i]] = [items, units[i + delta]];
    }
    blocks = units.flat();
    moved(selected[0][0]);
  }
  function moved(item) {
    const selectedItems = chosen();
    draw();
    emit();
    selectedItems.forEach((block) => picked.add(block));
    active = item;
    mark();
    const grip = rowFor(item).querySelector('.doc-grip');
    grip.focus({ preventScroll: true });
    grip.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    announce(item);
  }
  // Let a tap on any block toggle it, keeping native selection and editors
  // untouched outside selection mode. Grips still handle pointer capture.
  paper.addEventListener(
    'click',
    (event) => {
      if (!picked.size || event.target.closest('.doc-grip')) return;
      const line = event.target.closest('.doc-block');
      if (!line) return;
      event.preventDefault();
      event.stopPropagation();
      togglePick(blocks[Array.from(paper.children).indexOf(line)], event.shiftKey);
    },
    true,
  );
  function duplicate(block) {
    const items = unit(block);
    const copies = structuredClone(items);
    const next = [...blocks];
    next.splice(blocks.indexOf(items.at(-1)) + 1, 0, ...copies);
    if (joinBlocks(next).length > 240000)
      return warn(t('Document too long.', 'Documento muito longo.'));
    blocks = next;
    redraw(copies[0]);
    announce(copies[0]);
  }
  function selectOption(index) {
    const available = [...pop.querySelectorAll('button:not(:disabled)')];
    if (!available.length) return;
    selected = (index + available.length) % available.length;
    available.forEach((button, i) => {
      button.id = 'block-option-' + i;
      button.classList.toggle('chosen', i === selected);
      if (button.getAttribute('role') === 'option')
        button.setAttribute('aria-selected', String(i === selected));
    });
    const current = available[selected];
    const field = menuAnchor.slash || pop.querySelector('input');
    if (field) field.setAttribute('aria-activedescendant', current.id);
    else current.focus({ preventScroll: true });
    const bounds = current.getBoundingClientRect();
    const frame = pop.getBoundingClientRect();
    const floor =
      field && field !== menuAnchor.slash
        ? field.parentElement.getBoundingClientRect().bottom
        : frame.top;
    if (bounds.bottom > frame.bottom - 6) pop.scrollTop += bounds.bottom - frame.bottom + 6;
    else if (bounds.top < floor + 5) pop.scrollTop += bounds.top - floor - 5;
  }
  function keepLiteral() {
    if (!menuAnchor?.slash) return closeMenu();
    const { block, slash } = menuAnchor;
    closeMenu(false);
    block.node.children = inline(slash);
    delete block.raw;
    emit(slash);
  }
  function menuAt(block, trigger, slash = null, actions = false) {
    if (!slash && menuAnchor?.trigger === trigger) {
      closeMenu();
      trigger.focus({ preventScroll: true });
      return;
    }
    if (menuAnchor?.slash !== slash) closeMenu();
    menuAnchor = { block, trigger, slash };
    pop.hidden = false;
    pop.replaceChildren();
    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-controls', pop.id);
    pop.setAttribute(
      'aria-label',
      actions ? t('Block actions', 'Ações do bloco') : t('Insert block', 'Inserir bloco'),
    );
    selected = 0;
    const index = blocks.indexOf(block);
    const results = el(pop, 'div', 'block-options');
    if (!actions) {
      results.id = 'block-options';
      results.setAttribute('role', 'listbox');
      results.setAttribute('aria-label', t('Blocks', 'Blocos'));
    }
    const option = (label, symbol, fn, parent = results) => {
      const b = btn(
        parent,
        label,
        () => {
          closeMenu();
          fn();
        },
        '',
        '',
      );
      if (!actions) {
        b.setAttribute('role', 'option');
        b.tabIndex = -1;
      }
      el(b, 'span', '', symbol).setAttribute('aria-hidden', 'true');
      el(b, 'b', '', label);
      b.onmousedown = (e) => e.preventDefault();
      return b;
    };
    if (actions === 'convert') {
      for (const [key, symbol, label] of choices) {
        if (!['text', 'h2', 'h3', 'quote', 'bullet', 'ordered', 'task', 'Callout'].includes(key))
          continue;
        option(label, symbol, () => {
          const target = make(key);
          const content = block.node.children;
          const field =
            target.type === 'list'
              ? target.children[0].children[0]
              : ['blockquote', 'mdxJsxFlowElement'].includes(target.type)
                ? target.children[0]
                : target;
          field.children = content;
          block.node = target;
          delete block.raw;
          redraw(block, true);
        });
      }
    } else if (actions) {
      const info = readPortfolio(block.node);
      if (info)
        option(t('Edit block', 'Editar bloco'), '✎', () => editPortfolio(info.kind, null, block));
      if (readPreview(block.node))
        option(t('Edit preview', 'Editar prévia'), '◫', () => configure(block));
      if (
        ['paragraph', 'heading'].includes(block.node.type) &&
        !block.node.children.some((c) => c.type === 'image')
      )
        option(t('Turn into…', 'Transformar em…'), 'T', () =>
          menuAt(block, trigger, null, 'convert'),
        );
      const items = unit(block);
      option(
        block.group
          ? t('Select group', 'Selecionar grupo')
          : t('Select blocks', 'Selecionar blocos'),
        '✓',
        () => togglePick(block),
      );
      if (block.group)
        option(t('Ungroup', 'Desagrupar'), '⛓', () => {
          items.forEach((item) => delete item.group);
          redraw(block);
        });
      option(
        block.group ? t('Copy group', 'Copiar grupo') : t('Copy block', 'Copiar bloco'),
        '⧉',
        () => copyBlocks(items),
      );
      if (blockClipboard) option(t('Paste blocks', 'Colar blocos'), '▤', () => pasteBlocks(block));
      option(t('Insert above', 'Inserir acima'), '+', () => menuAt(blocks[index - 1], trigger));
      option(
        block.group ? t('Move group up', 'Mover grupo para cima') : t('Move up', 'Mover para cima'),
        '↑',
        () => move(block, index - 1),
      ).disabled = items[0] === blocks[0];
      option(
        block.group
          ? t('Move group down', 'Mover grupo para baixo')
          : t('Move down', 'Mover para baixo'),
        '↓',
        () => move(block, index + 1),
      ).disabled = items.at(-1) === blocks.at(-1);
      option(
        block.group ? t('Duplicate group', 'Duplicar grupo') : t('Duplicate', 'Duplicar'),
        '⧉',
        () => duplicate(block),
      );
      option(
        block.group ? t('Delete group', 'Excluir grupo') : t('Delete block', 'Excluir bloco'),
        '×',
        () => {
          if (!block.group) return remove(block);
          items.forEach((item) => picked.add(item));
          deletePicked();
        },
      ).classList.add('danger');
    } else {
      let search;
      if (!slash) {
        const bar = el(pop, 'div', 'block-search');
        pop.prepend(bar);
        search = el(bar, 'input');
        search.type = 'search';
        search.placeholder = t('Find a block', 'Buscar bloco');
        search.setAttribute('aria-label', search.placeholder);
        search.autocomplete = 'off';
        search.spellcheck = false;
        search.oninput = filter;
        if (trigger.matches(':focus-visible') || win.matchMedia('(pointer:fine)').matches)
          search.focus({ preventScroll: true });
      }
      const input = slash || search;
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-controls', results.id);
      function filter() {
        results.replaceChildren();
        pop.querySelector('.no-results')?.remove();
        const literal = slash?.textContent || '';
        const query = fold((search ? search.value : literal.slice(1)).trim())
          .replace(/^\/+/, '')
          .replace(/\s+/g, ' ');
        const words = query.split(' ');
        const rank = ([key, , label, terms]) =>
          query && (fold(key) === query || fold(label) === query)
            ? -1
            : fold(label).startsWith(query)
              ? 0
              : fold(key + ' ' + terms)
                    .split(' ')
                    .some((word) => word.startsWith(query))
                ? 1
                : 2;
        function renderChoice(parent, [key, icon, label]) {
          const button = option(label, icon, () => insert(block, key), parent);
          if (
            key.endsWith('Lab') ||
            Object.hasOwn(blockKinds, key) ||
            key === 'LivePreview' ||
            key === 'WebAudio'
          )
            button.firstChild.className = 'doc-interactive';
        }
        const pasteLabel = t('Paste blocks', 'Colar blocos');
        if (
          blockClipboard &&
          words.every((word) => fold(pasteLabel + ' paste clipboard').includes(word))
        )
          option(pasteLabel, '▤', () => pasteBlocks(block));
        const libraryLabel = t('Component library', 'Biblioteca de componentes');
        if (
          pickDocumentBlock &&
          words.every((word) => fold(libraryLabel + ' storybook library').includes(word))
        )
          option(libraryLabel, '▦', () => {
            pickDocumentBlock((content) => {
              // “Insert above” the first row intentionally has no preceding block.
              if (!modal.open || (block && !blocks.includes(block))) return;
              let text = content.body;
              const updated = { ...media };
              for (const [key, value] of Object.entries(content.media || {})) {
                const url = '/media/studio-' + crypto.randomUUID() + '.webp';
                text = text.replaceAll('](' + key + ')', '](' + url + ')');
                updated[url] = value;
              }
              if (!canAttach(updated))
                return warn(t('Use a smaller component.', 'Use um componente menor.'));
              const added = parse(text);
              if (content.description) added.unshift({ node: paragraph(content.description) });
              if (content.title)
                added.unshift({
                  node: {
                    type: 'heading',
                    depth: 2,
                    children: [{ type: 'text', value: content.title }],
                  },
                });
              if (!added.length) return;
              const empty = block?.node.type === 'paragraph' && !block.node.children.length;
              const at = blocks.indexOf(block);
              if (block?.group && (empty || blocks[at + 1]?.group === block.group))
                added.forEach((item) => (item.group = block.group));
              const next = [...blocks];
              next.splice(empty ? at : at + 1, empty ? 1 : 0, ...added);
              if (joinBlocks(next).length > 240000)
                return warn(t('Document too long.', 'Documento muito longo.'));
              media = updated;
              blocks = next;
              redraw(added[0]);
            });
          });
        if (query) {
          for (const item of [...choices].sort((a, b) => rank(a) - rank(b))) {
            const [key, , label, terms] = item;
            const aliases = fold(label + ' ' + key + ' ' + terms);
            if (words.every((word) => aliases.includes(word))) renderChoice(results, item);
          }
        } else {
          for (const [name, keys] of groups) {
            const section = el(results, 'div', 'block-group');
            section.setAttribute('role', 'group');
            section.setAttribute('aria-label', name);
            el(section, 'div', 'block-caption', name).setAttribute('aria-hidden', 'true');
            for (const key of keys) if (catalog.has(key)) renderChoice(section, catalog.get(key));
          }
        }
        if (!pop.querySelector('button') && search) {
          search.removeAttribute('aria-activedescendant');
          el(
            pop,
            'p',
            'no-results',
            t('No matching blocks', 'Nenhum bloco encontrado'),
          ).setAttribute('role', 'status');
        } else if (!pop.querySelector('button')) {
          option(t('Keep as text', 'Manter como texto'), 'T', () => {
            block.node = paragraph(literal);
            delete block.raw;
            redraw(block, true);
          });
        }
        place(trigger);
        pop.scrollTop = 0;
        selectOption(0);
      }
      filter();
      return;
    }
    place(trigger);
    pop.scrollTop = 0;
    selectOption(0);
  }
  function configure(existing, after, initialType = 'button') {
    const current = existing && readPreview(existing.node);
    const sheet = el(doc.body, 'dialog', 'preview-settings');
    const heading = el(
      sheet,
      'h2',
      '',
      current ? t('Edit preview', 'Editar prévia') : t('Live preview', 'Prévia ao vivo'),
    );
    heading.id = 'preview-heading';
    sheet.setAttribute('aria-labelledby', heading.id);
    const name = el(el(sheet, 'label', '', t('Title', 'Título')), 'input');
    name.value = current?.title || '';
    name.maxLength = 100;
    name.placeholder = t('Live preview', 'Prévia ao vivo');
    const select = el(
      el(sheet, 'label', '', t('Interactive example', 'Exemplo interativo')),
      'select',
    );
    for (const [key, pair] of Object.entries(previewTypes)) {
      const option = el(select, 'option', '', t(...pair));
      option.value = key;
    }
    select.value = current?.type || initialType;
    const audio = audioFields(sheet, t, current?.type === 'web-audio' ? current.state : {});
    const syncAudio = () => {
      audio.fields.hidden = select.value !== 'web-audio';
      name.placeholder = audio.fields.hidden
        ? t('Live preview', 'Prévia ao vivo')
        : audio.title || 'Web Audio';
      if (!audio.fields.hidden && (!current || current.type === 'web-audio'))
        info.textContent = t(
          'Rename the three built-in tracks. Visitors can play them and explore the layers.',
          'Personalize os nomes das três faixas incluídas. Os visitantes podem ouvir e explorar as camadas.',
        );
    };
    const info = el(
      sheet,
      'p',
      '',
      t(
        'Change the controls on the page to set the initial values.',
        'Ajuste os controles na página para definir os valores iniciais.',
      ),
    );
    select.onchange = () => {
      info.textContent =
        current && current.type !== select.value
          ? t(
              'Switching examples resets the controls.',
              'Trocar o exemplo redefine os ajustes da prévia.',
            )
          : t(
              'Adjust controls directly on the page.',
              'Ajuste os controles diretamente na página.',
            );
      syncAudio();
    };
    syncAudio();
    const footer = el(sheet, 'div', 'preview-footer');
    btn(footer, t('Cancel', 'Cancelar'), () => sheet.close());
    const confirm = btn(
      footer,
      current ? t('Save', 'Salvar') : t('Insert', 'Inserir'),
      () => {
        const node = previewNode(
          select.value,
          name.value.trim(),
          select.value === 'web-audio'
            ? audio.read()
            : current?.type === select.value
              ? current.state
              : {},
        );
        sheet.close();
        if (existing) {
          existing.node = node;
          delete existing.raw;
          redraw(existing);
        } else insert(after, 'LivePreview', node);
      },
      'confirm-preview',
    );
    confirm.disabled = true;
    previewTemplates(origin, doc.documentElement.lang)
      .then((available) => {
        for (const opt of select.options) opt.disabled = !Object.hasOwn(available, opt.value);
        if (available['web-audio']) {
          const page = new DOMParser().parseFromString(available['web-audio'], 'text/html');
          const defaults = audioDefaults(page.querySelector('.sample-demo'));
          audio.title = defaults.title;
          for (const [key, field] of Object.entries(audio.inputs)) {
            if (
              !field.value &&
              !(current?.type === 'web-audio' && Object.hasOwn(current.state, key))
            )
              field.value = defaults[key];
          }
        }
        if (select.selectedOptions[0]?.disabled && !current) select.value = 'button';
        syncAudio();
        confirm.disabled = false;
      })
      .catch(() => {
        info.textContent = t(
          'Could not load examples. Try again.',
          'Não foi possível carregar os exemplos. Tente novamente.',
        );
        confirm.disabled = true;
      });
    sheet.onclose = () => sheet.remove();
    sheet.showModal();
  }
  function editPortfolio(kind, after, existing) {
    const initial = existing && readPortfolio(existing.node);
    const kindLabel = t(...blockKinds[kind]);
    const sheet = el(doc.body, 'dialog', 'preview-settings story-settings');
    sheet.setAttribute('aria-label', kindLabel);
    sheet.dataset.kind = kind;
    const heading = el(sheet, 'div', 'story-head');
    el(heading, 'h2', '', kindLabel);
    btn(heading, t('Close', 'Fechar'), () => sheet.close(), 'story-close', '×');
    const panel = el(sheet, 'div', 'story-panel');
    const images = ['gallery', 'carousel', 'compare'].includes(kind);
    const link = ['video', 'figma', 'github', 'demo'].includes(kind);
    const labels = {
      terminal: [t('Command', 'Comando'), t('Simulated output', 'Saída simulada')],
      layers: [t('Layer', 'Camada'), t('Description', 'Descrição')],
      columns: [t('Heading', 'Título'), t('Text', 'Texto')],
      timeline: [t('Date or stage', 'Data ou etapa'), t('Event', 'Acontecimento')],
      metrics: [t('Value', 'Valor'), t('Label', 'Indicador')],
      accordion: [t('Question', 'Pergunta'), t('Answer', 'Resposta')],
    };
    const min =
      kind === 'toc' ? 0 : ['compare', 'carousel', 'layers', 'columns'].includes(kind) ? 2 : 1;
    const max =
      kind === 'layers'
        ? 4
        : link
          ? 1
          : kind === 'toc'
            ? 0
            : kind === 'columns'
              ? 3
              : kind === 'compare'
                ? 2
                : 12;
    const staged = {};
    const field = (box, label, value, limit, multiline = false) => {
      const input = el(el(box, 'label', '', label), multiline ? 'textarea' : 'input');
      input.value = value;
      input.autocomplete = 'off';
      input.maxLength = limit;
      if (multiline) input.rows = 3;
      return input;
    };
    const label = field(
      panel,
      t('Section title (optional)', 'Título da seção (opcional)'),
      initial?.title || '',
      120,
    );
    label.placeholder = kindLabel;
    if (link)
      el(
        panel,
        'p',
        'story-info',
        kind === 'video'
          ? t(
              'Paste a video link. Direct MP4 and WebM videos play on demand on the published page.',
              'Cole o link do vídeo. Arquivos MP4 e WebM têm reprodução sob demanda na página publicada.',
            )
          : t(
              'The destination opens only when a visitor follows the link.',
              'O destino só abre quando o visitante acessa o link.',
            ),
      );
    if (kind === 'toc')
      el(
        panel,
        'p',
        'story-info',
        t(
          'Headings and subheadings update this list automatically.',
          'Títulos e subtítulos do texto entram na lista automaticamente.',
        ),
      );
    const list = el(panel, 'div', 'story-rows');
    const more = btn(
      panel,
      t('Add item', 'Adicionar item'),
      () => {
        addRow();
        list.lastElementChild.querySelector('input:not([type=file]),button.story-upload')?.focus();
      },
      'story-add',
      t('+ Add item', '+ Adicionar item'),
    );
    const error = el(panel, 'p', 'story-error');
    error.setAttribute('role', 'alert');
    const footer = el(sheet, 'div', 'preview-footer');
    btn(footer, t('Cancel', 'Cancelar'), () => sheet.close());
    const confirm = btn(
      footer,
      existing ? t('Save', 'Salvar') : t('Insert', 'Inserir'),
      save,
      'confirm-preview',
    );
    function syncRows() {
      more.hidden = list.children.length >= max;
      for (const [i, row] of Array.from(list.children).entries()) {
        const number = row.querySelector('.story-number');
        if (number)
          number.textContent =
            kind === 'compare'
              ? i
                ? t('After', 'Depois')
                : t('Before', 'Antes')
              : String(i + 1).padStart(2, '0');
        const del = row.querySelector('.story-delete');
        if (del) del.disabled = list.children.length <= min;
        const up = row.querySelector('.story-up');
        if (up) up.disabled = i === 0;
        const down = row.querySelector('.story-down');
        if (down) down.disabled = i === list.children.length - 1;
      }
      confirm.disabled = !!list.querySelector('[aria-busy=true]');
    }
    function addRow([name, value] = ['', '']) {
      const row = el(list, 'div', 'story-row');
      if (!link) {
        const bar = el(row, 'div', 'story-order');
        el(bar, 'b', 'story-number');
        for (const [before, caption] of [
          [true, t('Move up', 'Mover para cima')],
          [false, t('Move down', 'Mover para baixo')],
        ]) {
          btn(
            bar,
            caption,
            () => {
              const sibling = before ? row.previousElementSibling : row.nextElementSibling;
              if (!sibling) return;
              if (before) sibling.before(row);
              else sibling.after(row);
              syncRows();
              row.scrollIntoView({ block: 'nearest' });
            },
            before ? 'story-up' : 'story-down',
            before ? '↑' : '↓',
          );
        }
        if (max > min)
          btn(
            bar,
            t('Remove item', 'Remover item'),
            () => {
              row.remove();
              syncRows();
              more.focus();
            },
            'story-delete',
            '×',
          );
      }
      if (images) {
        const upload = el(row, 'div', 'story-file');
        const img = el(upload, 'img');
        img.alt = '';
        const file = el(upload, 'input');
        file.type = 'file';
        file.hidden = true;
        file.accept = 'image/jpeg,image/png,image/webp';
        const choose = btn(
          upload,
          t('Choose image', 'Escolher imagem'),
          () => file.click(),
          'story-upload',
        );
        const refresh = () => {
          row.dataset.path = value;
          img.hidden = !value;
          if (value) img.src = staged[value] || media[value] || origin + value;
          if (value) choose.textContent = choose.title = t('Replace image', 'Trocar imagem');
          choose.setAttribute('aria-label', choose.title);
        };
        refresh();
        file.onchange = async () => {
          const selected = file.files[0];
          if (!selected) return;
          row.setAttribute('aria-busy', 'true');
          choose.disabled = true;
          error.textContent = '';
          syncRows();
          try {
            const result = await readImage(new Blob([selected], { type: selected.type }));
            if (!sheet.open || !row.isConnected) return;
            if (value) delete staged[value];
            value = '/media/studio-' + crypto.randomUUID() + '.webp';
            staged[value] = result;
            refresh();
          } catch {
            error.textContent = t(
              'Choose a smaller JPEG, PNG or WebP.',
              'Escolha um JPEG, PNG ou WebP menor.',
            );
          } finally {
            file.value = '';
            row.removeAttribute('aria-busy');
            choose.disabled = false;
            syncRows();
          }
        };
        field(row, t('Image description', 'Descrição da imagem'), name, 160).className =
          'story-name';
      } else {
        const caption = field(
          row,
          link ? t('Link label (optional)', 'Nome do link (opcional)') : labels[kind][0],
          name,
          160,
        );
        caption.className = 'story-name';
        if (link) caption.placeholder = kindLabel;
        const content = field(
          row,
          link ? 'URL' : labels[kind][1],
          value,
          2048,
          !link && kind !== 'metrics',
        );
        content.className = 'story-value';
        if (link) {
          content.type = 'url';
          content.autocapitalize = 'off';
          content.dir = 'ltr';
          content.spellcheck = false;
          content.placeholder =
            kind === 'figma'
              ? 'https://www.figma.com/design/…'
              : kind === 'github'
                ? 'https://github.com/…'
                : 'https://';
        }
        if (kind === 'metrics') {
          caption.placeholder = '+32%';
          content.placeholder = t('Conversion', 'Conversão');
        }
      }
      syncRows();
    }
    function save() {
      const rows = [];
      for (const row of list.children) {
        const name = row.querySelector('.story-name');
        const field = row.querySelector('.story-value');
        const value = images ? row.dataset.path : field.value.trim();
        if (!images && !link && !name.value.trim()) {
          fail(name, t('Fill in the title or value.', 'Preencha o título ou valor.'));
          return;
        }
        if (!value || (link && !blockUrl(kind, value))) {
          fail(
            field || row.querySelector('.story-upload'),
            images
              ? t('Choose an image.', 'Escolha uma imagem.')
              : link
                ? t('Use a valid HTTPS link', 'Use um link HTTPS válido') +
                  (['figma', 'github'].includes(kind) ? ' · ' + kind + '.com' : '')
                : t('Fill in this field.', 'Preencha este campo.'),
          );
          return;
        }
        rows.push([name.value.trim(), value]);
      }
      const node = portfolioNode(kind, label.value.trim(), rows);
      // Count only referenced images. Replacing a large one should release its budget.
      const other = blocks.filter((b) => b !== existing);
      const body = joinBlocks([...other, { node }]);
      if (body.length > 240000)
        return fail(label, t('Shorten this document.', 'Reduza o tamanho do documento.'));
      if (images) {
        const updated = Object.fromEntries(
          Object.entries({ ...media, ...staged }).filter(([path]) =>
            body.includes('](' + path + ')'),
          ),
        );
        if (!canAttach(updated))
          return fail(label, t('Use smaller images.', 'Use imagens menores.'));
        media = updated;
      }
      sheet.close();
      if (existing) {
        existing.node = node;
        delete existing.raw;
        redraw(existing);
      } else insert(after, kind, node);
    }
    function fail(field, message) {
      error.textContent = message;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
    sheet.oninput = (e) => {
      error.textContent = '';
      e.target.removeAttribute('aria-invalid');
    };
    sheet.onclose = () => sheet.remove();
    for (const row of initial?.rows || Array.from({ length: min }, () => ['', ''])) addRow(row);
    syncRows();
    sheet.showModal();
  }
  function insert(after, kind, node) {
    if (!node && Object.hasOwn(blockKinds, kind)) return editPortfolio(kind, after);
    if (kind === 'WebAudio') return configure(null, after, 'web-audio');
    if (kind === 'LivePreview' && !node) return configure(null, after);
    const block = { node: node || make(kind) };
    const empty = after?.node.type === 'paragraph' && !after.node.children.length;
    const at = blocks.indexOf(after);
    if (after?.group && (empty || blocks[at + 1]?.group === after.group)) block.group = after.group;
    blocks.splice(empty ? at : at + 1, empty ? 1 : 0, block);
    if (kind === 'image') {
      draw();
      rowFor(block)?.querySelector('input[type=file]')?.click();
    } else redraw(block);
  }
  function remove(block) {
    const i = blocks.indexOf(block);
    blocks.splice(i, 1);
    if (!blocks.length) blocks.push({ node: paragraph() });
    redraw(blocks[Math.max(0, i - 1)], true);
  }
  function move(block, to, focusGrip = false, drag = false) {
    if (to < 0 || to >= blocks.length) return;
    const after = to > blocks.indexOf(block);
    const moving = unit(block);
    if (!drag && moving.includes(blocks[to]))
      to = blocks.indexOf(after ? moving.at(-1) : moving[0]) + (after ? 1 : -1);
    if (!blocks[to] || moving.includes(blocks[to]) || picked.has(blocks[to])) return;
    const target = after ? unit(blocks[to]).at(-1) : unit(blocks[to])[0];
    if (picked.size) moving.forEach((item) => picked.add(item));
    const items = picked.size ? chosen() : moving;
    const set = new Set(items);
    blocks = blocks.filter((item) => !set.has(item));
    blocks.splice(blocks.indexOf(target) + (after ? 1 : 0), 0, ...items);
    if (picked.size) return moved(block);
    if (focusGrip) {
      draw();
      emit();
      active = block;
      const grip = rowFor(block).querySelector('.doc-grip');
      grip.focus({ preventScroll: true });
      grip.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else redraw(block);
    announce(block);
  }
  const rowFor = (block) => paper.children[blocks.indexOf(block)];
  function focusBlock(block, end = false) {
    active = block;
    const target = rowFor(block);
    if (target?.classList.contains('preview-row')) {
      target.scrollIntoView({ block: 'start' });
      target.querySelector('.preview-edit')?.focus({ preventScroll: true });
      return;
    }
    caret(
      target?.querySelector('textarea') ||
        target?.querySelector('[contenteditable], input:not([type=file])') ||
        target?.querySelector('button'),
      end,
    );
  }
  function redraw(block, end = false) {
    draw();
    emit();
    focusBlock(block, end);
  }

  function editable(field, node, block) {
    if (!['paragraph', 'heading', 'tableCell'].includes(node.type)) return;
    if (node.children.some((n) => n.type === 'image')) return;
    field.contentEditable = 'true';
    field.setAttribute('role', 'textbox');
    if (node.type === 'tableCell') {
      const tr = field.closest('tr');
      field.setAttribute(
        'aria-label',
        t('Row ', 'Linha ') +
          (tr.rowIndex + 1) +
          t(', column ', ', coluna ') +
          (field.cellIndex + 1),
      );
    } else
      field.setAttribute(
        'aria-label',
        node.type === 'heading' ? t('Heading', 'Título') : t('Block', 'Bloco'),
      );
    field.dataset.placeholder =
      node.type === 'heading'
        ? t('Heading', 'Título')
        : node.type === 'tableCell'
          ? ''
          : t('Type / for blocks', 'Digite / para inserir blocos');
    field.onfocus = () => {
      active = block;
      group = null;
    };
    const sync = () => {
      if (
        node === block.node &&
        node.type === 'paragraph' &&
        field.textContent.startsWith('/') &&
        !node.children.length &&
        !field.textContent.includes('\n')
      ) {
        menuAt(block, field, field);
        return;
      }
      if (menuAnchor?.slash === field) closeMenu(false);
      node.children = inline(field);
      delete block.raw;
      emit(field);
    };
    field.oninput = (e) => {
      if (e.isComposing) return;
      if (
        node === block.node &&
        node.type === 'paragraph' &&
        e.inputType === 'insertText' &&
        e.data === ' '
      ) {
        const value = field.textContent.replace(/\u00a0/g, ' ');
        const kind = new Map([
          ['# ', 'h2'],
          ['## ', 'h2'],
          ['### ', 'h3'],
          ['- ', 'bullet'],
          ['* ', 'bullet'],
          ['1. ', 'ordered'],
          ['[] ', 'task'],
          ['> ', 'quote'],
          ['``` ', 'code'],
        ]).get(value);
        if (kind) {
          block.node = make(kind);
          delete block.raw;
          redraw(block);
          return;
        }
      }
      sync();
    };
    field.oncompositionend = sync;
    field.onpaste = (e) => {
      e.preventDefault();
      const file = e.clipboardData.files[0];
      if (file?.type.startsWith('image/')) {
        attach(file, block, true);
        return;
      }
      doc.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    };
    field.ondrop = (e) => {
      e.preventDefault();
    };
    function split() {
      if (menuAnchor?.slash === field) {
        pop.querySelector('button.chosen')?.click();
        return;
      }
      const selection = doc.getSelection();
      if (!selection.rangeCount || !field.contains(selection.anchorNode)) return;
      const part = selection.getRangeAt(0);
      part.deleteContents();
      part.setEnd(field, field.childNodes.length);
      const tail = inline(part.extractContents());
      node.children = inline(field);
      delete block.raw;
      const i = blocks.indexOf(block);
      let next = { node: { type: 'paragraph', children: tail } };
      if (block.node.type === 'list') {
        const result = splitListItem(blocks, i, node, next.node);
        if (result) {
          if (result.block !== block) return redraw(result.block);
          draw();
          emit();
          active = block;
          caret(
            rowFor(block)
              .querySelector('.doc-content > :is(ul,ol)')
              .children[result.itemIndex].querySelector('[contenteditable]'),
          );
          return;
        }
      }
      if (block.group) next.group = block.group;
      blocks.splice(i + 1, 0, next);
      redraw(next);
    }
    function navigateCell(event, key) {
      const table = field.closest('table'),
        r = field.closest('tr').rowIndex,
        c = field.cellIndex;
      if (key === 'Tab') {
        const cells = [...table.querySelectorAll('[contenteditable]')];
        const target = cells[cells.indexOf(field) + (event.shiftKey ? -1 : 1)];
        // At either end, let Tab move out of the table.
        if (target) {
          event.preventDefault();
          caret(target, true);
        }
        return;
      }
      event.preventDefault();
      const targetRow = table.rows[r + (event.shiftKey ? -1 : 1)];
      if (targetRow) {
        caret(targetRow.cells[c] || targetRow.cells[targetRow.cells.length - 1], true);
      } else if (!event.shiftKey) {
        block.node.children.push(row(block.node.align.length));
        delete block.raw;
        draw();
        emit();
        const cells = rowFor(block).querySelector('table').rows[r + 1].cells;
        caret(cells[c] || cells[cells.length - 1]);
      }
    }
    field.onbeforeinput = (e) => {
      if (e.isComposing) return;
      // Android keyboards can send only beforeinput, without a Backspace keydown.
      if (
        e.inputType === 'deleteContentBackward' &&
        !field.textContent &&
        node === block.node &&
        blocks.length > 1
      ) {
        e.preventDefault();
        return remove(block);
      }
      if (e.inputType !== 'insertParagraph') return;
      if (node.type === 'tableCell') return navigateCell(e, 'Enter');
      e.preventDefault();
      split();
    };
    field.onkeydown = (e) => {
      if (e.isComposing) return;
      if (
        menuAnchor?.slash === field &&
        ['Enter', 'ArrowUp', 'ArrowDown', 'Escape'].includes(e.key)
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicate(block);
        return;
      }
      if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        move(block, blocks.indexOf(block) + (e.key === 'ArrowUp' ? -1 : 1));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') return;
      if (node.type === 'tableCell' && ['Tab', 'Enter'].includes(e.key))
        return navigateCell(e, e.key);
      if (
        !menuAnchor &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        ['ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        const selection = doc.getSelection();
        if (
          selection?.isCollapsed &&
          selection.rangeCount &&
          field.contains(selection.anchorNode)
        ) {
          const direction = e.key === 'ArrowUp' ? -1 : 1;
          const range = selection.getRangeAt(0).cloneRange();
          if (direction < 0) range.setStart(field, 0);
          else range.setEnd(field, field.childNodes.length);
          if (!range.toString() && !range.cloneContents().querySelector('br,img')) {
            const fields = [
              ...paper.querySelectorAll('.doc-content [contenteditable],.doc-code textarea'),
            ];
            const dest = fields[fields.indexOf(field) + direction];
            if (
              dest &&
              [rowFor(block), rowFor(blocks[blocks.indexOf(block) + direction])].includes(
                dest.closest('.doc-block'),
              )
            ) {
              e.preventDefault();
              caret(dest, direction < 0);
            }
          }
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        split();
        return;
      }
      if (e.key === 'Backspace' && !field.textContent && node === block.node && blocks.length > 1) {
        e.preventDefault();
        remove(block);
      }
    };
  }
  async function attach(file, block, after = false) {
    try {
      const url = '/media/studio-' + crypto.randomUUID() + '.webp';
      // Rewrap the iframe File in this realm before validating it.
      const value = await readImage(new Blob([file], { type: file.type }));
      if (!modal.open || !blocks.includes(block)) return;
      const image = after ? null : block.node.children[0];
      const updated = { ...media, [url]: value };
      if (
        image?.url &&
        !blocks.some((b) => b !== block && JSON.stringify(b.node).includes(image.url))
      )
        delete updated[image.url];
      if (!canAttach(updated)) throw Error(t('Use a smaller image.', 'Use uma imagem menor.'));
      if (after) {
        const b = { node: make('image') };
        if (block.group) b.group = block.group;
        blocks.splice(blocks.indexOf(block) + 1, 0, b);
        block = b;
      }
      media = updated;
      block.node.children[0].url = url;
      delete block.raw;
      redraw(block);
    } catch (e) {
      warn(e.message);
    }
  }
  // Capture on the button itself so pointer moves across previews, code
  // and other editable children don't start native text drag-and-drop.
  function bindMove(grip, block) {
    grip.setAttribute('aria-keyshortcuts', 'Control+/ Meta+/ Alt+ArrowUp Alt+ArrowDown');
    grip.title = t(
      'Block actions · Drag or use Alt + ↑/↓ to move',
      'Ações do bloco · Arraste ou use Alt + ↑/↓ para mover',
    );
    let suppressClick = false;
    grip.addEventListener(
      'click',
      (event) => {
        if (suppressClick && event.detail) {
          event.stopImmediatePropagation();
          event.preventDefault();
        }
        suppressClick = false;
      },
      true,
    );
    grip.onkeydown = (event) => {
      if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (picked.size) return shift(event.key === 'ArrowUp' ? -1 : 1);
      const target = blocks.indexOf(block) + (event.key === 'ArrowUp' ? -1 : 1);
      if (target < 0 || target >= blocks.length) return;
      move(block, target, true);
    };
    grip.onpointerdown = (event) => {
      if (!event.isPrimary || event.button !== 0 || preview) return;
      event.preventDefault();
      cancelMove?.();
      suppressClick = false;
      const { pointerId, clientY: start } = event;
      const rows = Array.from(paper.children);
      const from = blocks.indexOf(block);
      let target = from,
        y = start,
        animation;
      function hit() {
        rows[target]?.removeAttribute('data-drop');
        target = rows.findIndex((row) => y < row.getBoundingClientRect().bottom);
        if (target < 0) target = rows.length - 1;
        if (target !== from && !picked.has(blocks[target]))
          rows[target].dataset.drop = target < from ? 'before' : 'after';
      }
      function scroll() {
        if (!grip.isConnected) {
          stop();
          return;
        }
        const topEdge = (doc.querySelector('header')?.getBoundingClientRect().bottom || 0) + 42;
        const bottomEdge = top.getBoundingClientRect().top - 38;
        const delta = y < topEdge ? -12 : y > bottomEdge ? 12 : 0;
        if (delta) {
          win.scrollBy(0, delta);
          hit();
        }
        animation = requestAnimationFrame(scroll);
      }
      function stop(end) {
        cancelAnimationFrame(animation);
        grip.onpointermove =
          grip.onpointercancel =
          grip.onlostpointercapture =
          grip.onpointerup =
            null;
        if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
        rows[target]?.removeAttribute('data-drop');
        grip.removeAttribute('data-moving');
        cancelMove = null;
        if (end?.type === 'pointerup' && target !== from && suppressClick)
          move(block, target, true, true);
      }
      cancelMove = stop;
      grip.setPointerCapture(pointerId);
      grip.onpointermove = (next) => {
        if (next.pointerId !== pointerId) return;
        y = next.clientY;
        if (!suppressClick && Math.abs(y - start) < 6) return;
        suppressClick = true;
        grip.dataset.moving = '';
        hit();
        if (!animation) animation = requestAnimationFrame(scroll);
      };
      grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = stop;
    };
  }
  function drawBlock(block) {
    const { node } = block;
    const line = el(paper, 'div', 'doc-block');
    const gutter = el(line, 'div', 'doc-gutter');
    const plus = btn(
      gutter,
      t('Add below', 'Adicionar abaixo'),
      () => menuAt(block, plus),
      'doc-add',
    );
    const grip = btn(
      gutter,
      t('Block actions', 'Ações do bloco'),
      (e) =>
        picked.size || e.shiftKey || e.metaKey || e.ctrlKey
          ? togglePick(block, e.shiftKey)
          : menuAt(block, grip, null, true),
      'doc-grip',
    );
    drawIcon(plus, 'M5 12h14M12 5v14');
    drawIcon(grip, 'M8 5h.1M8 12h.1M8 19h.1M16 5h.1M16 12h.1M16 19h.1');
    bindMove(grip, block);
    line.addEventListener('focusin', () => {
      if (!picked.size) active = block;
    });
    const wrap = el(line, 'div', 'doc-content');

    function changed(key) {
      delete block.raw;
      emit(key);
    }
    const info = readPortfolio(node);
    if (info) {
      line.classList.add('preview-row', 'story-edit-row');
      const bar = el(wrap, 'div', 'preview-actions');
      bar.append(plus, grip);
      el(bar, 'span', 'story-type', t(...blockKinds[info.kind]));
      btn(
        bar,
        t('Edit block', 'Editar bloco'),
        () => editPortfolio(info.kind, null, block),
        'preview-edit',
        t('Edit', 'Editar'),
      );
      btn(
        bar,
        t('Remove block', 'Remover bloco'),
        () => remove(block),
        'preview-remove',
        t('Remove', 'Remover'),
      );
      renderNode(wrap, node, { origin, media });
      return;
    }
    const config = readPreview(node);
    if (config) {
      line.classList.add('preview-row');
      const bar = el(wrap, 'div', 'preview-actions');
      bar.append(plus, grip);
      btn(
        bar,
        t('Edit preview', 'Editar prévia'),
        () => configure(block),
        'preview-edit',
        t('Edit', 'Editar'),
      );
      btn(
        bar,
        t('Remove preview', 'Remover prévia'),
        () => remove(block),
        'preview-remove',
        t('Remove', 'Remover'),
      );
      const slot = el(wrap, 'div');
      if (config.type === 'web-audio') {
        const controls = el(wrap, 'details', 'inline-audio');
        el(controls, 'summary', '', t('Customize player', 'Personalizar player'));
        // Read defaults from the localized template, never from a playing track.
        previewTemplates(origin, doc.documentElement.lang)
          .then((available) => {
            if (!controls.isConnected || !available['web-audio']) return;
            const model = new DOMParser().parseFromString(available['web-audio'], 'text/html');
            const defaults = audioDefaults(model.querySelector('.sample-demo'));
            const settings = { ...config.state };
            let label = config.title;
            audioFields(
              controls,
              t,
              { ...defaults, ...settings, title: label || defaults.title },
              (field, value, input) => {
                if (!line.isConnected || !blocks.includes(block)) return;
                if (field === 'title') label = value.trim();
                else if (value === undefined) delete settings[field];
                else settings[field] = value;
                block.node = previewNode('web-audio', label, settings);
                changed(input);
                const frame = slot.querySelector('iframe');
                const player = frame?.contentDocument?.querySelector('.sample-demo');
                if (player) {
                  frame.title = label || defaults.title;
                  applyAudio(player, { ...settings, title: frame.title });
                }
              },
              true,
            );
          })
          .catch(() => {
            controls.remove();
          });
      }
      mountPreview(slot, config, origin, (settings, key, reset) => {
        if (!line.isConnected || !blocks.includes(block)) return;
        block.node = previewNode(config.type, config.title, settings);
        changed(key);
        if (reset) draw();
      });
      return;
    }
    if (node.type === 'code') {
      wrap.classList.add('doc-code');
      const bar = el(wrap, 'div', 'code-bar');
      bar.dir = 'ltr';
      const language = el(bar, 'input', 'doc-language');
      language.placeholder = t('Language', 'Linguagem');
      language.setAttribute('aria-label', language.placeholder);
      language.maxLength = 32;
      language.value = node.lang || '';
      language.oninput = () => {
        node.lang = language.value.replace(/[^a-z0-9_+.#-]/gi, '');
        language.value = node.lang;
        changed(language);
        tint();
      };
      const pre = el(wrap, 'pre');
      const mirror = el(pre, 'code', 'story-highlight');
      mirror.setAttribute('aria-hidden', 'true');
      const code = el(pre, 'textarea');
      function tint() {
        highlight(mirror, node.value, node.lang);
        mirror.hidden = !mirror.children.length;
        pre.classList.toggle('syntax-on', !mirror.hidden);
      }
      code.onscroll = () => {
        mirror.scrollLeft = code.scrollLeft;
        mirror.scrollTop = code.scrollTop;
      };
      tint();
      btn(bar, t('Copy code', 'Copiar código'), async (e) => {
        const button = e.currentTarget;
        try {
          await navigator.clipboard.writeText(code.value);
          announcement.textContent = button.textContent = t('Copied', 'Copiado');
          setTimeout(() => {
            button.textContent = button.title;
          }, 1800);
        } catch {
          code.focus();
          code.select();
          announcement.textContent = t(
            'Code selected. Use Copy to copy it.',
            'Código selecionado. Use Copiar para copiá-lo.',
          );
        }
      });
      code.placeholder = t('Paste or type code', 'Cole ou digite o código');
      code.setAttribute('aria-label', t('Code', 'Código'));
      code.spellcheck = false;
      code.dir = 'ltr';
      code.wrap = 'off';
      code.rows = 1;
      code.value = node.value;
      const size = () => {
        code.style.height = 'auto';
        code.style.height = code.scrollHeight + 'px';
      };
      code.oninput = () => {
        size();
        node.value = code.value;
        changed(code);
        tint();
      };
      requestAnimationFrame(size);
      return;
    }
    if (
      node.type === 'paragraph' &&
      node.children.length === 1 &&
      node.children[0].type === 'image'
    ) {
      const image = node.children[0];
      wrap.classList.add('doc-image');
      if (image.url) renderNode(el(wrap, 'p'), image, { media, origin });
      const file = el(wrap, 'input');
      file.type = 'file';
      file.hidden = true;
      file.accept = 'image/jpeg,image/png,image/webp';
      file.onchange = () => {
        if (file.files[0]) attach(file.files[0], block);
      };
      file.oncancel = () => {
        if (!image.url) remove(block);
      };
      btn(
        wrap,
        image.url ? t('Replace image', 'Trocar imagem') : t('Choose image', 'Escolher imagem'),
        () => file.click(),
        'outline',
      );
      const alt = el(wrap, 'input');
      alt.value = image.alt;
      alt.placeholder = t('Image description', 'Descrição da imagem');
      alt.setAttribute('aria-label', alt.placeholder);
      alt.oninput = () => {
        image.alt = alt.value;
        changed(alt);
      };
      return;
    }
    renderNode(wrap, node, {
      origin,
      media,
      raw: block.raw,
      taskLabel: t('Task', 'Tarefa'),
      edit: (field, part) => {
        editable(field, part, block);
        if (part.type === 'listItem' && typeof part.checked === 'boolean') {
          const box = field.firstChild;
          box.onchange = () => {
            part.checked = box.checked;
            changed();
          };
        }
      },
    });
    const lab = wrap.querySelector(':scope > [data-lab]');
    if (lab) {
      const range = lab.querySelector('input[type=range]');
      const key = { motion: 'duration', button: 'radius', grid: 'columns' }[lab.dataset.lab];
      const update = (name, value, input) => {
        node.attributes = node.attributes.filter((attr) => attr.name !== name);
        if (value !== undefined) node.attributes.push({ type: 'mdxJsxAttribute', name, value });
        changed(input);
      };
      range.addEventListener('input', (event) => {
        if (event.detail !== 'replay') update(key, range.value, range);
      });
      const tools = el(wrap, 'div', 'inline-lab');
      if (lab.dataset.lab === 'motion') {
        const replay = () =>
          range.dispatchEvent(new win.CustomEvent('input', { detail: 'replay' }));
        const easing = el(el(tools, 'label', '', t('Easing', 'Curva de movimento')), 'select');
        for (const [value, label] of [
          ['ease-in-out', t('Smooth', 'Suave')],
          ['linear', t('Linear', 'Linear')],
          ['ease-in', t('Accelerate', 'Acelerar')],
          ['ease-out', t('Decelerate', 'Desacelerar')],
        ]) {
          el(easing, 'option', '', label).value = value;
        }
        easing.value = lab.dataset.easing || 'ease-in-out';
        easing.onchange = () => {
          lab.dataset.easing = easing.value;
          update('easing', easing.value, easing);
          replay();
        };
        btn(tools, t('Replay', 'Reproduzir'), replay);
        const ball = lab.querySelector('.lab-canvas span');
        const current = node.attributes.find((attr) => attr.name === 'accent')?.value;
        accentControl(tools, t, current, '#3ad5bb', (value, input) => {
          ball.style.background = value || '';
          update('accent', value, input);
        });
      }
      btn(tools, t('Reset block', 'Restaurar bloco'), () => {
        node.attributes = [];
        delete block.raw;
        redraw(block);
      });
      return;
    }
    if (node.type === 'table') {
      const actions = el(wrap, 'div', 'doc-table-tools');
      function growTable(column) {
        if (column) {
          node.align.push(null);
          node.children.forEach((r) => r.children.push(cell()));
        } else node.children.push(row(node.align.length));
        delete block.raw;
        draw();
        emit();
        const rows = rowFor(block).querySelector('table').rows;
        caret(column ? rows[0].cells[rows[0].cells.length - 1] : rows[rows.length - 1].cells[0]);
      }
      btn(actions, t('+ Row', '+ Linha'), () => growTable(false));
      btn(actions, t('+ Column', '+ Coluna'), () => growTable(true));
    }
  }
  function draw() {
    cancelMove?.();
    picked.clear();
    paper.classList.remove('picking');
    batch.hidden = true;
    closeMenu();
    paper.replaceChildren();
    active = null;
    view.hidden = previewOnly;
    view.title = preview ? t('Edit', 'Editar') : t('Preview', 'Prévia');
    view.setAttribute('aria-label', view.title);
    view.innerHTML = preview
      ? '<svg viewBox="0 0 24 24"><path d="m4 16 12-12 4 4-12 12-5 1zM14 6l4 4"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
    root.classList.toggle('reading-doc', preview);
    tools.hidden = append.hidden = preview;
    for (const field of [title, description]) {
      if (preview) {
        // Restore the heading and summary's actual accessible content when reading.
        for (const name of ['contenteditable', 'role', 'aria-label']) field.removeAttribute(name);
      } else {
        field.contentEditable = 'plaintext-only';
        field.setAttribute('role', 'textbox');
        field.setAttribute(
          'aria-label',
          field === title ? t('Page title', 'Título da página') : t('Summary', 'Resumo'),
        );
      }
    }
    description.hidden = preview && !description.textContent;
    if (preview) {
      renderBody(paper, previous, origin);
      return;
    }
    if (!blocks.length) blocks.push({ node: paragraph() });
    for (const members of blockUnits(blocks)) {
      if (members.length === 1) delete members[0].group;
      for (const item of members) drawBlock(item);
      if (members.length > 1) {
        for (const item of members) {
          const line = rowFor(item);
          line.dataset.group =
            item === members[0] ? 'start' : item === members.at(-1) ? 'end' : 'middle';
          const grip = line.querySelector('.doc-grip');
          grip.title = t('Group actions', 'Ações do grupo');
          grip.setAttribute('aria-label', grip.title);
        }
      }
    }
    updateContents(paper);
    mountLabs(paper);
    availability();
  }
  const viewport = window.visualViewport;
  function fitViewport() {
    if (viewport && matchMedia('(max-width:780px), (pointer:coarse)').matches) {
      modal.style.height = viewport.height + 'px';
      modal.style.top = viewport.offsetTop + 'px';
      modal.style.marginBlock = '0';
      const field = doc.activeElement;
      if (field === title || field === description || paper.contains(field)) {
        field.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
    } else {
      modal.style.height = modal.style.top = modal.style.marginBlock = '';
    }
  }
  viewport?.addEventListener('resize', fitViewport);
  viewport?.addEventListener('scroll', fitViewport);
  doc.addEventListener('focusin', (e) => {
    if (picked.size && !batch.contains(e.target) && !paper.contains(e.target)) clearPicked();
  });
  doc.onpointerdown = (e) => {
    if (picked.size && !batch.contains(e.target) && !paper.contains(e.target)) clearPicked();
    if (menuAnchor && !pop.contains(e.target) && !menuAnchor.trigger.contains(e.target))
      keepLiteral();
  };
  doc.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && cancelMove) {
      e.preventDefault();
      cancelMove();
      return;
    }
    if (menuAnchor) {
      const { trigger, slash } = menuAnchor;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (slash?.textContent.length > 1) keepLiteral();
        else closeMenu();
        trigger.focus({ preventScroll: true });
        return;
      }
      if (e.key === 'Tab') {
        keepLiteral();
        if (!slash) trigger.focus({ preventScroll: true });
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        selectOption(selected + (e.key === 'ArrowUp' ? -1 : 1));
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        pop.querySelector('button.chosen')?.click();
        return;
      }
      if (e.target.closest('.doc-menu')) return;
    }
    if (doc.querySelector('dialog[open]')) return;
    const shortcut = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    const key = e.key.toLowerCase();
    if (!preview && !e.defaultPrevented) {
      const grip = e.target.closest('.doc-grip');
      const item = grip && blocks[Array.from(paper.children).indexOf(grip.closest('.doc-block'))];
      if (picked.size && key === 'escape') {
        e.preventDefault();
        clearPicked(true);
        return;
      }
      if (picked.size && (key === 'delete' || key === 'backspace')) {
        e.preventDefault();
        deletePicked();
        return;
      }
      if (shortcut && (picked.size || item)) {
        if (key === 'a') {
          e.preventDefault();
          all.click();
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          copyBlocks(picked.size ? chosen() : unit(item));
          return;
        }
        if (key === 'v' && blockClipboard) {
          e.preventDefault();
          pasteBlocks(picked.size ? chosen().at(-1) : item);
          return;
        }
      }
      if (picked.size && !['z', 'y'].includes(key)) return;
    }
    if (
      !preview &&
      active &&
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      !e.shiftKey &&
      e.target.closest('.doc-block') === rowFor(active) &&
      !e.target.closest('.workshop')
    ) {
      if (e.key === '/') {
        e.preventDefault();
        const grip = rowFor(active).querySelector('.doc-grip');
        if (grip) menuAt(active, grip, null, true);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        insert(active, 'text');
        return;
      }
    }
    if (e.key === 'Escape' && !doc.querySelector('dialog[open]')) {
      e.preventDefault();
      modal.close();
      return;
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      ['z', 'y'].includes(e.key.toLowerCase()) &&
      !e.target.closest('.workshop')
    ) {
      e.preventDefault();
      e.shiftKey || e.key.toLowerCase() === 'y' ? travel(redo, undo) : travel(undo, redo);
    }
  };
  modal.onclose = () => {
    cancelMove?.();
    clearTimeout(copyTimer);
    observer.disconnect();
    layout.disconnect();
    win.removeEventListener('scroll', locateText);
    win.removeEventListener('resize', locateText);
    win.removeEventListener('scroll', followMenu);
    win.removeEventListener('resize', followMenu);
    viewport?.removeEventListener('resize', fitViewport);
    viewport?.removeEventListener('scroll', fitViewport);
    modal.remove();
    onClose();
    if (destination !== undefined) onNavigate(destination);
  };
  function followMenu() {
    if (menuAnchor) place(menuAnchor.trigger);
  }
  win.addEventListener('scroll', followMenu, { passive: true });
  win.addEventListener('resize', followMenu);
  draw();
  fitViewport();
  locateText();
  if (!entry.title && !previewOnly) title.focus();
  else win.focus();
}
