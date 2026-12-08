import { describe, expect, it, vi } from "vitest";

vi.mock("./_core/env", () => ({ ENV: { siteUrl: "https://brandan.com.tr", smtp: { host: "", port: 465, user: "", pass: "", from: "", notifyTo: "" } } }));

import { buildOrderConfirmation, buildOrderShipped, buildPaymentReceived } from "./customerMail";

const order = {
  orderNumber: "BCTEST123",
  customerName: "Ayşe Yılmaz",
  customerEmail: "ayse@ornek.com",
  totalAmount: 3360,
  items: [{ productName: "Reklam Brandası", width: 4, height: 3, quantity: 2, material: "Dijital baskı PVC", customText: "KAHVE <b>DURAĞI</b>", totalPrice: 3360 }],
};

describe("müşteri e-postaları", () => {
  it("sipariş onayı müşteriye gider; numarayı, kalemleri, tutarı ve takip bağlantısını içerir", () => {
    const mail = buildOrderConfirmation(order, "manual");
    expect(mail.to).toBe("ayse@ornek.com");
    expect(mail.subject).toBe("Siparişiniz alındı: BCTEST123");
    for (const body of [mail.text, mail.html!]) {
      expect(body).toContain("BCTEST123");
      expect(body).toContain("Reklam Brandası");
      expect(body).toContain("3.360 ₺");
      expect(body).toContain("https://brandan.com.tr/siparis/BCTEST123");
      expect(body).toContain("Ayşe");
    }
    expect(mail.text).toContain("4 × 3 m, 2 adet");
  });

  it("ödeme türüne göre doğru sonraki adımı söyler", () => {
    expect(buildOrderConfirmation(order, "manual").text).toContain("sizinle iletişime geçeceğiz");
    expect(buildOrderConfirmation(order, "paytr").text).toContain("Ödemeniz onaylandığında");
  });

  it("müşterinin yazdığı metni HTML'de kaçırır", () => {
    const html = buildOrderConfirmation(order, "manual").html!;
    expect(html).toContain("KAHVE &lt;b&gt;DURAĞI&lt;/b&gt;");
    expect(html).not.toContain("<b>DURAĞI</b>");
  });

  it("ödeme alındı postası tutarı içerir", () => {
    const mail = buildPaymentReceived(order);
    expect(mail.subject).toBe("Ödemeniz alındı: BCTEST123");
    expect(mail.text).toContain("3.360 ₺");
  });

  it("kargo postası takip numarasını varsa gösterir, yoksa göstermez", () => {
    expect(buildOrderShipped(order, "TR123456").text).toContain("Kargo takip numarası: TR123456");
    expect(buildOrderShipped(order, "TR123456").html).toContain("TR123456");
    expect(buildOrderShipped(order, null).text).not.toContain("takip numarası");
    expect(buildOrderShipped(order, "  ").text).not.toContain("takip numarası");
  });
});
