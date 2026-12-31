/* Konfigurasi Manage Studio — V2 (auto-upload YouTube)
 *
 * Isi nilai berikut setelah Google Cloud project, OAuth consent screen, dan
 * audit Google API selesai:
 *   1. Aktifkan "YouTube Data API v3" di Google Cloud Console.
 *   2. Buat OAuth Client ID (tipe: Web application) dan tambahkan origin situs
 *      (mis. https://domain-anda.com dan http://localhost:8080 untuk uji lokal).
 *   3. Tambahkan scope: openid, email, profile,
 *      https://www.googleapis.com/auth/youtube.upload,
 *      https://www.googleapis.com/auth/youtube.readonly
 *   4. Set googleClientId di bawah dan ubah googleApiEnabled menjadi true.
 *
 * Selama googleApiEnabled masih false, aplikasi tetap berjalan sebagai V1
 * manual-terbantu dan tidak memuat skrip Google apa pun.
 */
window.MANAGE_STUDIO_CONFIG = {
  googleClientId: '',      // contoh: '1234567890-abc.apps.googleusercontent.com'
  googleApiEnabled: false, // true hanya setelah audit Google API lolos
};
