const env = process.env;

export const config = {
  port: Number(env.PORT ?? 3000),
  jwtSecret: env.JWT_SECRET ?? 'dev-secret',
  dbPath: env.DB_PATH ?? './data/santral.db',
  // İlan fotoğrafları ve pazar kapak görselleri (diskte; depoya girmez). Boşsa veritabanının yanındaki media klasörü
  mediaDir: env.MEDIA_DIR ?? '',
  // Pazar verisi aktarım anahtarı (İlan5 eklentisi → POST /api/ingest/listings, Bearer). Boşsa aktarım kapalıdır
  ingestToken: env.INGEST_TOKEN ?? '',
  // Paylaşım bağlantıları ve kare kodlarda kullanılan dış adres (ör. https://santral.ornek.com.tr)
  publicUrl: env.PUBLIC_URL ?? '',
  // Önümüzdeki ters vekil sunucunun adresi (virgülle; boşsa yerel ağ adresleri güvenilir sayılır)
  trustedProxies: env.TRUSTED_PROXIES ?? '',
  timezone: env.TZ_NAME ?? 'Europe/Istanbul',
  // Tarayıcı telefonu (WebRTC): panel santrale bu WebSocket adresinden bağlanır (Hestia /ws → Asterisk :8088/ws)
  sip: {
    wsUrl: env.SIP_WS_URL ?? '',
    domain: env.SIP_DOMAIN ?? '',
  },
  // Kurumsal SMS (CORPORATESMS XML); şifre yalnızca .env'de
  sms: {
    url: env.SMS_API_URL ?? '',  // Erccell: https://gateway.erccell.com.tr/corporatesms/sendsms/
    username: env.SMS_USERNAME ?? '',
    password: env.SMS_PASSWORD ?? '',
    header: env.SMS_HEADER ?? 'XRE',
    type: env.SMS_TYPE ?? 'UC',
    // Numara biçimi: 90 (905XX..., Erccell), 0 (05XX...), 10 (5XX...)
    numberFormat: env.SMS_NUMBER_FORMAT ?? '90',
    successCodes: env.SMS_SUCCESS_CODES ?? '',
  },
  bitrix: {
    webhookUrl: env.BITRIX_WEBHOOK_URL ?? '',
    // Danışmanı Bitrix'te eşleşmeyen çağrılar bu kullanıcıya yazılır (boşsa yazılmaz)
    defaultUserId: env.BITRIX_DEFAULT_USER_ID ? Number(env.BITRIX_DEFAULT_USER_ID) : null,
  },
  // XRE CRM: müşterinin sorumlusu CRM'den sorulur, biten aramalar CRM'e yazılır (boşsa kapalı)
  crm: {
    hookUrl: env.CRM_HOOK_URL ?? '',
    timeoutMs: Number(env.CRM_TIMEOUT_MS ?? 2000),
  },
  pbx: {
    provider: env.PBX_PROVIDER ?? 'mock',
    webhookSecret: env.PBX_WEBHOOK_SECRET ?? 'dev-webhook-secret',
    logWebhooks: env.PBX_LOG_WEBHOOKS === '1',
    huntGroupDestination: env.HUNT_GROUP_DESTINATION ?? 'queue:karsilama',
    customerAnnouncement: env.CUSTOMER_ANNOUNCEMENT ?? 'danismaniniz-sizi-ariyor',
    // Gelen aramada kayıtlı müşteriye, danışmana bağlanırken çalınan anons
    callerAnnouncement: env.CALLER_ANNOUNCEMENT ?? 'satis-danismaninizi-ariyorsunuz',
    // Kayıtlı olmayan müşteri ve mesai dışı aramalar (boşsa kayıtsız müşteri de hattın sahibine gider)
    assistantDestination: env.ASSISTANT_DESTINATION ?? '',
    // 1: karşılama hattında (444/0850) "danışmanın dahili numarasını tuşlayın" anonsu. Varsayılan kapalı:
    // kayıtlı müşteri doğrudan danışmanına gider
    huntIvr: env.HUNT_IVR === '1',
    asterisk: {
      ariUrl: env.ASTERISK_ARI_URL ?? '',
      ariUser: env.ASTERISK_ARI_USER ?? '',
      ariPassword: env.ASTERISK_ARI_PASSWORD ?? '',
      trunk: env.ASTERISK_TRUNK ?? 'trunk',
      // Danışmanın cebini arayan bağlantı (operatör dahilisi tek görüşmeye izin veriyorsa ayrı dahili)
      agentTrunk: env.ASTERISK_AGENT_TRUNK || env.ASTERISK_TRUNK || 'trunk',
    },
    verimor: {
      apiKey: env.VERIMOR_API_KEY ?? '',
      baseUrl: env.VERIMOR_BASE_URL ?? 'https://api.bulutsantralim.com',
    },
  },
};
