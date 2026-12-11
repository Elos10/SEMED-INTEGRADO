'use strict';

function setupCatalog({ state, save, notify, esc, renderAll, requestJson }) {
  const byId = id => document.getElementById(id);
  const form = byId('catalogForm');
  const target = byId('catalogTarget');
  const search = byId('catalogSearch');
  const nameFields = ['maker', 'family', 'model'];
  const inputs = nameFields.map(field => byId('catalog-' + field));
  const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  const keyFor = row => JSON.stringify(nameFields.map(field => normalize(row[field])));
  const labelFor = row => nameFields.map(field => row[field] || '—').join(' / ');
  const sorted = rows => rows.slice().sort((a, b) => labelFor(a).localeCompare(labelFor(b), 'pt-BR', { numeric: true }));
  let reviewKey = '';

  function selection() {
    const catalog = new Map();
    for (const row of state.catalog) {
      if (!row.active) continue;
      const makerKey = normalize(row.maker);
      const familyKey = normalize(row.family);
      if (!catalog.has(makerKey)) catalog.set(makerKey, { name: row.maker, families: new Map() });
      const families = catalog.get(makerKey).families;
      if (!families.has(familyKey)) families.set(familyKey, { name: row.family, models: [] });
      families.get(familyKey).models.push(row.model);
    }
    const order = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });
    const result = Object.create(null);
    for (const maker of [...catalog.values()].sort((a, b) => order(a.name, b.name))) {
      const families = Object.create(null);
      for (const family of [...maker.families.values()].sort((a, b) => order(a.name, b.name))) {
        families[family.name] = family.models.sort(order);
      }
      result[maker.name] = families;
    }
    return result;
  }

  function stopReview() {
    reviewKey = '';
    form.reset();
    byId('catalogFormTitle').textContent = 'Adicionar modelo';
    byId('catalogReviewNote').textContent = '';
    byId('catalogLink').hidden = true;
    byId('catalogCancel').hidden = true;
  }

  function render() {
    byId('catalogNav').hidden = !state.canManageCatalog;
    if (!state.canManageCatalog) return;
    if (reviewKey && !state.pendingModels.some(row => row.key === reviewKey)) stopReview();
    const pending = sorted(state.pendingModels);
    byId('catalogPendingCount').textContent = pending.length + (pending.length === 1 ? ' combinação pendente' : ' combinações pendentes');
    byId('catalogPendingRows').innerHTML = pending.length ? pending.map(row =>
      '<tr><td>' + esc(row.maker || '—') + '</td><td>' + esc(row.family || '—') + '</td><td>' +
      esc(row.model || '—') + '</td><td>' + row.count + '</td><td><button class="btn btn-sm" type="button" data-review="' +
      esc(row.key) + '">Revisar</button></td></tr>').join('')
      : '<tr><td colspan="5" class="empty">Nenhum processador aguardando revisão.</td></tr>';

    const rows = sorted(state.catalog);
    const selected = target.value;
    target.replaceChildren(new Option('Selecione um modelo ativo', ''), ...rows.filter(row => row.active)
      .map(row => new Option(labelFor(row), keyFor(row))));
    const match = rows.find(row => keyFor(row) === selected && row.active);
    if (match) target.value = selected;
    const query = normalize(search.value);
    const visible = rows.filter(row => normalize(labelFor(row)).includes(query));
    byId('catalogCount').textContent = visible.length + ' de ' + rows.length + ' modelos';
    byId('catalogRows').innerHTML = visible.length ? visible.map(row => {
      const action = row.active ? 'Desativar' : 'Reativar';
      const status = row.active ? '<span class="tag tag-ok">Ativo</span>' : '<span class="tag">Inativo</span>';
      return '<tr><td>' + esc(row.maker) + '</td><td>' + esc(row.family) + '</td><td>' + esc(row.model) +
        '</td><td>' + status + '</td><td><button class="btn btn-sm" type="button" data-catalog-toggle="' +
        esc(keyFor(row)) + '" aria-label="' + esc(action + ' ' + labelFor(row)) + '">' + action + '</button></td></tr>';
    }).join('') : '<tr><td colspan="5" class="empty">Nenhum modelo encontrado.</td></tr>';
  }

  async function submit(input, message) {
    if (!await save({ catalogAction: input })) return false;
    renderAll();
    notify(message);
    return true;
  }

  search.addEventListener('input', render);
  byId('catalogCancel').addEventListener('click', stopReview);
  byId('catalogPendingRows').addEventListener('click', event => {
    const key = event.target.closest('[data-review]')?.dataset.review;
    const row = state.pendingModels.find(item => item.key === key);
    if (!row) return;
    reviewKey = key;
    inputs.forEach((input, index) => { input.value = row[nameFields[index]]; });
    byId('catalogFormTitle').textContent = 'Revisar processador informado';
    byId('catalogReviewNote').textContent = row.count + ' equipamento(s) com estes dados. Publicar ou vincular atualiza esses registros.';
    byId('catalogLink').hidden = false;
    byId('catalogCancel').hidden = false;
    target.value = '';
    inputs[0].focus();
  });
  byId('catalogRows').addEventListener('click', event => {
    const key = event.target.closest('[data-catalog-toggle]')?.dataset.catalogToggle;
    const row = state.catalog.find(item => keyFor(item) === key);
    if (!row) return;
    void submit({ action: 'toggle', key, active: !row.active }, row.active ? 'Modelo desativado.' : 'Modelo reativado.');
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const entry = Object.fromEntries(nameFields.map((name, index) => [name, inputs[index].value]));
    const action = reviewKey ? 'publish' : 'add';
    void submit({ action, key: reviewKey, entry }, 'Modelo publicado no catálogo.').then(saved => {
      if (saved && action === 'add') form.reset();
    });
  });
  byId('catalogLinkButton').addEventListener('click', () => {
    if (!target.value) {
      notify('Selecione o modelo ativo que corresponde ao processador informado.');
      target.focus();
      return;
    }
    void submit({ action: 'link', key: reviewKey, target: target.value }, 'Equipamentos vinculados ao modelo existente.');
  });

  const renderCsv = setupCatalogCsv({ byId, state, save, notify, esc, renderAll, requestJson });
  return { render() { render(); renderCsv(); }, selection, normalize };
}

