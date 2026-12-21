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
  "4a58005e4db5be991d5dca84c1f5d30e3d73a17f9483ab4abe6fcf36cf370df7": 1,
  "fdefdd2dfd7fa7f83cff3af512e17b3b3d23a95291c867f5dc08fd1870c658d4": 2,
  "9b1e37f43c2500732a6e69a89f360e430648a558c123a2da064731e74ac6795a": 3,
  "c65028d03b721cbb4658d990a1d9601eb268739404640e22930cfb003609913a": 4,
  "6bb4a5af8750aa8005670e50203654bc408256ee7226bd24a972c06345e582c6": 5,
  "dea02a65b6f8f2e1f402469549e096954dc68ba3cae95bf7e7231b8e84f756bb": 7,
  "4aaec3c04f2ff864b7014beab8c6e716c16aa254c59f4555b8688df62626f643": 8,
  "ee23ebd74f4ab981362042f338a4390bd86b3da45a0e96ce0b88c5f0a8057ebc": 10,
  "04cddb746f7d83ac12e16a11b85693fc772260692d28bdeba690c6acd6159433": 11,
  "94ab0c0ad4e18a2f3156df87861d75ade466b783a0d0f381f7d7d877974c8bbc": 12,
  "7353342e5675359e2dabe6a5b73c5411f46de0605a666fdfcb6d4e97e96604e9": 13,
  "705372cc08151dd6adb7e841b3ba5db02e1efda27bd8270c4ea11baec7299145": 14,
  "138ff145e15147bec31ebac1873e63f2763038c307178d6f6242a702d83a808d": 15,
  "89255ddf670bf884400f9423f517172a6a24deec3256d1a5c26aa224c74592c2": 16,
  "6efb446bdd2b7f4fd13377031cf2f8bb08d4f1989430475b57efba653423ebe7": 17,
  "1fb9e5237e7ce306685cd89819aa46ecf741379018c616460af93e80030b47b7": 18,
  "218b1b6c9e62b9622a33220d8df9d1147f2a70522c536483d12c410ddfd399cb": 19,
  "7f7854bfa7523e6fa16826be76d78bbcaccdd2123c5020dc09658a286814447d": 20,
  "463adafbfd6b08d06aae6b34e9b315e7103ad4685123c92e80cb4a2cf23881f2": 21,
  "8a2a4d5a7d637faaf70b01cb9ed12c2aaa0e9069421063560e4d44162cbfae52": 22,
  "a1b87755b4bef4b0dd18b1d9e9a0fc3e77e8c47593f0ca0856a8970c13f7c23c": 23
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
