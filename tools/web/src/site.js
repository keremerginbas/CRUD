/* ------------------------------------------------------------------
   Orphion Pharma / Rome Pharma - site.js (bağımlılık yok)
   Menü, dil tercihi, iletişim/başvuru formu, harita onayı, çerez bildirimi
   ------------------------------------------------------------------ */
(function () {
    "use strict";

    var root = document.documentElement;
    root.classList.add("js");
    var KEY = root.getAttribute("data-storage") || "site";
    var LANG_KEY = KEY + "_lang";
    var CONSENT_KEY = KEY + "_cookie_consent";
    var GA_MEASUREMENT_ID = "";
    var pageLang = root.lang === "en" ? "en" : "tr";

    var i18n = {
        tr: {
            sending: "Gönderiliyor...",
            success: "Teşekkürler! Mesajınız bize ulaştı, en kısa sürede dönüş yapacağız.",
            error: "Mesaj gönderilemedi. Lütfen tekrar deneyin veya bize e-posta gönderin.",
            invalid: "Lütfen zorunlu alanları doldurun ve KVKK onay kutusunu işaretleyin.",
            tooBig: "CV dosyası en fazla 5 MB olabilir.",
            required: "Bu alanı doldurun.",
            email: "Geçerli bir e-posta adresi yazın (ör. ad@firma.com).",
            tooShort: "Biraz daha ayrıntı yazın."
        },
        en: {
            sending: "Sending...",
            success: "Thank you! Your message has been received. We will get back to you shortly.",
            error: "Your message could not be sent. Please try again or email us.",
            invalid: "Please fill in the required fields and tick the consent box.",
            tooBig: "The CV file can be at most 5 MB.",
            required: "Please fill in this field.",
            email: "Enter a valid email address (e.g. name@company.com).",
            tooShort: "Please add a little more detail."
        }
    };
    var t = i18n[pageLang];

    function storageGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
    function storageSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* gizli mod */ } }
    function $(sel, ctx) { return (ctx || document).querySelector(sel); }
    function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

    /* Üst bar gölgesi */
    var header = $(".site-header");
    var toTop = $(".to-top");
    var progress = root.hasAttribute("data-progress") ? $(".read-progress") : null;
    function onScroll() {
        var y = window.scrollY;
        if (header) header.classList.toggle("scrolled", y > 8);
        if (toTop) toTop.classList.toggle("show", y > window.innerHeight * 1.2);
        if (progress) {
            var max = document.documentElement.scrollHeight - window.innerHeight;
            progress.style.setProperty("--read", max > 0 ? Math.min(1, y / max).toFixed(4) : "0");
        }
    }
    if (toTop) toTop.addEventListener("click", function () {
        var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    });

    /* Görseller yüklenince yumuşakça belirsin */
    $$('img[loading="lazy"]').forEach(function (img) {
        var done = function () { img.classList.add("is-loaded"); };
        if (img.complete) done(); else { img.addEventListener("load", done); img.addEventListener("error", done); }
    });
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    /* Mobil menü */
    var toggle = $(".menu-toggle");
    if (toggle) {
        toggle.addEventListener("click", function () {
            var open = document.body.classList.toggle("menu-open");
            toggle.setAttribute("aria-expanded", open ? "true" : "false");
        });
    }

    /* Alt menüler: tıklayınca aç/kapat (masaüstünde üzerine gelince de açılır) */
    $$(".nav-item > .nav-parent").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var item = btn.parentElement;
            var open = !item.classList.contains("open");
            $$(".nav-item.open").forEach(function (o) {
                if (o !== item) { o.classList.remove("open"); o.firstElementChild.setAttribute("aria-expanded", "false"); }
            });
            item.classList.toggle("open", open);
            btn.setAttribute("aria-expanded", open ? "true" : "false");
        });
    });
    document.addEventListener("click", function (e) {
        if (!e.target.closest(".nav-item")) {
            $$(".nav-item.open").forEach(function (o) { o.classList.remove("open"); o.firstElementChild.setAttribute("aria-expanded", "false"); });
        }
    });
    document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        $$(".nav-item.open").forEach(function (o) { o.classList.remove("open"); o.firstElementChild.setAttribute("aria-expanded", "false"); });
        if (document.body.classList.contains("menu-open") && toggle) toggle.click();
    });

    /* Dil tercihini hatırla */
    $$(".lang-switch a").forEach(function (a) {
        a.addEventListener("click", function () { storageSet(LANG_KEY, a.getAttribute("hreflang")); });
    });

    /* Hizmetler sayfası: içindekiler listesinde bulunulan bölümü işaretle */
    var indexLinks = $$(".service-index a");
    if (indexLinks.length && "IntersectionObserver" in window) {
        var byId = {};
        indexLinks.forEach(function (a) { byId[a.getAttribute("href").slice(1)] = a; });
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting && byId[en.target.id]) {
                    indexLinks.forEach(function (a) { a.classList.remove("active"); });
                    byId[en.target.id].classList.add("active");
                }
            });
        }, { rootMargin: "-30% 0px -60% 0px" });
        Object.keys(byId).forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
    }

    /* İletişim ve başvuru formları */
    $$(".js-contact-form").forEach(function (form) {
        var status = $(".form-status", form);
        var button = $("button[type=submit]", form);
        var successText = form.getAttribute("data-success") || t.success;
        var openedAt = Date.now();

        function show(type, text) {
            status.className = "form-status show " + type;
            status.textContent = text;
        }

        // Alan bazında hata mesajı (tarayıcının kendi dilindeki açıklamasıyla)
        function markField(el) {
            var box = el.closest(".field");
            if (!box) return;
            var msg = box.querySelector(".field-error");
            if (el.validity.valid) {
                el.removeAttribute("aria-invalid");
                if (msg) msg.remove();
                return;
            }
            el.setAttribute("aria-invalid", "true");
            if (!msg) {
                msg = document.createElement("p");
                msg.className = "field-error";
                msg.id = el.id + "-error";
                box.appendChild(msg);
                el.setAttribute("aria-describedby", msg.id);
            }
            var v = el.validity;
            msg.textContent = v.valueMissing ? t.required : v.typeMismatch ? t.email : v.tooShort ? t.tooShort : el.validationMessage;
        }
        $$(".field input, .field textarea", form).forEach(function (el) {
            el.addEventListener("blur", function () { if (el.value) markField(el); });
            el.addEventListener("input", function () { if (el.getAttribute("aria-invalid")) markField(el); });
        });

        // Başarıdan sonra formun yerine teşekkür kartı
        function done(text) {
            var card = document.createElement("div");
            card.className = "form-done";
            card.setAttribute("role", "status");
            card.innerHTML = '<span class="tick"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><h3></h3><p></p><button type="button" class="link"></button>';
            card.querySelector("h3").textContent = pageLang === "tr" ? "Teşekkürler!" : "Thank you!";
            card.querySelector("p").textContent = text.replace(/^(Teşekkürler|Thank you)!\s*/, "");
            var again = card.querySelector("button");
            again.textContent = pageLang === "tr" ? "Yeni mesaj gönder" : "Send another message";
            again.addEventListener("click", function () {
                card.remove();
                form.hidden = false;
                status.className = "form-status";
                openedAt = Date.now();
                var first = form.querySelector("input:not([type=hidden]):not([tabindex='-1'])");
                if (first) first.focus();
            });
            form.hidden = true;
            form.parentNode.insertBefore(card, form.nextSibling);
            again.focus();
        }

        var cv = $(".cv-input", form);
        if (cv) {
            cv.addEventListener("change", function () {
                var file = cv.files && cv.files[0];
                var tooBig = file && file.size > 5 * 1024 * 1024;
                cv.setCustomValidity(tooBig ? t.tooBig : "");
                $(".cv-name", form).textContent = file ? file.name : "";
                if (tooBig) show("error", t.tooBig);
            });
        }

        form.addEventListener("submit", function (ev) {
            if (!window.fetch || !window.FormData) return; // eski tarayıcı: normal gönderim
            ev.preventDefault();
            if (!form.checkValidity()) {
                show("error", t.invalid);
                var firstBad = null;
                $$(".field input, .field textarea", form).forEach(function (el) {
                    markField(el);
                    if (!firstBad && !el.validity.valid) firstBad = el;
                });
                if (firstBad) firstBad.focus();
                else if (form.reportValidity) form.reportValidity();
                return;
            }
            // Bot koruması: formun açık kaldığı süre (saniye)
            form.querySelector("input[name=ts]").value = Math.floor((Date.now() - openedAt) / 1000);
            button.disabled = true;
            button.classList.add("is-sending");
            button.setAttribute("aria-label", t.sending);
            fetch(form.getAttribute("action"), {
                method: "POST",
                body: new FormData(form),
                headers: { "Accept": "application/json" }
            }).then(function (res) {
                return res.json().catch(function () { return { ok: false }; });
            }).then(function (data) {
                if (data && data.ok) {
                    status.className = "form-status";
                    form.reset();
                    done(successText);
                    if (cv) $(".cv-name", form).textContent = "";
                    openedAt = Date.now();
                } else {
                    show("error", (data && data.message) || t.error);
                }
            }).catch(function () {
                show("error", t.error);
            }).then(function () {
                button.disabled = false;
                button.classList.remove("is-sending");
                button.removeAttribute("aria-label");
            });
        });

        // JavaScript'siz gönderimden dönüş (?sent=1 / ?sent=0)
        var m = /[?&]sent=([01])/.exec(window.location.search);
        if (m) show(m[1] === "1" ? "success" : "error", m[1] === "1" ? successText : t.error);
    });

    /* Harita: yalnızca ziyaretçi isteyince Google Haritalar'ı yükle */
    $$(".js-load-map").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var box = btn.closest(".map-consent");
            var iframe = document.createElement("iframe");
            iframe.src = box.getAttribute("data-map-src");
            iframe.title = box.getAttribute("data-map-title");
            iframe.loading = "lazy";
            iframe.referrerPolicy = "no-referrer-when-downgrade";
            iframe.allowFullscreen = true;
            box.innerHTML = "";
            box.classList.add("loaded");
            box.appendChild(iframe);
        });
    });

    /* Çerez bildirimi + (izin verilirse) Analytics */
    function loadAnalytics() {
        if (!GA_MEASUREMENT_ID || window.gtag) return;
        var s = document.createElement("script");
        s.async = true;
        s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_MEASUREMENT_ID);
        document.head.appendChild(s);
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag("js", new Date());
        window.gtag("config", GA_MEASUREMENT_ID, { anonymize_ip: true });
    }
    var banner = $(".cookie-banner");
    if (banner) {
        var consent = storageGet(CONSENT_KEY);
        if (consent === "accepted") loadAnalytics();
        else if (!consent) banner.classList.add("show");
        $(".accept", banner).addEventListener("click", function () {
            storageSet(CONSENT_KEY, "accepted"); banner.classList.remove("show"); loadAnalytics();
        });
        $(".reject", banner).addEventListener("click", function () {
            storageSet(CONSENT_KEY, "rejected"); banner.classList.remove("show");
        });
        $$(".js-cookie-settings").forEach(function (b) {
            b.addEventListener("click", function (e) { e.preventDefault(); banner.classList.add("show"); });
        });
    }

    /* Kaydırınca beliren içerik */
    var revealEls = $$("[data-reveal]");
    if ("IntersectionObserver" in window) {
        var ro = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting) { en.target.classList.add("is-in"); ro.unobserve(en.target); }
            });
        }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
        revealEls.forEach(function (el) { ro.observe(el); });
    } else {
        revealEls.forEach(function (el) { el.classList.add("is-in"); });
    }

    /* Erişim akışı: çizgi bölüm kaydırıldıkça dolar */
    var tracks = $$(".pathway-track");
    if (tracks.length) {
        var updateTracks = function () {
            tracks.forEach(function (tr) {
                var box = tr.parentElement.getBoundingClientRect();
                var vh = window.innerHeight;
                var p = (vh * 0.85 - box.top) / (vh * 0.5);
                tr.style.setProperty("--progress", Math.max(0, Math.min(1, p)).toFixed(3));
            });
        };
        window.addEventListener("scroll", updateTracks, { passive: true });
        window.addEventListener("resize", updateTracks);
        updateTracks();
    }

    /* Videolar: hareket azaltma tercihinde durdur; ekran dışındayken oynatma */
    var videos = $$("video[autoplay]");
    if (videos.length) {
        var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        videos.forEach(function (v) {
            v.muted = true;
            if (reduceMotion) { v.removeAttribute("autoplay"); v.pause(); }
        });
        if (!reduceMotion && "IntersectionObserver" in window) {
            var vo = new IntersectionObserver(function (entries) {
                entries.forEach(function (en) {
                    if (en.isIntersecting) { var pr = en.target.play(); if (pr && pr.catch) pr.catch(function () {}); }
                    else en.target.pause();
                });
            }, { threshold: 0.1 });
            videos.forEach(function (v) { vo.observe(v); });
        }
    }

    /* Yumuşak kaydırma (ana sayfa, fare tekerleği): ağırlıklı, akıcı bir his */
    if (root.hasAttribute("data-smooth") && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        var target = window.scrollY, current = window.scrollY, gliding = false;
        var maxScroll = function () { return document.documentElement.scrollHeight - window.innerHeight; };
        var glide = function () {
            current += (target - current) * 0.09;
            if (Math.abs(target - current) < 0.5) { current = target; gliding = false; }
            window.scrollTo(0, current);
            if (gliding) requestAnimationFrame(glide);
        };
        window.addEventListener("wheel", function (e) {
            if (e.ctrlKey || e.defaultPrevented || document.body.classList.contains("menu-open")) return;
            var el = e.target;
            while (el && el !== document.body) {  // kendi kaydırması olan alanlara karışma
                if (el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return;
                el = el.parentElement;
            }
            e.preventDefault();
            var delta = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
            if (!gliding) { target = current = window.scrollY; }
            target = Math.max(0, Math.min(maxScroll(), target + delta));
            if (!gliding) { gliding = true; requestAnimationFrame(glide); }
        }, { passive: false });
        window.addEventListener("scroll", function () { if (!gliding) target = current = window.scrollY; }, { passive: true });
    }

    /* Telif yılı */
    $$("[data-current-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });

    /* 3D betikleri: sayfa tamamen yüklendikten sonra eklenir (ilk görüntü ve yazılar beklemez).
       Betik yüklenemezse sabit görselle devam edilir. */
    var modules = $$("[data-module]");
    if (modules.length) {
        var loadModules = function () {
            var seen = {};
            modules.forEach(function (el) {
                var src = el.getAttribute("data-module");
                if (seen[src]) return;
                seen[src] = true;
                var sc = document.createElement("script");
                sc.type = "module";
                sc.src = src;
                sc.onerror = function () { root.classList.add("no-3d"); };
                document.head.appendChild(sc);
            });
        };
        if (document.readyState === "complete") setTimeout(loadModules, 0);
        else window.addEventListener("load", function () { setTimeout(loadModules, 0); }, { once: true });
    }

    /* İletişim formu: bağlantıdaki ?topic= değeri konu seçimini doldurur (ör. Ortaklıklar sayfasından) */
    var topicSel = $("#cf-topic");
    if (topicSel) {
        var wanted = (window.location.search.match(/[?&]topic=([a-z-]+)/) || [])[1];
        if (wanted && topicSel.querySelector('option[value="' + wanted + '"]')) topicSel.value = wanted;
    }

    /* Blog: kategori filtresi */
    var filterBtns = $$("[data-filter]");
    if (filterBtns.length) {
        filterBtns.forEach(function (btn) {
            btn.addEventListener("click", function () {
                var cat = btn.getAttribute("data-filter");
                filterBtns.forEach(function (b) { b.setAttribute("aria-pressed", b === btn ? "true" : "false"); });
                $$("[data-category]").forEach(function (card) {
                    var show = cat === "all" || card.getAttribute("data-category") === cat;
                    card.hidden = !show;
                    if (show) card.classList.add("is-in");
                });
            });
        });
    }

    /* Blog: bağlantıyı kopyala */
    $$("[data-copy-link]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var url = btn.getAttribute("data-copy-link"), label = btn.textContent;
            var ok = function () { btn.textContent = btn.getAttribute("data-copied"); setTimeout(function () { btn.textContent = label; }, 1800); };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { window.prompt("", url); });
            else window.prompt("", url);
        });
    });

    /* ---------- Koyu / açık tema ---------- */
    $$(".theme-toggle").forEach(function (btn) {
        var sync = function () { btn.setAttribute("aria-pressed", root.dataset.theme === "dark" ? "true" : "false"); };
        sync();
        btn.addEventListener("click", function () {
            var dark = root.dataset.theme !== "dark";
            root.classList.add("theme-anim");
            if (dark) root.setAttribute("data-theme", "dark"); else root.removeAttribute("data-theme");
            try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) { /* gizli sekme */ }
            sync();
            setTimeout(function () { root.classList.remove("theme-anim"); }, 400);
        });
    });

    /* ---------- Rakamlar: ekrana gelince sıfırdan sayar ---------- */
    var counters = $$("[data-count]");
    var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (counters.length && "IntersectionObserver" in window && !still) {
        var countIO = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (!en.isIntersecting) return;
                countIO.unobserve(en.target);
                var el = en.target, end = parseInt(el.dataset.count, 10) || 0, t0 = null;
                var step = function (now) {
                    if (t0 === null) t0 = now;
                    var k = Math.min(1, (now - t0) / 1400);
                    el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
                    if (k < 1) requestAnimationFrame(step);
                };
                el.textContent = "0";
                requestAnimationFrame(step);
            });
        }, { threshold: 0.6 });
        counters.forEach(function (el) { countIO.observe(el); });
    }
})();
