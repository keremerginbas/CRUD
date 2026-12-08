import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { usePageSeo } from "@/hooks/usePageSeo";

export default function KVKK() {
  usePageSeo({
    title: "KVKK Aydınlatma Metni | Brandan",
    description: "Brandan'da kişisel verilerinizin korunması hakkında bilgi. KVKK kapsamında veri işleme politikamız.",
    keywords: "kvkk, kişisel veriler, gizlilik, veri koruması",
    ogTitle: "KVKK Aydınlatma Metni | Brandan",
    ogDescription: "Kişisel verilerinizin korunması hakkında bilgi.",
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="py-20">
        <div className="container max-w-4xl">
          <div className="mb-12">
            <h1 className="text-4xl font-bold mb-4">KVKK Aydınlatma Metni</h1>
            <p className="text-muted-foreground">Son güncellenme: {new Date().toLocaleDateString('tr-TR')}</p>
          </div>

          <article className="prose prose-invert max-w-none space-y-6">
            <section>
              <h2 className="text-2xl font-bold mb-4">1. Veri Sorumlusu</h2>
              <p>
                Brandan Tasarım Atölyesi (Ömür Delibal) tarafından işletilen bu web sitesi, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında kişisel verilerinizi korumakla yükümlüdür.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">2. Toplanan Kişisel Veriler</h2>
              <p>Sitemiz aracılığıyla aşağıdaki kişisel verileriniz toplanabilir:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Ad ve Soyad</li>
                <li>E-posta Adresi</li>
                <li>Telefon Numarası</li>
                <li>Teslimat Adresi</li>
                <li>Tasarım Tercihleri ve Siparişler</li>
                <li>Ödeme Bilgileri (PayTR aracılığıyla güvenli işlem)</li>
                <li>İnternet Protokolü (IP) Adresi</li>
                <li>Tarayıcı Bilgileri ve Çerezler</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">3. Kişisel Verilerin İşlenme Amacı</h2>
              <p>Toplanan kişisel verileriniz aşağıdaki amaçlarla işlenmektedir:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Sipariş alınması, işlenmesi ve teslimatı</li>
                <li>Müşteri hizmetleri ve destek sağlanması</li>
                <li>Ödeme işlemlerinin gerçekleştirilmesi</li>
                <li>Yasal yükümlülüklerin yerine getirilmesi</li>
                <li>İstatistiksel analiz ve hizmet iyileştirilmesi</li>
                <li>Pazarlama ve tanıtım faaliyetleri (rızanız dahilinde)</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">4. Verilerin Paylaşılması</h2>
              <p>
                Kişisel verileriniz, yasal zorunluluklar dışında, sizin rızanız olmaksızın üçüncü taraflarla paylaşılmaz. Ancak aşağıdaki durumlar hariçtir:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Kargo şirketleri (teslimat amacıyla)</li>
                <li>Ödeme işlemcileri (PayTR)</li>
                <li>Yasal makamlar (mahkeme kararı ile)</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">5. Veri Güvenliği</h2>
              <p>
                Kişisel verilerinizin güvenliği bizim için en önemli önceliktir. Verilerinizi korumak için:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>SSL/TLS şifrelemesi kullanılır</li>
                <li>Ödeme bilgileri PayTR aracılığıyla güvenli şekilde işlenir</li>
                <li>Erişim kontrolleri uygulanır</li>
                <li>Düzenli güvenlik denetimleri yapılır</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">6. Haklarınız</h2>
              <p>KVKK kapsamında aşağıdaki haklara sahipsiniz:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Kişisel verilerinize erişim talebinde bulunma</li>
                <li>Yanlış verilerin düzeltilmesini isteme</li>
                <li>Verilerinizin silinmesini isteme</li>
                <li>Veri işlemeye itiraz etme</li>
                <li>Veri taşınabilirliği hakkı</li>
              </ul>
              <p className="mt-4">
                Bu haklarınızı kullanmak için <strong>info@brandan.com.tr</strong> adresine yazabilirsiniz.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">7. Çerezler</h2>
              <p>
                Sitemiz, kullanıcı deneyimini iyileştirmek amacıyla çerezler kullanabilir. Çerezleri tarayıcı ayarlarından kontrol edebilirsiniz.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">8. İletişim</h2>
              <p>
                KVKK ile ilgili sorularınız veya şikayetleriniz için:
              </p>
              <div className="bg-muted p-4 rounded-lg mt-4">
                <p><strong>Email:</strong> info@brandan.com.tr</p>
                <p><strong>Telefon:</strong> +90 541 866 3030</p>
                <p><strong>Adres:</strong> Ömür Delibal - Brandan Tasarım Atölyesi</p>
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">9. Politika Değişiklikleri</h2>
              <p>
                Bu KVKK Aydınlatma Metni, gerektiğinde güncellenebilir. Değişiklikler bu sayfada yayınlandığında yürürlüğe girer.
              </p>
            </section>
          </article>
        </div>
      </main>
      <Footer />
    </div>
  );
}
