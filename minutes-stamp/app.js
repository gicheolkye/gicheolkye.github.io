{
/* ───────── 서버 호출 ───────── */
const MODE = window.MODE || 'admin'; // 'admin' = 관리자 페이지, 'teacher' = 선생님 도장 페이지
const params = new URLSearchParams(location.search);
const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
// 웹 앱 주소: config.js → 링크의 s= → 이 브라우저에 저장한 값
function apiUrl() {
  const c = (window.CONFIG && window.CONFIG.WEBAPP_URL || '').trim();
  if (URL_RE.test(c)) return c;
  const s = params.get('s');
  if (s && /^[\w-]{20,}$/.test(s)) return 'https://script.google.com/macros/s/' + s + '/exec';
  const st = store('ms_api');
  return st && URL_RE.test(st) ? st : '';
}
function hasConfig() { return !!(window.CONFIG && URL_RE.test((window.CONFIG.WEBAPP_URL || '').trim())); }
function call(fn) {
  const args = Array.prototype.slice.call(arguments, 1);
  if (window.MOCK_API) {
    return new Promise((resolve, reject) => { try { Promise.resolve(window.MOCK_API[fn].apply(null, args)).then(resolve, reject); } catch (e) { reject(e); } });
  }
  const url = apiUrl();
  if (!url) return Promise.reject(new Error('구글 웹 앱 주소가 설정되지 않았어요.'));
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args }), redirect: 'follow' })
    .catch(() => { throw new Error('구글 서버에 연결하지 못했어요. 인터넷 연결이나 웹 앱 주소를 확인해 주세요.'); })
    .then(r => r.text())
    .then(t => {
      let d; try { d = JSON.parse(t); } catch (e) { throw new Error('구글 서버 응답을 읽지 못했어요. 웹 앱을 "모든 사용자"로 배포했는지 확인해 주세요.'); }
      if (!d.ok) throw new Error(d.error || '알 수 없는 오류');
      return d.result;
    });
}
const errMsg = e => String((e && e.message) || e).replace(/^Error:\s*/, '');

/* ───────── 작은 도우미 ───────── */
const $app = document.getElementById('app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
function bufToB64(bytes) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function b64ToBytes(b64) {
  const bin = atob(String(b64).replace(/^data:[^,]*,/, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function uniq(a) { return a.filter((x, i) => x && a.indexOf(x) === i); }
function allNames(m) { return uniq(m.attendees.concat(m.chief ? [m.chief] : [])); }
function fitBox(size, iw, ih) { const k = Math.min(size / iw, size / ih); return { w: iw * k, h: ih * k }; }
const imgSizeCache = {};
function imgSize(src) {
  if (!src) return Promise.resolve({ w: 1, h: 1 });
  if (imgSizeCache[src]) return Promise.resolve(imgSizeCache[src]);
  return new Promise(res => { const i = new Image(); i.onload = () => res(imgSizeCache[src] = { w: i.naturalWidth || 1, h: i.naturalHeight || 1 }); i.onerror = () => res({ w: 1, h: 1 }); i.src = src; });
}

/* ───────── 팝업 ───────── */
function modal(html) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = '<div class="modal">' + html + '</div>';
  bg.addEventListener('mousedown', e => { if (e.target === bg) bg.remove(); });
  document.body.appendChild(bg);
  const first = bg.querySelector('input, select');
  if (first) setTimeout(() => first.focus(), 30);
  return bg;
}
function confirmBox(title, msg, okText, danger) {
  return new Promise(res => {
    const m = modal('<h3>' + esc(title) + '</h3><p>' + esc(msg) + '</p><div class="actions"><button data-x>취소</button><button class="' + (danger ? 'danger' : 'primary') + '" data-ok>' + esc(okText || '확인') + '</button></div>');
    m.querySelector('[data-x]').onclick = () => { m.remove(); res(false); };
    m.querySelector('[data-ok]').onclick = () => { m.remove(); res(true); };
  });
}
let adminPw = null;
function askAdmin() {
  if (adminPw) return Promise.resolve(adminPw);
  return new Promise(res => {
    const m = modal('<h3>관리자 비밀번호</h3><p>협의록 올리기·도장 등록은 관리자 비밀번호가 필요해요.</p><div class="field"><input type="password" id="apw" autocomplete="current-password"></div><div class="err"></div><div class="actions"><button data-x>취소</button><button class="primary" data-ok>확인</button></div>');
    const input = m.querySelector('#apw'), err = m.querySelector('.err'), ok = m.querySelector('[data-ok]');
    const go = () => {
      ok.disabled = true;
      call('api_checkAdmin', input.value).then(() => { adminPw = input.value; m.remove(); res(adminPw); })
        .catch(e => { err.textContent = errMsg(e); ok.disabled = false; input.select(); });
    };
    ok.onclick = go;
    input.onkeydown = e => { if (e.key === 'Enter') go(); };
    m.querySelector('[data-x]').onclick = () => { m.remove(); res(null); };
  });
}

/* ───────── PDF 다루기 ───────── */
function loadPdf(bytes) { return pdfjsLib.getDocument({ data: bytes.slice() }).promise; }

// 페이지를 화면 너비에 맞춰 그리고, 도장을 얹을 겹 레이어를 돌려줌
async function renderPages(container, pdf) {
  const width = Math.min(container.clientWidth || window.innerWidth, 860);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: width / base.width });
    const wrap = document.createElement('div'); wrap.className = 'pg';
    wrap.style.width = vp.width + 'px'; wrap.style.height = vp.height + 'px';
    const cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
    cv.style.width = vp.width + 'px'; cv.style.height = vp.height + 'px';
    const ov = document.createElement('div'); ov.className = 'ov';
    wrap.appendChild(cv); wrap.appendChild(ov); container.appendChild(wrap);
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    out.push({ n: n, vp: vp, wrap: wrap, ov: ov, view: base });
  }
  return out;
}

