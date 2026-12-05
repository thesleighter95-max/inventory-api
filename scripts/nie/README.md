# Setup DSH NIE API

1. Buka https://script.google.com/ dengan akun Google yang memiliki akses edit ke spreadsheet.
2. Buat project Apps Script baru.
3. Salin isi file `nie-api.gs` ke editor `Code.gs`, lalu simpan.
4. Deploy > New deployment > Select type: Web app.
5. Execute as: Me. Who has access: Anyone (atau pilihan akses paling terbatas yang tetap dapat dipanggil dari aplikasi).
6. Deploy, berikan izin yang diminta, lalu salin URL Web App yang berakhiran `/exec`.
7. Tempel URL tersebut pada konstanta `API_URL` di `public/nie/index.html`, kemudian commit perubahan file itu.

Catatan keamanan:
- Web App publik berarti URL endpoint dapat dipanggil oleh siapa pun yang mengetahuinya. Sebelum dipakai produksi, batasi akses sesuai kebijakan akun Google dan tambahkan autentikasi/token yang diverifikasi server-side.
- API ini hanya menulis kolom E:H pada tab NIE. Kolom A:D dan I:J tidak diubah.
- Kolom tanggal ditulis sebagai tanggal Google Sheets.
