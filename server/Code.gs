/**
 * PLANK 30: общая база участников в Google Таблице.
 * Разверните как Web App: запуск от своего имени, доступ — Все.
 */
const SHEET = 'PLANK30';
const HEAD = ['Команда', 'Участник', 'Дней из 30', 'Секунд в планке', 'Обновлено',
  'ключ', 'пароль', 'токен', 'версия', 'сводка', 'данные'];
const COL = { team: 0, name: 1, days: 2, total: 3, at: 4, key: 5, pass: 6, token: 7, rev: 8, summary: 9, data: 10 };
const LIMIT = 45000;
function doGet() { return reply({ ok: true, app: 'plank30' }); }
function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return reply({ ok: false, error: 'busy' });
  try { return reply(handle(JSON.parse(e.postData.contents))); }
  catch (err) { console.error(err); return reply({ ok: false, error: 'server' }); }
  finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
function handle(q) {
  if (!q || q.app !== 'plank30') return { ok: false, error: 'bad' };
  const team = clean(q.team, 32), name = clean(q.name, 24);
  if (!team || !name) return { ok: false, error: 'bad' };
  const key = JSON.stringify([team.toLowerCase(), name.toLowerCase()]);
  const sheet = table(), rows = sheet.getDataRange().getValues();
  let i = rows.findIndex((r, n) => n > 0 && String(r[COL.key]) === key);
  let row = i > 0 ? rows[i].slice(0, HEAD.length).map(String) : null;
  const pin = typeof q.pin === 'string' ? q.pin : '';
  const pass = pin ? hash(key + pin) : '';
  if (row) {
    const known = (q.token && q.token === row[COL.token]) || (pass && pass === row[COL.pass]);
    if (!known) return { ok: false, error: 'auth' };
  }
  if (q.action === 'leave') { if (row) sheet.deleteRow(i + 1); return { ok: true }; }
  if (q.action !== 'sync') return { ok: false, error: 'bad' };
  if (!row) {
    if (!pin) return { ok: false, error: 'gone' };
    if (pin.length < 4) return { ok: false, error: 'bad' };
    row = [team, name, '0', '0', '', key, pass, Utilities.getUuid(), '0', '', ''];
    sheet.appendRow(row); i = rows.push(row) - 1;
    sheet.getRange(i + 1, 1, 1, HEAD.length).setNumberFormat('@').setValues([row]);
  }
  let rev = Number(row[COL.rev]) || 0;
  if (row[COL.data] && q.rev !== rev)
    return { ok: false, error: 'conflict', rev, token: row[COL.token], data: JSON.parse(row[COL.data]) };
  if (q.data) {
    const data = JSON.stringify(q.data), summary = JSON.stringify(q.summary || {});
    if (data.length > LIMIT || summary.length > LIMIT) return { ok: false, error: 'big' };
    rev++;
    row[COL.days] = String((q.summary && q.summary.days || []).length);
    row[COL.total] = String(Number(q.summary && q.summary.total) || 0);
    row[COL.at] = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm');
    row[COL.rev] = String(rev); row[COL.summary] = summary; row[COL.data] = data;
    sheet.getRange(i + 1, 1, 1, HEAD.length).setNumberFormat('@').setValues([row]); rows[i] = row;
  }
  const members = [];
  rows.forEach((r, n) => {
    if (n === 0 || String(r[COL.team]).toLowerCase() !== team.toLowerCase()) return;
    members.push({ name: String(r[COL.name]), summary: parse(r[COL.summary]), you: n === i });
  });
  return { ok: true, rev, token: row[COL.token], members };
}
function table() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(SHEET);
  if (!sheet) {
    sheet = book.insertSheet(SHEET);
    sheet.getRange(1, 1, sheet.getMaxRows(), HEAD.length).setNumberFormat('@');
    sheet.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sheet.setFrozenRows(1); sheet.hideColumns(COL.key + 1, HEAD.length - COL.key);
  }
  return sheet;
}
function clean(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ')
    .replace(/^[\s=+\-@']+/, '').slice(0, max).trim();
}
function hash(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function parse(text) { try { return JSON.parse(text); } catch (e) { return {}; } }
function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}