// PDF 글자마다 위치를 뽑아 둠 (이름 찾기용)
async function extractChars(pdf) {
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    const chars = [];
    tc.items.forEach(it => {
      const s = Array.from(it.str || '');
      if (!s.length) return;
      const t = it.transform, h = it.height || Math.hypot(t[2], t[3]) || 10;
      const per = (it.width || h * s.length) / s.length;
      s.forEach((ch, i) => { if (!/\s/.test(ch)) chars.push({ ch: ch, x0: t[4] + per * i, x1: t[4] + per * (i + 1), y: t[5], h: h }); });
    });
    pages.push({ n: n, chars: chars, text: chars.map(c => c.ch).join('') });
  }
  return pages;
}
// 도장 자리는 첫 페이지에서만 찾음
function findWord(pages, word) {
  const res = [];
  if (!word) return res;
  pages.filter(p => p.n === 1).forEach(p => {
    let i = p.text.indexOf(word);
    while (i >= 0) {
      const cs = p.chars.slice(i, i + word.length);
      if (cs.every(c => Math.abs(c.y - cs[0].y) < cs[0].h * 0.6)) {
        res.push({ page: p.n, x0: cs[0].x0, x1: cs[cs.length - 1].x1, lx0: cs[cs.length - 1].x0, y: cs[0].y, h: Math.max.apply(null, cs.map(c => c.h)) });
      }
      i = p.text.indexOf(word, i + 1);
    }
  });
  return res;
}
// 이름의 마지막 글자(3글자 이름이면 3번째 글자) 위에 겹쳐서
function attPos(name, occ) {
  const size = Math.max(16, Math.min(42, occ.h * 2.2));
  return { name: name, kind: 'att', page: occ.page, x: (occ.lx0 + occ.x1) / 2, y: occ.y + occ.h * 0.35, size: size };
}
// '교과주임' 글자 아래 빈 칸
function chiefPos(name, occ) {
  const size = Math.max(26, Math.min(60, occ.h * 3.2));
  return { name: name, kind: 'chief', page: occ.page, x: (occ.x0 + occ.x1) / 2, y: occ.y - occ.h * 0.6 - size * 0.8, size: size };
}

