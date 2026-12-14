/* Sahibinden "Mesajlar" page reader. Reads only what is visible on screen; no private API calls.
   The conversation list uses the page's own class names (message-card-by-person …). Message bubbles
   are found by their date stamp and their left/right position, so a class rename does not break them. */
(function (root) {
  'use strict';
  const core = () => root.IlanCore;
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const DATE = /^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})$/;
  const PHONE = /^(?:\+?90\s*)?0?\s*\(?[2-5]\d{2}\)?[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}$/;
  const PRICE = /^\d{1,3}(?:\.\d{3})*(?:,\d+)?\s*(?:TL|₺|USD|\$|EUR|€|GBP|£)$/;
  const CARD = '.message-card-by-person, efes-message-card-by-person > div, .message-card-by-classified';
  const visible = el => !!el && el.getClientRects().length > 0;
  const text = (scope, selector) => clean(scope.querySelector(selector)?.textContent);
  const isoDate = value => { const m = clean(value).match(DATE); return m ? `${m[3]}-${m[2]}-${m[1]} ${m[4]}:${m[5]}` : ''; };

  function cards(doc = document) {
    const seen = new Set();
    return [...doc.querySelectorAll(CARD)].filter(el => {
      const card = el.closest('.message-card-by-person') || el;
      if (seen.has(card) || !visible(card)) return false;
      seen.add(card); return true;
    }).map(el => el.closest('.message-card-by-person') || el);
  }

  function readCard(card) {
    const title = text(card, '.classified-title');
    const name = text(card, '.correspondent-name');
    const dateText = text(card, '.message-date');
    const row = card.querySelector('.message-preview-row');
    let preview = text(card, '.message-preview');
    if (!preview && row) preview = clean(clean(row.textContent).replace(dateText, ''));
    const thumb = card.querySelector('.classified-thumb img, img')?.getAttribute('src') || '';
    const listingId = thumb.match(/_(\d{8,})/)?.[1] || '';
    return {key: [title, name].join('|'), title, name, preview, lastDate: isoDate(dateText) || dateText, listingId, thumb};
  }

  function listScroller(doc = document) {
    return doc.querySelector('.list-scroll-container') || cards(doc)[0]?.parentElement || null;
  }

  function backLink(doc = document) {
    return [...doc.querySelectorAll('a,button,div,span')].find(el => visible(el) && /^mesaj listesine geri d[oö]n$/i.test(clean(el.textContent)) && !el.querySelector('a,button')) || null;
  }

  // The conversation pane: everything in the message area that is not the conversation list.
  function detailPanel(doc = document) {
    const left = doc.querySelector('.efes-msg-left-panel');
    if (left?.parentElement) {
      const sibling = [...left.parentElement.children].find(el => el !== left && visible(el) && el.querySelector('*'));
      if (sibling) return sibling;
    }
    const composer = [...doc.querySelectorAll('textarea,input[type="text"],[contenteditable="true"]')].find(el => visible(el) && /mesaj/i.test(el.getAttribute('placeholder') || el.getAttribute('aria-label') || ''));
    let node = composer?.parentElement || null, best = null;
    while (node && node !== doc.body) { if (node.querySelector(CARD)) break; best = node; node = node.parentElement; }
    return best;
  }

  const dateNodes = panel => [...panel.querySelectorAll('*')].filter(el => DATE.test(clean(el.textContent)) && ![...el.children].some(child => DATE.test(clean(child.textContent))));

  function bubbleFor(stamp, stamps, panel) {
    let bubble = stamp, node = stamp.parentElement;
    const own = clean(stamp.textContent);
    while (node && node !== panel && panel.contains(node)) {
      if (stamps.some(other => other !== stamp && node.contains(other))) break;
      bubble = node;
      if (clean(node.textContent) !== own) break;
      node = node.parentElement;
    }
    return bubble;
  }

  function messages(panel) {
    const stamps = dateNodes(panel);
    const frame = panel.getBoundingClientRect();
    return stamps.map(stamp => {
      const bubble = bubbleFor(stamp, stamps, panel);
      const stampText = clean(stamp.textContent);
      const raw = String(bubble.innerText ?? bubble.textContent ?? '');
      const at = raw.lastIndexOf(stamp.innerText ?? stamp.textContent);
      let body = (at >= 0 ? raw.slice(0, at) : clean(raw).replace(stampText, '')).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
      if (!body && bubble.querySelector('img,video,audio')) body = '[görsel / dosya]';
      const rect = bubble.getBoundingClientRect();
      const outgoing = (rect.left - frame.left) > (frame.right - rect.right);
      return {date: isoDate(stampText), direction: outgoing ? 'giden' : 'gelen', text: body, bubble};
    });
  }

  function readDetail(doc = document, href = root.location?.href || '') {
    const panel = detailPanel(doc);
    if (!panel) return null;
    const list = messages(panel);
    const bubbles = list.map(item => item.bubble);
    const outside = el => !bubbles.some(bubble => bubble.contains(el));
    const leaves = [...panel.querySelectorAll('*')].filter(el => !el.children.length && outside(el));
    const phoneText = clean(leaves.find(el => PHONE.test(clean(el.textContent)))?.textContent);
    const price = clean(leaves.find(el => PRICE.test(clean(el.textContent)))?.textContent);
    const path = (() => { try { return new URL(href).pathname; } catch { return ''; } })();
    // Personal account: /mesajlarim/<listing>/<person>/<thread>. Other panels are matched by the same shape anywhere in the address.
    const parts = path.match(/\/(\d{8,})\/([0-9a-z-]{12,})(?:\/([0-9a-z-]{12,}))?/i) || [];
    const listingId = parts[1] || clean(leaves.find(el => /^#\d{8,}$/.test(clean(el.textContent)))?.textContent).replace('#', '');
    const anchor = listingId ? [...panel.querySelectorAll('a[href]')].find(a => a.href.includes(listingId) && /sahibinden\.com/.test(a.href)) : null;
    return {
      id: parts[1] ? parts.slice(1).filter(Boolean).join('/') : '',
      url: href, listingId,
      listingUrl: anchor?.href || (listingId ? `https://www.sahibinden.com/${listingId}` : ''),
      listingTitle: clean(anchor?.textContent), price,
      phone: core()?.normalizePhone(phoneText) || '', phoneText,
      messages: list.map(({bubble, ...rest}) => rest)
    };
  }

  function messageScroller(doc = document) {
    const panel = detailPanel(doc);
    let node = panel ? dateNodes(panel)[0] : null;
    while (node && node !== panel?.parentElement) {
      if (node.scrollHeight > node.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
      node = node.parentElement;
    }
    return null;
  }

  function messageCount(doc = document) { const panel = detailPanel(doc); return panel ? dateNodes(panel).length : 0; }

  // Page skeleton with every letter and digit masked, for reporting a layout the reader does not know.
  function snapshot(doc = document) {
    const mask = value => String(value).replace(/\p{L}/gu, 'x').replace(/\d/g, '9');
    const keep = new Set(['class', 'id', 'role', 'type']);
    const walk = (node, depth) => {
      if (node.nodeType === 3) { const t = node.nodeValue.replace(/\s+/g, ' ').trim(); return t ? mask(t) : ''; }
      if (node.nodeType !== 1 || /^(script|style|svg|noscript|link|meta|iframe|template)$/i.test(node.tagName)) return '';
      const tag = node.tagName.toLowerCase();
      const attrs = [...node.attributes].filter(a => keep.has(a.name) || a.name === 'placeholder').map(a => ` ${a.name}="${a.value.replace(/"/g, '')}"`).join('');
      const side = node.children.length ? '' : (() => { const r = node.getBoundingClientRect(); return r.width ? ` data-x="${Math.round(r.left)}-${Math.round(r.right)}"` : ''; })();
      const inner = depth > 60 ? '' : [...node.childNodes].map(child => walk(child, depth + 1)).filter(Boolean).join('');
      return `<${tag}${attrs}${side}>${inner}</${tag}>\n`;
    };
    return `<!-- ${location.origin}${mask(location.pathname)} genişlik=${innerWidth} kart=${cards(doc).length} -->\n` + walk(doc.body, 0);
  }

  root.MesajReader = {snapshot, cards, readCard, listScroller, backLink, detailPanel, readDetail, messageScroller, messageCount, isoDate};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MesajReader;
})(globalThis);
