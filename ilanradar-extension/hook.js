/*
 * ilan.gov.tr sayfasında (MAIN world, document_start) çalışır.
 * Sitenin liste için gönderdiği AdsByFilter isteğinin gövdesini kaydeder; böylece eklenti,
 * kullanıcının sitede seçtiği il / tarih / kurum süzgeçlerini aynen kullanabilir.
 * Hiçbir veri dışarı gönderilmez, sayfanın isteklerini değiştirmez.
 */
(() => {
  'use strict';
  if (globalThis.__IR_HOOKED) return;
  globalThis.__IR_HOOKED = true;
  const remember = (url, body) => {
    try {
      if (!/\/Ad\/AdsByFilter/i.test(String(url)) || typeof body !== 'string') return;
      const parsed = JSON.parse(body);
      if (parsed && parsed.keys) globalThis.__IR_LAST_FILTER = parsed;
    } catch (_) { /* yok say */ }
  };
  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__irUrl = url;
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    remember(this.__irUrl, body);
    return send.call(this, body);
  };
  const origFetch = globalThis.fetch;
  if (typeof origFetch === 'function') {
    globalThis.fetch = function (input, init) {
      try { remember(typeof input === 'string' ? input : input && input.url, init && init.body); } catch (_) {}
      return origFetch.apply(this, arguments);
    };
  }
})();
