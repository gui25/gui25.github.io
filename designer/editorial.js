// Private, origin-local restore points. Never part of a public snapshot.
const versions = (entry) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('profolio-studio-timeline', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('history', { autoIncrement: true });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('history', entry ? 'readwrite' : 'readonly');
      const store = tx.objectStore('history');
      if (entry) store.add(entry);
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        if (entry) for (const key of keys.result.slice(0, -12)) store.delete(key);
      };
      const items = entry ? null : store.getAll();
      tx.oncomplete = () => resolve(items?.result.reverse());
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function changes(a, b, t) {
  const groups = [
    [t('Profile', 'Perfil'), ['name', 'nameSuffix', 'role', 'bio', 'about', 'image', 'portrait']],
    [t('Contact', 'Contato'), ['email', 'contactTitle', 'contactText']],
    [t('Experience', 'Experiência'), ['jobs']],
    [t('Skills', 'Habilidades'), ['skills', 'skillIcons']],
    [t('Projects', 'Projetos'), ['projects']],
    [
      t('Design and sections', 'Design e seções'),
      [
        'library',
        'favicon',
        'uiText',
        'listings',
        'sections',
        'introBlocks',
        'appearance',
        'webAudio',
        'accent',
        'theme',
        'labels',
      ],
    ],
    ['SEO', ['seo']],
  ];
  const byLang = (record, id) => (record?.lang === id ? record : record?.translations?.[id]);
  const result = [];
  const ids = new Set([
    a?.lang,
    ...Object.keys(a?.translations || {}),
    b.lang,
    ...Object.keys(b.translations || {}),
  ]);
  for (const id of ids) {
    if (!id) continue;
    const before = byLang(a, id),
      after = byLang(b, id);
    if (!before || !after) {
      result.push(
        id +
          ' · ' +
          (after ? t('New language', 'Novo idioma') : t('Removed language', 'Idioma removido')),
      );
      continue;
    }
    const labels = groups
      .filter(([, fields]) => fields.some((k) => !same(before[k], after[k])))
      .map(([label]) => label);
    if (
      !same(
        (a.posts || []).filter((p) => !p.standalone && p.lang === id),
        (b.posts || []).filter((p) => !p.standalone && p.lang === id),
      )
    )
      labels.push('Blog');
    if (
      !same(
        (a.posts || []).filter((p) => p.standalone && p.lang === id),
        (b.posts || []).filter((p) => p.standalone && p.lang === id),
      )
    )
      labels.push(t('Pages', 'Páginas'));
    if (labels.length) result.push(id + ' · ' + labels.join(', '));
  }
  return result;
}

// Only compare already sanitized snapshots. Never build a release from a DOM index.
export function releaseRows(before, after) {
  const rows = [];
  for (const view of [after, ...Object.values(after.translations || {})]) {
    const lang = view.lang;
    const prior = before?.lang === lang ? before : before?.translations?.[lang];
    function group(kind, section, previous, next, identify) {
      const allowed =
        !prior ||
        (!prior.sections?.some((s) => s.id === section && s.hidden) &&
          (kind !== 'experience' || prior.jobs));
      const old = previous || [],
        fresh = next || [];
      const keyOf = (item) => identify(item) || '';
      const describe = (item) =>
        kind === 'experience' ? [item.company, item.title].filter(Boolean).join(' — ') : item.title;
      for (const item of fresh) {
        const key = keyOf(item);
        const matches = old.filter((other) => keyOf(other) === key);
        if (matches.length === 1 && same(matches[0], item)) continue;
        rows.push({
          title: describe(item),
          lang,
          kind,
          key,
          change: matches.length ? 'updated' : 'added',
          selectable: !!(
            allowed &&
            key &&
            describe(item).trim() &&
            matches.length <= 1 &&
            fresh.filter((other) => keyOf(other) === key).length === 1
          ),
        });
      }
      for (const item of old)
        if (!fresh.some((other) => keyOf(other) === keyOf(item)))
          rows.push({
            title: describe(item),
            lang,
            kind,
            key: keyOf(item),
            change: 'removed',
            selectable: false,
          });
    }
    group(
      'project',
      'portfolio',
      prior?.projects,
      view.projects,
      (item) => item.id || item.page || item.url,
    );
    group('experience', 'experience', prior?.jobs, view.jobs, (item) => item.id);
    group(
      'post',
      'blog',
      before?.posts?.filter((p) => !p.standalone && p.lang === lang),
      after.posts?.filter((p) => !p.standalone && p.lang === lang),
      (item) => (item.page ? 'page/' : 'post/') + item.slug,
    );
    group(
      'standalone',
      'pages',
      before?.posts?.filter((p) => p.standalone && p.lang === lang),
      after.posts?.filter((p) => p.standalone && p.lang === lang),
      (item) => 'pages/' + item.slug,
    );
  }
  return rows;
}

