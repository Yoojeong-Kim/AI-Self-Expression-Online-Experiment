/**
 * Google Apps Script Web App (v7.0 - Study 2 Chat-Only 7 Columns)
 * 컬럼 구성:
 * 1. timestamp          : 제출 시각 (한국시간 KST)
 * 2. participantId      : 참가자 아이디 (엠브레인 pid)
 * 3. condition_num      : 조건 번호 (1 ~ 8 자동 입력)
 * 4. condition_name     : 조건명 (posed_pre_female ~ candid_mid_male 자동 입력)
 * 5. total_chat_seconds : 총 대화 소요 시간(초)
 * 6. chat_message_count : 총 메시지 수
 * 7. full_chat_log      : 전체 대화 기록 (클릭형 선택지 태그 포함)
 */

var COLUMNS = [
  "timestamp",
  "participantId",
  "condition_num",
  "condition_name",
  "total_chat_seconds",
  "chat_message_count",
  "full_chat_log"
];

function doGet(e) {
  try {
    var doc = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = doc.getActiveSheet();
    var info = {
      status: "Active",
      version: "v7.0 (Study 2 Chat-Only)",
      spreadsheetName: doc.getName(),
      sheetName: sheet.getName(),
      totalRows: sheet.getLastRow(),
      columns: COLUMNS
    };
    return ContentService
      .createTextOutput(JSON.stringify(info, null, 2))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput("Error: " + err.toString())
      .setMimeType(ContentService.MimeType.TEXT);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(10000);

  try {
    var doc = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = doc.getActiveSheet();
    var rawContents = e.postData ? e.postData.contents : "{}";
    var data = JSON.parse(rawContents);

    // 1. 시트가 비어있으면 1행에 헤더 자동 생성 + 보기 좋게 서식 지정
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(COLUMNS);
      sheet.getRange(1, 1, 1, COLUMNS.length)
        .setFontWeight("bold")
        .setBackground("#f3f4f6");
      sheet.setFrozenRows(1);
    }

    // 2. 헤더 순서에 맞춰 데이터 행 생성
    var row = [];
    for (var i = 0; i < COLUMNS.length; i++) {
      var key = COLUMNS[i];
      var val = data[key];
      row.push(val !== undefined && val !== null ? val : "");
    }

    // 3. 새 행 추가
    sheet.appendRow(row);

    return ContentService
      .createTextOutput(JSON.stringify({
        result: "success",
        row: sheet.getLastRow(),
        condition_num: data.condition_num,
        condition_name: data.condition_name
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({
        result: "error",
        error: error.toString()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
