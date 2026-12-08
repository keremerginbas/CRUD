import crypto from "crypto";

export interface PayTRConfig {
  merchantId: string;
  merchantKey: string;
  merchantSalt: string;
}

export interface PayTROrderItem {
  name: string;
  price: string;
  quantity: number;
}

export interface PayTRParams {
  merchantOid: string;
  email: string;
  paymentAmount: number; // kuruş cinsinden (TL * 100)
  currency: string;
  userName: string;
  userAddress: string;
  userPhone: string;
  merchantOkUrl: string;
  merchantFailUrl: string;
  userBasket: PayTROrderItem[];
  userIp: string;
  debugOn?: number;
  testMode?: number;
  noInstallment?: number;
  maxInstallment?: number;
  timeoutLimit?: number;
  lang?: string;
}

export function generatePayTRToken(config: PayTRConfig, params: PayTRParams): string {
  const {
    merchantId,
    merchantKey,
    merchantSalt,
  } = config;

  const {
    merchantOid,
    email,
    paymentAmount,
    currency,
    userName,
    userAddress,
    userPhone,
    merchantOkUrl,
    merchantFailUrl,
    userBasket,
    userIp,
    debugOn = 0,
    testMode = 0,
    noInstallment = 0,
    maxInstallment = 0,
    timeoutLimit = 30,
    lang = "tr",
  } = params;

  const userBasketEncoded = Buffer.from(JSON.stringify(userBasket.map(item => [item.name, item.price, item.quantity]))).toString("base64");

  const hashStr = [
    merchantId,
    userIp,
    merchantOid,
    email,
    paymentAmount,
    userBasketEncoded,
    noInstallment,
    maxInstallment,
    currency,
    testMode,
    merchantSalt,
  ].join("");

  const paytrToken = crypto.createHmac("sha256", merchantKey).update(hashStr).digest("base64");

  return paytrToken;
}

export function generatePayTRPostData(config: PayTRConfig, params: PayTRParams) {
  const {
    merchantId,
    merchantKey,
    merchantSalt,
  } = config;

  const {
    merchantOid,
    email,
    paymentAmount,
    currency,
    userName,
    userAddress,
    userPhone,
    merchantOkUrl,
    merchantFailUrl,
    userBasket,
    userIp,
    debugOn = 0,
    testMode = 0,
    noInstallment = 0,
    maxInstallment = 0,
    timeoutLimit = 30,
    lang = "tr",
  } = params;

  const userBasketEncoded = Buffer.from(JSON.stringify(userBasket.map(item => [item.name, item.price, item.quantity]))).toString("base64");

  const hashStr = [
    merchantId,
    userIp,
    merchantOid,
    email,
    paymentAmount,
    userBasketEncoded,
    noInstallment,
    maxInstallment,
    currency,
    testMode,
    merchantSalt,
  ].join("");

  const paytrToken = crypto.createHmac("sha256", merchantKey).update(hashStr).digest("base64");

  return {
    merchant_id: merchantId,
    user_ip: userIp,
    merchant_oid: merchantOid,
    email,
    payment_amount: paymentAmount,
    paytr_token: paytrToken,
    user_basket: userBasketEncoded,
    debug_on: debugOn,
    test_mode: testMode,
    timeout_limit: timeoutLimit,
    no_installment: noInstallment,
    max_installment: maxInstallment,
    user_name: userName,
    user_address: userAddress,
    user_phone: userPhone,
    merchant_ok_url: merchantOkUrl,
    merchant_fail_url: merchantFailUrl,
    currency,
    lang,
  };
}

export function verifyPayTRCallback(
  config: PayTRConfig,
  merchantOid: string,
  status: string,
  totalAmount: string,
  hash: string
): boolean {
  const { merchantKey, merchantSalt } = config;
  const hashStr = merchantOid + merchantSalt + status + totalAmount;
  const expectedHash = crypto.createHmac("sha256", merchantKey).update(hashStr).digest("base64");
  return expectedHash === hash;
}
