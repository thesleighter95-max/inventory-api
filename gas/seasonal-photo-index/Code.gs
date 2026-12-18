/**
 * PDA MINI - SEASONAL PHOTO INDEX V1
 *
 * Uses the existing DSH_SEASONAL_DISPLAY Drive folder.
 * Uses a separate SEASONAL_PHOTO_INDEX tab in the existing photo-index spreadsheet.
 * Does not modify Warehouse Only files, sheet, or script properties.
 *
 * Existing files are indexed by names such as SEASONAL_1005967000.jpg.
 * Existing photos may be larger than 200 KB; reads allow up to 5 MB.
 * New uploads remain JPEG and max 200 KB.
 */

const CONFIG = {
  SPREADSHEET_ID: "1drjPDDq8GD44WmlNtU0C1LAQ0J1dkLUd0FSipsnJq-w",
  SHEET_NAME: "SEASONAL_PHOTO_INDEX",
  DRIVE_FOLDER_NAME: "DSH_SEASONAL_DISPLAY",
  MAX_UPLOAD_SIZE: 200 * 1024,
  MAX_READ_SIZE: 3 * 1024 * 1024
};

const HEADERS = [
  "PRODUCT_CODE",
  "FILE_ID",
  "FILE_NAME",
  "MIME_TYPE",
  "UPLOADED_AT",
  "UPDATED_AT",
  "STATUS"
];

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    verifySecret_(p.secret);
    const action = String(p.action || "health").toLowerCase();

    if (action === "health") {
      return json_({ success: true, service: "PDA MINI SEASONAL PHOTO INDEX", version: "V1" });
    }
    if (action === "sync") return json_(syncDrivePhotos_());
    if (action === "list") return json_(listPhotos_());
    if (action === "get") return json_(getPhoto_(p.fileId));

    return json_({ success: false, message: "Action GET tidak dikenal." });
  } catch (err) {
    return json_({ success: false, message: String(err.message || err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    verifySecret_(body.secret);
    const action = String(body.action || "").toLowerCase();

    if (action === "upload" || action === "upsert") return json_(uploadPhoto_(body));
    if (action === "delete") return json_(deletePhoto_(body.productCode));
    if (action === "sync") return json_(syncDrivePhotos_());

    return json_({ success: false, message: "Action POST tidak dikenal." });
  } catch (err) {
    return json_({ success: false, message: String(err.message || err) });
  }
}

function verifySecret_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty("WAREHOUSE_PHOTO_INDEX_SECRET");
  if (!expected || String(provided || "") !== expected) {
    throw new Error("Akses ditolak. Seasonal secret tidak valid.");
  }
}

function getFolder_() {
  const folders = DriveApp.getFoldersByName(CONFIG.DRIVE_FOLDER_NAME);
  if (!folders.hasNext()) throw new Error("Folder DSH_SEASONAL_DISPLAY tidak ditemukan. Tidak ada folder baru yang dibuat.");
  return folders.next();
}

function getSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function extractProductCode_(file) {
  const description = String(file.getDescription() || "");
  const byDescription = description.match(/Product Code:\s*([^\r\n]+)/i);
  if (byDescription) return byDescription[1].trim();

  const byName = String(file.getName() || "").match(/^SEASONAL_(.+)\.(?:jpe?g|png|webp)$/i);
  return byName ? byName[1].trim() : "";
}

function rowMap_() {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  const map = {};
  for (let i = 1; i < values.length; i++) {
    const code = String(values[i][0] || "").trim();
    if (code) map[code] = i + 1;
  }
  return { sheet: sheet, values: values, map: map };
}

function syncDrivePhotos_() {
  const folder = getFolder_();
  const state = rowMap_();
  const sheet = state.sheet;
  const files = folder.getFiles();
  const newestByCode = {};

  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;
    const code = extractProductCode_(file);
    if (!code) continue;
    const previous = newestByCode[code];
    if (!previous || file.getLastUpdated().getTime() > previous.getLastUpdated().getTime()) {
      newestByCode[code] = file;
    }
  }

  let added = 0;
  let updated = 0;
  const now = new Date();

  Object.keys(newestByCode).forEach(code => {
    const file = newestByCode[code];
    const row = [
      code,
      file.getId(),
      file.getName(),
      file.getMimeType(),
      now,
      file.getLastUpdated(),
      "ACTIVE"
    ];
    if (state.map[code]) {
      const rowNumber = state.map[code];
      const oldId = String(state.values[rowNumber - 1][1] || "");
      if (oldId !== file.getId() || String(state.values[rowNumber - 1][6] || "") !== "ACTIVE") {
        sheet.getRange(rowNumber, 1, 1, HEADERS.length).setValues([row]);
        updated++;
      }
    } else {
      sheet.appendRow(row);
      added++;
    }
  });

  SpreadsheetApp.flush();
  return {
    success: true,
    message: "Sinkronisasi foto Seasonal selesai.",
    drivePhotoCount: Object.keys(newestByCode).length,
    added: added,
    updated: updated,
    indexed: Object.keys(newestByCode).length
  };
}

