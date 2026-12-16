/**
 * PDA MINI BACKUP — Warehouse Photo Index
 * Spreadsheet: BACKUP - WAREHOUSE PHOTO INDEX
 * Drive folder: PDA MINI - FOTO DISPLAY
 *
 * Deploy as Web App: Execute as ME, access: Anyone.
 * Protect the endpoint with WAREHOUSE_PHOTO_INDEX_SECRET in Script Properties.
 * Only reads existing Drive photos; it never moves or deletes them.
 */
const CONFIG = {
  SPREADSHEET_ID: '1drjPDDq8GD44WmlNtU0C1LAQ0J1dkLUd0FSipsnJq-w',
  DRIVE_FOLDER_ID: '158mGDPBeqND53FZlxQ8iweruONvfPlgF',
  SHEET_NAME: 'PHOTO_INDEX',
  HEADERS: ['product_code', 'drive_file_id', 'file_name', 'mime_type', 'uploaded_at', 'indexed_at', 'status']
};

function doGet(e) {
  try {
    assertSecret_(e && e.parameter && e.parameter.secret);
    const action = String((e && e.parameter && e.parameter.action) || 'list');
    if (action === 'health') return json_({ success: true, service: 'warehouse-photo-index', version: 1 });
    if (action === 'sync') return json_(syncDrivePhotos_());
    if (action === 'list') return json_(listIndex_());
    return json_({ success: false, message: 'Action tidak dikenal.' });
  } catch (err) {
    return json_({ success: false, message: String(err && err.message || err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    assertSecret_(body.secret);
    if (body.action === 'upsert') return json_(upsertPhoto_(body));
    if (body.action === 'delete') return json_(deletePhoto_(body.productCode || ''));
    if (body.action === 'sync') return json_(syncDrivePhotos_());
    return json_({ success: false, message: 'Action tidak dikenal.' });
  } catch (err) {
    return json_({ success: false, message: String(err && err.message || err) });
  }
}

function assertSecret_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty('WAREHOUSE_PHOTO_INDEX_SECRET');
  if (!expected || !provided || String(provided) !== expected) throw new Error('Akses ditolak: secret tidak valid atau belum disetel.');
}

function sheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) sh = ss.insertSheet(CONFIG.SHEET_NAME);
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, CONFIG.HEADERS.length).setValues([CONFIG.HEADERS]);
  return sh;
}

function codeFromFile_(file) {
  const description = file.getDescription() || '';
  const match = description.match(/Product Code:\s*([^\r\n]+)/i);
  if (match && match[1]) return match[1].trim();
  const name = file.getName() || '';
  const legacy = name.match(/^DISPLAY_(.+)\.(?:jpe?g|png|webp)$/i);
  if (legacy && legacy[1]) return legacy[1].trim();
  // Do not infer product codes from arbitrary filenames.
  return '';
}

function syncDrivePhotos_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, CONFIG.HEADERS.length).getValues() : [];
  const byCode = new Map();
  rows.forEach((r, i) => { if (r[0]) byCode.set(String(r[0]).trim(), i + 2); });

  const folder = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
  const files = folder.getFiles();
  let scanned = 0, indexed = 0, skipped = 0;
  const now = new Date();
  while (files.hasNext()) {
    const file = files.next();
    scanned++;
    const mime = file.getMimeType();
    if (!/^image\/(jpeg|png|webp)$/i.test(mime)) { skipped++; continue; }
    const code = codeFromFile_(file);
    if (!code) { skipped++; continue; }
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
    catch (sharingError) { console.warn('Izin publik gagal untuk ' + file.getId() + ': ' + sharingError); }
    const values = [[code, file.getId(), file.getName(), mime, file.getDateCreated(), now, 'SUDAH FOTO']];
    const row = byCode.get(code);
    if (row) {
      sh.getRange(row, 1, 1, CONFIG.HEADERS.length).setValues(values);
    } else {
      sh.appendRow(values[0]);
      byCode.set(code, sh.getLastRow());
    }
    indexed++;
  }
  return { success: true, scanned, indexed, skipped, uniqueArticles: Math.max(0, sh.getLastRow() - 1), sheet: CONFIG.SHEET_NAME };
}

function upsertPhoto_(photo) {
  const code = String(photo.productCode || '').trim();
  const mime = String(photo.mimeType || '').toLowerCase();
  const encoded = String(photo.imageBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const fileName = String(photo.fileName || ('DISPLAY_' + code + '.jpg'));
  if (!code || !encoded) throw new Error('productCode dan imageBase64 wajib diisi.');
  if (mime !== 'image/jpeg') throw new Error('Foto Warehouse harus berformat JPEG.');
  const bytes = Utilities.base64Decode(encoded);
  if (!bytes.length || bytes.length > 200 * 1024) throw new Error('Ukuran foto maksimal 200 KB.');

  const sh = sheet_();
  const last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, CONFIG.HEADERS.length).getValues() : [];
  const found = rows.findIndex(r => String(r[0]).trim() === code);
  const oldFileId = found >= 0 ? String(rows[found][1] || '') : '';
  const folder = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
  const blob = Utilities.newBlob(bytes, mime, fileName);
  const file = folder.createFile(blob);
  file.setDescription('Product Code: ' + code);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const now = new Date();
  const values = [code, file.getId(), file.getName(), mime, now, now, 'SUDAH FOTO'];
  if (found >= 0) sh.getRange(found + 2, 1, 1, CONFIG.HEADERS.length).setValues([values]);
  else sh.appendRow(values);

  if (oldFileId && oldFileId !== file.getId()) {
    try { DriveApp.getFileById(oldFileId).setTrashed(true); } catch (err) { console.warn('Foto lama tidak dapat dipindahkan ke sampah: ' + oldFileId); }
  }
  return { success: true, productCode: code, fileId: file.getId(), fileName: file.getName(), mimeType: mime, updatedAt: now.toISOString(), status: 'SUDAH FOTO' };
}

function deletePhoto_(productCode) {
  const code = String(productCode || '').trim();
  if (!code) throw new Error('productCode wajib diisi.');
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last <= 1) return { success: true, productCode: code, deleted: false };
  const rows = sh.getRange(2, 1, last - 1, CONFIG.HEADERS.length).getValues();
  const rowIndex = rows.findIndex(r => String(r[0] || '').trim() === code);
  if (rowIndex < 0) return { success: true, productCode: code, deleted: false };
  const fileId = String(rows[rowIndex][1] || '');
  if (fileId) {
    try { DriveApp.getFileById(fileId).setTrashed(true); }
    catch (err) { console.warn('File foto tidak ditemukan atau tidak dapat dipindahkan ke sampah: ' + fileId); }
  }
  sh.deleteRow(rowIndex + 2);
  return { success: true, productCode: code, deleted: true, fileTrashed: !!fileId };
}

function listIndex_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  const photos = {};
  if (last > 1) {
    sh.getRange(2, 1, last - 1, CONFIG.HEADERS.length).getValues().forEach(r => {
      const code = String(r[0] || '').trim();
      if (!code || !r[1]) return;
      photos[code] = {
        fileId: String(r[1]), fileName: String(r[2] || ''),
        mimeType: String(r[3] || ''), updatedAt: r[4] instanceof Date ? r[4].toISOString() : String(r[4] || ''),
        status: 'SUDAH FOTO'
      };
    });
  }
  return { success: true, photos, count: Object.keys(photos).length, sheet: CONFIG.SHEET_NAME };
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once manually from Apps Script editor to create the index tab. */
function setupWarehousePhotoIndex() {
  sheet_();
}
