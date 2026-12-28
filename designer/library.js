import { contrast } from './skills.js';
import { stories, renderStory, storyBody } from './stories.js';

const groups = {
  custom: ['My components', 'Meus componentes'],
  interactive: ['Interactive', 'Interativos'],
  components: ['Components', 'Componentes'],
  elements: ['Elements', 'Elementos'],
  content: ['Content', 'Conteúdo'],
  sections: ['Sections', 'Seções'],
  templates: ['Templates', 'Modelos'],
  foundations: ['Foundations', 'Fundamentos'],
};

function node(parent, tag, className = '', text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}
function button(parent, text, action, className) {
  const el = node(parent, 'button', className, text);
  el.type = 'button';
  el.onclick = action;
  return el;
}
function select(parent, label, choices, value, onchange) {
  const el = node(parent, 'select');
  el.setAttribute('aria-label', label);
  el.title = label;
  for (const [key, name] of Object.entries(choices)) el.add(new Option(name, key));
  el.value = value;
  el.onchange = () => onchange(el.value);
  return el;
}
const fold = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function openLibrary(ctx) {
  const { t } = ctx;
  const label = (pair) => t(...pair);
  let trial;
  const tokens = () => ctx.page.appearance || ctx.native.defaultAppearance(ctx.page.accent);
  function palette() {
    const group = node(panel, 'details', 'lib-colors');
    node(group, 'summary', '', t('Test theme colors', 'Testar cores do tema'));
    const fields = node(group, 'div');
    for (const mode of comparison ? ['light', 'dark'] : [theme]) {
      const colors = node(fields, 'div', 'lib-chips');
      node(colors, 'strong', '', modes[mode]);
      for (const [key, name] of [
        ['bg', t('Background', 'Fundo')],
        ['text', t('Text', 'Texto')],
        ['accent', t('Accent', 'Destaque')],
      ]) {
        const input = node(colors, 'input');
        input.type = 'color';
        input.value = (trial || tokens())[mode][key];
        input.title = name;
        input.setAttribute('aria-label', name + ' · ' + modes[mode]);
        input.oninput = () => {
          trial ??= structuredClone(tokens());
          trial[mode][key] = input.value;
          apply.disabled = reset.disabled = false;
          for (const item of active)
            if (item.doc) ctx.native.applyAppearance(item.doc, { ...ctx.page, appearance: trial });
          clearTimeout(debounce);
          debounce = setTimeout(draw, 220);
        };
      }
    }
    const apply = button(group, t('Apply to this language', 'Aplicar neste idioma'), () => {
      if (!trial) return;
      ctx.applyTokens({ ...trial, initial: comparison ? ctx.theme : theme });
      trial = null;
      showList();
      inspect();
      draw();
    });
    const reset = button(group, t('Discard test', 'Descartar teste'), () => {
      trial = null;
      inspect();
      draw();
    });
    reset.disabled = apply.disabled = !trial;
    group.open = !!trial || current.category === 'foundations';
  }
  if (document.getElementById('studio-library')) return;
  if (!document.getElementById('library-style')) {
    const css = node(document.head, 'link');
    css.id = 'library-style';
    css.rel = 'stylesheet';
    css.href = new URL('./library.css', import.meta.url).href;
  }
  const saved = (ctx.items || []).map(({ id, name, content }) => ({
    id: 'custom-' + id,
    itemId: id,
    category: 'custom',
    name: [name, name],
    body: content.body,
    content,
    description: ['Your reusable blocks', 'Seus blocos reutilizáveis'],
  }));
  const list = [
    ...saved,
    ...stories.filter((s) => !ctx.onlyBlocks || s.body || s.variants?.some((v) => v.body)),
  ];
  let current =
    list.find((s) => s.id === ctx.initialId) || list.find((s) => s.id === 'grid-lab') || list[0];
  let theme = ctx.theme === 'light' ? 'light' : 'dark',
    rtl = /^(ar|he|fa|ur)(-|$)/.test(ctx.lang),
    comparison = false,
    device = 'auto';
  let state = 'default',
    variant = 0,
    values = {},
    tab = 'controls',
    generation = 0,
    active = [],
    debounce;
  const modal = node(document.body, 'dialog');
  modal.id = 'studio-library';
  modal.setAttribute('aria-labelledby', 'library-title');
  const heading = node(modal, 'div', 'lib-top');
  const browse = button(
    heading,
    '☰',
    () => toggleMenu(!modal.hasAttribute('data-menu')),
    'lib-browse',
  );
  browse.setAttribute('aria-label', t('Browse components', 'Explorar componentes'));
  browse.setAttribute('aria-expanded', 'false');
  const brand = node(heading, 'h2', '', t('Component library', 'Biblioteca'));
  brand.id = 'library-title';
  const total = node(heading, 'span', 'lib-count', String(list.length));
  // Keep the live Studio selection mounted while the technical catalog is open.
  const embedded = button(heading, 'Storybook', toggleBook, 'lib-embedded');
  embedded.hidden = true;
  embedded.setAttribute('aria-expanded', 'false');
  const book = node(heading, 'a', 'lib-storybook', '↗');
  function toggleBook() {
    const open = modal.toggleAttribute('data-storybook');
    embedded.setAttribute('aria-expanded', String(open));
    embedded.textContent = open ? t('← Library', '← Biblioteca') : 'Storybook';
    if (!open) {
      modal.querySelector('.lib-technical')?.remove();
      embedded.focus();
      resize();
      return;
    }
    const iframe = node(modal, 'iframe', 'lib-technical');
    iframe.title = t('Developer Storybook', 'Storybook técnico');
    iframe.referrerPolicy = 'no-referrer';
    iframe.src = book.href;
  }
  book.target = '_blank';
  book.rel = 'noopener noreferrer';
  book.hidden = true;
  book.title = t('Open developer Storybook in a new tab', 'Abrir Storybook técnico em outra aba');
  book.setAttribute('aria-label', book.title);
  const base = new URL('/storybook/', ctx.origin);
  // Plain exports may have no developer catalog. Never send editor data to it.
  fetch(new URL('catalog.json', base), { credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then((response) => response.ok && response.json())
    .then((info) => {
      if (info?.version === 1) embedded.hidden = book.hidden = false;
    })
    .catch(() => {});
  function linkStory() {
    const url = new URL(base);
    const lang = ['ar', 'pt-BR'].includes(ctx.lang) ? ctx.lang : 'en';
    if (!current.itemId) {
      const suffix = variant ? 'variant-' + variant : 'default';
      url.searchParams.set('path', '/story/profolio-' + current.id + '--' + suffix);
      url.searchParams.set('args', 'state:' + state);
    }
    url.searchParams.set('globals', 'theme:' + theme + ';language:' + lang);
    book.href = url.href;
  }
  const design = button(heading, t('Design', 'Design'), () => finish(ctx.design), 'lib-design');
  design.hidden = !!ctx.onlyBlocks;
  design.title = t('Edit theme tokens', 'Editar tokens do tema');
  const close = button(heading, '×', () => modal.close(), 'lib-close');
  close.setAttribute('aria-label', t('Close library', 'Fechar biblioteca'));
  if (ctx.onlyBlocks) close.style.marginInlineStart = 'auto';
  const rail = node(modal, 'div', 'lib-rail');
  rail.id = 'library-browser';
  browse.setAttribute('aria-controls', rail.id);
  const search = node(rail, 'input');
  search.type = 'search';
  search.placeholder = t('Find a component…', 'Buscar componente…');
  search.setAttribute('aria-label', search.placeholder);
  // Remember only opaque IDs on this device. Never persist names, properties, or drafts.
  const key = 'profolio:library:' + ctx.lang + ':';
  function readList(name) {
    try {
      const stored = JSON.parse(localStorage.getItem(key + name));
      if (Array.isArray(stored)) return stored.filter((id) => typeof id === 'string');
    } catch {
      /* Browser storage is optional. */
    }
    return [];
  }
  function saveList(name, ids) {
    try {
      localStorage.setItem(key + name, JSON.stringify(ids));
    } catch {
      /* Keep in memory. */
    }
  }
  const favorites = new Set(readList('favorites'));
  let recent = readList('recent');
  const lists = {
    all: t('All components', 'Todos os componentes'),
    favorites: t('Favorites', 'Favoritos'),
    recent: t('Recently viewed', 'Recentes'),
  };
  const filter = select(rail, t('Filter components', 'Filtrar componentes'), lists, 'all', () => {
    results.scrollTop = 0;
    showList();
  });
  const results = node(rail, 'div', 'lib-results');
  results.id = 'library-results';
  results.setAttribute('role', 'group');
  results.setAttribute('aria-label', t('Components', 'Componentes'));
  search.setAttribute('aria-controls', results.id);
  const announcement = node(rail, 'span', 'lib-status');
  announcement.setAttribute('role', 'status');
  const workspace = node(modal, 'div', 'lib-work');
  const titlebar = node(workspace, 'div', 'lib-title');
  const title = node(titlebar, 'h3');
  title.tabIndex = -1;
  const favorite = button(
    titlebar,
    '',
    () => {
      if (favorites.has(current.id)) favorites.delete(current.id);
      else favorites.add(current.id);
      saveList('favorites', [...favorites]);
      favoriteState();
      showList();
    },
    'lib-favorite',
  );
  function favoriteState() {
    const on = favorites.has(current.id);
    favorite.textContent = on ? '★' : '☆';
    favorite.title = t('Favorite', 'Favorito') + ' · ' + label(current.name);
    favorite.setAttribute('aria-label', favorite.title);
    favorite.setAttribute('aria-pressed', String(on));
  }
  const category = node(titlebar, 'span');
  const enlarge = button(
    titlebar,
    '',
    () => {
      modal.toggleAttribute('data-expanded');
      updateSize();
    },
    'lib-expand',
  );
  function updateSize() {
    const full = modal.hasAttribute('data-expanded');
    enlarge.textContent = full
      ? t('Show controls', 'Ver controles')
      : t('Expand preview', 'Ampliar prévia');
    enlarge.setAttribute('aria-expanded', String(full));
  }
  updateSize();
  const toolbar = node(workspace, 'div', 'lib-tools');
  select(
    toolbar,
    t('Viewport', 'Tela'),
    {
      auto: t('Fit', 'Ajustar'),
      phone: t('Phone', 'Celular'),
      tablet: 'Tablet',
      desktop: 'Desktop',
    },
    device,
    (v) => {
      device = v;
      resize();
    },
  );
  const modes = {
    light: t('Light', 'Claro'),
    dark: t('Dark', 'Escuro'),
    compare: t('Compare', 'Comparar'),
  };
  select(toolbar, t('Theme', 'Tema'), modes, theme, (v) => {
    comparison = v === 'compare';
    if (!comparison) theme = v;
    showList();
    inspect();
    draw();
  });
  const states = {
    default: t('Default', 'Padrão'),
    hover: t('Hover', 'Hover'),
    focus: t('Focus', 'Foco'),
    disabled: t('Disabled', 'Desativado'),
    loading: t('Loading', 'Carregando'),
    empty: t('Empty', 'Vazio'),
    error: t('Error', 'Erro'),
  };
  const stateMenu = select(toolbar, t('State', 'Estado'), states, state, (v) => {
    state = v;
    draw();
  });
  const dir = button(toolbar, 'RTL', () => {
    rtl = !rtl;
    dir.setAttribute('aria-pressed', String(rtl));
    draw();
  });
  dir.title = t('Right-to-left layout', 'Layout da direita para a esquerda');
  dir.setAttribute('aria-pressed', String(rtl));
  const stage = node(workspace, 'div', 'lib-stage');
  const inspector = node(workspace, 'div', 'lib-inspector');
  const tabs = node(inspector, 'div', 'lib-tabs');
  const panel = node(inspector, 'div', 'lib-panel');
  const footer = node(modal, 'div', 'lib-footer');
  const menuMedia = matchMedia('(max-width:800px)');
  function finish(action) {
    modal.close();
    modal.remove();
    action();
  }
  function toggleMenu(open) {
    modal.toggleAttribute('data-menu', open);
    browse.setAttribute('aria-expanded', String(open));
    if (menuMedia.matches && modal.open) {
      if (open) results.querySelector('[aria-current]')?.focus({ preventScroll: false });
      if (!open || !results.querySelector('[aria-current]')) browse.focus();
    }
  }
  function choose(story) {
    toggleMenu(false);
    recent = [story.id, ...recent.filter((id) => id !== story.id)].slice(0, 12);
    saveList('recent', recent);
    if (current === story) showList();
    else {
      current = story;
      values = {};
      variant = 0;
      state = stateMenu.value = 'default';
      tab = 'controls';
      refresh();
    }
    // The selected result has been replaced. Move focus into the visible
    // inspector instead of losing the next Tab to the document body.
    title.focus({ preventScroll: true });
  }
  function showList() {
    const term = fold(search.value.trim());
    results.replaceChildren();
    let count = 0;
    const mode = filter.value;
    const sections = mode === 'all' ? groups : { [mode]: [lists[mode], lists[mode]] };
    for (const [key, names] of Object.entries(sections)) {
      const matches = list.filter(
        (s) =>
          (mode === 'recent'
            ? recent.includes(s.id)
            : mode === 'favorites'
              ? favorites.has(s.id)
              : s.category === key) &&
          fold([s.id, ...s.name, ...s.description, ...names].join(' ')).includes(term),
      );
      if (mode === 'recent') matches.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
      if (!matches.length) continue;
      count += matches.length;
      const head = node(results, 'div', 'lib-group', label(names));
      node(head, 'span', '', String(matches.length));
      for (const story of matches) {
        const pick = button(results, label(story.name), () => choose(story));
        if (favorites.has(story.id))
          node(pick, 'span', 'lib-star', '★').setAttribute('aria-hidden', 'true');
        pick.dataset.story = story.id;
        const thumb = node(pick, 'span', 'lib-mini');
        pick.prepend(thumb);
        thumb.setAttribute('aria-hidden', 'true');
        const spec = (trial || tokens())[theme];
        thumb.style.backgroundColor = spec.bg;
        thumb.style.color = spec.accent;
        const layouts = {
          audio: 'M5 12v4m5-8v12m5-16v20m5-13v6m5-10v14m5-12v10m5-6v2',
          columns: 'M4 6h13v16H4zM23 6h13v16H23z',
          grid: 'M5 5h7v7H5zM17 5h7v7h-7zM29 5h7v7h-7zM5 17h7v6H5zM17 17h7v6h-7zM29 17h7v6h-7z',
          palette: 'M5 18h6m-6-4h6m-6-4h6m6 8h6m-6-4h6m-6-4h6m6 8h6m-6-4h6m-6-4h6',
          media: 'M4 4h32v20H4zM4 21l10-9 7 6 5-4 10 8M27 9h1',
          text: 'M6 6h18M6 13h28M6 19h24',
          action: 'M8 8h24q5 0 5 6t-5 6H8q-5 0-5-6t5-6M15 14h10',
          page: 'M4 4h32v20H4zM4 10h32M14 10v14M19 15h10M19 19h6',
          code: 'M11 8l-7 6 7 6M23 5l-6 18M29 8l7 6-7 6',
          card: 'M3 5h34v18H3zM8 10h8v8H8zM20 11h12M20 16h8',
        };
        const id = story.id;
        const shape = /audio|motion/.test(id)
          ? 'audio'
          : /button|badge|link/.test(id)
            ? 'action'
            : /grid|table|icon/.test(id)
              ? 'grid'
              : /theme|colors/.test(id)
                ? 'palette'
                : /gallery|image|compare|carousel|video/.test(id)
                  ? 'media'
                  : /code|terminal/.test(id)
                    ? 'code'
                    : /columns|layers/.test(id)
                      ? 'columns'
                      : story.category === 'content'
                        ? 'text'
                        : story.category === 'templates'
                          ? 'page'
                          : 'card';
        thumb.innerHTML =
          '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
          layouts[shape] +
          '"/></svg>';
        if (story === current) pick.setAttribute('aria-current', 'true');
      }
    }
    total.textContent = String(count);
    announcement.textContent = t('Results', 'Resultados') + ' · ' + count;
    if (!count)
      node(
        results,
        'p',
        '',
        !term && mode === 'favorites'
          ? t(
              'Use ☆ beside a component name to save it here.',
              'Use ☆ ao lado do nome para salvar um favorito.',
            )
          : !term && mode === 'recent'
            ? t(
                'Components you open will appear here.',
                'Os componentes que você abrir aparecerão aqui.',
              )
            : t('No matches. Try another name.', 'Nenhum resultado. Tente outro nome.'),
      );
  }
  search.oninput = () => {
    results.scrollTop = 0;
    showList();
  };
  search.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const first = results.querySelector('button');
      if (e.key === 'Enter') first?.click();
      else first?.focus();
    }
  };
  results.onkeydown = (e) => {
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)
    )
      return;
    const items = Array.from(results.querySelectorAll('button'));
    const index = items.indexOf(e.target);
    if (index < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && !index) return search.focus();
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : index + (e.key === 'ArrowDown' ? 1 : -1);
    items[next]?.focus();
  };
  rail.onkeydown = (e) => {
    if (e.key === 'Escape' && !e.isComposing && search.value) {
      e.preventDefault();
      search.value = '';
      search.oninput();
      search.focus();
    }
  };
  const sections = {
    controls: t('Properties', 'Propriedades'),
    access: t('Accessibility', 'Acessibilidade'),
    code: t('Code', 'Código'),
    usage: t('Usage', 'Uso'),
  };
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', t('Component details', 'Detalhes do componente'));
  panel.id = 'library-panel';
  panel.setAttribute('role', 'tabpanel');
  panel.tabIndex = 0;
  tabs.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const items = Array.from(tabs.children);
    const index = items.indexOf(e.target);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : (index + items.length + (e.key === 'ArrowRight' ? 1 : -1)) % items.length;
    items[next].focus();
    items[next].click();
  };
  for (const [id, name] of Object.entries(sections)) {
    const b = button(tabs, name, () => {
      tab = id;
      inspect();
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    b.dataset.panel = id;
    b.id = 'library-tab-' + id;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', panel.id);
  }
  const body = () => (current.itemId ? current.content.body : storyBody(current, variant, values));
  const content = () => ({ ...structuredClone(current.content || {}), body: body(), mdx: true });
  function actions() {
    footer.replaceChildren();
    if (!ctx.onlyBlocks && current.itemId && ctx.edit)
      button(footer, t('Edit', 'Editar'), () => finish(() => ctx.edit(current.itemId)));
    if (!ctx.onlyBlocks && current.itemId && ctx.remove)
      button(
        footer,
        t('Remove', 'Remover'),
        () => {
          if (
            confirm(
              t(
                'Remove this component from the library?',
                'Remover este componente da biblioteca?',
              ),
            )
          )
            finish(() => ctx.remove(current.itemId));
        },
        'lib-remove',
      );
    if (current.content || current.body || body()) {
      if (!ctx.onlyBlocks && ctx.save && !current.itemId)
        button(footer, t('Save as…', 'Salvar como…'), () => {
          const name = prompt(t('Component name', 'Nome do componente'), label(current.name));
          if (name?.trim()) finish(() => ctx.save(name.trim(), content()));
        });
      if (ctx.allowLinks && current.itemId)
        button(
          footer,
          t('Link', 'Vincular'),
          () => finish(() => ctx.insert(content(), current.itemId)),
          'lib-link',
        );
      button(
        footer,
        current.itemId ? t('Insert copy', 'Inserir cópia') : t('Insert', 'Inserir'),
        () => finish(() => ctx.insert(content())),
        'lib-primary',
      );
    } else if (current.section)
      button(
        footer,
        t('Open section', 'Abrir seção'),
        () => finish(() => ctx.section(current.section)),
        'lib-primary',
      );
    else if (current.route || current.id === 'home')
      button(
        footer,
        t('Open page', 'Abrir página'),
        () => finish(() => ctx.openRoute(current.route || '')),
        'lib-primary',
      );
    else button(footer, t('Edit design', 'Editar design'), () => finish(ctx.design), 'lib-primary');
  }
  function inspect() {
    for (const btn of tabs.children) {
      const selected = btn.dataset.panel === tab;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected) panel.setAttribute('aria-labelledby', btn.id);
    }
    panel.replaceChildren();
    panel.scrollTop = 0;
    if (tab === 'controls') {
      node(panel, 'p', '', label(current.description));
      if (ctx.applyTokens) palette();
      if (current.variants?.length) {
        const field = node(panel, 'label', '', t('Variant', 'Variante'));
        select(
          field,
          t('Variant', 'Variante') + ' · ' + label(current.name),
          Object.fromEntries(current.variants.map((v, i) => [i, label(v.name)])),
          variant,
          (v) => {
            variant = Number(v);
            values = {};
            const offset = panel.scrollTop;
            inspect();
            panel.scrollTop = offset;
            panel.querySelector('select')?.focus({ preventScroll: true });
            draw();
            actions();
          },
        );
      }
      for (const field of current.fields || []) {
        const line = node(panel, 'label', '', label(field.label));
        const input = node(line, 'input');
        input.type = field.type || 'text';
        input.dataset.property = field.key;
        const lab = current.lab;
        const sample = variant === 1 ? current.alt?.[field.key] : undefined;
        if (lab?.key === field.key) {
          input.type = 'number';
          input.min = lab.min;
          input.max = lab.max;
          input.step = lab.step;
          input.value = values[field.key] ?? [lab.initial, lab.min, lab.max][variant];
        } else input.value = values[field.key] ?? sample ?? field.value;
        if (input.type === 'text')
          input.maxLength = current.preview
            ? ['artist', 'track1'].includes(field.key)
              ? 32
              : 120
            : field.key === 'url'
              ? 2048
              : 160;
        if (input.type === 'number')
          input.onblur = () => {
            const fallback = [lab.initial, lab.min, lab.max][variant];
            const n = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : fallback;
            const exact = Math.min(lab.max, Math.max(lab.min, Math.round(n / lab.step) * lab.step));
            if (input.value !== String(exact)) {
              input.value = String(exact);
              input.oninput();
            }
          };
        input.oninput = () => {
          values[field.key] = input.value;
          clearTimeout(debounce);
          debounce = setTimeout(() => {
            draw();
          }, 180);
        };
      }
      if (Object.keys(values).length || current.fields?.length)
        button(panel, t('Reset properties', 'Restaurar propriedades'), () => {
          values = {};
          inspect();
          draw();
          actions();
        });
      if (current.itemId && ctx.allowLinks)
        node(
          panel,
          'small',
          '',
          t(
            'Links follow edits to the original. Copies stay independent.',
            'Vínculos acompanham as edições do original. Cópias são independentes.',
          ),
        );
      if (!ctx.onlyBlocks && current.section && body())
        button(panel, t('Open section', 'Abrir seção'), () =>
          finish(() => ctx.section(current.section)),
        );
      const peers = list.filter((s) => s !== current && s.category === current.category);
      if (peers.length) {
        const related = node(panel, 'div', 'lib-related');
        node(related, 'strong', '', t('Related components', 'Componentes relacionados'));
        const rank = (s) =>
          s.id.split('-').filter((word) => current.id.split('-').includes(word)).length;
        for (const story of peers.sort((a, b) => rank(b) - rank(a)).slice(0, 3))
          button(related, label(story.name), () => {
            choose(story);
            favorite.focus({ preventScroll: true });
          });
      }
    } else if (tab === 'usage') {
      const links = ctx.usage(current);
      if (!links.length)
        node(
          panel,
          'p',
          '',
          t('No identified uses in this edition.', 'Nenhum uso identificado nesta edição.'),
        );
      else {
        const ul = node(panel, 'ul');
        for (const entry of links) node(ul, 'li', '', entry);
      }
    } else if (tab === 'code') {
      const raw = body();
      const doc = active[0]?.doc;
      if (!raw && !doc) {
        node(panel, 'p', '', t('Loading…', 'Carregando…'));
        return;
      }
      const code = raw || (doc.querySelector('[data-specimen]') || doc.body).innerHTML;
      const copy = button(panel, t('Copy ', 'Copiar ') + (raw ? 'MDX' : 'HTML'), async () => {
        try {
          await navigator.clipboard.writeText(code);
          copy.textContent = t('Copied', 'Copiado');
        } catch {
          copy.textContent = t('Select the code below', 'Selecione o código abaixo');
        }
      });
      node(panel, 'pre', '', code);
    } else {
      for (const { doc, mode } of active) {
        node(panel, 'strong', '', modes[mode]);
        if (!doc?.defaultView) {
          node(panel, 'p', '', t('Checking…', 'Verificando…'));
          continue;
        }
        const css = doc.defaultView.getComputedStyle(doc.documentElement);
        const token = (name) => css.getPropertyValue('--' + name).trim();
        for (const [name, key] of [
          [t('Text', 'Texto'), 'text'],
          [t('Accent', 'Destaque'), 'hot'],
        ]) {
          if (![token(key), token('bg')].every((c) => /^#[a-f0-9]{6}$/i.test(c))) continue;
          const ratio = contrast(token(key), token('bg'), mode);
          const stat = node(panel, 'div', 'lib-stat', name + ' / ' + t('background', 'fundo'));
          node(stat, 'b', ratio < 4.5 ? 'lib-remove' : '', ratio.toFixed(2) + ' : 1');
        }
        const stats = [
          [t('Tab stops', 'Paradas de Tab'), 'a[href],input,button,select,textarea,[tabindex]'],
          [t('Images missing alt', 'Imagens sem alt'), 'img:not([alt])'],
        ];
        for (const [name, query] of stats) {
          const matches = Array.from(doc.querySelectorAll(query)).filter(
            (n) =>
              n.getClientRects().length &&
              doc.defaultView.getComputedStyle(n).visibility === 'visible' &&
              (n.tagName === 'IMG' ||
                (n.tabIndex >= 0 && !n.matches(':disabled') && !n.closest('[inert]'))),
          );
          const stat = node(panel, 'div', 'lib-stat', name);
          node(stat, 'b', '', String(matches.length));
        }
      }
      node(
        panel,
        'small',
        '',
        t(
          'Aim for 4.5 : 1 for normal text. Test focus with Tab in the preview. These checks cover the main frame only.',
          'Busque 4,5 : 1 para texto normal. Teste o foco com Tab na prévia. A análise cobre só o quadro principal.',
        ),
      );
    }
  }
  function resize() {
    for (const { slot, frame, caption, mode } of active) {
      const width = { phone: 390, tablet: 768, desktop: 1280 }[device] || slot.clientWidth;
      if (!width || !slot.clientWidth) continue;
      const scale = Math.min(1, slot.clientWidth / width);
      frame.style.width = width + 'px';
      frame.style.height = slot.clientHeight / scale + 'px';
      frame.style.transform = 'scale(' + scale + ')';
      frame.style.left = (slot.clientWidth - width * scale) / 2 + 'px';
      caption.textContent =
        modes[mode] +
        ' · ' +
        width +
        ' px' +
        (scale < 1 ? ' · ' + Math.round(scale * 100) + '%' : '');
    }
  }
  const observer = new ResizeObserver(resize);
  async function draw() {
    linkStory();
    clearTimeout(debounce);
    const token = ++generation;
    observer.disconnect();
    active = [];
    stage.replaceChildren();
    stage.classList.toggle('lib-compare', comparison);
    for (const mode of comparison ? ['light', 'dark'] : [theme]) {
      const box = node(stage, 'div', 'lib-box');
      const caption = node(box, 'div', 'lib-caption', modes[mode]);
      const slot = node(box, 'div', 'lib-slot');
      slot.dataset.theme = mode;
      const frame = node(slot, 'iframe');
      frame.setAttribute('sandbox', 'allow-same-origin');
      frame.title = label(current.name) + ' · ' + modes[mode];
      const item = { slot, frame, caption, mode };
      active.push(item);
      observer.observe(slot);
    }
    resize();
    if (tab === 'code' || tab === 'access') inspect();
    await Promise.all(
      active.map(async (item) => {
        try {
          await renderStory(item.frame, current, {
            ...ctx,
            mountGuide:
              ctx.mountGuide || (async (win) => (await import('./guide.js')).mountGuide(win)),
            page: trial ? { ...ctx.page, appearance: trial } : ctx.page,
            theme: item.mode,
            variant,
            values: { ...values },
            rtl,
            state,
          });
          if (token !== generation) return;
          item.doc = item.frame.contentDocument;
          if (current.lab) {
            const key = current.lab.key;
            const range = item.doc?.querySelector('[data-lab] input');
            range?.addEventListener('input', () => {
              if (token !== generation) return;
              values[key] = range.value;
              const input = panel.querySelector('[data-property="' + key + '"]');
              if (input) input.value = range.value;
              if (tab === 'code') inspect();
              for (const other of active) {
                if (other === item) continue;
                const peer = other.doc?.querySelector('[data-lab] input');
                if (peer && peer.value !== range.value) {
                  peer.value = range.value;
                  peer.dispatchEvent(new Event('input'));
                }
              }
            });
          }
          item.doc?.addEventListener('keydown', (e) => {
            if (
              e.key === 'Escape' &&
              !e.defaultPrevented &&
              !item.doc.querySelector('dialog[open]')
            ) {
              e.preventDefault();
              exitLayer();
            }
          });
        } catch {
          if (token !== generation) return;
          item.slot.replaceChildren();
          button(item.slot, t('Retry preview', 'Tentar prévia novamente'), draw);
        }
      }),
    );
    if (token === generation && (tab === 'access' || tab === 'code')) inspect();
  }
  function refresh() {
    modal.removeAttribute('data-expanded');
    updateSize();
    favoriteState();
    title.textContent = label(current.name);
    category.textContent = label(groups[current.category]);
    showList();
    inspect();
    actions();
    draw();
    workspace.scrollTop = 0;
  }
  function exitLayer() {
    if (modal.hasAttribute('data-storybook')) toggleBook();
    else if (menuMedia.matches && modal.hasAttribute('data-menu')) toggleMenu(false);
    else if (modal.hasAttribute('data-expanded')) {
      modal.removeAttribute('data-expanded');
      updateSize();
      enlarge.focus();
    } else modal.close();
  }
  modal.addEventListener('cancel', (e) => {
    e.preventDefault();
    exitLayer();
  });
  modal.onclose = () => {
    generation++;
    clearTimeout(debounce);
    observer.disconnect();
    window.visualViewport?.removeEventListener('resize', fit);
    modal.remove();
  };
  function fit() {
    const viewport = window.visualViewport;
    if (!viewport || viewport.scale !== 1) return;
    modal.style.setProperty('--lib-height', viewport.height + 'px');
    modal.style.setProperty('--lib-top', viewport.offsetTop + 'px');
  }
  window.visualViewport?.addEventListener('resize', fit);
  if (menuMedia.matches && !ctx.initialId) toggleMenu(true);
  modal.showModal();
  fit();
  refresh();
  if (!menuMedia.matches)
    results.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
}