function listPhotos_() {
  const state = rowMap_();
  const photos = {};
  for (let i = 1; i < state.values.length; i++) {
    const row = state.values[i];
    const code = String(row[0] || "").trim();
    const fileId = String(row[1] || "").trim();
    if (!code || !fileId || String(row[6] || "") !== "ACTIVE") continue;
    photos[code] = {
      productCode: code,
      fileId: fileId,
      fileName: String(row[2] || ""),
      mimeType: String(row[3] || ""),
      updatedAt: row[5] || row[4] || ""
    };
  }
  return { success: true, photos: photos, count: Object.keys(photos).length };
}

function findPhoto_(productCode) {
  const state = rowMap_();
  for (let i = state.values.length - 1; i >= 1; i--) {
    if (String(state.values[i][0] || "").trim() === productCode &&
        String(state.values[i][6] || "") === "ACTIVE") {
      return { row: i + 1, fileId: String(state.values[i][1] || "") };
    }
  }
  return null;
}

function uploadPhoto_(body) {
  const code = String(body.productCode || "").trim();
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(code)) throw new Error("Product Code tidak valid.");
  const mimeType = String(body.mimeType || "").toLowerCase();
  if (mimeType !== "image/jpeg") throw new Error("Foto Seasonal baru harus JPEG.");
  const base64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "");
  if (!base64) throw new Error("Data foto kosong.");
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.MAX_UPLOAD_SIZE) throw new Error("Ukuran foto maksimal 200 KB.");

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folder = getFolder_();
    const sheet = getSheet_();
    const old = findPhoto_(code);
    const fileName = "SEASONAL_" + code + ".jpg";
    const newFile = folder.createFile(Utilities.newBlob(bytes, "image/jpeg", fileName));
    newFile.setDescription("DSH Seasonal Display\nProduct Code: " + code);

    try {
      const now = new Date();
      if (old) {
        sheet.getRange(old.row, 2, 1, 6).setValues([[
          newFile.getId(), newFile.getName(), "image/jpeg", now, now, "ACTIVE"
        ]]);
      } else {
        sheet.appendRow([code, newFile.getId(), newFile.getName(), "image/jpeg", now, now, "ACTIVE"]);
      }
      SpreadsheetApp.flush();
    } catch (err) {
      newFile.setTrashed(true);
      throw err;
    }

    if (old && old.fileId && old.fileId !== newFile.getId()) {
      try { DriveApp.getFileById(old.fileId).setTrashed(true); } catch (cleanupErr) {
        console.warn("File Seasonal lama tidak dapat dipindahkan ke Trash: " + cleanupErr);
      }
    }

    return {
      success: true,
      productCode: code,
      fileId: newFile.getId(),
      fileName: newFile.getName(),
      mimeType: "image/jpeg",
      updatedAt: nowIso_(),
      sizeBytes: bytes.length
    };
  } finally {
    lock.releaseLock();
  }
}

function deletePhoto_(productCode) {
  const code = String(productCode || "").trim();
  if (!code) throw new Error("Product Code wajib diisi.");
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const old = findPhoto_(code);
    if (!old || !old.fileId) throw new Error("Foto Seasonal tidak ditemukan.");
    const sheet = getSheet_();
    sheet.deleteRow(old.row);
    SpreadsheetApp.flush();
    try { DriveApp.getFileById(old.fileId).setTrashed(true); } catch (err) {
      console.warn("File Seasonal gagal dipindahkan ke Trash: " + err);
    }
    return { success: true, productCode: code, deleted: true };
  } finally {
    lock.releaseLock();
  }
}

function getPhoto_(fileId) {
  const id = String(fileId || "").trim();
  if (!id) throw new Error("File ID wajib diisi.");
  const folder = getFolder_();
  const file = DriveApp.getFileById(id);
  let belongs = false;
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === folder.getId()) { belongs = true; break; }
  }
  if (!belongs || file.isTrashed()) throw new Error("Foto tidak ditemukan di folder Seasonal.");
  const blob = file.getBlob();
  const bytes = blob.getBytes();
  if (bytes.length > CONFIG.MAX_READ_SIZE) throw new Error("Foto melebihi batas baca 3 MB.");
  return {
    success: true,
    fileId: id,
    fileName: file.getName(),
    mimeType: blob.getContentType() || file.getMimeType(),
    imageBase64: Utilities.base64Encode(bytes)
  };
}

function nowIso_() {
  return new Date().toISOString();
}

function setupSeasonalPhotoIndex() {
  const sheet = getSheet_();
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  const secret = PropertiesService.getScriptProperties().getProperty("WAREHOUSE_PHOTO_INDEX_SECRET");
  if (!secret) throw new Error("Set WAREHOUSE_PHOTO_INDEX_SECRET di Project Settings > Script Properties terlebih dahulu.");
  getFolder_();
  Logger.log("Seasonal Photo Index siap. Jalankan syncSeasonalPhotoIndex untuk mengindeks foto lama.");
}

function syncSeasonalPhotoIndex() {
  const result = syncDrivePhotos_();
  Logger.log(JSON.stringify(result));
  return result;
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
