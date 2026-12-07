/* 작업 파일 저장 / 불러오기 (gicheolkye.github.io 공용)
 *
 * WorkFile.init({
 *   app: 'classhours',              // 작업 파일 구분용 이름 (다른 페이지 파일을 잘못 불러오지 않게)
 *   label: '개설반수_시수배당표',     // 내려받는 파일 이름 앞부분
 *   mount: '#wfBar',                // 버튼·상태를 넣을 자리 (제목 막대 안)
 *   getState: () => ({...}),        // 지금 작업 전체 (JSON으로 바꿀 수 있는 값)
 *   setState: async (state) => {},  // 불러온 작업으로 화면 되살리기
 *   isEmpty: (state) => bool,       // 저장할 것이 없는 상태인지 (선택)
 *   info: () => '파일 3개 · 2학년' // 상태 막대에 보일 요약 (선택)
 * })
 * 파일은 .gwork (gzip으로 압축한 JSON). 저장 안 된 변경이 있으면 창을 닫을 때 확인합니다.
 */
(function () {
  const VER = 1;
  let C = null, savedHash = null, lastSaved = null, loadedName = '', dirty = false, timer = 0;

  const css = `
  .wf-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .wf-btn{background:rgba(255,255,255,.14);color:inherit;border:1px solid rgba(255,255,255,.5);border-radius:7px;padding:5px 11px;font:inherit;font-size:13px;line-height:1.3;cursor:pointer;white-space:nowrap}
  .wf-btn:hover{background:rgba(255,255,255,.26)}
  .wf-btn.main{background:#fff;color:var(--wf-accent,#0a5c57);border-color:#fff;font-weight:700}
  .wf-status{display:flex;flex-wrap:wrap;gap:6px;font-size:12.5px}
  .wf-status span{background:rgba(255,255,255,.16);border-radius:999px;padding:2px 10px;white-space:nowrap}
  .wf-status .dirty{background:#ffe08a;color:#5a4300;font-weight:700}
  .wf-status .clean{background:rgba(255,255,255,.28)}
  .wf-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#1d2a2e;color:#fff;padding:10px 16px;border-radius:9px;font-size:14px;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:min(560px,92vw);opacity:0;transition:opacity .2s;pointer-events:none}
  .wf-toast.on{opacity:1}`;

  function toast(msg, ms) {
    let t = document.querySelector('.wf-toast');
    if (!t) { t = document.createElement('div'); t.className = 'wf-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms || 3500);
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const now = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

  function hash(str) {   // 빠른 문자열 지문 (변경 여부 확인용)
    let h1 = 0x811c9dc5, h2 = 0;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (h2 * 31 + c) | 0; }
    return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + str.length;
  }
  function snapshot() { try { return JSON.stringify(C.getState()); } catch (e) { console.warn('작업 상태를 읽지 못함', e); return null; } }
  function check() {
    const s = snapshot(); if (s == null) return;
    let empty = false; try { empty = C.isEmpty ? !!C.isEmpty(JSON.parse(s)) : false; } catch (e) {}
    dirty = !empty && hash(s) !== savedHash;
    render();
  }
  function soon() { clearTimeout(timer); timer = setTimeout(check, 700); }

  async function gzip(str) {
    if (!window.CompressionStream) return new Blob([str], { type: 'application/json' });
    const cs = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(cs).blob();
  }
  async function gunzip(buf) {
    const u = new Uint8Array(buf);
    if (u[0] === 0x1f && u[1] === 0x8b) {
      if (!window.DecompressionStream) throw new Error('이 브라우저는 압축 풀기를 지원하지 않습니다. 크롬이나 엣지에서 열어 주세요.');
      return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }
    return new TextDecoder().decode(u);
  }
  async function saveBlob(name, blob) {
    try { if (window.claude && claude.downloads && claude.downloads.save) { await claude.downloads.save(name, blob); return; } } catch (e) {}
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  async function save() {
    const s = snapshot(); if (s == null) { toast('작업 내용을 읽지 못했습니다.'); return; }
    try { if (C.isEmpty && C.isEmpty(JSON.parse(s))) { toast('저장할 작업이 아직 없습니다.'); return; } } catch (e) {}
    const body = JSON.stringify({ app: C.app, v: VER, savedAt: new Date().toISOString(), state: JSON.parse(s) });
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const name = `${C.label}_작업_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.gwork`;
    await saveBlob(name, await gzip(body));
    savedHash = hash(s); lastSaved = now(); dirty = false; render();
    toast('작업을 저장했습니다. 다음에 [작업 불러오기]로 이 파일을 열면 이어서 할 수 있습니다.' + (C.privacy ? ' ' + C.privacy : ''), 5000);
  }
  async function load(file) {
    let P;
    try { P = JSON.parse(await gunzip(await file.arrayBuffer())); }
    catch (e) { toast('작업 파일을 읽지 못했습니다: ' + e.message, 5000); return; }
    if (!P || P.app !== C.app) { toast(P && P.app ? `다른 페이지의 작업 파일입니다 (${P.app}).` : '이 페이지의 작업 파일이 아닙니다.', 5000); return; }
    try { await C.setState(P.state); }
    catch (e) { console.error(e); toast('작업을 되살리는 중 오류: ' + e.message, 6000); return; }
    const s = snapshot(); savedHash = s == null ? null : hash(s); dirty = false;
    loadedName = file.name.replace(/\.gwork$/i, '');
    lastSaved = P.savedAt ? new Date(P.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
    render();
    toast('작업을 불러왔습니다' + (lastSaved ? ` (${lastSaved} 저장)` : '') + '.', 4000);
  }

  function render() {
    const st = document.getElementById('wfStatus'); if (!st) return;
    const parts = [];
    if (loadedName) parts.push(`<span title="불러온 작업 파일">📂 ${esc(loadedName)}</span>`);
    let info = ''; try { info = C.info ? C.info() : ''; } catch (e) {}
    if (info) parts.push(`<span>${esc(info)}</span>`);
    parts.push(dirty ? `<span class="dirty" title="[작업 저장]을 누르면 파일로 남습니다">● 저장 안 된 변경${lastSaved ? ` (마지막 저장 ${esc(lastSaved)})` : ''}</span>`
      : `<span class="clean">✓ ${lastSaved ? '저장됨 ' + esc(lastSaved) : '변경 없음'}</span>`);
    st.innerHTML = parts.join('');
  }

  function init(cfg) {
    C = cfg;
    const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    const host = typeof cfg.mount === 'string' ? document.querySelector(cfg.mount) : cfg.mount;
    if (host) {
      host.insertAdjacentHTML('beforeend', `<div class="wf-bar"><div class="wf-status" id="wfStatus"></div><span style="flex:1"></span>
        <button type="button" class="wf-btn" id="wfLoad" title="저장해 둔 .gwork 작업 파일 불러오기">📂 작업 불러오기</button>
        <button type="button" class="wf-btn main" id="wfSave" title="지금 작업 전체를 .gwork 파일로 저장">💾 작업 저장</button>
        <input type="file" id="wfIn" accept=".gwork" hidden></div>`);
      host.querySelector('#wfSave').addEventListener('click', save);
      host.querySelector('#wfLoad').addEventListener('click', () => host.querySelector('#wfIn').click());
      host.querySelector('#wfIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) load(f); });
    }
    // .gwork 파일을 페이지 어디에 끌어다 놓아도 불러오기
    document.addEventListener('drop', e => {
      const f = e.dataTransfer && [...e.dataTransfer.files].find(x => /\.gwork$/i.test(x.name));
      if (f) { e.preventDefault(); e.stopPropagation(); load(f); }
    }, true);
    // 바뀐 것이 있는지: 입력·클릭·끌어놓기 뒤에 상태 지문을 비교
    ['input', 'change', 'click', 'drop', 'keyup'].forEach(t => document.addEventListener(t, soon, true));
    setInterval(check, 5000);
    window.addEventListener('beforeunload', e => { check(); if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    const s0 = snapshot(); savedHash = s0 == null ? null : hash(s0);
    render();
  }
  window.WorkFile = { init, save, load, check, toast, get config() { return C; } };
})();
