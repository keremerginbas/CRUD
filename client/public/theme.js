// Kayıtlı tema ilk boyamadan önce uygulanır; sayfa açılırken renk sıçraması olmaz.
try {
  if (localStorage.getItem("theme") === "light") document.documentElement.classList.remove("dark");
} catch (e) {}
