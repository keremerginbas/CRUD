// Arayüzden düzenlenebilen entegrasyon ayarları. Sunucu bu listede olmayan
// hiçbir ortam değişkenini değiştirmez.
export interface SettingField {
  key: string;
  label: string;
  secret?: boolean;
  multiline?: boolean;
  placeholder?: string;
  help?: string;
}
export interface SettingGroup {
  id: string;
  title: string;
  description: string;
  test?: string;
  /** CRM'in Entegrasyonlar ekranında gösterilmez (ayrı sunucuda .env ile yönetilir). */
  hidden?: boolean;
  fields: SettingField[];
}

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: "general",
    title: "Genel",
    description: "Dış servislerin CRM'e ulaşacağı adres ve iç ağ izinleri.",
    fields: [
      { key: "PUBLIC_ORIGIN", label: "CRM genel adresi", placeholder: "https://crm.xre.com.tr", help: "Webhook, QR ve sosyal giriş dönüş adresleri bu adresle oluşturulur." },
      { key: "OUTBOUND_ALLOW_PRIVATE_HOSTS", label: "İzinli iç ağ adresleri", placeholder: "10.0.0.5,n8n.local", help: "Kendi sunucunuzdaki n8n/santral için virgülle ayırın." },
    ],
  },
  {
    id: "pbx",
    title: "Santral (Asterisk / FreePBX / Netgsm)",
    description: "Tıkla-ara ve gelen aramada müşteri kartı. Asterisk AMI veya URL tabanlı santral. Netgsm Netsantral için aşağıdaki ayrı bölümü kullanın.",
    test: "pbx",
    fields: [
      { key: "PBX_DRIVER", label: "Sürücü", placeholder: "asterisk, http veya netsantral", help: "asterisk: AMI ile arama başlatır ve gelen aramaları dinler. http: santralin tıkla-ara URL'sini çağırır. netsantral: Netgsm bulut santrali (ayarları Netsantral bölümünde). Boş bırakılırsa doldurduğunuz bölüme göre kendiliğinden seçilir." },
      { key: "AMI_HOST", label: "AMI sunucusu", placeholder: "10.0.0.10" },
      { key: "AMI_PORT", label: "AMI portu", placeholder: "5038" },
      { key: "AMI_USERNAME", label: "AMI kullanıcı adı", placeholder: "xrecrm" },
      { key: "AMI_SECRET", label: "AMI şifresi", secret: true },
      { key: "AMI_ORIGINATE_CONTEXT", label: "Arama context'i", placeholder: "from-internal" },
      { key: "AMI_CHANNEL_TEMPLATE", label: "Dahili kanal şablonu", placeholder: "PJSIP/{ext}", help: "{ext} çalışanın dahili numarasıyla değiştirilir." },
      { key: "PBX_CLICK_TO_CALL_URL", label: "Tıkla-ara URL şablonu (http)", placeholder: "https://santral/api/call?ext={ext}&number={number}", help: "{ext}, {number} ve {line} yer tutucuları kullanılabilir." },
      { key: "PBX_CLICK_TO_CALL_TOKEN", label: "Tıkla-ara anahtarı (http)", secret: true, help: "Authorization: Bearer başlığı olarak gönderilir." },
      { key: "PBX_ROUTE_FALLBACK", label: "Gelen arama yedek hedefi", placeholder: "600", help: "Arayan kayıtlı değilse ya da sorumlusunun dahilisi yoksa santralin arayacağı dahili/grup numarası." },
      { key: "PBX_GATEWAY_URL", label: "PBX ağ geçidi URL", placeholder: "https://pbx.example.com" },
      { key: "PBX_GATEWAY_TOKEN", label: "PBX ağ geçidi anahtarı", secret: true },
    ],
  },
  {
    id: "netsantral",
    title: "Netsantral (Netgsm bulut santrali)",
    description: "Müşteri kartından tek tıkla arama, gelen aramada müşteri kartı ve görüşme kayıtları. Kurulum adımları: docs/netsantral.md",
    test: "netsantral",
    fields: [
      { key: "NETSANTRAL_USERCODE", label: "API kullanıcı adı", placeholder: "8500000000", help: "Netgsm hesabınızda API yetkisi tanımlı alt kullanıcının adı. Bilmiyorsanız Netgsm destekten \"Netsantral için API yetkili alt kullanıcı\" isteyin; size bir kullanıcı adı ve şifre verirler." },
      { key: "NETSANTRAL_PASSWORD", label: "API şifresi", secret: true, help: "Yukarıdaki API kullanıcısının şifresi. Panele giriş şifreniz değil, alt kullanıcıya verdiğiniz şifredir." },
      { key: "NETSANTRAL_PBX_NUMBER", label: "Santral numarası", placeholder: "8500000000", help: "Netsantral'a bağlı ana numaranız (genelde 0850 ile başlar). Başında 0 olmadan, boşluksuz yazın." },
      { key: "NETSANTRAL_TRUNK", label: "Dış hat numarası (isteğe bağlı)", placeholder: "8500000000", help: "Müşteriyi ararken görünecek numara. Tek numaranız varsa boş bırakın; santral numarası kullanılır." },
      { key: "NETSANTRAL_ONLY", label: "Yalnız şu dahili / hatlar (isteğe bağlı)", placeholder: "125, 5330000000", help: "Santrali başka işler için de kullanıyorsanız doldurun: yalnız yazdığınız dahililerin ve hat numaralarının aramaları CRM'e alınır, diğerleri hiç kaydedilmez. CRM'den başlattığınız aramalar her zaman kaydedilir. Boşsa bütün aramalar alınır." },
      { key: "NETSANTRAL_RING_TIMEOUT", label: "Çalma süresi (saniye)", placeholder: "20", help: "Telefon kaç saniye çalsın. Boş bırakılırsa 20 saniye." },
      { key: "NETSANTRAL_ORIGINATE_ORDER", label: "Arama sırası", placeholder: "if", help: "if: önce sizin dahili telefonunuz çalar, açınca müşteri aranır (önerilen). of: önce müşteri aranır, açınca dahiliniz çalar." },
      { key: "NETSANTRAL_API_URL", label: "Servis adresi (isteğe bağlı)", placeholder: "http://crmsntrl.netgsm.com.tr:9111", help: "Boş bırakın. Yalnız Netgsm size farklı bir adres verirse buraya yazın." },
      { key: "NETSANTRAL_WEBHOOK_SECRET", label: "Bildirim adresi anahtarı", secret: true, help: "Boş bırakın; CRM kendisi üretir. Netsantral'a yapıştıracağınız adres aşağıda gösterilir. Bu anahtarı silerseniz adres değişir ve Netsantral panelinde yeniden yapıştırmanız gerekir." },
    ],
  },
  {
    id: "webphone",
    title: "Tarayıcı telefonu (Webphone / SIP.js)",
    description: "Çalışanlar CRM sekmesinden kulaklıkla arar ve aramayı karşılar. Santralin WebRTC (WSS) ucu gerekir; her çalışan dahili şifresini telefon panelinden girer.",
    fields: [
      { key: "WEBPHONE_WSS_URL", label: "Santral WebSocket adresi", placeholder: "wss://santral.xre.com.tr:8089/ws", help: "Asterisk/FreePBX için varsayılan yol :8089/ws. Geçerli SSL sertifikası şarttır." },
      { key: "WEBPHONE_SIP_DOMAIN", label: "SIP alan adı (opsiyonel)", placeholder: "santral.xre.com.tr", help: "Boşsa WebSocket adresindeki sunucu adı kullanılır." },
      { key: "WEBPHONE_STUN_URLS", label: "STUN sunucuları", placeholder: "stun:stun.l.google.com:19302", help: "Virgülle ayırın. Boşsa Google STUN kullanılır; kapatmak için none yazın." },
      { key: "WEBPHONE_TURN_URLS", label: "TURN sunucuları", placeholder: "turn:turn.xre.com.tr:3478,turns:turn.xre.com.tr:5349", help: "Kurumsal ağ/4G arkasında ses gelmiyorsa gerekir (coturn)." },
      { key: "WEBPHONE_TURN_SECRET", label: "TURN paylaşılan sırrı (coturn use-auth-secret)", secret: true, help: "Girilirse her oturum için 1 saatlik geçici TURN kimliği üretilir (önerilen)." },
      { key: "WEBPHONE_TURN_USERNAME", label: "TURN kullanıcı adı (sabit kimlik)" },
      { key: "WEBPHONE_TURN_PASSWORD", label: "TURN şifresi (sabit kimlik)", secret: true },
      { key: "PBX_DIAL_PREFIX", label: "Dış hat ön eki", placeholder: "9", help: "Santraliniz dış aramada ön ek istiyorsa." },
    ],
  },
  {
    id: "evolution",
    title: "WhatsApp QR (Evolution API)",
    description: "Çoklu WhatsApp cihaz oturumu, QR eşleştirme ve medya.",
    test: "evolution",
    fields: [
      { key: "EVOLUTION_API_URL", label: "Evolution API adresi", placeholder: "https://wa.xre.com.tr" },
      { key: "EVOLUTION_API_KEY", label: "Evolution API anahtarı", secret: true },
      { key: "EVOLUTION_WEBHOOK_SECRET", label: "Webhook sırrı", secret: true },
      { key: "EVOLUTION_WEBHOOK_URL", label: "Webhook adresi (opsiyonel)", placeholder: "https://crm.xre.com.tr/api/webhooks/evolution" },
      { key: "WHATSAPP_AUTO_LEAD", label: "Gelen mesajda otomatik müşteri aç", placeholder: "0", help: "0: WhatCRM gibi, kayıtsız sohbet olarak kalır (varsayılan). 1: her yeni numara için müşteri kartı açılır." },
      { key: "WHATSAPP_DAILY_NEW_CONTACTS", label: "Günlük yeni kişi sınırı (hat başına)", placeholder: "40", help: "QR hatlarında ban riskini azaltmak için günde ilk mesaj atılabilecek yeni kişi sayısı." },
      { key: "WHATSAPP_MIN_INTERVAL_MS", label: "Mesajlar arası en az süre (ms)", placeholder: "1500" },
    ],
  },
  {
    id: "sms",
    title: "SMS (Turkcell Mesajüssü)",
    description: "Turkcell Mesajüssü hesabınızla müşterilere SMS gönderin.",
    test: "sms",
    fields: [
      { key: "TURKCELL_SMS_USERNAME", label: "Mesajüssü kullanıcı adı", placeholder: "5xxxxxxxxx", help: "Mesajüssü'ne giriş yaptığınız numara veya kullanıcı adı. Hesapta API (entegrasyon) izni açık olmalı." },
      { key: "TURKCELL_SMS_PASSWORD", label: "Mesajüssü şifresi", secret: true },
      { key: "TURKCELL_SMS_SENDER", label: "Gönderici başlığı", placeholder: "XREYAZILIM", help: "Turkcell'de onaylı başlığınız; SMS bu adla gider." },
      { key: "TURKCELL_SMS_COMMERCIAL", label: "Ticari ileti (İYS)", placeholder: "0", help: "0: bilgilendirme iletisi (varsayılan). 1: reklam/kampanya iletisi; yalnız İYS izni olan numaralara gider." },
      { key: "TURKCELL_SMS_NUMBER_FORMAT", label: "Numara biçimi", placeholder: "10", help: "10: 5xxxxxxxxx (varsayılan). 90: 905xxxxxxxxx. Gönderim reddedilirse diğerini deneyin." },
      { key: "TURKCELL_SMS_BASE_URL", label: "Servis adresi (isteğe bağlı)", placeholder: "https://mesajussu.turkcell.com.tr/api/api/integration/v1", help: "Turkcell farklı bir adres verdiyse buraya yazın." },
    ],
  },
  {
    id: "telegram",
    title: "Bildirimler (Telegram / WhatsApp)",
    description: "Mesai hareketleri, günlük mesai raporu, hatırlatmalar ve otomasyon mesajları Telegram grubunuza gelir.",
    test: "telegram",
    fields: [
      { key: "TELEGRAM_BOT_TOKEN", label: "Telegram bot anahtarı", secret: true, help: "Telegram'da @BotFather ile /newbot yazıp bir bot oluşturun; verdiği anahtarı buraya yapıştırın." },
      { key: "TELEGRAM_CHAT_ID", label: "Telegram grup kimliği", placeholder: "-1001234567890", help: "Botu gruba ekleyin. Kimlik genelde -100 ile başlar; grupta @RawDataBot veya @getidsbot ile öğrenilir." },
      { key: "WHATSAPP_NOTIFY_TO", label: "WhatsApp'a da gönder (isteğe bağlı)", placeholder: "05321234567, 05331234567", help: "Aynı bildirimlerin (mesai, raporlar, görüşme analizleri) gideceği WhatsApp numaraları; virgülle ayırın, en çok 10. CRM'e bağlı ilk WhatsApp hattından gönderilir. Çok sık otomatik mesaj WhatsApp'ın numarayı kısıtlamasına yol açabilir; kalıcı kullanım için Telegram önerilir." },
      { key: "TELEGRAM_WORKTIME_MOVES", label: "Mesai hareketleri (isteğe bağlı)", placeholder: "acik", help: "Giriş, mola, dönüş ve çıkışlar gruba yazılır. Kapatmak için: kapali" },
      { key: "TELEGRAM_CALL_ANALYSIS", label: "Görüşme analizleri (isteğe bağlı)", placeholder: "acik", help: "Her analiz edilen görüşmenin puanı ve özeti, ayrıca pazartesi sabahı haftalık temsilci raporu gruba gelir. Kapatmak için: kapali" },
      { key: "TELEGRAM_DAILY_REPORT", label: "Günlük rapor saati (isteğe bağlı)", placeholder: "20:00", help: "Her akşam bu saatte günün mesai raporu gelir. Kapatmak için: kapali" },
      { key: "TELEGRAM_WORKTIME_REMINDER", label: "Mesaiyi kapat hatırlatması (isteğe bağlı)", placeholder: "18:05", help: "Bu saatte mesaisi hâlâ açık olanlar gruba yazılır. Kapatmak için: kapali" },
    ],
  },
  {
    id: "panel",
    title: "Yönetim paneli (yazılım sağlayıcınız)",
    description: "Bu kurulumun teknik durumu (çalışıyor mu, sürüm, son yedek, disk, kullanıcı ve kayıt sayıları) yazılım sağlayıcınızın paneline bildirilir. Müşteri adları, mesajlar ve satış bilgileri gönderilmez.",
    test: "panel",
    fields: [
      { key: "PANEL_URL", label: "Panel adresi", placeholder: "https://crm.yonetim.ornek.com.tr", help: "Yazılım sağlayıcınızın verdiği adres." },
      { key: "PANEL_KEY", label: "Kurulum anahtarı", secret: true, help: "Panelde bu kurulum için üretilen anahtar. Yalnız buraya yapıştırın." },
    ],
  },
  {
    id: "mail",

    title: "Sistem e-postası (SMTP)",
    description: "Davet, doğrulama kodu ve şifre sıfırlama e-postaları bu hesaptan gönderilir.",
    test: "mail",
    fields: [
      { key: "SMTP_HOST", label: "Posta sunucusu", placeholder: "smtp.gmail.com", help: "Gmail: smtp.gmail.com · Microsoft 365: smtp.office365.com · Kendi alan adınız: posta sağlayıcınızın verdiği adres." },
      { key: "SMTP_PORT", label: "Kapı", placeholder: "465", help: "465 (SSL) veya 587 (STARTTLS)." },
      { key: "SMTP_USER", label: "Kullanıcı adı (e-posta)", placeholder: "bilgi@firma.com" },
      { key: "SMTP_PASS", label: "Şifre / uygulama şifresi", secret: true, help: "Gmail ve Microsoft'ta normal şifre değil, hesap ayarlarından oluşturulan uygulama şifresi gerekir." },
      { key: "SMTP_FROM", label: "Gönderen (isteğe bağlı)", placeholder: "Firma Adı <bilgi@firma.com>" },
    ],
  },
  {
    id: "meta",
    title: "WhatsApp Cloud API (Meta)",
    description: "Resmî WhatsApp Business API.",
    test: "meta",
    fields: [
      { key: "META_ACCESS_TOKEN", label: "Kalıcı erişim anahtarı", secret: true },
      { key: "META_APP_SECRET", label: "Uygulama gizli anahtarı", secret: true },
      { key: "META_VERIFY_TOKEN", label: "Webhook doğrulama anahtarı", secret: true },
      { key: "META_LINE_MAP_JSON", label: "Hat eşleme (JSON)", multiline: true, placeholder: '{"office-2":"123456789012345"}' },
      { key: "META_WABA_ID", label: "WhatsApp Business Hesap ID", placeholder: "1234567890", help: "Onaylı şablonları listelemek için gerekli." },
    ],
  },
  {
    id: "vapi",
    title: "Vapi AI aramaları",
    description: "Yapay zekâ asistanıyla giden/gelen aramalar.",
    test: "vapi",
    fields: [
      { key: "VAPI_API_KEY", label: "Vapi API anahtarı", secret: true },
      { key: "VAPI_ASSISTANT_ID", label: "Varsayılan asistan ID" },
      { key: "VAPI_WEBHOOK_SECRET", label: "Webhook sırrı", secret: true },
      { key: "VAPI_LINE_MAP_JSON", label: "Hat eşleme (JSON)", multiline: true, placeholder: '{"ai-1":"vapi-phone-number-id"}' },
    ],
  },
  {
    id: "ai",
    title: "Yapay zekâ asistanı ve n8n",
    description: "CRM asistanı (OpenAI) ve n8n Public API.",
    fields: [
      { key: "XRE_OPENAI_API_KEY", label: "OpenAI API anahtarı", secret: true },
      { key: "XRE_OPENAI_MODEL", label: "Model (isteğe bağlı)", placeholder: "gpt-4.1-mini", help: "Boş bırakılırsa gpt-4.1-mini kullanılır. Daha güçlü yanıtlar için gpt-4.1 yazabilirsiniz; daha pahalıdır. OpenAI hesabınızda açık olan başka bir sohbet modelinin adını da yazabilirsiniz." },
      { key: "XRE_CALL_TRANSCRIBE", label: "Arama kayıtlarını yazıya dök ve analiz et", placeholder: "kapali", help: "acik yazarsanız santralden gelen ses kayıtları OpenAI ile yazıya dökülür ve görüşme analizi müşteri kartına düşer. Ses kayıtları OpenAI'ye gönderilir; müşterilerinizi bu konuda bilgilendirmeniz gerekebilir. Kapatmak için: kapali" },
      { key: "N8N_API_KEY", label: "n8n API anahtarı", secret: true },
    ],
  },
  {
    id: "bitrix",
    title: "Bitrix24'ten geçiş",
    description: "Bitrix24'teki verilerinizi XRE CRM'e taşımak için gelen webhook adresi.",
    test: "bitrix",
    fields: [
      { key: "BITRIX_DOMAIN", label: "Bitrix alan adı", placeholder: "xre.bitrix24.com.tr" },
      { key: "BITRIX_WEBHOOK", label: "Gelen webhook URL", secret: true, placeholder: "https://xre.bitrix24.com.tr/rest/1/xxxx/" },
      { key: "BITRIX_AUTO_ACCOUNTS", label: "Bitrix kullanıcılarına otomatik hesap", placeholder: "1", help: "1 (varsayılan): Bitrix'ten ilk girişte CRM hesabı kendiliğinden açılır; Bitrix yöneticileri Yönetici, diğerleri Satış danışmanı olur. 0: yalnız elle açılan hesaplar girer." },
    ],
  },
  {
    id: "b24-marketplace",
    hidden: true,
    title: "Bitrix24 pazar yeri uygulaması (WhatsApp by XRE)",
    description: "Başka Bitrix24 portallarına satılan Açık Kanal bağlayıcısı. Kurulum: {origin}/b24/install, uygulama: {origin}/b24/app, lisans ve ödeme yönetimi: {origin}/b24/admin",
    fields: [
      { key: "B24_CLIENT_ID", label: "Yerel uygulama kimliği (client_id)", placeholder: "local.xxxxxxxx.xxxxxxxx", help: "Kendi portalınızdaki yerel uygulamanın anahtarları." },
      { key: "B24_CLIENT_SECRET", label: "Yerel uygulama anahtarı (client_secret)", secret: true },
      { key: "B24_MARKET_CLIENT_ID", label: "Pazar yeri uygulama kimliği (client_id)", placeholder: "app.xxxxxxxx.xxxxxxxx", help: "vendors.bitrix24.com → uygulama → Test düğmesinde görünür. Yerel uygulamayla birlikte çalışır." },
      { key: "B24_MARKET_CLIENT_SECRET", label: "Pazar yeri uygulama anahtarı (client_secret)", secret: true },
      { key: "B24_FREE_DOMAINS", label: "Ücretsiz portallar", placeholder: "xre.bitrix24.com.tr", help: "Virgülle ayırın. Bu portallarda lisans istenmez (kendi şirketiniz)." },
      { key: "B24_VENDOR_NAME", label: "Geliştirici (lisans veren) unvanı", placeholder: "XRE Yazılım A.Ş.", help: "Lisans sözleşmesi ve gizlilik politikasında görünür: {origin}/b24/legal/terms, {origin}/b24/legal/privacy" },
      { key: "B24_VENDOR_ADDRESS", label: "Geliştirici adresi", placeholder: "Atatürk Cad. No:1, İstanbul, Türkiye" },
      { key: "B24_SUPPORT_EMAIL", label: "Destek e-postası", placeholder: "support@xresoftware.com", help: "Pazar yeri uluslararası alan adı ister (.com gibi)." },
      { key: "B24_SUPPORT_PHONE", label: "Destek telefonu", placeholder: "+90 850 000 00 00" },
      { key: "B24_SUPPORT_HOURS", label: "Destek saatleri", placeholder: "Mon–Fri 09:00–18:00 (UTC+3), reply within 1 business day" },
      { key: "B24_ADMIN_WEBHOOK", label: "XRE bildirim webhook'u", placeholder: "https://n8n.example.com/webhook/xre-wa", help: "Yeni kurulum ve havale bildiriminde bu adrese JSON gönderilir (ör. n8n → Telegram)." },
    ],
  },
  {
    id: "google-calendar",
    title: "Google Takvim / Meet",
    description: "Toplantı linki üretimi için OAuth istemcisi.",
    fields: [
      { key: "GOOGLE_CALENDAR_CLIENT_ID", label: "İstemci ID" },
      { key: "GOOGLE_CALENDAR_CLIENT_SECRET", label: "İstemci gizli anahtarı", secret: true },
      { key: "GOOGLE_CALENDAR_REDIRECT_URI", label: "Dönüş adresi", placeholder: "https://crm.xre.com.tr/api/google-calendar/callback" },
      { key: "GOOGLE_CALENDAR_TOKEN_KEY", label: "Token şifreleme anahtarı", secret: true, help: "En az 32 karakter rastgele değer." },
    ],
  },
  {
    id: "social",
    title: "Sosyal giriş (Google, Facebook, Apple)",
    description: "Giriş ekranındaki sosyal butonları etkinleştirir. Dönüş adresi: {origin}/api/auth/social/<google|facebook|apple>/callback",
    fields: [
      { key: "GOOGLE_OAUTH_CLIENT_ID", label: "Google istemci ID" },
      { key: "GOOGLE_OAUTH_CLIENT_SECRET", label: "Google istemci gizli anahtarı", secret: true },
      { key: "FACEBOOK_APP_ID", label: "Facebook uygulama ID" },
      { key: "FACEBOOK_APP_SECRET", label: "Facebook uygulama gizli anahtarı", secret: true },
      { key: "APPLE_CLIENT_ID", label: "Apple Services ID", placeholder: "com.xre.crm.web" },
      { key: "APPLE_TEAM_ID", label: "Apple Team ID" },
      { key: "APPLE_KEY_ID", label: "Apple Key ID" },
      { key: "APPLE_PRIVATE_KEY", label: "Apple özel anahtarı (.p8)", secret: true, multiline: true, placeholder: "-----BEGIN PRIVATE KEY-----" },
    ],
  },
  {
    id: "legacy-webhooks",
    title: "Eski genel webhook",
    description: "Webhook merkezinden önceki tekil gelen/giden webhook sırları.",
    fields: [
      { key: "INBOUND_WEBHOOK_SECRET", label: "Gelen webhook sırrı", secret: true },
      { key: "OUTBOUND_WEBHOOK_SECRET", label: "Giden imza sırrı", secret: true },
    ],
  },
];

export const SETTING_KEYS = SETTING_GROUPS.flatMap((g) => g.fields.map((f) => f.key));
export const SECRET_KEYS = new Set(
  SETTING_GROUPS.flatMap((g) => g.fields.filter((f) => f.secret).map((f) => f.key)),
);

export interface SettingStatus {
  key: string;
  configured: boolean;
  source: "ui" | "env" | null;
  preview: string;
}
