/**
 * Google Apps Script Web App (v6.0 - Chat-Only 12 Columns, Survey Columns Removed)
 */

function doGet(e) {
  try {
    var doc = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = doc.getActiveSheet();
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var sheetName = sheet.getName();
    var spreadsheetName = doc.getName();
    var lastRowData = lastRow > 0 ? sheet.getRange(lastRow, 1, 1, Math.min(lastCol, 12)).getValues()[0] : [];

    var info = {
      status: "Active",
      version: "v6.0 (Chat-Only)",
      spreadsheetName: spreadsheetName,
      activeSheetTabName: sheetName,
      totalRows: lastRow,
      totalColumns: lastCol,
      lastRowSample: lastRowData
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

    // 12개 기본 및 채팅 컬럼 정의 (설문 응답 컬럼 제거)
    var COLUMNS = [
      "timestamp",
      "participantId",
      "condition",
      "image_type",
      "timing",
      "language",
      "gender",
      "birthYear",
      "occupation",
      "total_chat_seconds",
      "chat_message_count",
      "full_chat_log"
    ];

    // 1. 만약 스프레드시트 1행이 비어있다면 1행에 12개 헤더 자동 기입
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(COLUMNS);
    }

    // 2. 현재 1행의 실제 헤더 순서에 맞춰서 값 매핑
    var currentHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var mappingKeys = (currentHeaders && currentHeaders.length > 0 && currentHeaders[0] === "timestamp")
      ? currentHeaders
      : COLUMNS;

    var row = [];
    for (var i = 0; i < mappingKeys.length; i++) {
      var colKey = mappingKeys[i];
      var val = data[colKey];
      row.push(val !== undefined && val !== null ? val : "");
    }

    // 3. 스프레드시트 맨 아래 행에 1줄 추가
    sheet.appendRow(row);

    return ContentService
      .createTextOutput(JSON.stringify({ "result": "success", "row": sheet.getLastRow(), "columnsCount": row.length }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({ "result": "error", "error": error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}
