import PageLayout from "@/components/PageLayout";
import { company } from "@shared/site";

export default function KVKK() {
  return (
    <PageLayout className="pb-20 pt-32">
        <div className="container max-w-4xl">
          <div className="mb-12">
            <h1 className="display-font text-4xl font-bold">KVKK Aydınlatma Metni</h1>
          </div>

          <article className="max-w-none space-y-8 leading-7 text-muted-foreground [&_h2]:text-foreground [&_strong]:text-foreground">
            <section>
              <h2 className="text-2xl font-bold mb-4">1. Veri Sorumlusu</h2>
              <p>
                {company.legalName} (Ömür Delibal) tarafından işletilen bu web sitesi, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında kişisel verilerinizi korumakla yükümlüdür.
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
                <li>
                  Yapay zeka hizmet sağlayıcısı (OpenAI): yalnızca tasarım asistanına yazdığınız tarif ve tasarım bilgileri
                  iletilir; kimlik ve iletişim bilgileriniz iletilmez
                </li>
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
                Bu haklarınızı kullanmak için <a href={`mailto:${company.email}`} className="font-semibold text-primary hover:underline">{company.email}</a> adresine yazabilirsiniz.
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
              <div className="mt-4 rounded-lg border border-border bg-card p-4">
                <p><strong>E-posta:</strong> {company.email}</p>
                <p><strong>Telefon:</strong> {company.phone}</p>
                <p><strong>Veri sorumlusu:</strong> Ömür Delibal – {company.legalName}</p>
                <p><strong>Adres:</strong> {company.address}</p>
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
    </PageLayout>
  );
}
