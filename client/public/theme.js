// İlk boyamadan önce çalışır: kayıtlı temayı uygular ve açılış ekranını
// oturumda yalnızca bir kez gösterir.
try {
  if (localStorage.getItem("theme") === "light") document.documentElement.classList.remove("dark");
} catch (e) {}
try {
  if (sessionStorage.getItem("brandan:intro")) document.documentElement.classList.add("no-intro");
} catch (e) {}