// 도장 찍힌 PDF 만들기
async function buildStampedPdf(bytes, positions, stampedSet, imgs) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  const cache = {};
  for (const pos of positions) {
    if (!stampedSet.has(pos.name) || !imgs[pos.name]) continue;
    if (!cache[pos.name]) cache[pos.name] = await doc.embedPng(b64ToBytes(imgs[pos.name]));
    const img = cache[pos.name];
    const page = doc.getPage(pos.page - 1);
    if (!page) continue;
    const b = fitBox(pos.size, img.width, img.height);
    page.drawImage(img, { x: pos.x - b.w / 2, y: pos.y - b.h / 2, width: b.w, height: b.h });
  }
  return doc.save();
}
function downloadBytes(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// PDF 좌표의 도장 위치 → 화면 위치
function placeBox(el, pg, pos, ratio) {
  const c = pg.vp.convertToViewportPoint(pos.x, pos.y);
  const s = pos.size * pg.vp.scale;
  const w = ratio ? fitBox(s, ratio.w, ratio.h).w : s, h = ratio ? fitBox(s, ratio.w, ratio.h).h : s;
  el.style.left = (c[0] - w / 2) + 'px'; el.style.top = (c[1] - h / 2) + 'px';
  el.style.width = w + 'px'; el.style.height = h + 'px';
}

/* ───────── 화면 이동 ───────── */
function setUrl(id) {
  if (window.MOCK_API) return;
  const q = new URLSearchParams(location.search);
  if (id) q.set('id', id); else q.delete('id');
  const qs = q.toString();
  try { history.pushState({ id: id || '' }, '', location.pathname + (qs ? '?' + qs : '')); } catch (e) { }
}
function teacherLink(id) {
  const dir = location.href.split('?')[0].replace(/[^/]*$/, '');
  const hasConfig = window.CONFIG && URL_RE.test((window.CONFIG.WEBAPP_URL || '').trim());
  const m = /\/macros\/s\/([\w-]+)\/exec/.exec(apiUrl());
  return dir + 'stamp.html?id=' + encodeURIComponent(id) + (!hasConfig && m ? '&s=' + m[1] : '');
}
function route(id) {
  if (MODE === 'teacher') { if (id) showDoc(id); else $app.innerHTML = '<div class="wrap"><div class="nothing">협의록 링크가 올바르지 않아요.<br>받은 링크를 다시 열어 주세요.</div></div>'; return; }
  if (id) showDoc(id); else showList();
}
function go(id) { setUrl(id); route(id); window.scrollTo(0, 0); }

/* ───────── 목록 ───────── */
async function showList() {
  if (!window.MOCK_API && !apiUrl()) return showConnect();
  $app.innerHTML = '<div class="wrap"><div class="nothing">관리자 비밀번호를 넣으면 협의록 목록이 보여요.<br><br><button class="primary" id="login">비밀번호 입력</button></div></div>';
  document.getElementById('login').onclick = () => showList();
  if (!(await askAdmin())) return;
  $app.innerHTML = '<div class="loading">불러오는 중…</div>';
  call('api_list', adminPw).then(r => {
    const items = r.list.map(x => {
      const done = x.total > 0 && x.stamped >= x.total;
      return '<div class="card" data-id="' + esc(x.id) + '"><div class="grow"><div class="t">' + esc(x.title) + '</div><div class="s">' + esc(x.created) + ' 올림</div></div>' +
        '<span class="badge' + (done ? ' done' : '') + '">' + (done ? '도장 완료' : '도장 ' + x.stamped + '/' + x.total) + '</span></div>';
    }).join('');
    $app.innerHTML = '<div class="wrap"><div class="list-head"><h2>교과협의록</h2><button id="tch">도장 등록·관리</button><button class="primary" id="new">+ 협의록 PDF 올리기</button></div>' +
      (items || '<div class="nothing">아직 올린 협의록이 없어요.<br>① <b>도장 등록·관리</b>에서 선생님 도장을 먼저 등록하고<br>② <b>+ 협의록 PDF 올리기</b>로 시작하세요.</div>') + '</div>';
    $app.querySelectorAll('.card').forEach(c => c.onclick = () => go(c.dataset.id));
    document.getElementById('new').onclick = () => showSetup(null);
    document.getElementById('tch').onclick = () => showTeachers();
  }).catch(e => { if (/관리자 비밀번호/.test(errMsg(e))) adminPw = null; $app.innerHTML = '<div class="wrap"><div class="nothing">' + esc(errMsg(e)) + '<br><br><button id="retry">다시 시도</button>' + (hasConfig() ? '' : ' <button id="conn">웹 앱 주소 바꾸기</button>') + '</div></div>'; document.getElementById('retry').onclick = () => showList(); const cb = document.getElementById('conn'); if (cb) cb.onclick = () => showConnect(); });
}

// 처음 한 번: 구글 웹 앱 주소 연결
function showConnect() {
  $app.innerHTML = '<div class="wrap"><div class="panel" style="max-width:640px;margin:24px auto"><h3>구글 웹 앱 주소 연결</h3>' +
    '<p class="hint" style="font-size:14px">구글 시트의 Apps Script에 <b>Code.gs</b>를 붙여넣고 웹 앱으로 배포한 주소를 넣어 주세요. 이 브라우저에 저장돼요. (설치 방법은 아래 링크)</p>' +
    '<div class="field"><input id="u" placeholder="https://script.google.com/macros/s/…/exec"></div><div class="err" style="color:var(--red);font-size:13.5px;min-height:20px"></div>' +
    '<div class="actions"><a href="https://github.com/gicheolkye/gicheolkye.github.io/tree/main/minutes-stamp#readme" target="_blank" rel="noopener" style="margin-right:auto;font-size:14px;align-self:center">설치 방법 보기</a><button class="primary" id="ok">연결</button></div></div></div>';
  const u = document.getElementById('u'); u.value = apiUrl();
  document.getElementById('ok').onclick = async () => {
    const v = u.value.trim(), err = $app.querySelector('.err');
    if (!URL_RE.test(v)) { err.textContent = 'https://script.google.com/macros/s/…/exec 모양의 주소를 넣어 주세요.'; return; }
    store('ms_api', v); err.textContent = '';
    try { await call('api_ping'); adminPw = null; showList(); } catch (e) { err.textContent = errMsg(e); }
  };
}

/* ───────── 협의록 보기 + 도장 찍기 ───────── */
let cur = null;
async function showDoc(id) {
  $app.innerHTML = '<div class="loading">협의록을 불러오는 중…</div>';
  try {
    const r = await call('api_get', id);
    cur = r; cur.bytes = b64ToBytes(r.pdf); delete cur.pdf;
    cur.pdfDoc = await loadPdf(cur.bytes);
    $app.innerHTML = '<div class="bar"><div class="wrap" id="docbar"></div></div><div class="wrap" style="padding-top:0"><div class="pages" id="pages"></div></div>';
    renderBar();
    cur.pages = await renderPages(document.getElementById('pages'), cur.pdfDoc);
    drawStamps();
  } catch (e) {
    $app.innerHTML = '<div class="wrap"><div class="nothing">' + esc(errMsg(e)) + '<br><br><button id="back">목록으로</button></div></div>';
    const b = document.getElementById('back'); if (MODE === 'teacher') b.remove(); else b.onclick = () => go(null);
  }
}
function stampedSet() { return new Set(cur.stamps.map(s => s.name)); }
function renderBar() {
  const m = cur.meeting, done = stampedSet(), names = allNames(m);
  const pend = names.filter(n => !done.has(n)), cnt = names.length - pend.length, allDone = !pend.length;
  const bar = document.getElementById('docbar');
  const admin = MODE === 'admin';
  bar.innerHTML =
    (admin ? '<button id="toList">← 목록</button>' : '') +
    '<span class="progress grow"><b style="font-size:15px">' + esc(m.title) + '</b><br>' + (allDone ? '<b style="color:#1b7a3d">모두 도장 완료</b>' : '도장 <b>' + cnt + '</b> / ' + names.length + '명') + '</span>' +
    (admin ? '<button id="copy">선생님용 링크 복사</button><button id="dl">PDF 받기</button><button id="more">관리 ▾</button>' : (cnt ? '<button id="undo">내 도장 취소</button>' : '')) +
    (allDone ? '' : '<button class="primary" id="stampBtn">도장 찍기</button>') +
    '<div class="pending">' + (pend.length && cnt ? '아직: ' + pend.map(esc).join(', ') : '') + '</div>';
  if (admin) {
    bar.querySelector('#toList').onclick = () => go(null);
    bar.querySelector('#copy').onclick = copyLink;
    bar.querySelector('#dl').onclick = downloadPdf;
    bar.querySelector('#more').onclick = adminMenu;
  } else if (bar.querySelector('#undo')) bar.querySelector('#undo').onclick = unstampDialog;
  const sb = bar.querySelector('#stampBtn'); if (sb) sb.onclick = () => stampDialog(null);
}
async function drawStamps() {
  if (!cur.pages) return;
  const done = stampedSet();
  cur.pages.forEach(p => { p.ov.innerHTML = ''; });
  for (const pos of cur.meeting.positions) {
    const pg = cur.pages[pos.page - 1]; if (!pg) continue;
    const el = document.createElement('div');
    const src = cur.stampImgs[pos.name];
    if (done.has(pos.name) && src) {
      el.className = 'st';
      el.innerHTML = '<img alt="">'; el.firstChild.src = src;
      placeBox(el, pg, pos, await imgSize(src));
    } else {
      el.className = 'st todo';
      el.title = pos.name + ' 선생님 도장 찍기';
      el.innerHTML = '<span></span>'; el.firstChild.textContent = '';
      placeBox(el, pg, pos, null);
      el.onclick = () => stampDialog(pos.name);
    }
    pg.ov.appendChild(el);
  }
}
function copyLink() {
  const url = teacherLink(cur.meeting.id);
  const fallback = () => {
    const m = modal('<h3>선생님용 링크</h3><p>아래 주소를 복사해서 메신저로 보내세요. 선생님들은 도장 찍는 화면만 보여요.</p><div class="field"><input id="lnk" readonly></div><div class="actions"><button class="primary" data-x>닫기</button></div>');
    const i = m.querySelector('#lnk'); i.value = url; setTimeout(() => i.select(), 40);
    m.querySelector('[data-x]').onclick = () => m.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(() => toast('선생님용 링크를 복사했어요. 메신저에 붙여넣으세요.'), fallback);
  else fallback();
}
async function downloadPdf() {
  const names = allNames(cur.meeting), done = stampedSet();
  const left = names.filter(n => !done.has(n));
  if (left.length && !(await confirmBox('아직 안 찍은 분이 있어요', left.join(', ') + ' 선생님이 아직이에요. 지금까지 찍힌 도장만 넣어서 받을까요?', '받기'))) return;
  try {
    toast('PDF 만드는 중…');
    const bytes = await buildStampedPdf(cur.bytes, cur.meeting.positions, done, cur.stampImgs);
    downloadBytes(bytes, cur.meeting.title + (left.length ? '' : '_도장완료') + '.pdf');
  } catch (e) { toast('PDF를 만들지 못했어요: ' + errMsg(e)); }
}
function stampDialog(preset) {
  const done = stampedSet();
  const pend = allNames(cur.meeting).filter(a => !done.has(a));
  if (!pend.length) return;
  if (preset && done.has(preset)) return;
  const last = store('stamp_name');
  const sel = preset || (last && pend.indexOf(last) >= 0 ? last : '');
  const m = modal('<h3>도장 찍기</h3><p>협의록 내용을 확인하셨으면 이름을 고르고 비밀번호를 입력하세요.</p>' +
    '<div class="field"><select id="nm"><option value="">이름 선택</option>' + pend.map(a => '<option' + (a === sel ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></div>' +
    '<div class="pv" id="pv"></div>' +
    '<div class="field"><label id="pinLabel" style="font-size:13.5px;color:#6b6b70;font-weight:400"></label><input id="pin" class="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></div>' +
    '<div class="field" id="pin2Wrap" style="display:none"><label style="font-size:13.5px;color:#6b6b70;font-weight:400">한 번 더 입력</label><input id="pin2" class="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></div>' +
    '<div class="err"></div><div class="actions"><button data-x>취소</button><button class="primary" data-ok>도장 찍기</button></div>');
  const nm = m.querySelector('#nm'), pin = m.querySelector('#pin'), pin2 = m.querySelector('#pin2'), err = m.querySelector('.err'), ok = m.querySelector('[data-ok]');
  const update = () => {
    const n = nm.value, isNew = n && cur.hasPin.indexOf(n) < 0, pv = m.querySelector('#pv');
    pv.innerHTML = ''; if (n && cur.stampImgs[n]) { const i = new Image(); i.src = cur.stampImgs[n]; pv.appendChild(i); }
    m.querySelector('#pinLabel').textContent = !n ? '비밀번호' : isNew ? '처음이시네요! 앞으로 쓸 비밀번호(숫자 4자리 이상)를 정해 주세요' : '내 비밀번호 (숫자)';
    m.querySelector('#pin2Wrap').style.display = isNew ? '' : 'none';
    err.textContent = '';
  };
  nm.onchange = () => { update(); pin.focus(); };
  update();
  if (sel) setTimeout(() => pin.focus(), 40);
  const submit = () => {
    const n = nm.value, p = pin.value.trim(), isNew = n && cur.hasPin.indexOf(n) < 0;
    if (!n) { err.textContent = '이름을 골라 주세요.'; return; }
    if (!/^\d{4,8}$/.test(p)) { err.textContent = '비밀번호는 숫자 4~8자리예요.'; return; }
    if (isNew && p !== pin2.value.trim()) { err.textContent = '두 번 입력한 비밀번호가 달라요.'; return; }
    ok.disabled = true; ok.textContent = '찍는 중…';
    call('api_stamp', cur.meeting.id, n, p).then(r => {
      store('stamp_name', n); cur.stamps = r.stamps; cur.hasPin = r.hasPin;
      m.remove(); renderBar(); drawStamps(); toast(n + ' 선생님 도장이 찍혔어요.');
    }).catch(e => { err.textContent = errMsg(e); ok.disabled = false; ok.textContent = '도장 찍기'; pin.select(); });
  };
  ok.onclick = submit;
  [pin, pin2].forEach(i => i.onkeydown = e => { if (e.key === 'Enter') submit(); });
  m.querySelector('[data-x]').onclick = () => m.remove();
}
function unstampDialog() {
  const done = allNames(cur.meeting).filter(n => stampedSet().has(n));
  if (!done.length) { toast('아직 찍힌 도장이 없어요.'); return; }
  const m = modal('<h3>내 도장 취소</h3><p>잘못 찍었을 때만 취소하세요. 본인 비밀번호가 필요해요.</p>' +
    '<div class="field"><select id="nm">' + done.map(a => '<option>' + esc(a) + '</option>').join('') + '</select></div>' +
    '<div class="field"><input id="pin" class="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="비밀번호"></div><div class="err"></div>' +
    '<div class="actions"><button data-x>닫기</button><button class="danger" data-ok>도장 취소</button></div>');
  const pin = m.querySelector('#pin'), err = m.querySelector('.err'), ok = m.querySelector('[data-ok]');
  const submit = () => {
    ok.disabled = true;
    call('api_unstamp', cur.meeting.id, m.querySelector('#nm').value, pin.value.trim()).then(r => { cur.stamps = r.stamps; m.remove(); renderBar(); drawStamps(); toast('도장을 취소했어요.'); })
      .catch(e => { err.textContent = errMsg(e); ok.disabled = false; pin.select(); });
  };
  ok.onclick = submit; pin.onkeydown = e => { if (e.key === 'Enter') submit(); };
  m.querySelector('[data-x]').onclick = () => m.remove();
}
function adminMenu() {
  const m = modal('<h3>메뉴</h3><div style="display:grid;gap:8px">' +
    '<button data-a="un">내 도장 취소 (본인 비밀번호)</button>' +
    '<div class="hint" style="margin:6px 0 0">아래는 관리자 비밀번호가 필요해요.</div>' +
    '<button data-a="edit">도장 위치·참석자 수정</button><button data-a="drive">완성본을 구글 드라이브에 저장</button>' +
    '<button data-a="pin">선생님 비밀번호 초기화</button><button class="danger" data-a="del">협의록 삭제</button><button data-x>닫기</button></div>');
  m.querySelector('[data-x]').onclick = () => m.remove();
  m.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    m.remove();
    const a = b.dataset.a;
    if (a === 'un') { unstampDialog(); return; }
    if (!(await askAdmin())) return;
    if (a === 'edit') showSetup(cur);
    if (a === 'drive') {
      try {
        toast('드라이브에 저장하는 중…');
        const bytes = await buildStampedPdf(cur.bytes, cur.meeting.positions, stampedSet(), cur.stampImgs);
        const url = await call('api_saveFinal', adminPw, cur.meeting.id, bufToB64(bytes));
        const mm = modal('<h3>저장했어요</h3><p>구글 드라이브 「교과협의록 도장 시스템」 폴더에 저장했어요.</p><div class="actions"><a id="open" target="_blank" rel="noopener"><button class="primary">파일 열기</button></a><button data-x>닫기</button></div>');
        if (/^https:\/\//.test(url)) mm.querySelector('#open').href = url;
        mm.querySelector('[data-x]').onclick = () => mm.remove();
      } catch (e) { toast(errMsg(e)); }
    }
    if (a === 'pin') resetPinDialog();
    if (a === 'del') {
      if (!(await confirmBox('협의록 삭제', '「' + cur.meeting.title + '」과 찍힌 도장 기록이 모두 지워집니다.', '삭제', true))) return;
      call('api_delete', adminPw, cur.meeting.id).then(() => { toast('삭제했어요.'); go(null); }).catch(e => toast(errMsg(e)));
    }
  });
}
function resetPinDialog() {
  const names = allNames(cur.meeting).filter(a => cur.hasPin.indexOf(a) >= 0);
  if (!names.length) { toast('아직 비밀번호를 정한 선생님이 없어요.'); return; }
  const m = modal('<h3>비밀번호 초기화</h3><p>초기화하면 그 선생님이 다음에 도장을 찍을 때 비밀번호를 새로 정합니다.</p><div class="field"><select id="nm">' +
    names.map(a => '<option>' + esc(a) + '</option>').join('') + '</select></div><div class="actions"><button data-x>취소</button><button class="danger" data-ok>초기화</button></div>');
  m.querySelector('[data-x]').onclick = () => m.remove();
  m.querySelector('[data-ok]').onclick = () => {
    const n = m.querySelector('#nm').value; m.remove();
    call('api_resetPin', adminPw, n).then(() => { cur.hasPin = cur.hasPin.filter(x => x !== n); toast(n + ' 선생님 비밀번호를 초기화했어요.'); }).catch(e => toast(errMsg(e)));
  };
}

/* ───────── PDF 올리기 · 도장 위치 정하기 ───────── */
let S = null;
async function showSetup(existing) {
  if (!(await askAdmin())) return;
  $app.innerHTML = '<div class="loading">선생님 도장 목록을 불러오는 중…</div>';
  let teachers;
  try { teachers = await call('api_teachers', adminPw); } catch (e) { toast(errMsg(e)); return go(null); }
  const imgs = {}; teachers.forEach(t => { imgs[t.name] = t.img; });
  S = { existing: existing, teachers: teachers, imgs: imgs };
  if (!teachers.length) {
    $app.innerHTML = '<div class="wrap"><div class="nothing">등록된 선생님 도장이 없어요.<br>먼저 도장을 등록해야 PDF에서 이름을 찾아 도장 자리를 잡을 수 있어요.<br><br><button class="primary" id="goT">도장 등록하러 가기</button> <button id="back">목록</button></div></div>';
    document.getElementById('goT').onclick = showTeachers; document.getElementById('back').onclick = () => go(null);
    return;
  }
  if (existing) {
    S.title = existing.meeting.title; S.bytes = existing.bytes; S.pdfDoc = existing.pdfDoc;
    S.attendees = existing.meeting.attendees.slice(); S.chief = existing.meeting.chief || '';
    S.positions = JSON.parse(JSON.stringify(existing.meeting.positions)); S.placeQueue = []; S.placing = null;
    S.text = await extractChars(S.pdfDoc);
    return renderSetup();
  }
  $app.innerHTML = '<div class="bar"><div class="wrap"><button id="back">← 목록</button><span class="grow progress"><b>협의록 PDF 올리기</b></span></div></div>' +
    '<div class="wrap"><div class="panel"><h3>1. 협의록 PDF 파일을 고르세요</h3>' +
    '<input type="file" id="pdf" accept="application/pdf,.pdf">' +
    '<div class="hint">한글에서 협의록을 연 다음 <b>파일 → PDF로 저장하기</b>(또는 인쇄 → 프린터 "PDF로 저장")로 만든 파일을 올리세요. 양식은 그대로 유지되고, 그 위에 도장만 얹혀요.<br>스캔한 PDF처럼 글자를 선택할 수 없는 파일이면 이름을 자동으로 못 찾아서 도장 자리를 직접 끌어다 놓아야 해요.</div></div></div>';
  document.getElementById('back').onclick = () => go(null);
  document.getElementById('pdf').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      $app.querySelector('.panel').insertAdjacentHTML('beforeend', '<div class="hint" id="reading">읽는 중…</div>');
      S.bytes = new Uint8Array(await f.arrayBuffer());
      S.pdfDoc = await loadPdf(S.bytes);
      S.title = f.name.replace(/\.pdf$/i, '').replace(/_/g, ' ').trim();
      S.text = await extractChars(S.pdfDoc);
      const found = S.teachers.map(t => t.name).filter(n => findWord(S.text, n).length);
      S.attendees = found; S.chief = ''; S.positions = []; S.placeQueue = []; S.placing = null;
      if (!S.text.some(p => p.n === 1 && p.chars.length)) toast('글자를 읽을 수 없는 PDF예요(그림·스캔). 참석 교사를 체크하고 도장 자리를 직접 눌러 주세요.');
      found.forEach(n => S.positions.push(attPos(n, findWord(S.text, n)[0])));
      renderSetup();
    } catch (err) { toast('PDF를 읽지 못했어요: ' + errMsg(err)); }
  };
}
function guessPos(name, kind) {
  // 이름을 못 찾았을 때: 첫 페이지 왼쪽 위에 두고 끌어서 옮기게 함
  const v = S.view1;
  const k = S.positions.filter(p => p.guess).length;
  return { name: name, kind: kind, page: 1, x: v[0] + 60 + (k % 6) * 46, y: v[3] - 60 - Math.floor(k / 6) * 46, size: kind === 'chief' ? 42 : 28, guess: true };
}
async function renderSetup() {
  const page1 = await S.pdfDoc.getPage(1); S.view1 = page1.view;
  const isEdit = !!S.existing;
  const hadStamps = isEdit && S.existing.stamps.length > 0;
  const foundSet = new Set(S.teachers.map(t => t.name).filter(n => findWord(S.text, n).length));
  const chiefOcc = findWord(S.text, '교과주임')[0];
  const attSize = (S.positions.find(p => p.kind === 'att') || {}).size || 26;
  const chSize = (S.positions.find(p => p.kind === 'chief') || {}).size || 44;
  $app.innerHTML =
    '<div class="bar"><div class="wrap"><button id="cancel">← 취소</button><span class="grow progress"><b>' + (isEdit ? '도장 위치·참석자 수정' : '도장 자리 확인') + '</b></span><button class="primary" id="save">저장</button></div></div>' +
    '<div class="wrap">' +
      '<div class="panel"><div class="field"><label>협의록 이름 (목록에 보이는 이름)</label><input id="title"></div>' +
      '<div class="field"><label>참석 교사 — 도장 받을 분을 고르세요</label><div class="chips" id="chips"></div>' +
        '<div class="hint">초록색 "1쪽에서 찾음"은 첫 페이지에서 이름을 찾아 마지막 글자 위에 도장 자리를 잡은 분이에요. 못 찾은 분도 체크하면 직접 자리를 잡을 수 있어요. 목록에 없는 분은 <b>도장 등록·관리</b>에서 도장을 먼저 등록하세요.</div></div>' +
      '<div class="field"><label>교과주임 (결재 칸 도장)</label><select id="chief"><option value="">없음</option>' + S.teachers.map(t => '<option' + (t.name === S.chief ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select>' +
        '<div class="hint">' + (chiefOcc ? '"교과주임" 글자 아래 칸에 자리를 잡아요.' : '첫 페이지에서 "교과주임" 글자를 못 찾았어요. 고르면 왼쪽 위에 놓이니 결재 칸으로 끌어다 놓으세요.') + '</div></div>' +
      '<div class="sliders"><div class="field"><label>참석자 도장 크기</label><input type="range" id="sz1" min="12" max="60" step="1" value="' + attSize + '"></div>' +
        '<div class="field"><label>결재 도장 크기</label><input type="range" id="sz2" min="16" max="90" step="1" value="' + chSize + '"></div></div>' +
      (hadStamps ? '<div class="field" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="reset"><label for="reset" style="font-weight:400">이미 찍힌 도장 ' + S.existing.stamps.length + '개를 지우고 다시 받기 <span class="hint">(위치만 고쳤다면 체크하지 마세요)</span></label></div>' : '') +
      '<div class="warnbox" id="warn"></div></div>' +
      '<div class="hint" style="text-align:center">파란 테두리 도장을 손가락이나 마우스로 끌어서 정확한 자리로 옮기세요. 지금 보이는 위치 그대로 PDF에 찍혀요.<br>이름을 못 찾은 선생님(그림으로 된 PDF 등)은 위에서 체크한 뒤 PDF에서 도장 놓을 곳을 누르면 돼요.</div>' +
      '<div class="placebar" id="placing" style="display:none"></div>' +
      '<div class="pages" id="pages"></div>' +
    '</div>';
  const $ = id => document.getElementById(id);
  $('title').value = S.title || '';
  const drawChips = () => {
    $('chips').innerHTML = S.teachers.map(t => {
      const on = S.attendees.indexOf(t.name) >= 0;
      return '<label class="chip' + (on ? ' on' : '') + '"><input type="checkbox" data-n="' + esc(t.name) + '"' + (on ? ' checked' : '') + '>' + esc(t.name) +
        (foundSet.has(t.name) ? ' <small>1쪽에서 찾음</small>' : on ? ' <small class="no">직접 놓기</small>' : '') + '</label>';
    }).join('');
    $('chips').querySelectorAll('input').forEach(cb => cb.onchange = () => {
      const n = cb.dataset.n;
      if (cb.checked) {
        S.attendees.push(n);
        const occ = findWord(S.text, n)[0];
        if (occ) { const p = attPos(n, occ); p.size = Number($('sz1').value); S.positions.push(p); }
        else startPlacing(n, 'att');
      } else {
        S.attendees = S.attendees.filter(x => x !== n);
        S.positions = S.positions.filter(p => !(p.kind === 'att' && p.name === n));
      }
      drawChips(); drawMarkers();
    });
  };
  drawChips();
  $('chief').onchange = () => {
    S.chief = $('chief').value;
    S.positions = S.positions.filter(p => p.kind !== 'chief');
    if (S.chief) { if (chiefOcc) { const p = chiefPos(S.chief, chiefOcc); p.size = Number($('sz2').value); S.positions.push(p); } else startPlacing(S.chief, 'chief'); }
    drawMarkers();
  };
  $('sz1').oninput = () => { S.positions.forEach(p => { if (p.kind === 'att') p.size = Number($('sz1').value); }); drawMarkers(); };
  $('sz2').oninput = () => { S.positions.forEach(p => { if (p.kind === 'chief') p.size = Number($('sz2').value); }); drawMarkers(); };
  $('cancel').onclick = () => { if (S.existing) { go(S.existing.meeting.id); } else go(null); };
  $('save').onclick = saveSetup;
  S.pages = await renderPages($('pages'), S.pdfDoc);
  S.pages.forEach(pg => pg.wrap.addEventListener('click', e => {
    if (!S.placing || e.target.closest('.mk')) return;
    const b = pg.wrap.getBoundingClientRect();
    const pt = pg.vp.convertToPdfPoint(e.clientX - b.left, e.clientY - b.top);
    const pl = S.placing;
    S.positions = S.positions.filter(p => !(p.name === pl.name && p.kind === pl.kind));
    S.positions.push({ name: pl.name, kind: pl.kind, page: pg.n, x: pt[0], y: pt[1], size: Number($(pl.kind === 'chief' ? 'sz2' : 'sz1').value) });
    S.placing = null; S.placeQueue = (S.placeQueue || []).filter(q => !(q.name === pl.name && q.kind === pl.kind));
    if (S.placeQueue.length) S.placing = S.placeQueue[0];
    drawMarkers(); drawPlacing();
  }));
  drawMarkers(); drawPlacing();
}
// 이름을 못 찾은 선생님: 페이지에서 누른 곳에 도장 자리를 잡음
function startPlacing(name, kind) {
  S.placeQueue = (S.placeQueue || []).filter(q => !(q.name === name && q.kind === kind));
  S.placeQueue.push({ name: name, kind: kind });
  S.placing = S.placeQueue[0];
  drawPlacing();
}
function drawPlacing() {
  const box = document.getElementById('placing'); if (!box) return;
  // 체크를 푼 선생님은 대기열에서 뺌
  S.placeQueue = (S.placeQueue || []).filter(q => q.kind === 'chief' ? q.name === S.chief : S.attendees.indexOf(q.name) >= 0);
  if (S.placing && !S.placeQueue.some(q => q.name === S.placing.name && q.kind === S.placing.kind)) S.placing = S.placeQueue[0] || null;
  if (!S.placing) { box.style.display = 'none'; document.body.classList.remove('placing'); return; }
  box.style.display = '';
  box.innerHTML = '';
  const t = document.createElement('span');
  t.innerHTML = '<b></b> 선생님 ' + (S.placing.kind === 'chief' ? '결재 ' : '') + '도장을 놓을 곳을 <b>PDF에서 누르세요</b>' + (S.placeQueue.length > 1 ? ' (남은 ' + S.placeQueue.length + '명)' : '');
  t.querySelector('b').textContent = S.placing.name;
  const skip = document.createElement('button'); skip.className = 'small'; skip.textContent = '나중에';
  skip.onclick = () => { const q = S.placeQueue.shift(); S.placeQueue.push(q); S.placing = S.placeQueue[0]; if (S.placeQueue.length === 1) { S.positions.push(guessPos(q.name, q.kind)); S.placeQueue = []; S.placing = null; drawMarkers(); } drawPlacing(); };
  box.appendChild(t); box.appendChild(skip);
  document.body.classList.add('placing');
}
async function drawMarkers() {
  if (!S.pages) return;
  S.pages.forEach(p => { p.ov.innerHTML = ''; });
  const guesses = [];
  for (const pos of S.positions) {
    const pg = S.pages[pos.page - 1]; if (!pg) continue;
    const el = document.createElement('div');
    el.className = 'mk' + (pos.guess ? ' guess' : '');
    const src = S.imgs[pos.name];
    el.innerHTML = '<img alt=""><em></em>';
    if (src) el.querySelector('img').src = src;
    el.querySelector('em').textContent = pos.name + (pos.kind === 'chief' ? ' (결재)' : '');
    placeBox(el, pg, pos, await imgSize(src));
    pg.ov.appendChild(el);
    makeDraggable(el, pos);
    if (pos.guess) guesses.push(pos.name);
  }
  document.getElementById('warn').innerHTML = guesses.length ? '주황색 도장 <b>' + guesses.map(esc).join(', ') + '</b>은 첫 페이지에서 이름을 못 찾아 왼쪽 위에 놓았어요. 알맞은 자리로 끌어다 놓아 주세요.' : '';
}
function makeDraggable(el, pos) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add('drag');
    const sx = e.clientX, sy = e.clientY, l0 = parseFloat(el.style.left), t0 = parseFloat(el.style.top);
    const move = ev => { el.style.left = (l0 + ev.clientX - sx) + 'px'; el.style.top = (t0 + ev.clientY - sy) + 'px'; };
    const up = ev => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.classList.remove('drag');
      // 놓은 곳이 어느 페이지인지 찾아 PDF 좌표로 바꿈
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const pg = S.pages.find(p => { const b = p.wrap.getBoundingClientRect(); return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom; });
      if (pg) {
        const b = pg.wrap.getBoundingClientRect();
        const pt = pg.vp.convertToPdfPoint(cx - b.left, cy - b.top);
        pos.page = pg.n; pos.x = pt[0]; pos.y = pt[1];
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) delete pos.guess;
      }
      drawMarkers();
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}
async function saveSetup() {
  const title = document.getElementById('title').value.trim();
  if (!title) { toast('협의록 이름을 입력해 주세요.'); return; }
  if (!S.attendees.length) { toast('참석 교사를 한 명 이상 골라 주세요.'); return; }
  const left = S.positions.filter(p => p.guess).map(p => p.name);
  if (left.length && !(await confirmBox('자리를 안 옮긴 도장이 있어요', left.join(', ') + ' 선생님 도장이 아직 왼쪽 위 임시 자리에 있어요. 그대로 저장할까요?', '그대로 저장'))) return;
  const positions = S.positions.map(p => ({ name: p.name, kind: p.kind, page: p.page, x: +p.x.toFixed(2), y: +p.y.toFixed(2), size: p.size }));
  const btn = document.getElementById('save'); btn.disabled = true; btn.textContent = '저장 중…';
  try {
    let id;
    if (S.existing) {
      const reset = document.getElementById('reset') ? document.getElementById('reset').checked : false;
      id = await call('api_updateMeeting', adminPw, S.existing.meeting.id, { title: title, attendees: S.attendees, chief: S.chief, positions: positions }, reset);
    } else {
      id = await call('api_createMeeting', adminPw, { title: title, pdf: bufToB64(S.bytes), attendees: S.attendees, chief: S.chief, positions: positions });
    }
    toast('저장했어요. [선생님용 링크 복사]로 보내세요.');
    go(id);
  } catch (e) { toast(errMsg(e)); btn.disabled = false; btn.textContent = '저장'; }
}

/* ───────── 도장 등록·관리 ───────── */
async function showTeachers() {
  if (!(await askAdmin())) return;
  $app.innerHTML = '<div class="loading">불러오는 중…</div>';
  let teachers;
  try { teachers = await call('api_teachers', adminPw); } catch (e) { toast(errMsg(e)); return go(null); }
  $app.innerHTML =
    '<div class="bar"><div class="wrap"><button id="back">← 목록</button><span class="grow progress"><b>도장 등록·관리</b></span></div></div>' +
    '<div class="wrap">' +
      '<div class="panel"><h3>새 도장 등록</h3>' +
        '<input type="file" id="img" accept="image/*">' +
        '<div class="hint">흰 종이에 찍은 도장을 사진이나 스캔으로 올리세요(JPG·PNG). 여러 선생님 도장이 한 장에 있어도 돼요. 도장 하나를 <b>네모로 드래그</b>해서 고르고 이름을 적어 저장하면, 다음 도장을 이어서 고를 수 있어요. 흰 바탕은 자동으로 지워져요.</div>' +
        '<div id="reg" style="display:none;margin-top:14px" class="regrow">' +
          '<div><div class="crop" id="crop"><canvas id="src"></canvas><div class="sel" id="sel"></div></div></div>' +
          '<div><div class="field"><label>미리보기</label><div class="preview checker" id="pv"><span class="hint">왼쪽에서 도장을 드래그해 고르세요</span></div></div>' +
            '<div class="field"><label><input type="checkbox" id="red" checked> 빨간 인주색으로 선명하게</label></div>' +
            '<div class="field"><label>선생님 이름</label><input id="tname" placeholder="예: 홍길동"></div>' +
            '<button class="primary" id="saveStamp" style="width:100%">이 도장 저장</button></div>' +
        '</div></div>' +
      '<div class="panel"><h3>등록된 도장 (' + teachers.length + '명)</h3>' +
        (teachers.length ? '<div class="tgrid">' + teachers.map(t => '<div class="tcard"><div class="thumb checker">' + (t.img ? '<img data-n="' + esc(t.name) + '" alt="">' : '') + '</div><div class="n">' + esc(t.name) + '</div><div class="s">' + (t.hasPin ? '비밀번호 설정됨' : '비밀번호 아직 없음') + '</div>' +
          '<div style="display:flex;gap:4px;justify-content:center;flex-wrap:wrap">' + (t.hasPin ? '<button class="small" data-pin="' + esc(t.name) + '">비번 초기화</button>' : '') + '<button class="small danger" data-del="' + esc(t.name) + '">삭제</button></div></div>').join('') + '</div>'
          : '<div class="hint">아직 없어요. 위에서 도장 사진을 올려 등록하세요.</div>') +
        '<div class="hint" style="margin-top:10px">같은 이름으로 다시 저장하면 도장 그림이 바뀌어요. 이름은 협의록 PDF에 적힌 이름과 똑같이 적어야 자동으로 찾아요.</div></div>' +
    '</div>';
  const $ = id => document.getElementById(id);
  $('back').onclick = () => go(null);
  $app.querySelectorAll('img[data-n]').forEach(i => { const t = teachers.find(x => x.name === i.dataset.n); if (t) i.src = t.img; });
  $app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const n = b.dataset.del;
    if (!(await confirmBox('도장 삭제', n + ' 선생님 도장과 비밀번호를 지울까요? 이미 만든 협의록에서는 이 선생님 도장이 안 보이게 돼요.', '삭제', true))) return;
    call('api_deleteTeacher', adminPw, n).then(() => { toast('삭제했어요.'); showTeachers(); }).catch(e => toast(errMsg(e)));
  });
  $app.querySelectorAll('[data-pin]').forEach(b => b.onclick = () => {
    call('api_resetPin', adminPw, b.dataset.pin).then(() => { toast('비밀번호를 초기화했어요.'); showTeachers(); }).catch(e => toast(errMsg(e)));
  });

  const cv = $('src'), ctx = cv.getContext('2d', { willReadFrequently: true });
  let rect = null, result = null;
  $('img').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1800 / Math.max(im.width, im.height));
      cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
      ctx.drawImage(im, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      $('reg').style.display = '';
      rect = null; $('sel').style.display = 'none';
      // 한 장에 도장이 하나뿐이면 바로 미리보기
      rect = { x: 0, y: 0, w: cv.width, h: cv.height }; process();
    };
    im.onerror = () => toast('그림을 열 수 없어요. JPG나 PNG로 올려 주세요.');
    im.src = url;
  };
  const crop = $('crop'), sel = $('sel');
  crop.addEventListener('pointerdown', e => {
    e.preventDefault(); crop.setPointerCapture(e.pointerId);
    const b = cv.getBoundingClientRect(), k = cv.width / b.width;
    const x0 = (e.clientX - b.left) * k, y0 = (e.clientY - b.top) * k;
    const move = ev => {
      const x1 = Math.max(0, Math.min(cv.width, (ev.clientX - b.left) * k)), y1 = Math.max(0, Math.min(cv.height, (ev.clientY - b.top) * k));
      rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
      sel.style.display = 'block';
      sel.style.left = rect.x / k + 'px'; sel.style.top = rect.y / k + 'px'; sel.style.width = rect.w / k + 'px'; sel.style.height = rect.h / k + 'px';
    };
    const up = () => { crop.removeEventListener('pointermove', move); crop.removeEventListener('pointerup', up); if (rect && rect.w > 8 && rect.h > 8) process(); };
    crop.addEventListener('pointermove', move); crop.addEventListener('pointerup', up);
  });
  $('red').onchange = () => process();
  function process() {
    if (!rect) return;
    result = extractStamp(ctx, rect, $('red').checked);
    const pv = $('pv'); pv.innerHTML = '';
    if (!result) { pv.innerHTML = '<span class="hint">도장을 찾지 못했어요. 도장 주변을 다시 드래그해 보세요.</span>'; return; }
    const i = new Image(); i.src = result; pv.appendChild(i);
  }
  $('saveStamp').onclick = () => {
    const n = $('tname').value.replace(/\s/g, '');
    if (!result) { toast('먼저 도장을 골라 주세요.'); return; }
    if (!n) { toast('선생님 이름을 적어 주세요.'); $('tname').focus(); return; }
    const exists = teachers.some(t => t.name === n);
    const btn = $('saveStamp'); btn.disabled = true; btn.textContent = '저장 중…';
    call('api_saveStamp', adminPw, n, result).then(() => {
      toast(n + ' 선생님 도장을 ' + (exists ? '바꿨어요.' : '등록했어요.'));
      const t = teachers.find(x => x.name === n);
      if (t) t.img = result; else teachers.push({ name: n, hasPin: false, img: result });
      refreshGrid();
      $('tname').value = ''; result = null; rect = null; sel.style.display = 'none';
      $('pv').innerHTML = '<span class="hint">다음 도장을 드래그해 고르세요</span>';
    }).catch(e => toast(errMsg(e))).then(() => { btn.disabled = false; btn.textContent = '이 도장 저장'; });
  };
  function refreshGrid() {
    // 사진은 그대로 둔 채 등록 목록만 다시 그림
    const keep = $('reg').style.display;
    const img = cv.width ? ctx.getImageData(0, 0, cv.width, cv.height) : null;
    const w = cv.width, h = cv.height;
    showTeachers.restore = { img: img, w: w, h: h, keep: keep };
    showTeachers();
  }
  if (showTeachers.restore && showTeachers.restore.img) {
    const r = showTeachers.restore; showTeachers.restore = null;
    cv.width = r.w; cv.height = r.h; ctx.putImageData(r.img, 0, 0); $('reg').style.display = r.keep;
    $('pv').innerHTML = '<span class="hint">다음 도장을 드래그해 고르세요</span>';
  }
}

