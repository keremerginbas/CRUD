(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;
  const dash = q => chrome.runtime.getURL('dashboard.html' + (q ? '?' + new URLSearchParams(q) : ''));
  $('open').addEventListener('click', async () => { await chrome.tabs.create({url: dash()}); window.close(); });
  chrome.tabs.query({active: true, currentWindow: true}).then(([tab]) => {
    if (!tab || !tab.url) return;
    try { globalThis.IRParse.classifyUrl(tab.url); } catch (_) { return; }
    $('scanHere').hidden = false;
    $('scanHere').addEventListener('click', async () => {
      await chrome.tabs.create({url: dash({url: tab.url})});
      window.close();
    });
  });
})();
