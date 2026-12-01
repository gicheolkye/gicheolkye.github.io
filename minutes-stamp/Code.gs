/**
 * 교과협의록 온라인 도장 — 저장 담당 (Google Apps Script, 코드 파일 하나로 끝)
 * 화면은 https://gicheolkye.github.io/minutes-stamp/ 에 있고, 이 코드는 시트·드라이브 저장만 맡습니다.
 *
 * 처음 한 번
 *  1) 빈 구글 시트에서 [확장 프로그램 > Apps Script]를 열고 이 코드를 통째로 붙여넣기
 *  2) 아래 ADMIN_PASSWORD 를 원하는 비밀번호로 바꾸고 저장
 *     (이 파일을 GitHub 등에 다시 올릴 때는 비밀번호를 지우고 올리세요)
 *  3) 위쪽 함수 선택에서 setup 고르고 ▶실행 (권한 허용)
 *  4) [배포 > 새 배포 > 유형: 웹 앱] → 실행 사용자: 나 / 액세스 권한: 모든 사용자 → 배포
 *  5) 나온 웹 앱 주소(https://script.google.com/macros/s/…/exec)를 관리자 페이지에 넣기
 *
 * PDF와 도장 그림은 내 구글 드라이브의 「교과협의록 도장 시스템」 폴더에 저장됩니다.
 */

// ★ 협의록 올리기·도장 등록·삭제할 때 쓰는 관리자 비밀번호입니다. 꼭 바꿔 주세요.
const ADMIN_PASSWORD = '여기에비밀번호';

const SH_MEET = '협의록';
const SH_STAMP = '도장확인';
const SH_TEACHER = '교사';
const FOLDER_NAME = '교과협의록 도장 시스템';
const TZ = 'Asia/Seoul';
// 협의록: ID | 제목 | 등록일 | PDF파일ID | 참석교사 | 교과주임 | 도장위치 | 완성본파일ID
// 도장확인: ID | 이름 | 확인시각
// 교사: 이름 | 비밀번호(암호화됨) | 설정시각 | 도장파일ID

/* ───────── 처음 한 번 실행 ───────── */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const heads = {};
  heads[SH_MEET] = ['ID', '제목', '등록일', 'PDF파일ID', '참석교사', '교과주임', '도장위치', '완성본파일ID'];
  heads[SH_STAMP] = ['ID', '이름', '확인시각'];
  heads[SH_TEACHER] = ['이름', '비밀번호(암호화됨)', '설정시각', '도장파일ID'];
  Object.keys(heads).forEach(name => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, heads[name].length).setValues([heads[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.getUuid());
  folder_();
  ['시트1', 'Sheet1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
}

/* ───────── 웹 페이지와 주고받기 (POST, 본문은 JSON 텍스트) ───────── */
const API = {
  api_ping: () => true, api_checkAdmin: api_checkAdmin, api_list: api_list, api_get: api_get,
  api_teachers: api_teachers, api_saveStamp: api_saveStamp, api_deleteTeacher: api_deleteTeacher,
  api_resetPin: api_resetPin, api_createMeeting: api_createMeeting, api_updateMeeting: api_updateMeeting,
  api_delete: api_delete, api_stamp: api_stamp, api_unstamp: api_unstamp, api_saveFinal: api_saveFinal
};
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const fn = API[d.fn];
    if (!fn) throw new Error('알 수 없는 요청입니다.');
    return json_({ ok: true, result: fn.apply(null, d.args || []) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}
function doGet() {
  return json_({ ok: true, msg: '교과협의록 도장 서버가 동작 중입니다. 관리자 페이지에 이 주소를 넣으세요.' });
}

/* ───────── 도우미 ───────── */
const MARK = '⁣'; // 시트가 날짜·숫자로 바꾸지 않도록 붙이는 보이지 않는 문자
function enc_(v) { return MARK + String(v == null ? '' : v); }
function dec_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm');
  return String(v == null ? '' : v).replace(/^⁣/, '');
}
function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('시트 설정이 안 되어 있어요. Apps Script에서 setup 을 먼저 실행해 주세요.');
  return sh;
}
function rows_(name) {
  const sh = sheet_(name);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues().map(r => r.map(dec_));
}
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만듦 */ } }
  const f = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('FOLDER', f.getId());
  return f;
}
function b64ToBlob_(b64, mime, name) {
  const clean = String(b64).replace(/^data:[^,]*,/, '');
  return Utilities.newBlob(Utilities.base64Decode(clean), mime, name);
}
function fileB64_(id) { return Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()); }
function trash_(id) { if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } } }
function checkAdmin_(pw) {
  if (ADMIN_PASSWORD === '여기에비밀번호') throw new Error('Code.gs 맨 위의 ADMIN_PASSWORD 를 먼저 바꿔 주세요.');
  if (String(pw) !== ADMIN_PASSWORD) throw new Error('관리자 비밀번호가 맞지 않습니다.');
}
function splitNames_(s) { return String(s || '').split(/[,\s]+/).filter(Boolean); }

