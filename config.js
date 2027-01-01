/* Konfigurasi Manage Studio — V2 (auto-upload YouTube)
 *
 * Isi nilai berikut setelah Google Cloud project, OAuth consent screen, dan
 * audit Google API selesai:
 *   1. Aktifkan "YouTube Data API v3" di Google Cloud Console.
 *   2. Buat OAuth Client ID (tipe: Web application) dan tambahkan origin situs
 *      (mis. https://domain-anda.com dan http://localhost:8080 untuk uji lokal).
 *   3. Tambahkan scope: https://www.googleapis.com/auth/youtube.upload,
 *      https://www.googleapis.com/auth/youtube.readonly
 *   4. Set googleClientId di bawah dan ubah googleApiEnabled menjadi true.
 *
 * Selama googleApiEnabled masih false, aplikasi tetap berjalan sebagai V1
 * manual-terbantu dan tidak memuat skrip Google apa pun.
 */
window.MANAGE_STUDIO_CONFIG = {
  googleClientId: '622064701895-0hm4f0guqt4jltle7823s63tqfpsdg0i.apps.googleusercontent.com',
  googleApiEnabled: true, // aktif untuk pengujian (OAuth consent screen masih Testing) sebelum audit lolos
  // Whitelist channel YouTube: kosongkan [] untuk mengizinkan semua channel (mode publik).
  // Saat ini dibatasi hanya untuk channel Magerib (@magerib).
  allowedChannelIds: ['UCuX2nzniRNX4SMgkHOF-Hdw'],
};
