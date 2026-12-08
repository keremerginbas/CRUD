// İlk boyamadan önce çalışır: kayıtlı temayı uygular ve açılış ekranını
// oturumda yalnızca bir kez gösterir.
// JavaScript çalışıyorsa sunucunun gömdüğü düz metin özeti gizlenir; uygulama
// yüklenene kadar biçimsiz metin görünmez. Özet, JavaScript çalıştırmayan
// arama motoru ve yapay zeka botları için HTML'de kalır.
document.documentElement.classList.add("js");
try {
  if (localStorage.getItem("theme") === "light") document.documentElement.classList.remove("dark");
} catch (e) {}
try {
  if (sessionStorage.getItem("brandan:intro")) document.documentElement.classList.add("no-intro");
} catch (e) {}
