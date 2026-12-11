'use strict';

function setupConference({ state, save, notify, esc, csvEscape }) {
  const byId = id => document.getElementById(id);
  const code = byId('checkCode');
  const form = byId('checkForm');
  const feedback = byId('checkFeedback');
  const unit = byId('checkUnit');
  const status = byId('checkStatus');
  const note = byId('checkNote');
  const other = byId('checkOther');
  const filter = byId('divergenceUnit');
  const formatter = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  });
  let equipmentId = '';

  const normalize = value => String(value ?? '').trim().toLocaleLowerCase('pt-BR');

  function candidates(value) {
    const candidate = value.trim();
    if (!candidate) return [];
    if (/^https?:\/\//i.test(candidate)) {
      try { return [new URL(candidate).searchParams.get('etiqueta')].filter(Boolean); }
      catch { return []; }
    }
    const label = candidate.match(/SEMED\s*-\s*\d{3}\s*-\s*\d{4}\s*-\s*\d{6,}/i)?.[0];
    const detic = candidate.match(/^Etiqueta DETIC:\s*(.+)$/im)?.[1];
    const patrimony = candidate.match(/^Etiqueta Patrimônio:\s*(.+)$/im)?.[1];
    return [label, detic, patrimony, candidate].filter(Boolean);
  }

  function updateNoteRequirement() {
    const item = state.equipment.find(row => row.id === equipmentId);
    note.required = Boolean(item && (item.unitId !== unit.value || item.status !== status.value || other.checked));
    byId('checkNoteLabel').textContent = note.required ? 'Descreva a divergência *' : 'Observações da conferência';
  }

  function find(value) {
    code.value = value;
    feedback.textContent = '';
    equipmentId = '';
    form.hidden = true;
    const keys = candidates(value).map(normalize);
    const label = state.labels.find(row => keys.includes(normalize(row.number)));
    const matches = state.equipment.filter(row =>
      row.id === label?.equipmentId || keys.includes(normalize(row.tag)) || keys.includes(normalize(row.patrimony)));
    const linked = matches.find(row => row.id === label?.equipmentId);
    const exactTag = matches.find(row => keys[0] === normalize(row.tag));
    const item = linked || exactTag || (matches.length === 1 ? matches[0] : null);
    if (!item) {
      feedback.textContent = matches.length > 1
        ? 'Mais de um equipamento encontrado. Informe a etiqueta DETIC completa.'
        : label ? 'A etiqueta está em estoque ou não possui um equipamento ativo vinculado.'
          : 'Equipamento não encontrado. Confira a etiqueta ou o patrimônio.';
      return;
    }

    equipmentId = item.id;
    form.reset();
    unit.replaceChildren(...state.units.map(row => new Option(row.name, row.id)));
    unit.value = item.unitId;
    status.value = item.status || '';
    byId('checkAsset').textContent = [item.tag || item.patrimony, item.type, item.brand, item.model].filter(Boolean).join(' · ');
    byId('checkExpected').textContent = [
      'Unidade cadastrada: ' + (unit.selectedOptions[0]?.text || '—'),
      'Situação: ' + (item.status || '—'),
      item.patrimony && 'Patrimônio: ' + item.patrimony,
    ].filter(Boolean).join(' · ');
    updateNoteRequirement();
    form.hidden = false;
  }

  function getDivergences() {
    return state.checks.filter(check => check.divergent && (!filter.value ||
      check.expectedUnitId === filter.value || check.observedUnitId === filter.value)).slice().reverse();
  }

  function rowValues(check) {
    return [formatter.format(new Date(check.at)), check.tag, check.expectedUnit, check.observedUnit,
      check.expectedStatus, check.observedStatus, check.note];
  }

  function renderReport() {
    const selection = filter.value;
    const units = new Map(state.units.map(row => [row.id, row.name]));
    for (const check of state.checks) {
      if (!units.has(check.expectedUnitId)) units.set(check.expectedUnitId, check.expectedUnit);
      if (!units.has(check.observedUnitId)) units.set(check.observedUnitId, check.observedUnit);
    }
    filter.replaceChildren(new Option('Todas as unidades', ''),
      ...Array.from(units, ([id, name]) => new Option(name, id)));
    if (units.has(selection)) filter.value = selection;

    const rows = getDivergences();
    byId('divergenceCount').textContent = rows.length + (rows.length === 1 ? ' registro' : ' registros');
    byId('divergenceRows').innerHTML = rows.length
      ? rows.map(check => '<tr>' + rowValues(check).map(value => '<td>' + esc(value) + '</td>').join('') + '</tr>').join('')
      : '<tr><td colspan="7" class="empty">Nenhuma divergência registrada para este filtro.</td></tr>';
    byId('exportDivergences').disabled = !rows.length;
  }

  byId('checkLookup').addEventListener('submit', event => {
    event.preventDefault();
    find(code.value);
  });
  for (const field of [unit, status, other]) field.addEventListener('change', updateNoteRequirement);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const input = {
      equipmentId, unitId: unit.value, status: status.value, note: note.value.trim(), extra: other.checked,
    };
    if (note.required && !input.note) {
      notify('Descreva a divergência antes de registrar.');
      note.focus();
      return;
    }
    if (!await save({ check: input })) return;
    const latest = state.checks.at(-1);
    const message = latest.divergent ? 'Conferência registrada com divergência.' : 'Conferência registrada sem divergência.';
    form.hidden = true;
    equipmentId = '';
    code.value = '';
    feedback.textContent = message;
    notify(message);
    renderReport();
  });

  filter.addEventListener('change', renderReport);
  byId('exportDivergences').addEventListener('click', () => {
    const headers = ['Data e hora', 'Equipamento', 'Unidade cadastrada', 'Unidade conferida',
      'Situação cadastrada', 'Situação observada', 'Observações'];
    const csv = [headers, ...getDivergences().map(rowValues)].map(row => row.map(csvEscape).join(';')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'divergencias-tecnoinventario.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  return { find, renderReport };
}
