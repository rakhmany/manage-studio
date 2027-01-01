# Manage Studio

Situs publik + aplikasi **V1 manual-terbantu** untuk menyiapkan konten YouTube.
Semua fitur berjalan di browser tanpa dependensi, tanpa build step, dan tanpa server.

## Menjalankan

Cara paling cepat (dari folder ini):

```bash
python3 -m http.server 8080
```

Lalu buka:

- Homepage: <http://localhost:8080/index.html>
- Studio (aplikasi V1): <http://localhost:8080/app.html>
- Privacy Policy: <http://localhost:8080/privacy.html>
- Terms: <http://localhost:8080/terms.html>

Bisa juga langsung membuka `index.html` di browser, tetapi menjalankan server lokal
lebih disarankan agar semua perilaku (clipboard, unduhan) konsisten.

## Isi folder

| File | Fungsi |
|---|---|
| `index.html` | Homepage publik (syarat audit Google API) + FAQ |
| `privacy.html` | Privacy Policy: izin Google (scope), Limited Use, retensi, hak pengguna |
| `terms.html` | Terms of Service + klausul YouTube API Services |
| `youtube-data.html` | Halaman khusus audit: penggunaan data YouTube, scope, alur OAuth, kepatuhan |
| `app.html` | Aplikasi Studio V1 (manual-terbantu) |
| `app.js` | Logika aplikasi: navigasi CMS, form, konten, jadwal, pengaturan, integrasi YouTube V2 |
| `config.js` | Konfigurasi V2: `googleClientId` + `googleApiEnabled` (default nonaktif) |
| `styles.css` | Gaya bersama untuk seluruh halaman |

## Aplikasi Studio (CMS V1 manual-terbantu)

- **Sidebar menu**: Dashboard · Kelola Konten · Jadwal · Pengaturan (routing via hash URL, mis. `app.html#konten`).
- **Dashboard**: statistik total/draf/siap/terunggah + 5 konten terbaru + tombol tambah cepat.
- **Kelola Konten** (modul inti): daftar konten dengan pencarian (judul/deskripsi/tag), filter status, urutan (terbaru / judul A–Z / jadwal terdekat), serta aksi salin metadata, tandai siap, tandai sudah diunggah (dengan tautan video), buka video, edit, hapus.
- **Form tambah/edit** dalam modal: judul (≤100), deskripsi (≤5000), tag (≤500), visibilitas, jadwal unggah, thumbnail opsional (dipotong otomatis 16:9, 480×270).
- **Jadwal**: konten terjadwal terurut tanggal (dengan penanda "waktu sudah lewat") dan daftar belum dijadwalkan.
- **Pengaturan**: ekspor JSON, impor JSON (validasi & dedupe id), hapus semua data, tautan kebijakan.
- **YouTube Studio ↗**: tombol pintas ke YouTube Studio; unggah tetap manual.
- Data disimpan di `localStorage` perangkat (`manage-studio:items:v1`) — tidak ada data yang dikirim ke server.

## Data publikasi (sudah diisi)

Placeholder di `index.html`, `privacy.html`, `terms.html`, `youtube-data.html`, dan `app.html` sudah diganti dengan data asli:

- **Nama badan usaha / pemilik:** Yudaz Aulia Rakhman
- **Alamat:** Pondok Aren, Kota Tangerang Selatan
- **Email kontak resmi:** yudazrakhman.apple@gmail.com
- **Domain situs:** https://rakhmany.github.io/manage-studio/ (GitHub Pages — sesuaikan bila nama repo/domain berbeda)
- **Tanggal berlaku & pembaruan kebijakan:** 31 Desember 2026
- **Retensi log & pemrosesan permintaan hapus:** 30 hari

## Aktivasi V2 — auto-upload YouTube (setelah audit lolos)

Integrasi V2 sudah ada di kode, tetapi **nonaktif secara default** (`googleApiEnabled: false` di `config.js`). Selama nonaktif, aplikasi tetap V1 manual-terbantu dan tidak memuat skrip Google apa pun.

Langkah aktivasi:

1. Google Cloud Console → aktifkan **YouTube Data API v3**.
2. Buat **OAuth Client ID** (Web application); tambahkan origin situs (mis. `https://rakhmany.github.io` dan `http://localhost:8080` untuk uji lokal).
3. OAuth consent screen → tambahkan scope: `youtube.upload`, `youtube.readonly` (tanpa scope identitas karena aplikasi tidak menampilkan email/nama akun Google).
4. Isi `googleClientId` di `config.js` dan ubah `googleApiEnabled: true`.
5. Selesaikan verifikasi/audit Google API, lalu uji koneksi di menu **Pengaturan → Koneksi YouTube**.

