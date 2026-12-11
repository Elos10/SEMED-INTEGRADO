const fields = ['maker', 'family', 'model'];
const equipmentFields = ['cpuMaker', 'cpuFamily', 'cpuModel'];
const normalize = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
export const catalogKey = row => JSON.stringify(fields.map(field => normalize(row[field])));
const equipmentCpu = equipment => Object.fromEntries(fields.map((field, index) =>
  [field, equipment[equipmentFields[index]] || '']));

function requireValid(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function parseEntry(value) {
  requireValid(value && fields.every(field => typeof value[field] === 'string' &&
    value[field].trim() && value[field].length <= 160), 'Informe fabricante, família e modelo (até 160 caracteres por campo).');
  return Object.fromEntries(fields.map(field => [field, value[field].trim().replace(/\s+/g, ' ')]));
}

function readCsv(text, delimiter) {
  const records = [];
  let cells = [];
  let cell = '';
  let line = 1;
  let start = line;
  let quoted = false;
  let closed = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (quoted) {
      requireValid(char !== undefined, 'Aspas sem fechamento na linha ' + start + '.');
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        cell += char;
        if (char === '\n') line++;
      }
    } else if (char === delimiter || char === '\n' || char === undefined) {
      cells.push(cell);
      cell = '';
      closed = false;
      if (char !== delimiter) {
        if (cells.length > 1 || cells[0].trim()) records.push({ line: start, cells });
        cells = [];
        start = ++line;
      }
    } else if (char === '"' && !cell && !closed) {
      quoted = true;
    } else {
      requireValid(!closed && char !== '"', 'Aspas inválidas na linha ' + start + '.');
      cell += char;
    }
  }
  return records;
}

const columnNames = ['fabricante', 'familia', 'modelo'];
const headerKey = value => normalize(value).normalize('NFD').replace(/\p{M}/gu, '');

export function previewCatalogCsv(current, csv) {
  requireValid(typeof csv === 'string' && new TextEncoder().encode(csv).length <= 1024 * 1024,
    'Selecione um CSV de até 1 MB.');
  const text = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const firstLine = text.split('\n').find(line => line.trim()) || '';
  const delimiter = firstLine.includes(';') ? ';' : ',';
  const [header, ...records] = readCsv(text, delimiter);
  const columns = header?.cells.map(headerKey) || [];
  requireValid(columns.length === columnNames.length && columnNames.every(name => columns.includes(name)),
    'O cabeçalho deve conter as colunas Fabricante, Família e Modelo.');
  requireValid(records.length > 0 && records.length <= 5000, 'O arquivo deve conter de 1 a 5.000 linhas de dados.');
  const positions = columnNames.map(name => columns.indexOf(name));
  const existing = new Map(current.catalog.map(row => [catalogKey(row), row]));
  const seen = new Map();
  const counts = { new: 0, duplicateFile: 0, duplicateCatalog: 0, invalid: 0 };
  const rows = records.map(record => {
    const entry = Object.fromEntries(fields.map((field, index) =>
      [field, (record.cells[positions[index]] || '').trim().replace(/\s+/g, ' ')]));
    const key = catalogKey(entry);
    const known = existing.get(key);
    const first = seen.get(key);
    let status;
    let detail;
    if (record.cells.length !== columns.length || fields.some(field => !entry[field] || entry[field].length > 160)) {
      status = 'invalid';
      detail = 'Preencha as três colunas, com até 160 caracteres por campo.';
    } else if (first !== undefined) {
      status = 'duplicateFile';
      detail = 'Repete a linha ' + first + ' do arquivo.';
    } else if (known) {
      status = 'duplicateCatalog';
      detail = known.active ? 'Já existe como modelo ativo.' : 'Já existe como modelo inativo.';
    } else {
      status = 'new';
      detail = 'Será publicado como modelo ativo.';
    }
    if (status === 'new' || status === 'duplicateCatalog') seen.set(key, record.line);
    counts[status]++;
    return { line: record.line, entry, status, detail };
  });
  return { revision: current.revision, counts, rows };
}

export function validateCatalog(value) {
  requireValid(Array.isArray(value), 'Catálogo de processadores inválido.');
  const entries = value.map(row => {
    const entry = parseEntry(row);
    requireValid(typeof row.active === 'boolean', 'Situação do modelo inválida.');
    return { ...entry, active: row.active };
  });
  requireValid(new Set(entries.map(catalogKey)).size === entries.length, 'O catálogo contém modelos duplicados.');
  return entries;
}

export function pendingModels({ catalog, equipment }) {
  const known = new Set(catalog.map(catalogKey));
  const pending = new Map();
  for (const item of equipment) {
    const entry = equipmentCpu(item);
    if (!fields.some(field => normalize(entry[field]))) continue;
    const key = catalogKey(entry);
    if (known.has(key)) continue;
    if (!pending.has(key)) pending.set(key, { ...entry, key, count: 0 });
    pending.get(key).count++;
  }
  return [...pending.values()];
}

export function updateCatalog(current, input) {
  const { action, key, target } = input;
  if (action === 'importCsv') {
    requireValid(input.previewRevision === current.revision, 'O catálogo mudou. Gere uma nova prévia antes de publicar.', 409);
    const preview = previewCatalogCsv(current, input.csv);
    const additions = preview.rows.filter(row => row.status === 'new').map(row => ({ ...row.entry, active: true }));
    requireValid(additions.length, 'A prévia não tem novos modelos para publicar.');
    return { ...current, catalog: [...current.catalog, ...additions] };
  }
  const pending = key && pendingModels(current).find(row => row.key === key);
  const existing = current.catalog.find(row => catalogKey(row) === (target || key));
  if (action === 'toggle') {
    requireValid(existing && typeof input.active === 'boolean', 'Selecione um modelo válido.');
    return { ...current, catalog: current.catalog.map(row =>
      row === existing ? { ...row, active: input.active } : row) };
  }

  requireValid(['add', 'publish', 'link'].includes(action), 'Ação do catálogo inválida.');
  requireValid(action === 'add' || pending, 'O modelo já foi revisado ou não está mais pendente.', 409);
  requireValid(action !== 'link' || existing?.active, 'Selecione um modelo ativo do catálogo.');
  let entry = existing;
  let catalog = current.catalog;
  if (action !== 'link') {
    entry = parseEntry(input.entry);
    requireValid(!catalog.some(row => catalogKey(row) === catalogKey(entry)),
      'O modelo já está no catálogo. Use a opção de vincular durante a revisão.');
    catalog = [...catalog, { ...entry, active: true }];
  }

  const equipment = action === 'add' ? current.equipment : current.equipment.map(item => {
    if (catalogKey(equipmentCpu(item)) !== key) return item;
    return { ...item, cpuMaker: entry.maker, cpuFamily: entry.family, cpuModel: entry.model };
  });
  return { ...current, catalog, equipment };
}
