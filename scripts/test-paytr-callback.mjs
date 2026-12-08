import 'dotenv/config';
import crypto from 'node:crypto';

const merchantKey = process.env.PAYTR_MERCHANT_KEY;
const merchantSalt = process.env.PAYTR_MERCHANT_SALT;
const callbackUrl = process.env.PAYTR_CALLBACK_TEST_URL || 'http://localhost:3000/api/paytr/callback';
const merchantOid = process.argv[2] || `TEST-${Date.now()}`;
const totalAmount = process.argv[3] || '10000';
const status = process.argv[4] || 'success';
const hashOnly = process.argv.includes('--hash-only');

if (!merchantKey || !merchantSalt) {
  console.error('PAYTR_MERCHANT_KEY ve PAYTR_MERCHANT_SALT tanımlı değil. .env dosyasını kontrol edin.');
  process.exit(1);
}

const hashStr = merchantOid + merchantSalt + status + totalAmount;
const hash = crypto.createHmac('sha256', merchantKey).update(hashStr).digest('base64');

const payload = new URLSearchParams({
  merchant_oid: merchantOid,
  status,
  total_amount: totalAmount,
  hash,
});

console.log('PayTR callback test verisi hazırlandı.');
console.log({ callbackUrl, merchantOid, status, totalAmount, hashGenerated: Boolean(hash) });

if (hashOnly) {
  console.log('Hash-only modunda HTTP isteği gönderilmedi.');
  process.exit(0);
}

const response = await fetch(callbackUrl, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: payload,
});

const body = await response.text();
console.log(`HTTP ${response.status} cevabı alındı: ${body}`);

if (response.ok && body.trim() === 'OK') {
  console.log('PayTR callback endpoint testi başarılı.');
} else {
  console.error('PayTR callback endpoint testi başarısız. Endpoint, veritabanı veya sipariş numarası kontrol edilmeli.');
  process.exit(1);
}
