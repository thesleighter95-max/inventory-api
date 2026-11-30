/**
 * DSH Mobile — Google Apps Script receiver for stock-scanner security photos.
 * Deploy as Web App: Execute as Me; access Anyone.
 * Set Script Property DSH_SECURITY_PHOTO_SECRET to the same random secret
 * configured as DSH_SECURITY_PHOTO_SECRET in Vercel.
 * The destination folder is private by default and created automatically.
 */
function doPost(e) {
  try {
    var p = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var secret = PropertiesService.getScriptProperties().getProperty("DSH_SECURITY_PHOTO_SECRET") || "";
    if (!secret || p.bridgeSecret !== secret) return json_({ok:false,message:"Unauthorized"});
    if (p.action !== "saveSecurityPhoto") return json_({ok:false,message:"Action tidak dikenal."});
    var match = String(p.photoDataUrl || "").match(/^data:image\\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1].length > 850000) return json_({ok:false,message:"Data foto tidak valid atau terlalu besar."});

    var props = PropertiesService.getScriptProperties();
    var folderId = props.getProperty("DSH_SECURITY_PHOTO_FOLDER_ID");
    var folder;
    if (folderId) {
      try { folder = DriveApp.getFolderById(folderId); } catch (err) { folder = null; }
    }
    if (!folder) {
      var folders = DriveApp.getFoldersByName("DSH SECURITY PHOTO");
      folder = folders.hasNext() ? folders.next() : DriveApp.createFolder("DSH SECURITY PHOTO");
      props.setProperty("DSH_SECURITY_PHOTO_FOLDER_ID", folder.getId());
    }

    var bytes = Utilities.base64Decode(match[1]);
    var stamp = new Date();
    var safeUser = String(p.username || "user").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0,60);
    var fileName = Utilities.formatDate(stamp, "Asia/Makassar", "yyyyMMdd_HHmmss") + "_" + safeUser + ".jpg";
    var blob = Utilities.newBlob(bytes, "image/jpeg", fileName);
    var file = folder.createFile(blob);
    file.setDescription([
      "DSH Mobile stock scanner security verification",
      "Username: " + String(p.username || ""),
      "Nama: " + String(p.namaLengkap || ""),
      "Waktu: " + String(p.capturedAt || stamp.toISOString()),
      "Perangkat: " + String(p.device || "").slice(0,180)
    ].join("\\n"));
    // Do not enable link sharing; access follows the Drive folder owner's permissions.
    return json_({ok:true,fileId:file.getId()});
  } catch (err) {
    return json_({ok:false,message:String(err && err.message || err)});
  }
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
