
/**
 * PDA MINI - WAREHOUSE PHOTO INDEX V3
 *
 * Google Drive : Penyimpanan foto
 * Google Sheet : PHOTO_INDEX
 *
 * Fitur:
 * - Health check
 * - List foto
 * - Upload foto
 * - Edit / ganti foto
 * - Ambil foto berdasarkan fileId
 * - Hapus foto
 * - Sinkronisasi Drive ke Spreadsheet
 *
 * Batas foto: 200 KB
 */

const CONFIG = {
  SPREADSHEET_ID: "1drjPDDq8GD44WmlNtU0C1LAQ0J1dkLUd0FSipsnJq-w",
  SHEET_NAME: "PHOTO_INDEX",
  DRIVE_FOLDER_ID: "158mGDPBeqND53FZlxQ8iweruONvfPlgF",
  MAX_FILE_SIZE: 200 * 1024
};

const HEADERS = [
  "PRODUCT_CODE",
  "FILE_ID",
  "FILE_NAME",
  "MIME_TYPE",
  "UPLOADED_AT",
  "UPDATED_AT",
  "STATUS",
  "REMARK"
];

/* =========================
   WEB APP ENTRY
========================= */

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    const action = String(p.action || "health").toLowerCase();

    // Direct browser-to-Apps-Script remark save. Authenticated with the PDA session token.
    if (action === "remark") {
      verifyPdaSession_(p.sessionToken);
      const result = savePhotoRemark_(p.productCode, p.remark);
      return jsonp_(result, p.callback);
    }

    verifySecret_(p.secret);

    if (action === "health") {
      return json_({
        success: true,
        service: "PDA MINI WAREHOUSE PHOTO INDEX",
        version: "V3"
      });
    }

    if (action === "list") {
      return json_(listPhotos_());
    }

    if (action === "sync") {
      return json_(syncDrivePhotos_());
    }

    if (action === "get") {
      return json_(getPhoto_(p.fileId));
    }

    return json_({
      success: false,
      message: "Action GET tidak dikenal."
    });

  } catch (err) {
    return json_({
      success: false,
      message: String(err.message || err)
    });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(
      (e && e.postData && e.postData.contents) || "{}"
    );

    verifySecret_(body.secret);

    const action = String(body.action || "").toLowerCase();

    if (action === "upload" || action === "upsert") {
      return json_(uploadPhoto_(body));
    }

    if (action === "delete") {
      return json_(deletePhoto_(body.productCode));
    }

    if (action === "remark") {
      return json_(savePhotoRemark_(body.productCode, body.remark));
    }

    if (action === "sync") {
      return json_(syncDrivePhotos_());
    }

    return json_({
      success: false,
      message: "Action POST tidak dikenal."
    });

  } catch (err) {
    return json_({
      success: false,
      message: String(err.message || err)
    });
  }
}

/* =========================
   SECURITY
========================= */

function verifySecret_(provided) {
  const secret = PropertiesService
    .getScriptProperties()
    .getProperty("WAREHOUSE_PHOTO_INDEX_SECRET");

  if (!secret || String(provided || "") !== secret) {
    throw new Error("Akses ditolak. Secret tidak valid.");
  }
}

/* =========================
   PDA SESSION AUTH FOR DIRECT REMARK SAVE
   Set Script Property PDA_SESSION_SECRET to the same value used by Vercel.
========================= */
function verifyPdaSession_(token) {
  const secret = PropertiesService.getScriptProperties().getProperty("PDA_SESSION_SECRET");
  if (!secret || !token) throw new Error("Autentikasi PDA belum dikonfigurasi.");
  const parts = String(token).split(".");
  if (parts.length !== 2) throw new Error("Token sesi PDA tidak valid.");

  const signatureBytes = Utilities.computeHmacSha256Signature(parts[0], secret);
  const expected = Utilities.base64EncodeWebSafe(signatureBytes).replace(/=+$/, "");
  if (expected !== parts[1]) throw new Error("Tanda tangan sesi PDA tidak valid.");

  const payloadText = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  const payload = JSON.parse(payloadText);
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== "pda-mini" || !payload.sub || !payload.exp || payload.exp <= now || payload.iat > now + 60) {
    throw new Error("Sesi PDA sudah tidak berlaku.");
  }
  return payload;
}