// 고른 영역에서 흰 종이를 지우고 도장만 투명 PNG로
function extractStamp(ctx, rect, recolor) {
  const x = Math.round(rect.x), y = Math.round(rect.y), w = Math.round(rect.w), h = Math.round(rect.h);
  if (w < 4 || h < 4) return null;
  const d = ctx.getImageData(x, y, w, h), px = d.data, n = w * h;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const sorted = Array.from(lum).sort((a, b) => a - b);
  const bg = sorted[Math.floor(n * 0.85)]; // 종이 밝기
  const alpha = new Float32Array(n);
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let i = 0; i < n; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    const red = r - (g + b) / 2;
    const aRed = Math.min(1, Math.max(0, (red - 28) / 55));
    const aDark = Math.min(1, Math.max(0, (bg - lum[i] - 70) / 50));
    const a = Math.max(aRed, aDark);
    alpha[i] = a;
    if (a > 0.35) { const xx = i % w, yy = (i / w) | 0; if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (yy < minY) minY = yy; if (yy > maxY) maxY = yy; }
  }
  if (maxX < 0 || (maxX - minX) < 6 || (maxY - minY) < 6) return null;
  const pad = 3;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad); maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
  const cw = maxX - minX + 1, ch = maxY - minY + 1;
  const tmp = document.createElement('canvas'); tmp.width = cw; tmp.height = ch;
  const tctx = tmp.getContext('2d'), out = tctx.createImageData(cw, ch);
  for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) {
    const si = (yy + minY) * w + (xx + minX), di = (yy * cw + xx) * 4;
    if (recolor) { out.data[di] = 200; out.data[di + 1] = 28; out.data[di + 2] = 32; }
    else { out.data[di] = px[si * 4]; out.data[di + 1] = px[si * 4 + 1]; out.data[di + 2] = px[si * 4 + 2]; }
    out.data[di + 3] = Math.round(alpha[si] * 255);
  }
  tctx.putImageData(out, 0, 0);
  const k = Math.min(1, 360 / Math.max(cw, ch));
  const fin = document.createElement('canvas'); fin.width = Math.max(1, Math.round(cw * k)); fin.height = Math.max(1, Math.round(ch * k));
  const fctx = fin.getContext('2d'); fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(tmp, 0, 0, fin.width, fin.height);
  return fin.toDataURL('image/png');
}

/* ───────── 시작 ───────── */
if (!window.pdfjsLib || !window.PDFLib) {
  $app.innerHTML = '<div class="wrap"><div class="nothing">PDF 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</div></div>';
} else if (window.MOCK_API) {
  route(MODE === 'teacher' ? (window.MOCK_START || null) : (params.get('id') || null));
} else {
  route(params.get('id'));
  window.addEventListener('popstate', () => route(new URLSearchParams(location.search).get('id')));
}
}
