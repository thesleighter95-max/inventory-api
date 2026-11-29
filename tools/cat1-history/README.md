# Cat1 History Server

Server lokal untuk menyimpan snapshot harian Cat1 MTD ke SQLite di PC Windows. Tidak mengubah dashboard Cat1 dan tidak memakai Netlify/Vercel Blob.

## Fitur
- Membaca timestamp dari Setting!B1.
- Menentukan tanggal laporan sebagai timestamp dikurangi satu hari.
- Mengambil CSV Cat1 dengan struktur 20 kolom.
- Menyimpan satu snapshot per tanggal laporan; tanggal yang sudah ada tidak ditimpa.
- API untuk daftar tanggal, snapshot berdasarkan tanggal, dan snapshot terbaru.
- Menggunakan Python standard library; tidak perlu pip install.

## Instalasi Windows
1. Salin folder ini ke PC, misalnya D:\CAT1_HISTORY\server.
2. Buat folder D:\CAT1_HISTORY\database.
3. Salin .env.example menjadi .env.
4. Edit .env, pastikan URL CSV benar, buat token acak panjang, dan atur lokasi database.
5. Jalankan: python CAT1_HISTORY_SERVER.py

Server berjalan pada http://127.0.0.1:8013, terpisah dari AST Server port 8012.

## Pengujian PowerShell
Cek server: http://127.0.0.1:8013/health

Lihat daftar tanggal:
$h = @{ Authorization = "Bearer TOKEN_ANDA" }
Invoke-RestMethod -Headers $h http://127.0.0.1:8013/api/cat1/dates

Jalankan snapshot manual:
Invoke-RestMethod -Method Post -Headers $h http://127.0.0.1:8013/api/cat1/snapshot/run

Ambil snapshot:
Invoke-RestMethod -Headers $h "http://127.0.0.1:8013/api/cat1/snapshot?date=2026-11-29"

## Catatan
- Pemeriksaan sumber berjalan setiap 5 menit secara default.
- Snapshot otomatis hanya dibuat jika tanggal timestamp Setting!B1 sama dengan tanggal lokal PC.
- Snapshot tanggal yang sama tidak ditimpa.
- Jangan mengekspos port 8013 langsung ke internet.
- Integrasi Vercel harus memakai API proxy dengan token disimpan sebagai Environment Variable. Jangan menaruh token di JavaScript browser.
- Backup database ke drive/media lain secara berkala.
- Pastikan timezone Windows sesuai waktu lokal Indonesia.
