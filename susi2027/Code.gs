/**
 * 2027 수시 결과 · 학생 수정 받기 (Google Apps Script)
 *
 * 1) 구글 시트를 새로 만들고 [확장 프로그램] > [Apps Script]에 이 파일 내용을 붙여 넣어요.
 * 2) [배포] > [새 배포] > 유형 '웹 앱', 실행 계정 '나', 액세스 '모든 사용자'로 배포해요.
 * 3) 나온 웹앱 주소(…/exec)를 susi2027/index.html 의 SCRIPT_URL="" 따옴표 안에 넣어요.
 * 학생이 '선생님께 보내기'를 누르면 '학생수정' 시트에 한 줄씩 쌓여요.
 * TOKENS 에는 학생별 확인 코드의 SHA-256 값만 들어 있어서 이름·개인정보가 없어요.
 */
const TOKENS = {
  "32b9d13eb293229854314dc01c9b28f74c0a5e6518976b08b940d6054b7cb89e": 1,
  "3152522882a62a69e5a2beb2100f2408300cfdcb95ff22b61ed6525ecdbf5db3": 2,
  "8392c7efb8fc89d6c2847c04ee252963351fe485af6aa0664106f2799dd49e64": 3,
  "e7c83ba4dfdf0d5842bb992bf0fd1448c8b2b88d90529860e85a78f57f3c21fb": 4,
  "495f073749cdddb6aa4838ed2a921574a9baa658dc36e2f767a580b8159e7d0d": 5,
  "32946dd27a7b5cf0e74ffa1d5c2e324565041ace45b4895f4e3d8da7a69d341b": 6,
  "8c339b6a8e85c036e6be609a1bdd15f3c637e02d37e6508e407a495762cedc3c": 7,
  "c079cc0f2c9a8dd0ed26201f472b73ebd823bb62340b3d92461b7345f0d2c922": 8,
  "0d2c2241496335e9be2bf8c0ddc57ff582cfdb9939c2641bf8d617c7b241eeae": 9,
  "92cfbcc13bc9a53799d889a7ab00d5308c5551e70f699f2faf136801ec37fedb": 10,
  "8c872577aaf55451bf846856f65e3f776e335b0c67858f74fecc2ff83386bf22": 11,
  "1e3dc548ccdd69275b58e0097a6632d864f0ebc601e2143bcd327c3e603c3afc": 12,
  "b21edb815f98d77dbf9c58fcd01f1b16f6ed629a76c12678ec534db3debb4cf6": 13,
  "369250d241372d580249140a7577345ab3cec2b64da557b4c4d76eb84c3612fc": 14,
  "be9d33de3f42ce50f0337ba3bba270ff1cb67a4cc40ac219089c0736a0ba9dd6": 15,
  "66314ab77decf99f22cab65941e3f903513f66d6878bed9a402a4f3373db9505": 16,
  "1c7bdbc1fa80d1bb4da197c145824bf21b64d3194d05eb0aed7a496a2a1129b5": 17,
  "ce0240c87f4702a62c0c9e9fe63ddd41451884d06a2ca7d4d177b7da35d7e02d": 18,
  "bc981afddbfc6f178b58fa3ce58a815c950fbec1a93914f6046f776d0147776b": 19,
  "d872bc8ed01b1db632a27ba686d6258eac15bd7282d7cea93bb4e9257b0b80bd": 20,
  "f749df48af177ca7d7eb3bd0206e0446fa5e4182ba1e62991ebdd51e02f06c82": 21,
  "dd8ad4384b3f153769411c7d127304a682ed1b75bd66080da2b220e295159b5c": 22,
  "ca3a0c997c6b60846bbddb17cfcb193bcced63f98633684c88a064f3007affd8": 23
};

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(d.token || ''), Utilities.Charset.UTF_8)
      .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
    if (!(h in TOKENS)) return out({ ok: false, error: 'bad token' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName('학생수정') || ss.insertSheet('학생수정');
    if (sh.getLastRow() === 0) sh.appendRow(['받은 시각', '학생번호', '이름', '번호(id)', '대학', '모집단위', '결과', '예비번호', '메모', '학생 제출 시각']);
    const now = new Date();
    (d.changes || []).slice(0, 30).forEach(c => sh.appendRow([
      now, TOKENS[h], String(d.name || '').slice(0, 20), c.id, String(c.univ || '').slice(0, 40), String(c.major || '').slice(0, 60),
      String(c.result || '').slice(0, 10), String(c.rank || '').slice(0, 10), String(c.memo || '').slice(0, 300), String(d.at || '')
    ]));
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}
function doGet() { return out({ ok: true, service: 'susi2027' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