export function releaseChecks(page, t, parse) {
  const issues = [];
  const editions = [page, ...Object.values(page.translations || {})];
  for (const view of editions) {
    const warn = (title, message) =>
      issues.push([view.lang, title, message].filter(Boolean).join(' · '));
    if (!(view.seo?.title || view.name).trim() || !(view.seo?.description || view.bio).trim())
      warn('SEO', t('Add a title and description', 'Adicione título e descrição'));
    if (view !== page && page.bio.trim() && view.bio.trim() === page.bio.trim())
      warn(
        t('Translation', 'Tradução'),
        t('Bio matches the original language', 'Bio igual à do idioma principal'),
      );
    function inspect(item, title) {
      if (!parse || !item?.body || !/[!\[]/.test(item.body)) return;
      const findings = new Set();
      const visit = (node) => {
        if (node.type === 'image' && !node.alt?.trim())
          findings.add(t('Check image alt text', 'Revise o texto alternativo da imagem'));
        if (node.type === 'link' || node.type === 'image') {
          const url = node.url?.trim() || '';
          if (
            !url ||
            url === '#' ||
            (/^(?:[a-z]+:|\/\/)/i.test(url) && !/^(?:https?:\/\/|mailto:|tel:)/i.test(url))
          )
            findings.add(t('Check the destination', 'Revise o destino do link'));
          else if (/^https?:/i.test(url)) {
            try {
              new URL(url);
            } catch {
              findings.add(t('Invalid URL', 'URL inválida'));
            }
          }
        }
        node.children?.forEach(visit);
      };
      for (const { node } of parse(item.body, !item.mdx)) visit(node);
      for (const issue of findings) warn(title, issue);
    }
    for (const item of [
      ...view.projects,
      ...(view.jobs || []),
      ...(page.posts || []).filter((p) => p.lang === view.lang),
    ]) {
      const title = item.title || item.company || t('Untitled', 'Sem título');
      if (
        !(item.title || item.company || '').trim() ||
        (view.projects.includes(item) && !item.url && !item.id && !item.page)
      )
        warn(title, t('Check title and destination', 'Verifique título e destino'));
      if (!(item.seo?.description?.trim() || item.description?.trim() || item.body?.trim()))
        warn(title, t('Add a summary', 'Adicione um resumo'));
      inspect(item, title);
      inspect(item.cardBlock, title);
    }
    for (const section of view.sections || [])
      inspect(section.content, section.title || section.id);
  }
  return issues;
}

export function editorial({
  el,
  act,
  t,
  open,
  sheet,
  dialog,
  normalize,
  publicContent,
  getData,
  compareVersion,
  currentPage,
  restore,
  change,
  studioRequest,
  languages,
  siteOrigin,
}) {
  const message = t(
    'Browser storage unavailable. Download a JSON backup.',
    'Armazenamento indisponível. Baixe um backup JSON.',
  );
  let timer;
  const checkpoint = (data, label) => versions({ at: Date.now(), label, data: normalize(data) });
  function auto(data) {
    clearTimeout(timer);
    timer = setTimeout(() => checkpoint(data, t('Autosave', 'Automático')).catch(() => {}), 30000);
  }
  const details = (parent, title) => {
    const box = el('details', parent);
    box.className = 'review-part';
    el('summary', box, title);
    return box;
  };
  async function history() {
    open(t('Version history', 'Histórico de versões'));
    const box = el('div', sheet);
    el(
      'p',
      box,
      t(
        'Last 12 copies in this browser. Restoring updates the private draft only.',
        'Últimas 12 cópias neste navegador. Restaurar altera apenas o rascunho privado.',
      ),
    );
    const save = act(
      box,
      t('Save version now', 'Salvar versão agora'),
      async () => {
        save.disabled = true;
        try {
          await checkpoint(getData(), t('Manual', 'Manual'));
          await history();
        } catch {
          el('p', box, message);
          save.disabled = false;
        }
      },
      'main',
    );
    try {
      const list = await versions();
      if (!list.length) el('p', box, t('No saved versions yet.', 'Ainda não há versões salvas.'));
      for (const v of list) {
        const row = details(
          box,
          new Date(v.at).toLocaleString(document.documentElement.lang) + ' · ' + v.label,
        );
        el('p', row, v.data.name + ' · ' + v.data.role);
        if (compareVersion)
          act(row, t('Compare visually', 'Comparar visualmente'), () =>
            compareVersion(v.data, getData()),
          );
        const diff = changes(v.data, getData(), t);
        el('p', row, diff.join(' / ') || t('Same content', 'Conteúdo idêntico'));
        act(
          row,
          t('Restore draft', 'Restaurar rascunho'),
          async (e) => {
            if (
              !confirm(
                t(
                  'Replace this draft? A copy will be kept.',
                  'Substituir o rascunho? Uma cópia será guardada.',
                ),
              )
            )
              return;
            const old = getData();
            e.currentTarget.disabled = true;
            try {
              await checkpoint(old, t('Before restore', 'Antes de restaurar'));
              if (!row.isConnected || !dialog.open || getData() !== old) return;
              restore(normalize(v.data));
            } catch {
              el('p', row, message);
            }
          },
          'outline',
        );
      }
    } catch {
      el('p', box, message);
    }
  }
  function seo() {
    const base = getData();
    const views = [base, ...Object.values(base.translations || {})];
    const edits = new Map(
      views.map((view) => [
        view.lang,
        { title: view.seo?.title || '', description: view.seo?.description || '' },
      ]),
    );
    let page = currentPage();
    open('SEO · ' + t('Search and sharing', 'Busca e compartilhamento'));
    const box = el('div', sheet);
    box.className = 'seo-form';
    const picker = el('select', el('label', box, t('Page language', 'Idioma da página')));
    for (const view of views)
      picker.add(new Option(languages[view.lang] + ' · ' + view.lang, view.lang));
    picker.value = page.lang;
    const title = el('input', el('label', box, t('Page title', 'Título da página')));
    const description = el('textarea', el('label', box, t('Description', 'Descrição')));
    title.maxLength = 120;
    description.maxLength = 320;
    const card = el('section', box);
    card.className = 'social-preview';
    const caption = el('small', card);
    caption.dir = 'ltr';
    const heading = el('strong', card),
      info = el('p', card),
      check = el('small', box);
    const notices = el('p', box);
    notices.setAttribute('role', 'status');
    function render() {
      const entry = edits.get(page.lang);
      entry.title = title.value;
      entry.description = description.value;
      heading.textContent = entry.title.trim() || title.placeholder;
      info.textContent = entry.description.trim() || description.placeholder;
      const a = Array.from(heading.textContent).length,
        b = Array.from(info.textContent).length;
      check.textContent =
        a + ' / 60 · ' + b + ' / 160 ' + t('suggested characters', 'caracteres sugeridos');
      const messages = [];
      if (!a || !b) messages.push(t('Missing title or description.', 'Falta título ou descrição.'));
      if (a > 60 || b > 160)
        messages.push(
          t('Search results may shorten this text.', 'O texto pode aparecer cortado na busca.'),
        );
      const repeated = views.filter(
        (v) =>
          v !== page &&
          ['title', 'description'].some(
            (k) => entry[k].trim() && entry[k].trim() === edits.get(v.lang)[k].trim(),
          ),
      );
      if (repeated.length)
        messages.push(
          t('Check identical text in ', 'Confira o texto idêntico em ') +
            repeated.map((v) => languages[v.lang]).join(', ') +
            '.',
        );
      notices.textContent = messages.join(' ');
      notices.hidden = !messages.length;
    }
    function load() {
      page = views.find((v) => v.lang === picker.value);
      for (const node of [card, title, description]) {
        node.lang = page.lang;
        node.dir = ['ar', 'fa', 'he'].includes(page.lang) ? 'rtl' : 'ltr';
      }
      title.placeholder = [page.name, page.role].filter(Boolean).join(' — ');
      description.placeholder = Array.from(page.bio.replace(/\s+/gu, ' ').trim())
        .slice(0, 320)
        .join('');
      title.value = edits.get(page.lang).title;
      description.value = edits.get(page.lang).description;
      caption.textContent = new URL('/' + page.lang + '/', siteOrigin).href;
      render();
    }
    picker.onchange = load;
    title.oninput = description.oninput = render;
    load();
    el(
      'p',
      box,
      t(
        'Leave fields blank to use the profile. Publishing updates HTML, search metadata and the sitemap automatically.',
        'Campos em branco usam o perfil. Ao publicar, o HTML, os metadados e o sitemap são atualizados automaticamente.',
      ),
    );
    act(
      box,
      t('Apply', 'Aplicar'),
      () => {
        dialog.close();
        change(() => {
          for (const view of views) {
            const entry = edits.get(view.lang);
            const title = entry.title.trim(),
              description = entry.description.trim();
            if (!title && !description) delete view.seo;
            else view.seo = { title, description };
          }
        });
      },
      'main',
    );
  }
  function translations() {
    const base = getData(),
      views = base.translations || {};
    open(t('Compare translations', 'Comparar traduções'));
    const picker = el('select', sheet);
    picker.setAttribute('aria-label', t('Target language', 'Idioma de destino'));
    for (const id of Object.keys(views)) picker.add(new Option(languages[id], id));
    if (views[currentPage().lang]) picker.value = currentPage().lang;
    const form = el('div', sheet);
    function display() {
      form.replaceChildren();
      const id = picker.value,
        target = views[id];
      const values = (page) => ({
        ...page,
        seoTitle: page.seo?.title,
        seoDescription: page.seo?.description,
      });
      const original = values(base),
        translated = values(target);
      const fields = [
        ['role', t('Role', 'Cargo'), 160],
        ['seoTitle', t('SEO title', 'Título SEO'), 120],
        ['seoDescription', t('SEO description', 'Descrição SEO'), 320],
        ['bio', t('Introduction', 'Apresentação'), 1200],
        ['about', t('About', 'Sobre'), 2500],
        ['contactTitle', t('Contact heading', 'Título do contato'), 180],
        ['contactText', t('Contact text', 'Texto do contato'), 800],
      ];
      const pairs = [];
      const status = el('p', form);
      status.setAttribute('role', 'status');
      const translate = act(
        form,
        t('Translate on device', 'Traduzir no dispositivo'),
        async () => {
          translate.disabled = true;
          let translator;
          try {
            status.textContent = t('Preparing translation…', 'Preparando tradução…');
            translator = await globalThis.Translator.create({
              sourceLanguage: base.lang,
              targetLanguage: id,
            });
            let oversized = 0;
            for (const [k, input] of pairs) {
              if (!translate.isConnected || !dialog.open) return;
              if (!input.closest('section').querySelector('input').checked || !original[k])
                continue;
              const previous = input.value;
              const result = await translator.translate(original[k]);
              if (result.length > input.maxLength) {
                oversized++;
                continue;
              }
              if (
                previous === input.value &&
                input.closest('section').querySelector('input').checked
              )
                input.value = result;
            }
            status.textContent = oversized
              ? t(
                  'Some translations exceeded the character limit. Review those fields manually.',
                  'Algumas traduções excederam o limite. Revise esses campos manualmente.',
                )
              : t('Review before applying.', 'Revise antes de aplicar.');
          } catch {
            status.textContent = t(
              'Translation unavailable. Edit the text below.',
              'Tradução indisponível. Edite o texto abaixo.',
            );
          } finally {
            translator?.destroy?.();
            translate.disabled = false;
          }
        },
        'outline',
      );
      if (!globalThis.Translator) {
        translate.hidden = true;
        status.textContent = t(
          'Manual mode. This browser has no built-in translator.',
          'Modo manual. Este navegador não oferece tradutor integrado.',
        );
      }
      const markers = {};
      for (const [key, label, limit] of fields) {
        if (typeof original[key] !== 'string' || (key.startsWith('seo') && !original[key].trim()))
          continue;
        const row = el('section', form);
        const checkbox = el('input', el('label', row, label));
        checkbox.type = 'checkbox';
        checkbox.checked = original[key] === translated[key] || !translated[key];
        const marker = 'studio-source-' + base.lang + '-' + id + '-' + key;
        markers[key] = marker;
        let old;
        try {
          old = localStorage.getItem(marker);
        } catch {}
        if (old && old !== original[key])
          el('small', row, t('Source changed', 'Original alterado'));
        const line = el('div', row);
        line.className = 'language-pair';
        const left = el('p', line, original[key]);
        left.lang = base.lang;
        left.dir = 'auto';
        const edit = el('textarea', line);
        edit.maxLength = limit;
        edit.value = translated[key] || '';
        edit.lang = id;
        edit.dir = 'auto';
        edit.setAttribute('aria-label', label + ' · ' + languages[id]);
        pairs.push([key, edit]);
      }
      const sync = el(
        'input',
        el(
          'label',
          form,
          t('Also copy name, email and skills', 'Copiar também nome, e-mail e habilidades'),
        ),
      );
      sync.type = 'checkbox';
      act(
        form,
        t('Apply selected fields', 'Aplicar campos marcados'),
        () => {
          dialog.close();
          change(() => {
            for (const [k, input] of pairs)
              if (input.closest('section').querySelector('input').checked) {
                if (k === 'seoTitle' || k === 'seoDescription') {
                  target.seo ??= { title: '', description: '' };
                  target.seo[k === 'seoTitle' ? 'title' : 'description'] = input.value.trim();
                } else target[k] = input.value;
                try {
                  localStorage.setItem(markers[k], original[k]);
                } catch {}
              }
            if (sync.checked) {
              target.name = base.name;
              if (base.nameSuffix !== undefined) target.nameSuffix = base.nameSuffix;
              else delete target.nameSuffix;
              target.email = base.email;
              target.skills = [...base.skills];
              if (base.skillIcons) target.skillIcons = [...base.skillIcons];
              else delete target.skillIcons;
            }
          });
        },
        'main',
      );
      for (const [, input] of pairs)
        input.oninput = () => {
          input.closest('section').querySelector('input').checked = true;
        };
    }
    picker.onchange = display;
    display();
  }
  function review(documentData, { preview, parse }) {
    const page = publicContent(documentData);
    const panel = el('div', sheet);
    const summary = el('p', panel, t('Checking live version…', 'Conferindo versão publicada…'));
    summary.setAttribute('role', 'status');
    const mount = el('div', panel);
    const report = details(panel, t('Pre-publish checklist', 'Checklist de publicação'));
    let checked = page;
    function checklist(candidate) {
      if (report.childElementCount > 1 && checked === candidate) return;
      checked = candidate;
      while (report.childElementCount > 1) report.lastChild.remove();
      const issues = releaseChecks(candidate, t, parse);
      report.firstChild.textContent =
        t('Pre-publish checklist', 'Checklist de publicação') +
        ' · ' +
        issues.length +
        t(' warnings', ' avisos');
      if (issues.length) {
        const list = el('ul', report);
        list.className = 'release-list';
        for (const issue of issues) el('li', list, issue);
      } else
        el(
          'p',
          report,
          t(
            'No issues found in the automated checks.',
            'Nenhum problema nas verificações automáticas.',
          ),
        );
      el(
        'p',
        report,
        t(
          'Checks include link format in Markdown, not external availability.',
          'A verificação analisa o formato dos links Markdown, sem consultar sites externos.',
        ),
      );
      act(report, t('Review SEO', 'Revisar SEO'), seo);
      if (Object.keys(page.translations || {}).length)
        act(report, t('Compare translations', 'Comparar traduções'), translations);
    }
    report.ontoggle = () => {
      if (report.open) checklist(checked);
    };
    let ready = false,
      partial = false,
      themeOnly = false,
      selection,
      send;
    const selected = new Set();
    const note = el('p', panel);
    note.setAttribute('role', 'status');
    function update() {
      if (!send) return;
      send.disabled = !ready || (partial && !selection);
      send.textContent = themeOnly
        ? t('Publish theme only', 'Publicar só o tema')
        : partial
          ? t('Publish selected', 'Publicar seleção') + ' (' + selected.size + ')'
          : t('Publish entire site', 'Publicar site completo');
    }
    studioRequest('live', null)
      .then((live) => {
        if (!panel.isConnected) return;
        ready = true;
        const first = live.data === null && live.etag === null;
        if (!first && (!live.data || !live.etag)) throw Error('Invalid live snapshot');
        const rows = releaseRows(live.data, page);
        const diff = changes(live.data, page, t);
        const labels = {
          project: t('Project', 'Projeto'),
          experience: t('Experience', 'Experiência'),
          post: 'Blog',
          standalone: t('Page', 'Página'),
        };
        const modes = {
          added: t('New', 'Novo'),
          updated: t('Updated', 'Alterado'),
          removed: t('Removed', 'Removido'),
        };
        summary.textContent = first
          ? t('First publication', 'Primeira publicação')
          : diff.length
            ? t('Changes by language', 'Alterações por idioma')
            : t('Matches the live version.', 'Igual à versão publicada.');
        if (diff.length && !first) {
          const list = el('ul', mount);
          list.className = 'release-list';
          for (const line of diff) el('li', list, line);
        }
        const eligible = rows.filter((row) => row.selectable);
        const selector = el('select', el('label', mount, t('Publication scope', 'O que publicar')));
        selector.add(new Option(t('Entire site', 'Site completo'), 'all'));
        if (eligible.length)
          selector.add(new Option(t('Choose pages', 'Escolher páginas'), 'pages'));
        if (!first && page.appearance)
          selector.add(new Option(t('Theme only', 'Só o tema'), 'theme'));
        selector.disabled = selector.options.length === 1;
        const box = details(
          mount,
          t('Changed pages', 'Páginas alteradas') + ' (' + rows.length + ')',
        );
        box.hidden = !rows.length;
        const results = el('div', box);
        results.className = 'release-list';
        let candidate = page;
        function refresh() {
          selection = undefined;
          candidate = page;
          note.textContent = partial
            ? t(
                'Only checked pages change. Theme settings are excluded.',
                'Só as páginas marcadas serão atualizadas. O tema não será alterado.',
              )
            : t(
                'Includes site settings, all languages and removals.',
                'Inclui configurações, todos os idiomas e remoções.',
              );
          if (themeOnly) {
            const request = { kind: 'theme', etag: live.etag };
            candidate = preview(live.data, page, request);
            selection = request;
            note.textContent = t(
              'Only theme settings will change. Published content stays as it is.',
              'Só o tema será atualizado. O conteúdo publicado será mantido.',
            );
          } else if (partial && selected.size) {
            const items = Array.from(selected, ({ kind, key, lang }) => ({ kind, key, lang }));
            const request = { kind: 'batch', items, etag: live.etag };
            try {
              candidate = preview(live.data, page, request);
              const newLanguages = [...new Set(items.map((item) => item.lang))].filter(
                (lang) => live.data?.lang !== lang && !live.data?.translations?.[lang],
              );
              if (newLanguages.length)
                note.textContent +=
                  ' ' +
                  t(
                    'These languages start with a neutral Profolio Kit profile until the full site is published',
                    'Estes idiomas começam com um perfil neutro do Profolio Kit até a publicação completa',
                  ) +
                  ' (' +
                  newLanguages.join(', ') +
                  ').';
              selection = request;
            } catch {
              note.textContent = t(
                'This selection conflicts with published addresses or limits. Review the pages.',
                'A seleção conflita com endereços ou limites publicados. Revise as páginas.',
              );
            }
          }
          if (report.open) checklist(candidate);
          else {
            checked = candidate;
            while (report.childElementCount > 1) report.lastChild.remove();
            report.firstChild.textContent = t('Pre-publish checklist', 'Checklist de publicação');
          }
          if (compare) compare.disabled = partial && !selection;
          update();
        }
        function display() {
          themeOnly = selector.value === 'theme';
          partial = themeOnly || selector.value === 'pages';
          box.hidden = themeOnly || !rows.length;
          summary.hidden = themeOnly;
          const list = mount.querySelector(':scope > ul');
          if (list) list.hidden = themeOnly;
          report.hidden = themeOnly;
          results.replaceChildren();
          box.open = partial && !themeOnly;
          if (themeOnly) return refresh();
          for (const row of rows) {
            const label = [modes[row.change], row.lang, labels[row.kind], row.title].join(' · ');
            if (!partial || !row.selectable) {
              el(
                'p',
                results,
                label + (partial ? t(' · Full release only', ' · Apenas publicação completa') : ''),
              );
              continue;
            }
            const line = el('label', results);
            const check = el('input', line);
            check.type = 'checkbox';
            check.checked = selected.has(row);
            check.onchange = () => {
              if (check.checked) selected.add(row);
              else selected.delete(row);
              refresh();
            };
            el('span', line, label);
          }
          refresh();
        }
        const compare =
          !first &&
          compareVersion &&
          act(mount, t('Compare visually', 'Comparar visualmente'), () =>
            compareVersion(live.data, candidate),
          );
        selector.onchange = display;
        display();
      })
      .catch(() => {
        if (!panel.isConnected) return;
        ready = true;
        summary.textContent = t(
          'Could not compare with the live site. Only full publication is available.',
          'Não foi possível comparar com o site publicado. Só a publicação completa está disponível.',
        );
        mount.replaceChildren();
        partial = themeOnly = false;
        summary.hidden = report.hidden = false;
        selection = undefined;
        update();
      });
    return {
      lock(locked) {
        panel.inert = locked;
        panel.setAttribute('aria-busy', String(locked));
      },
      bind(button) {
        send = button;
        update();
      },
      selection() {
        return selection;
      },
      valid() {
        return ready && (!partial || !!selection);
      },
    };
  }
  return { history, auto, seo, translations, review, checkpoint };
}
