const MIN_VISIBLE_MS = 1100;

/**
 * Açılış ekranını uygulama ilk kez çizildiğinde kapatır. Animasyonun
 * okunabilmesi için kısa bir asgari süre beklenir; aynı oturumda tekrar gösterilmez.
 */
export function dismissPreloader() {
  const element = document.getElementById("preloader");
  if (!element) return;
  try {
    sessionStorage.setItem("brandan:intro", "1");
  } catch {
    // Depolama kapalıysa açılış ekranı her girişte görünür; sorun değil.
  }
  if (document.documentElement.classList.contains("no-intro")) {
    element.remove();
    return;
  }
  const wait = Math.max(0, MIN_VISIBLE_MS - performance.now());
  window.setTimeout(() => {
    element.classList.add("pl-done");
    window.setTimeout(() => element.remove(), 600);
  }, wait);
}