function jsonp_(data, callback) {
  callback = String(callback || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$]{0,80}$/.test(callback)) {
    throw new Error("Callback JSONP tidak valid.");
  }
  return ContentService.createTextOutput(callback + "(" + JSON.stringify(data) + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

/* =========================
   SPREADSHEET
========================= */

function getSheet_() {
  const ss = SpreadsheetApp.openById(
    CONFIG.SPREADSHEET_ID
  );

  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else {
    // Upgrade existing PHOTO_INDEX sheet without disturbing current photo rows.
    const remarkHeader = String(sheet.getRange(1, 8).getValue() || "").trim();
    if (remarkHeader !== "REMARK") sheet.getRange(1, 8).setValue("REMARK");
  }

  return sheet;
}

function listPhotos_() {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();

  const photos = {};

  for (let i = 1; i < values.length; i++) {
    const row = values[i];

    const code = String(row[0] || "").trim();
    const fileId = String(row[1] || "").trim();

    if (!code || !fileId || row[6] === "DELETED") {
      continue;
    }

    photos[code] = {
      productCode: code,
      fileId: fileId,
      fileName: String(row[2] || ""),
      mimeType: String(row[3] || ""),
      uploadedAt: row[4] || "",
      updatedAt: row[5] || "",
      remark: String(row[7] || "")
    };
  }

  const remarks = {};
  for (let i = 1; i < values.length; i++) {
    const code = String(values[i][0] || "").trim();
    if (code && String(values[i][6] || "") !== "DELETED" && String(values[i][7] || "").trim()) {
      remarks[code] = String(values[i][7]);
    }
  }

  return {
    success: true,
    photos: photos,
    remarks: remarks,
    count: Object.keys(photos).length
  };
}

/* =========================
   REMARK
========================= */
function savePhotoRemark_(productCode, remark) {
  productCode = String(productCode || "").trim();
  remark = String(remark || "").trim().slice(0, 500);
  if (!productCode) throw new Error("Product Code wajib diisi.");
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(productCode)) {
    throw new Error("Format Product Code tidak valid.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = getSheet_();
    const values = sheet.getDataRange().getValues();
    let rowNumber = 0;
    for (let i = values.length - 1; i >= 1; i--) {
      if (String(values[i][0] || "").trim() === productCode &&
          String(values[i][6] || "") !== "DELETED") {
        rowNumber = i + 1;
        break;
      }
    }

    // Simpan remark walaupun foto belum diunggah.
    if (!rowNumber) {
      sheet.appendRow([productCode, "", "", "", "", new Date(), "REMARK_ONLY", remark]);
      rowNumber = sheet.getLastRow();
    } else {
      sheet.getRange(rowNumber, 8).setValue(remark);
      sheet.getRange(rowNumber, 6).setValue(new Date());
    }
    SpreadsheetApp.flush();
    return { success: true, productCode: productCode, remark: remark };
  } finally {
    lock.releaseLock();
  }
}

/* =========================
   DRIVE
========================= */

function getFolder_() {
  return DriveApp.getFolderById(
    CONFIG.DRIVE_FOLDER_ID
  );
}

function findPhotoByCode_(productCode) {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();

  for (let i = values.length - 1; i >= 1; i--) {
    if (
      String(values[i][0]).trim() === productCode &&
      String(values[i][6]) !== "DELETED"
    ) {
      return {
        row: i + 1,
        fileId: String(values[i][1] || "")
      };
    }
  }

  return null;
}

/* =========================
   UPLOAD / EDIT
========================= */

function uploadPhoto_(body) {
  const productCode = String(
    body.productCode || ""
  ).trim();

  if (!productCode) {
    throw new Error("Product Code wajib diisi.");
  }

  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(productCode)) {
    throw new Error("Format Product Code tidak valid.");
  }

  const mimeType = String(
    body.mimeType || "image/jpeg"
  ).toLowerCase();

  if (mimeType !== "image/jpeg") {
    throw new Error("Foto harus berformat JPEG.");
  }

  const base64 = String(
    body.imageBase64 || ""
  ).replace(/^data:[^;]+;base64,/, "");

  if (!base64) {
    throw new Error("Data foto kosong.");
  }

  const bytes = Utilities.base64Decode(base64);

  if (bytes.length > CONFIG.MAX_FILE_SIZE) {
    throw new Error("Ukuran foto melebihi 200 KB.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    const folder = getFolder_();
    const sheet = getSheet_();

    const old = findPhotoByCode_(productCode);

    const fileName = "DISPLAY_" + productCode + ".jpg";

    const blob = Utilities.newBlob(
      bytes,
      "image/jpeg",
      fileName
    );

    // Buat file baru terlebih dahulu agar file lama
    // tetap aman jika proses upload gagal.
    const newFile = folder.createFile(blob);

    newFile.setDescription(
      "PDA Mini Warehouse Display\nProduct Code: " +
      productCode
    );

    // Akses publik diwariskan dari folder Warehouse.
    // Tidak perlu mengubah izin file satu per satu.

    try {
      const now = new Date();

      if (old) {
        sheet.getRange(old.row, 2, 1, 6).setValues([[
          newFile.getId(),
          newFile.getName(),
          "image/jpeg",
          sheet.getRange(old.row, 5).getValue() || now,
          now,
          "ACTIVE"
        ]]);
      } else {
        sheet.appendRow([
          productCode,
          newFile.getId(),
          newFile.getName(),
          "image/jpeg",
          now,
          now,
          "ACTIVE"
        ]);
      }

      SpreadsheetApp.flush();

    } catch (indexError) {
      newFile.setTrashed(true);
      throw indexError;
    }

    // File lama baru dipindahkan ke Trash setelah
    // file baru dan index berhasil disimpan.
    if (old && old.fileId && old.fileId !== newFile.getId()) {
      try {
        DriveApp.getFileById(old.fileId).setTrashed(true);
      } catch (cleanupError) {
        console.warn("Cleanup file lama gagal: " + cleanupError);
      }
    }

    return {
      success: true,
      productCode: productCode,
      photo: {
        fileId: newFile.getId(),
        fileName: newFile.getName(),
        mimeType: "image/jpeg",
        updatedAt: new Date().toISOString()
      },
      sizeBytes: bytes.length
    };

  } finally {
    lock.releaseLock();
  }
}

/* =========================
   GET PHOTO
========================= */

function getPhoto_(fileId) {
  fileId = String(fileId || "").trim();

  if (!fileId) {
    throw new Error("File ID wajib diisi.");
  }

  // Pastikan file berada di folder Warehouse.
  const folder = getFolder_();
  const iterator = folder.getFilesByName("__unused__");

  const file = DriveApp.getFileById(fileId);

  let belongsToFolder = false;
  const parents = file.getParents();

  while (parents.hasNext()) {
    if (parents.next().getId() === CONFIG.DRIVE_FOLDER_ID) {
      belongsToFolder = true;
      break;
    }
  }

  if (!belongsToFolder || file.isTrashed()) {
    throw new Error("Foto tidak ditemukan di folder Warehouse.");
  }

  const blob = file.getBlob();
  const bytes = blob.getBytes();

  if (bytes.length > CONFIG.MAX_FILE_SIZE) {
    throw new Error("File foto melebihi batas 200 KB.");
  }

  return {
    success: true,
    fileId: fileId,
    fileName: file.getName(),
    mimeType: blob.getContentType(),
    imageBase64: Utilities.base64Encode(bytes)
  };
}

/* =========================
   DELETE PHOTO
========================= */

function deletePhoto_(productCode) {
  productCode = String(productCode || "").trim();

  if (!productCode) {
    throw new Error("Product Code wajib diisi.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    const sheet = getSheet_();
    const old = findPhotoByCode_(productCode);

    if (!old) {
      throw new Error("Foto tidak ditemukan.");
    }

    // Pertahankan remark walaupun foto dihapus.
    const remark = String(sheet.getRange(old.row, 8).getValue() || "");
    if (remark.trim()) {
      sheet.getRange(old.row, 2, 1, 6).clearContent();
      sheet.getRange(old.row, 7).setValue("REMARK_ONLY");
      sheet.getRange(old.row, 6).setValue(new Date());
    } else {
      sheet.deleteRow(old.row);
    }
    SpreadsheetApp.flush();

    if (old.fileId) {
      try {
        DriveApp.getFileById(old.fileId).setTrashed(true);
      } catch (err) {
        console.warn("File Drive gagal dipindahkan ke Trash: " + err);
      }
    }

    return {
      success: true,
      productCode: productCode,
      deleted: true
    };

  } finally {
    lock.releaseLock();
  }
}

/* =========================
   DRIVE SYNC
========================= */

function syncDrivePhotos_() {
  const folder = getFolder_();
  const sheet = getSheet_();

  const files = folder.getFiles();
  const existing = {};

  const values = sheet.getDataRange().getValues();

  for (let i = 1; i < values.length; i++) {
    const code = String(values[i][0] || "").trim();

    if (code) {
      existing[code] = i + 1;
    }
  }

  let added = 0;
  let updated = 0;
  const now = new Date();

  while (files.hasNext()) {
    const file = files.next();

    if (file.isTrashed()) continue;

    const name = file.getName();
    const description = file.getDescription() || "";

    let code = "";

    const descriptionMatch = description.match(
      /Product Code:\s*([^\r\n]+)/i
    );

    if (descriptionMatch) {
      code = descriptionMatch[1].trim();
    } else {
      const nameMatch = name.match(
        /^DISPLAY_(.+)\.(?:jpe?g|png|webp)$/i
      );

      if (nameMatch) {
        code = nameMatch[1].trim();
      }
    }

    if (!code) continue;

    const row = [
      code,
      file.getId(),
      name,
      file.getMimeType(),
      now,
      now,
      "ACTIVE"
    ];

    if (existing[code]) {
      const rowNumber = existing[code];

      // Hindari menimpa jika fileId tidak berubah.
      if (
        String(values[rowNumber - 1][1]) !== file.getId()
      ) {
        sheet.getRange(rowNumber, 1, 1, 7).setValues([row]);
        updated++;
      }

    } else {
      sheet.appendRow(row);
      added++;
    }
  }

  SpreadsheetApp.flush();

  return {
    success: true,
    message: "Sinkronisasi selesai.",
    added: added,
    updated: updated,
    total: sheet.getLastRow() - 1
  };
}

/* =========================
   MANUAL SYNC
========================= */

function syncWarehousePhotoIndex() {
  const result = syncDrivePhotos_();
  Logger.log(JSON.stringify(result));
  return result;
}

/* =========================
   SETUP
========================= */

function setupWarehousePhotoIndex() {
  const sheet = getSheet_();

  sheet.setFrozenRows(1);

  sheet.getRange(1, 1, 1, HEADERS.length)
    .setFontWeight("bold");

  const props = PropertiesService.getScriptProperties();

  if (!props.getProperty("WAREHOUSE_PHOTO_INDEX_SECRET")) {
    throw new Error(
      "Tambahkan WAREHOUSE_PHOTO_INDEX_SECRET terlebih dahulu di Project Settings > Script Properties."
    );
  }

  Logger.log("Warehouse Photo Index V3 siap.");
}

/* =========================
   JSON RESPONSE
========================= */

function json_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}