function meetingRow_(r) {
  let pos = [];
  try { pos = JSON.parse(r[6] || '[]'); } catch (e) { }
  return { id: r[0], title: r[1], created: r[2], pdfId: r[3], attendees: splitNames_(r[4]), chief: r[5], positions: pos, finalId: r[7] };
}
function findMeeting_(id) {
  const rows = rows_(SH_MEET);
  for (let i = 0; i < rows.length; i++) if (rows[i][0] === id) return { index: i + 2, m: meetingRow_(rows[i]) };
  return null;
}
function stampsOf_(id) { return rows_(SH_STAMP).filter(r => r[0] === id).map(r => ({ name: r[1], time: r[2] })); }
function deleteStamps_(id, name) {
  const sh = sheet_(SH_STAMP), rows = rows_(SH_STAMP);
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i][0] === id && (name == null || rows[i][1] === name)) sh.deleteRow(i + 2);
}
function teachers_() {
  return rows_(SH_TEACHER).map((r, i) => ({ row: i + 2, name: r[0], hash: r[1], fileId: r[3] }));
}
function stampDataUrls_(names) {
  const out = {};
  teachers_().forEach(t => {
    if (names.indexOf(t.name) >= 0 && t.fileId) {
      try { out[t.name] = 'data:image/png;base64,' + fileB64_(t.fileId); } catch (e) { }
    }
  });
  return out;
}

/* ───────── 개인 비밀번호 ───────── */
function hash_(name, pin) {
  const props = PropertiesService.getScriptProperties();
  let salt = props.getProperty('SALT');
  if (!salt) { salt = Utilities.getUuid(); props.setProperty('SALT', salt); }
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + name + '|' + pin, Utilities.Charset.UTF_8));
}
function verifyPin_(name, pin) {
  if (!/^\d{4,8}$/.test(String(pin))) throw new Error('비밀번호는 숫자 4~8자리로 해 주세요.');
  const cache = CacheService.getScriptCache();
  const key = 'fail_' + Utilities.base64EncodeWebSafe(name);
  const fails = Number(cache.get(key) || 0);
  if (fails >= 5) throw new Error('비밀번호를 5번 틀려서 10분 동안 잠겼어요. 잠시 후 다시 해 주세요.');
  const t = teachers_().find(x => x.name === name);
  if (!t) throw new Error(name + ' 선생님 도장이 등록되어 있지 않아요.');
  if (!t.hash) { // 처음: 지금 입력한 번호가 앞으로의 비밀번호
    sheet_(SH_TEACHER).getRange(t.row, 2, 1, 2).setValues([[enc_(hash_(name, pin)), enc_(now_())]]);
    return;
  }
  if (t.hash !== hash_(name, pin)) {
    cache.put(key, String(fails + 1), 600);
    throw new Error('비밀번호가 맞지 않습니다. (' + (fails + 1) + '/5)');
  }
  cache.remove(key);
}

/* ───────── 페이지에서 부르는 함수들 ───────── */
function api_checkAdmin(pw) { checkAdmin_(pw); return true; }

function api_list(pw) {
  checkAdmin_(pw);
  const stamps = rows_(SH_STAMP);
  const list = rows_(SH_MEET).map(r => {
    const m = meetingRow_(r);
    const done = new Set(stamps.filter(s => s[0] === m.id).map(s => s[1]));
    const names = m.attendees.concat(m.chief && m.attendees.indexOf(m.chief) < 0 ? [m.chief] : []);
    return { id: m.id, title: m.title, created: m.created, total: names.length, stamped: names.filter(a => done.has(a)).length };
  });
  list.sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  return { list: list };
}

function api_get(id) {
  const f = findMeeting_(id);
  if (!f) throw new Error('협의록을 찾을 수 없어요. 삭제되었거나 주소가 잘못되었을 수 있어요.');
  const m = f.m;
  const names = m.attendees.concat(m.chief ? [m.chief] : []);
  return {
    meeting: { id: m.id, title: m.title, created: m.created, attendees: m.attendees, chief: m.chief, positions: m.positions },
    stamps: stampsOf_(id),
    hasPin: teachers_().filter(t => t.hash).map(t => t.name),
    pdf: fileB64_(m.pdfId),
    stampImgs: stampDataUrls_(names)
  };
}

// 등록된 선생님 목록(도장 그림 포함)
function api_teachers(pw) {
  checkAdmin_(pw);
  const ts = teachers_();
  const imgs = stampDataUrls_(ts.map(t => t.name));
  return ts.map(t => ({ name: t.name, hasPin: !!t.hash, img: imgs[t.name] || '' }));
}

