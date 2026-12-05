/** DSH NIE API — Google Apps Script
 * Spreadsheet ID: 1dlTFz24w5pJVMlB3zJkeXIMvJ8IhJimOwz1yva_6r9o
 * Sheet: NIE | Header row: 1 | Data starts: 2
 * Read-only fields: A-D, I-J. Editable: E-H.
 */
const SPREADSHEET_ID = "1dlTFz24w5pJVMlB3zJkeXIMvJ8IhJimOwz1yva_6r9o";
const SHEET_NAME = "NIE";
const HEADERS = ["code","barcode","name","Stock Qty","NIE","EXP DATE","TGL TERBIT NIE","EXP NIE","CD VENDOR","NAMA VENDOR"];

function doGet(e) {
  try {
    const action = String(e.parameter.action || "");
    if (action === "search") return json_({ok:true, product:searchProduct_(String(e.parameter.q || ""))});
    if (action === "save") return saveProduct_(e.parameter);
    return json_({ok:false,error:"Action tidak dikenal"});
  } catch (err) {
    return json_({ok:false,error:String(err && err.message || err)});
  }
}
function searchProduct_(query) {
  if (!query.trim()) throw new Error("Kata pencarian kosong");
  const sh = getSheet_(), last = sh.getLastRow();
  if (last < 2) return null;
  const values = sh.getRange(2,1,last-1,10).getDisplayValues();
  const q = query.trim().toLowerCase();
  // Prioritaskan kecocokan persis pada barcode/kode, lalu cari nama secara parsial.
  let row = values.findIndex(r => String(r[1]).trim().toLowerCase() === q || String(r[0]).trim().toLowerCase() === q);
  if (row < 0) row = values.findIndex(r => String(r[2]).toLowerCase().includes(q));
  if (row < 0) return null;
  return mapRow_(values[row], row + 2);
}
function saveProduct_(p) {
  const sh = getSheet_(), last = sh.getLastRow();
  const code = String(p.code || "").trim(), barcode = String(p.barcode || "").trim();
  if (!code && !barcode) throw new Error("Identitas produk tidak tersedia");
  const values = sh.getRange(2,1,Math.max(last-1,0),2).getDisplayValues();
  let idx = values.findIndex(r => (code && String(r[0]).trim() === code) || (barcode && String(r[1]).trim() === barcode));
  if (idx < 0) throw new Error("Produk tidak ditemukan saat penyimpanan");
  const row = idx + 2;
  // Hanya menulis E:H. Kolom stok dan identitas produk tidak disentuh.
  sh.getRange(row,5,1,4).setValues([[
    String(p.nie || ""),
    parseDate_(p.expDate),
    parseDate_(p.tglTerbit),
    parseDate_(p.expNie)
  ]]);
  return json_({ok:true,row:row});
}
function parseDate_(v) {
  if (!v) return "";
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error("Format tanggal harus YYYY-MM-DD");
  return new Date(Number(m[1]), Number(m[2])-1, Number(m[3]));
}
function mapRow_(r,row) {
  return {row:row,code:r[0],barcode:r[1],name:r[2],stockQty:r[3],nie:r[4],expDate:r[5],tglTerbit:r[6],expNie:r[7],vendorCode:r[8],vendorName:r[9]};
}
function getSheet_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) throw new Error("Tab NIE tidak ditemukan");
  const h = sh.getRange(1,1,1,10).getDisplayValues()[0];
  if (HEADERS.some((v,i) => String(h[i]).trim().toUpperCase() !== v.toUpperCase())) throw new Error("Header tab NIE tidak sesuai dengan format yang diharapkan");
  return sh;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}