/**
 * 2027 수시 결과 · 학생 수정 받기 (Google Apps Script)
 *
 * 1) 구글 시트를 새로 만들고 [확장 프로그램] > [Apps Script]에 이 파일 내용을 붙여 넣어요.
 * 2) [배포] > [새 배포] > 유형 '웹 앱', 실행 계정 '나', 액세스 '모든 사용자'로 배포해요.
 * 3) 나온 웹앱 주소(…/exec)를 susi2027/index.html 의 SCRIPT_URL="" 따옴표 안에 넣어요.
 * 학생이 '선생님께 보내기'를 누르면 고친 결과는 '학생수정' 시트에, 최종 등록 대학은 '최종등록' 시트에 한 줄씩 쌓여요.
 * (같은 학생이 여러 번 보내면 마지막 줄이 최신이에요.)
 * TOKENS 에는 학생별 확인 코드의 SHA-256 값만 들어 있어서 이름·개인정보가 없어요.
 */
const TOKENS = {
  "645b35498a7ba862aae6060e20789cf7ccd7bc2b6e31de2146df31cc8eb19295": 1,
  "d5e99c71b6d4b8edd9b306da810d838294f972f7dd989c082bc6beff2279470a": 2,
  "3df4ec89b0007065a237e40686ea200c1196f8ee5457c00402df17336a573da1": 3,
  "4993d8de46caeb9050a3a89ef3e1b056bb1c88369ad642c758068c1f23d81728": 4,
  "1f1d113431a2e23436f68b8888b0e7c724b046d00416772806213f9a458670a5": 5,
  "7a86954be9dc7e3707df225873432926b59275fefb7a3076d4e09f7ae09b1f4c": 6,
  "5b92bc35e1ec43191b8b8663102a40539d699a3d5c811c9a8b96d1c7e0ca8ba6": 7,
  "5fbf729791df78f0032cfde7d0f917913bdd4a886152f5504659682a7444e875": 8,
  "5da77cb9854c06510b7212ee8deb7e1e94c7c50cd0c16d26dbd00acf5cf3074b": 9,
  "edcb501ebf326a049f04bdd345e55837ab8a306e3a4b9fb4118b9822dd400546": 10,
  "16dbb0f495feef1f2c6e6c3036f8d93779c437dd8461fbed433b21ee3a4b114d": 11,
  "9b1fd4cdb81fce2ff97649ed5085149ac3b7ecfdb0da4b0825bec2cc5f87dafe": 12,
  "0f035874330340458172eb980da849422b000cfa0ed5696c0242d8206b15e9d0": 13,
  "16da2e195ce65b16a5f6fee88b87e426c6326c89772857f69b9745d5d8cf9aff": 14,
  "6817d4b53f14da6af8cc57eec64cf54cadab3744bf9e0de319b6131322db5940": 15,
  "b6e0c7af7c354e174892dc8ccc2659d902dae8e82e665a347ea988616167c45b": 16,
  "fc3da1575642bb9ea7bc0ec4371cd9f51a7891644edffe2f7a6f29b7c4616340": 17,
  "ac28edf8d154241d563d1d602bdea613f8def706683839c940c0316c85b58dc1": 18,
  "7a3de46f9cde4ca0639119583ff998af52ef1dd3654e2730027d2fe063d77c66": 19,
  "ab34304e141f7d5da13288a4d1f2b085599cf9f0f456d4492bc098889a1e350d": 20,
  "7ade36baa891ac46f47ba12a58c752cd5550a1cf9305e7135c6589b8b3a8491b": 21,
  "5caa796c4554235dabc25cebcefb31cc1ab01acfe74f546e57a884c4c2f36ded": 22,
  "8b59e21cb3d7a8a7c62f03b97e42e891eef80e6ebbfe4c59f9df0b228911d9aa": 23
};

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(d.token || ''), Utilities.Charset.UTF_8)
      .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
    if (!(h in TOKENS)) return out({ ok: false, error: 'bad token' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName('학생수정') || ss.insertSheet('학생수정');
    if (sh.getLastRow() === 0) sh.appendRow(['받은 시각', '학생번호', '이름', '번호(id)', '대학', '모집단위', '결과', '최초 예비번호', '최종 예비번호', '메모', '학생 제출 시각']);
    else if (String(sh.getRange(1, 9).getValue()) !== '최종 예비번호') { // 예전 양식 시트면 칸 하나 추가
      sh.insertColumnAfter(8); sh.getRange(1, 8, 1, 2).setValues([['최초 예비번호', '최종 예비번호']]);
    }
    const now = new Date();
    (d.changes || []).slice(0, 30).forEach(c => sh.appendRow([
      now, TOKENS[h], String(d.name || '').slice(0, 20), c.add ? '추가(' + String(c.kind || '') + ')' : c.id, String(c.univ || '').slice(0, 40), String(c.major || '').slice(0, 60),
      String(c.result || '').slice(0, 10), String(c.rank || '').slice(0, 10), String(c.frank || '').slice(0, 10), (c.add && c.type ? '[전형: ' + String(c.type).slice(0, 40) + '] ' : '') + String(c.memo || '').slice(0, 300), String(d.at || '')
    ]));
    if (d.reg) {
      const rs = ss.getSheetByName('최종등록') || ss.insertSheet('최종등록');
      if (rs.getLastRow() === 0) rs.appendRow(['받은 시각', '학생번호', '이름', '등록 대학', '모집단위', '번호(id)', '학생 제출 시각']);
      rs.appendRow([now, TOKENS[h], String(d.name || '').slice(0, 20), String(d.reg.univ || '').slice(0, 40),
        String(d.reg.major || '').slice(0, 60), d.reg.id === '' ? '' : d.reg.id, String(d.at || '')]);
    }
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}
function doGet() { return out({ ok: true, service: 'susi2027' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