function setupCatalogCsv({ byId, state, save, notify, esc, renderAll, requestJson }) {
  const form = byId('catalogCsvForm');
  const fileInput = byId('catalogCsvFile');
  const previewButton = byId('catalogCsvPreviewButton');
  const publish = byId('catalogCsvPublish');
  const filter = byId('catalogCsvFilter');
  const results = byId('catalogCsvResults');
  const message = byId('catalogCsvMessage');
  const labels = {
    new: 'Novo', duplicateCatalog: 'Já no catálogo',
    duplicateFile: 'Duplicado no arquivo', invalid: 'Linha inválida',
  };
  let preview = null;

  function clear(text = '') {
    preview = null;
    results.hidden = true;
    message.textContent = text;
    byId('catalogCsvRows').replaceChildren();
  }

  function renderRows() {
    const rows = preview.rows.filter(row => !filter.value || row.status === filter.value);
    byId('catalogCsvRows').innerHTML = rows.length ? rows.map(row => {
      const { maker, family, model } = row.entry;
      return '<tr><td>' + row.line + '</td><td>' + esc(maker) + '</td><td>' + esc(family) +
        '</td><td>' + esc(model) + '</td><td><span class="tag ' + (row.status === 'new' ? 'tag-ok' : '') +
        '">' + esc(labels[row.status]) + '</span><div>' + esc(row.detail) + '</div></td></tr>';
    }).join('') : '<tr><td colspan="5" class="empty">Nenhuma linha para este filtro.</td></tr>';
  }

  fileInput.addEventListener('change', () => clear());
  filter.addEventListener('change', renderRows);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    clear('Carregando a prévia…');
    fileInput.disabled = previewButton.disabled = true;
    try {
      const file = fileInput.files[0];
      if (!file || file.size > 1024 * 1024) throw new Error('Selecione um CSV de até 1 MB.');
      let csv;
      try { csv = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
      catch { throw new Error('Salve o arquivo como CSV UTF-8 e selecione novamente.'); }
      const data = await requestJson('/api/catalog/preview', 'POST', { csv, revision: state.revision });
      if (data.revision !== state.revision) throw new Error('Os dados mudaram. Gere outra prévia.');
      preview = { ...data, csv };
      const counts = preview.counts;
      message.textContent = counts.new + ' novos · ' + counts.duplicateCatalog + ' já no catálogo · ' +
        counts.duplicateFile + ' duplicados no arquivo · ' + counts.invalid + ' inválidos. Apenas os novos serão publicados.';
      filter.value = '';
      publish.disabled = counts.new === 0;
      publish.textContent = counts.new === 1 ? 'Publicar 1 novo modelo' : 'Publicar ' + counts.new + ' novos modelos';
      renderRows();
      results.hidden = false;
    } catch (error) {
      clear(error.message || 'Falha ao carregar a prévia.');
    } finally {
      fileInput.disabled = previewButton.disabled = false;
    }
  });

  publish.addEventListener('click', async () => {
    if (!preview?.counts.new) return;
    const { csv, revision, counts } = preview;
    if (!await save({ catalogAction: { action: 'importCsv', csv, previewRevision: revision } })) return;
    form.reset();
    const summary = counts.new === 1 ? '1 modelo publicado.' : counts.new + ' modelos publicados.';
    clear(summary);
    renderAll();
    notify(summary);
  });

  return () => {
    if (preview && preview.revision !== state.revision) clear('Os dados mudaram. Gere outra prévia antes de publicar.');
  };
}
