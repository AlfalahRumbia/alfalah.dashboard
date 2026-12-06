// Pasang tema pilihan pengguna (terang/gelap) SEBELUM halaman tampil,
// supaya tidak berkedip. Dimuat sebagai <script src> biasa di <head>.
(function () {
  var t = null;
  try { t = window.localStorage.getItem("afdash-tema"); } catch (e) { t = null; }
  if (t === "terang" || t === "gelap") document.documentElement.setAttribute("data-tema", t);
})();