Yang dilakukan integrasi V2:

- **Hubungkan YouTube** memakai Google Identity Services (OAuth 2.0 token model), scope minimum: `youtube.upload` + `youtube.readonly`.
- Token hanya disimpan di `sessionStorage` (hilang saat tab ditutup); tombol **Putuskan** mencabut token via Google revoke.
- **Hubungkan YouTube** hanya berhasil untuk channel yang ada di `allowedChannelIds`; channel lain langsung diputus dan ditolak.
- Nama dan ID channel diambil dari `channels?part=snippet&mine=true`.
- **Unggah otomatis** untuk konten berstatus *Siap diunggah*: resumable upload ke `videos?uploadType=resumable` (metadata `snippet` + `status`), progres unggah, upload thumbnail via `thumbnails/set`, lalu status otomatis menjadi *Terunggah* dengan tautan `youtu.be/<id>`.
- **Whitelist channel:** `allowedChannelIds` di `config.js` membatasi channel yang boleh terhubung. Saat ini hanya channel Magerib (`UCuX2nzniRNX4SMgkHOF-Hdw`, `@magerib`); kosongkan array untuk membuka ke semua channel saat publik. Channel lain yang mencoba terhubung akan ditolak dan tokennya dicabut.
- Jadwal di masa depan dikirim sebagai `privacyStatus=private` + `publishAt`; jadwal yang sudah lewat diunggah dengan visibilitas yang dipilih tanpa `publishAt`.
- Jika token kedaluwarsa/ditolak (HTTP 401), token dibersihkan dan pengguna diarahkan menghubungkan ulang.
- Fallback manual **"Sudah diunggah"** tetap tersedia.

> Catatan: unggah nyata belum diuji di sini karena butuh OAuth Client ID asli + persetujuan akun Google; jalur nonaktif, tampilan tombol, redirect saat belum terhubung, dan pembersihan token sudah diuji di browser.
>
> **Status (1 Jan 2027):** `googleClientId` sudah diisi dan `googleApiEnabled: true` untuk pengujian di OAuth consent screen mode *Testing*. Uji koneksi dan unggah otomatis ke channel Magerib berhasil. Audit/verifikasi Google belum diajukan; sebelum publikasi, tambahkan **Test user** di Google Cloud Console dan ajukan OAuth verification + YouTube API audit.

## Checklist audit Google API (persiapan V2)

- [x] Homepage publik memuat nama aplikasi, fungsi, dan tautan Privacy Policy + Terms.
- [x] Privacy Policy menjelaskan data yang diakses, cara penggunaan, serta pernyataan Limited Use.
- [x] Placeholder sudah diganti data asli.
- [ ] Domain terverifikasi di Google Search Console (jika diperlukan untuk OAuth consent screen).
- [x] Kebijakan privasi dapat diakses tanpa login.
- [x] Halaman demo/penjelasan cara kerja fitur YouTube (untuk verifikasi OAuth).

Halaman publik untuk audit Google sudah lengkap (homepage + FAQ, privacy policy, terms, `youtube-data.html`).
Aplikasi Studio kini berbentuk **CMS bersidebar** dengan modul inti **Kelola Konten**.

## Roadmap

- **V1 — Manual-terbantu (sekarang):** persiapan metadata/thumbnail/jadwal, unggah manual oleh pengguna.
- **V2 — Auto-upload YouTube (kode siap, menunggu aktivasi):** integrasi YouTube Data API via OAuth Google; aktifkan lewat `config.js` setelah audit lolos.
- **V3 — Opsional auto IG Reels:** publikasi otomatis ke Instagram via Instagram Graph API (belum dikerjakan).
- **CMS V1 (selesai):** sidebar Dashboard · Kelola Konten · Jadwal · Pengaturan.

## Rencana migrasi Next.js (setelah audit + V2)

- Tetap pakai situs statis (GitHub Pages) sampai audit Google API dan V2 selesai.
- Repo tetap sama (`rakhmany/manage-studio`); kerjakan Next.js di branch terpisah, lalu pindah hosting ke Vercel saat cutover.
- **PENTING saat migrasi:** buat branch `static-legacy` dari `main` untuk menyimpan situs statis lama, dan arahkan GitHub Pages ke branch itu sebelum `main` diganti ke Next.js.
- Pindahkan `googleClientId` ke env Next.js; tambahkan origin Vercel/custom domain ke OAuth Client.
- Perbarui domain di `privacy.html` dan README bila domain berubah; gunakan custom domain yang sama bila ingin menghindari verifikasi ulang.