function api_saveStamp(pw, name, dataUrl) {
  checkAdmin_(pw);
  name = String(name || '').replace(/\s/g, '');
  if (!name) throw new Error('이름을 입력해 주세요.');
  return withLock_(() => {
    const file = folder_().createFile(b64ToBlob_(dataUrl, 'image/png', '도장_' + name + '.png'));
    const t = teachers_().find(x => x.name === name);
    if (t) { trash_(t.fileId); sheet_(SH_TEACHER).getRange(t.row, 4).setValue(enc_(file.getId())); }
    else sheet_(SH_TEACHER).appendRow([enc_(name), enc_(''), enc_(''), enc_(file.getId())]);
    return true;
  });
}

function api_deleteTeacher(pw, name) {
  checkAdmin_(pw);
  return withLock_(() => {
    const t = teachers_().find(x => x.name === name);
    if (t) { trash_(t.fileId); sheet_(SH_TEACHER).deleteRow(t.row); }
    return true;
  });
}

function api_resetPin(pw, name) {
  checkAdmin_(pw);
  return withLock_(() => {
    const t = teachers_().find(x => x.name === name);
    if (t) sheet_(SH_TEACHER).getRange(t.row, 2, 1, 2).setValues([[enc_(''), enc_('')]]);
    return true;
  });
}

// d = { title, pdf(base64), attendees[], chief, positions[] }
function api_createMeeting(pw, d) {
  checkAdmin_(pw);
  if (!d.pdf) throw new Error('PDF 파일이 없어요.');
  if (!d.attendees || !d.attendees.length) throw new Error('참석 교사를 한 명 이상 골라 주세요.');
  return withLock_(() => {
    const id = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    const file = folder_().createFile(b64ToBlob_(d.pdf, 'application/pdf', (d.title || '협의록') + '_' + id + '.pdf'));
    sheet_(SH_MEET).appendRow([id, d.title, now_(), file.getId(), d.attendees.join(', '), d.chief || '', JSON.stringify(d.positions || []), ''].map(enc_));
    return id;
  });
}

// 제목·참석자·도장 위치 수정 (PDF는 그대로)
function api_updateMeeting(pw, id, d, resetStamps) {
  checkAdmin_(pw);
  return withLock_(() => {
    const f = findMeeting_(id);
    if (!f) throw new Error('협의록을 찾을 수 없어요.');
    const sh = sheet_(SH_MEET);
    sh.getRange(f.index, 2).setValue(enc_(d.title));
    sh.getRange(f.index, 5, 1, 3).setValues([[enc_(d.attendees.join(', ')), enc_(d.chief || ''), enc_(JSON.stringify(d.positions || []))]]);
    if (resetStamps) deleteStamps_(id, null);
    else stampsOf_(id).forEach(s => { if (d.attendees.indexOf(s.name) < 0 && s.name !== d.chief) deleteStamps_(id, s.name); });
    return id;
  });
}

function api_delete(pw, id) {
  checkAdmin_(pw);
  return withLock_(() => {
    const f = findMeeting_(id);
    if (f) { trash_(f.m.pdfId); trash_(f.m.finalId); sheet_(SH_MEET).deleteRow(f.index); }
    deleteStamps_(id, null);
    return true;
  });
}

function api_stamp(id, name, pin) {
  return withLock_(() => {
    const f = findMeeting_(id);
    if (!f) throw new Error('협의록을 찾을 수 없어요.');
    if (f.m.attendees.indexOf(name) < 0 && f.m.chief !== name) throw new Error(name + ' 선생님은 이 협의록 참석자 명단에 없어요.');
    verifyPin_(name, pin);
    if (!stampsOf_(id).some(s => s.name === name)) sheet_(SH_STAMP).appendRow([enc_(id), enc_(name), enc_(now_())]);
    return { stamps: stampsOf_(id), hasPin: teachers_().filter(t => t.hash).map(t => t.name) };
  });
}

function api_unstamp(id, name, pin) {
  return withLock_(() => {
    verifyPin_(name, pin);
    deleteStamps_(id, name);
    return { stamps: stampsOf_(id), hasPin: teachers_().filter(t => t.hash).map(t => t.name) };
  });
}

// 도장이 찍힌 완성본 PDF를 드라이브에 저장하고 주소를 돌려줌
function api_saveFinal(pw, id, pdfB64) {
  checkAdmin_(pw);
  return withLock_(() => {
    const f = findMeeting_(id);
    if (!f) throw new Error('협의록을 찾을 수 없어요.');
    trash_(f.m.finalId);
    const file = folder_().createFile(b64ToBlob_(pdfB64, 'application/pdf', f.m.title + '_도장완료.pdf'));
    sheet_(SH_MEET).getRange(f.index, 8).setValue(enc_(file.getId()));
    return file.getUrl();
  });
}
