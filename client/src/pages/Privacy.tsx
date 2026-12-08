import PageLayout from "@/components/PageLayout";
import { company } from "@shared/site";

export default function Privacy() {
  return (
    <PageLayout className="pb-20 pt-32">
        <div className="container max-w-4xl">
          <div className="mb-12">
            <h1 className="display-font text-4xl font-bold">Gizlilik Politikası</h1>
          </div>

          <article className="max-w-none space-y-8 leading-7 text-muted-foreground [&_h2]:text-foreground [&_strong]:text-foreground">
            <section>
              <h2 className="text-2xl font-bold mb-4">1. Giriş</h2>
              <p>
                {company.name} ("biz", "bizim" veya "Şirket"), {company.domain} web sitesinin ("Site") işletmecisidir. Bu Gizlilik Politikası, Site'yi ziyaret ettiğinizde kişisel bilgilerinizin nasıl toplandığını, kullanıldığını ve korunduğunu açıklamaktadır.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">2. Toplanan Bilgiler</h2>
              <p>Aşağıdaki şekillerde bilgi toplayabiliriz:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li><strong>Doğrudan sağladığınız bilgiler:</strong> İletişim formu, sipariş formu, hesap oluşturma sırasında</li>
                <li><strong>Otomatik olarak toplanan bilgiler:</strong> IP adresi, tarayıcı türü, ziyaret edilen sayfalar, referrer URL</li>
                <li><strong>Çerezler ve benzer teknolojiler:</strong> Kullanıcı tercihleri ve davranışı izleme</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">3. Bilgilerin Kullanımı</h2>
              <p>Topladığımız bilgileri şu amaçlarla kullanırız:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Siparişlerinizi işlemek ve teslimat sağlamak</li>
                <li>Müşteri desteği ve hizmet iyileştirme</li>
                <li>Ödeme işlemlerini gerçekleştirmek</li>
                <li>E-posta bildirimleri ve güncellemeler göndermek</li>
                <li>Site güvenliğini sağlamak</li>
                <li>Yasal yükümlülükleri yerine getirmek</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">4. Bilgilerin Korunması</h2>
              <p>
                Verilerinizin güvenliğini sağlamak için uygun teknik ve örgütsel önlemler alırız:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>SSL/TLS şifrelemesi</li>
                <li>Güvenli ödeme ağ geçitleri (PayTR)</li>
                <li>Erişim kontrolleri ve kimlik doğrulaması</li>
                <li>Düzenli güvenlik denetimleri</li>
                <li>Personel eğitimi ve farkındalık</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">5. Üçüncü Taraf Hizmetleri</h2>
              <p>
                Site'de aşağıdaki üçüncü taraf hizmetleri kullanılabilir:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li><strong>PayTR:</strong> Ödeme işlemleri için</li>
                <li><strong>Kargo Şirketleri:</strong> Teslimat için</li>
                <li>
                  <strong>OpenAI:</strong> Tasarım asistanına yazdığınız tarif ve editördeki tasarım bilgileri (ürün, ölçü,
                  renk, yazı), tasarım önerisi ve baskı görseli üretmek için OpenAI'a gönderilir. Ad, telefon, e-posta ve
                  adres bilgileriniz gönderilmez. Asistanı kullanmadan da tasarım yapıp sipariş verebilirsiniz.
                </li>
                <li><strong>Analitik Araçları:</strong> Site kullanımı analizi için</li>
              </ul>
              <p className="mt-4">
                Bu hizmetlerin gizlilik politikaları kendi sorumluluklarındadır.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">6. Çerezler</h2>
              <p>
                Site, kullanıcı deneyimini iyileştirmek için çerezler kullanır. Çerez türleri:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li><strong>Gerekli Çerezler:</strong> Site işlevselliği için</li>
                <li><strong>Analitik Çerezler:</strong> Kullanım istatistikleri için</li>
                <li><strong>Tercih Çerezleri:</strong> Kullanıcı tercihleri için</li>
              </ul>
              <p className="mt-4">
                Çerezleri tarayıcı ayarlarından kontrol edebilirsiniz.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">7. Haklarınız</h2>
              <p>
                Kişisel verileriniz hakkında aşağıdaki haklara sahipsiniz:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Verilerinize erişim talebinde bulunma</li>
                <li>Yanlış verilerin düzeltilmesini isteme</li>
                <li>Verilerinizin silinmesini isteme</li>
                <li>Veri işlemeye itiraz etme</li>
                <li>Veri taşınabilirliği</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">8. Veri Saklama</h2>
              <p>
                Kişisel verileriniz, toplama amacı için gerekli olduğu sürece saklanır. Yasal zorunluluklar dışında, verileriniz silinecektir.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">9. Çocukların Gizliliği</h2>
              <p>
                Site, 18 yaşından küçük kişilere yönelik değildir. Bilinçli olarak çocukların kişisel bilgilerini toplamayız.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">10. İletişim</h2>
              <p>
                Gizlilik hakkında sorularınız varsa, lütfen bizimle iletişime geçin:
              </p>
              <div className="mt-4 rounded-lg border border-border bg-card p-4">
                <p><strong>E-posta:</strong> {company.email}</p>
                <p><strong>Telefon:</strong> {company.phone}</p>
              </div>
            </section>

            <section>
              <h2 className="text-2xl font-bold mb-4">11. Politika Değişiklikleri</h2>
              <p>
                Bu Gizlilik Politikası, gerektiğinde güncellenebilir. Değişiklikler bu sayfada yayınlandığında yürürlüğe girer.
              </p>
            </section>
          </article>
        </div>
    </PageLayout>
  );
}
