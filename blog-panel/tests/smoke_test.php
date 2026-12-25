<?php
declare(strict_types=1);

/**
 * Uçtan uca duman testi (ağ gerektirmez):
 *   php tests/smoke_test.php
 * Geçici SQLite veritabanı + sahte n8n sunucusu + static_local yayın.
 */
$tmp = sys_get_temp_dir() . '/blogpanel-test-' . bin2hex(random_bytes(4));
mkdir($tmp . '/docroot', 0777, true);
putenv("BLOG_PANEL_CONFIG=$tmp/config.php");
$root = dirname(__DIR__);

function check(bool $cond, string $label): void
{
    echo ($cond ? "  ✓ " : "  ✗ ") . $label . "\n";
    if (!$cond) {
        exit(1);
    }
}

// 1) Kurulum
passthru(sprintf('php %s/install.php --driver=sqlite --path=%s --admin=admin --password=%s --base_url=%s',
    escapeshellarg($root), escapeshellarg("$tmp/db.sqlite"), escapeshellarg('cok-gizli-sifre'), escapeshellarg('http://panel.test')), $code);
check($code === 0 && is_file("$tmp/config.php"), 'install.php config ve tabloları oluşturdu');

require $root . '/app/bootstrap.php';

use BlogPanel\App;
use BlogPanel\Database;
use BlogPanel\DomainService;
use BlogPanel\JobService;
use BlogPanel\Publisher\StaticPublisher;
use BlogPanel\Scheduler;

// 2) Sahte n8n sunucusu: gelen isteği dosyaya yazar
file_put_contents("$tmp/n8n.php", '<?php file_put_contents(__DIR__ . "/n8n-last.json", json_encode(["secret" => $_SERVER["HTTP_X_BLOG_PANEL_SECRET"] ?? "", "body" => json_decode(file_get_contents("php://input"), true)])); echo "{\"message\":\"Workflow was started\"}";');
$port = random_int(20000, 40000);
$server = proc_open(['php', '-S', "127.0.0.1:$port", "$tmp/n8n.php"], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
usleep(400000);

$s = App::settings();
$s->set('n8n_webhook_url', "http://127.0.0.1:$port/webhook/blog-panel-generate");
check(strlen($s->get('n8n_secret')) === 48, 'n8n gizli anahtarı üretildi ve şifreli saklanıyor');
check(in_array(substr((string) App::db()->value("SELECT value FROM settings WHERE name='n8n_secret'"), 0, 4), ['enc:', 'gcm:'], true), 'gizli anahtar veritabanında şifreli');

// 3) Domain ekle ve aktifleştir
$now = Database::now();
$id = App::db()->insert('domains', [
    'domain' => 'ornek-tekstil.com', 'docroot' => "$tmp/docroot", 'publish_method' => 'static_local', 'niche' => 'Otel tekstili',
    'language' => 'tr', 'post_interval_days' => 3, 'publish_hour' => 10, 'created_at' => $now, 'updated_at' => $now,
]);
DomainService::activate(DomainService::find($id));
$d = DomainService::find($id);
check((int) $d['is_active'] === 1 && strtotime($d['next_post_at']) > time(), 'domain aktif, ilk paylaşım ileri tarihe planlandı: ' . $d['next_post_at']);

// 4) Vakti gelmiş gibi yapıp zamanlayıcıyı çalıştır
App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60)], 'id = :id', ['id' => $id]);
$r = Scheduler::run();
check($r['triggered'] === 1, 'zamanlayıcı 1 iş tetikledi');
$sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
check($sent['secret'] === $s->get('n8n_secret'), 'n8n isteğinde X-Blog-Panel-Secret başlığı doğru');
check($sent['body']['domain']['domain'] === 'ornek-tekstil.com' && $sent['body']['callback_url'] === 'http://panel.test/api/callback.php', 'payload domain ve callback adresini içeriyor');
$r2 = Scheduler::run();
check($r2['triggered'] === 0, 'açık iş varken aynı domain tekrar tetiklenmiyor');

// 5) n8n'in döndüreceği makaleyi simüle et
$para = str_repeat('Otel nevresim takımı seçerken kumaş gramajı, iplik sayısı ve yıkama dayanımı birlikte değerlendirilmelidir. ', 12);
$article = [
    'title' => 'Otel Nevresim Takımı Seçerken Dikkat Edilmesi Gereken 7 Nokta',
    'slug' => 'otel-nevresim-takimi-secimi',
    'meta_title' => 'Otel Nevresim Takımı Seçimi: 7 Kritik Nokta (2026 Rehberi)',
    'meta_description' => 'Otel nevresim takımı seçerken kumaş, iplik sayısı, dayanıklılık ve maliyeti nasıl değerlendirirsiniz? Uzman rehberimizle doğru tercihi hemen yapın.',
    'focus_keyword' => 'otel nevresim takımı',
    'secondary_keywords' => ['otel tekstili', 'pamuklu saten'],
    'excerpt' => 'Doğru otel nevresim takımı misafir memnuniyetini ve çamaşırhane maliyetini doğrudan etkiler.',
    'content_html' => "<p>Doğru otel nevresim takımı, misafir deneyiminin temelidir. $para</p><h2>Kumaş türü</h2><p>$para</p><script>alert(1)</script>"
        . "<h2>İplik sayısı</h2><p onclick=\"x()\">$para</p><h2>Dayanıklılık</h2><p>$para <a href=\"javascript:alert(1)\">kötü</a> <a href=\"https://ornek-tekstil.com/iletisim\">iletişim</a></p>",
    'faq' => [
        ['question' => 'Soru 1?', 'answer' => 'Cevap 1.'], ['question' => 'Soru 2?', 'answer' => 'Cevap 2.'], ['question' => 'Soru 3?', 'answer' => 'Cevap 3.'],
    ],
    'tags' => ['otel tekstili', 'nevresim'],
];
$res = JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success', 'article' => $article]);
check($res['ok'] === true, 'callback işlendi, yazı yayınlandı: ' . ($res['url'] ?? $res['message'] ?? ''));
check($res['url'] === 'https://ornek-tekstil.com/blog/otel-nevresim-takimi-secimi', 'statik yazı URL\'si doğru');
echo "    SEO puanı: {$res['seo_score']}\n";

$html = (string) file_get_contents("$tmp/docroot/blog/otel-nevresim-takimi-secimi.html");
check($html !== '' && str_contains($html, '<link rel="canonical" href="https://ornek-tekstil.com/blog/otel-nevresim-takimi-secimi">'), 'yazı sayfası canonical etiketiyle oluşturuldu');
check(str_contains($html, '"@type":"FAQPage"') && str_contains($html, '"@type":"BlogPosting"'), 'JSON-LD (BlogPosting + FAQPage) mevcut');
check(!str_contains($html, 'alert(1)') && !str_contains($html, 'onclick'), 'zararlı HTML temizlendi');
check(str_contains((string) file_get_contents("$tmp/docroot/blog/sitemap.xml"), '<loc>https://ornek-tekstil.com/blog/otel-nevresim-takimi-secimi</loc>'), 'sitemap.xml güncellendi');
check(str_contains((string) file_get_contents("$tmp/docroot/blog/index.html"), 'Otel Nevresim Takımı Seçerken'), 'blog/index.html güncellendi');
check(is_file("$tmp/docroot/blog/feed.xml") && is_file("$tmp/docroot/blog/.htaccess"), 'feed.xml ve .htaccess yazıldı');

$d = DomainService::find($id);
$expectedDay = date('Y-m-d', strtotime('+3 days'));
check(str_starts_with((string) $d['next_post_at'], $expectedDay), "sonraki paylaşım 3 gün sonraya planlandı ({$d['next_post_at']})");

// 6) Aynı callback tekrar gelirse (n8n retry) ikinci yazı oluşmamalı
try {
    JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success', 'article' => $article]);
    check(false, 'tekrar eden callback reddedildi');
} catch (BlogPanel\CallbackException $e) {
    check($e->getCode() === 409, 'tekrar eden callback 409 ile reddedildi');
}

// 7) Hata akışı: AI hatası -> iş başarısız, kısa süre sonra tekrar denenir
App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60)], 'id = :id', ['id' => $id]);
Scheduler::run();
$sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
$res = JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'error', 'error' => 'Claude overloaded']);
$d = DomainService::find($id);
check($res['ok'] === false && (int) $d['fail_count'] === 1 && strtotime($d['next_post_at']) < time() + 3 * 3600, 'AI hatasında iş başarısız sayıldı ve 2 saat içinde tekrar denenecek');
check(in_array('Otel Nevresim Takımı Seçerken Dikkat Edilmesi Gereken 7 Nokta', $sent['body']['recent_titles'], true), 'sonraki istekte önceki başlıklar AI\'ya gönderiliyor (tekrar önleme)');

// 8) Slug tekrarında benzersiz slug
App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60)], 'id = :id', ['id' => $id]);
Scheduler::run();
$sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
$res = JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success', 'article' => $article]);
check(str_ends_with($res['url'], 'otel-nevresim-takimi-secimi-2'), 'aynı slug gelince -2 eklendi');
check(substr_count((string) file_get_contents("$tmp/docroot/blog/sitemap.xml"), '<url>') === 3, 'sitemap 2 yazı + blog ana sayfasını içeriyor');

// 9) Mevcut (panel dışı) blog klasörü korunmalı
mkdir("$tmp/docroot2/blog", 0777, true);
file_put_contents("$tmp/docroot2/blog/index.html", '<html>eski blog</html>');
$id2 = App::db()->insert('domains', [
    'domain' => 'eski-blog.com', 'docroot' => "$tmp/docroot2", 'publish_method' => 'static_local', 'static_dir' => 'blog',
    'language' => 'tr', 'post_interval_days' => 3, 'publish_hour' => 10, 'created_at' => $now, 'updated_at' => $now,
]);
$d2 = DomainService::find($id2);
try {
    BlogPanel\Publisher\PublisherFactory::for($d2)->test($d2);
    check(false, 'mevcut blog klasöründe test reddedildi');
} catch (RuntimeException $e) {
    check(str_contains($e->getMessage(), 'index.html') && !is_file("$tmp/docroot2/blog/.blogpanel-test.txt"), 'mevcut blog klasöründe test hiçbir şey yazmadan uyardı');
}
App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60), 'is_active' => 1], 'id = :id', ['id' => $id2]);
App::db()->update('domains', ['is_active' => 0], 'id = :id', ['id' => $id]);
Scheduler::run();
$sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
$res = JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success', 'article' => $article]);
check($res['ok'] === false && file_get_contents("$tmp/docroot2/blog/index.html") === '<html>eski blog</html>' && count(glob("$tmp/docroot2/blog/*")) === 1, 'yayın da reddedildi, eski blog dosyaları olduğu gibi duruyor');
App::db()->update('domains', ['static_dir' => 'makaleler'], 'id = :id', ['id' => $id2]);
$d2 = DomainService::find($id2);
check(str_contains(BlogPanel\Publisher\PublisherFactory::for($d2)->test($d2), 'makaleler'), 'farklı klasörde (makaleler) yazma testi geçti');
check(str_contains((string) file_get_contents("$tmp/docroot/blog/index.html"), StaticPublisher::MARKER), 'panelin ürettiği dosyalar işaretli (sonraki yayınlarda üzerine yazılabilir)');

// 10) Site şablonu: yazı sitenin kendi tasarımıyla /blog/ altına, kart rehber.html'e
$root3 = "$tmp/docroot3";
mkdir("$root3/blog", 0777, true);
file_put_contents("$root3/blog/llm-bilgi-tabani-rag.html", '<html>mevcut yazı</html>');
file_put_contents("$root3/blog/_sablon-yazi.html", "<!doctype html><html lang=\"tr\"><head><title>{{meta_title}}</title><meta name=\"description\" content=\"{{meta_description}}\"><link rel=\"canonical\" href=\"{{url}}\">{{jsonld}}</head>"
    . "<body><header class=\"site-header\">XRE MENÜ</header><article><h1>{{title}}</h1><time datetime=\"{{date_iso}}\">{{date_long}}</time>{{content}}{{faq}}</article><footer>XRE FOOTER</footer></body></html>");
file_put_contents("$root3/blog/_sablon-kart.html", '<article class="article-card"><a href="{{relative_url}}">{{title}}</a><p>{{excerpt}}</p></article>');
$rehber = "<html><body><div class=\"articles-grid\">\n<!-- blog-panel:liste -->\n<article class=\"article-card\"><a href=\"blog/llm-bilgi-tabani-rag.html\">LLM</a></article></div></body></html>";
file_put_contents("$root3/rehber.html", $rehber);
file_put_contents("$root3/sitemap.xml", "<?xml version=\"1.0\"?>\n<urlset>\n  <url><loc>https://site3.com/</loc></url>\n</urlset>\n");
file_put_contents("$root3/rss.xml", "<?xml version=\"1.0\"?><rss><channel><title>x</title><item><title>eski</title></item></channel></rss>");
BlogPanel\Schema::migrate(App::db());
BlogPanel\Schema::migrate(App::db());
$id3 = App::db()->insert('domains', [
    'domain' => 'site3.com', 'docroot' => $root3, 'publish_method' => 'static_local', 'static_dir' => 'blog', 'list_page' => 'rehber.html',
    'language' => 'tr', 'post_interval_days' => 3, 'publish_hour' => 10, 'created_at' => $now, 'updated_at' => $now,
]);
$d3 = DomainService::find($id3);
check(str_contains(BlogPanel\Publisher\PublisherFactory::for($d3)->test($d3), 'liste sayfası hazır'), 'site şablonu ve liste sayfası testte tanındı');
App::db()->update('domains', ['is_active' => 0], 'id = :id', ['id' => $id2]);
App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60), 'is_active' => 1], 'id = :id', ['id' => $id3]);
Scheduler::run();
$sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
$res = JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success', 'article' => $article]);
check($res['ok'] === true && $res['url'] === 'https://site3.com/blog/otel-nevresim-takimi-secimi.html', 'yazı sitenin /blog/ klasörüne .html olarak yayınlandı');
$page = (string) file_get_contents("$root3/blog/otel-nevresim-takimi-secimi.html");
check(str_contains($page, 'XRE MENÜ') && str_contains($page, 'XRE FOOTER') && str_contains($page, '<h1>Otel Nevresim Takımı Seçerken') && preg_match('~<time datetime="\\d{4}-\\d{2}-\\d{2}T[^"]+">\\d{1,2} \\p{L}+ \\d{4}</time>~u', $page), 'sayfa sitenin şablonuyla (menü/footer) üretildi, Türkçe karakterler sağlam');
check(str_contains($page, '"@type":"BlogPosting"') && str_contains($page, 'href="https://site3.com/blog/otel-nevresim-takimi-secimi.html"') && str_contains($page, StaticPublisher::MARKER) && !str_contains($page, '{{'), 'canonical, JSON-LD ve işaret eklendi; boş yer tutucu kalmadı');
$reh = (string) file_get_contents("$root3/rehber.html");
check(strpos($reh, 'otel-nevresim-takimi-secimi.html') > strpos($reh, '<!-- blog-panel:liste -->') && strpos($reh, 'otel-nevresim') < strpos($reh, 'llm-bilgi-tabani-rag'), 'rehber.html listesine yeni kart en üste eklendi, eski kartlar duruyor');
check(file_get_contents("$root3/blog/llm-bilgi-tabani-rag.html") === '<html>mevcut yazı</html>' && !is_file("$root3/blog/index.html") && !is_file("$root3/blog/.htaccess"), 'sitenin mevcut blog dosyalarına dokunulmadı');
check(substr_count((string) file_get_contents("$root3/sitemap.xml"), 'otel-nevresim-takimi-secimi.html') === 1 && str_contains((string) file_get_contents("$root3/rss.xml"), '<title>Otel Nevresim'), 'sitemap.xml ve rss.xml güncellendi');
file_put_contents("$root3/rehber.html", str_replace('<!-- blog-panel:liste -->', '', $reh));
App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60)], 'id = :id', ['id' => $id3]);
Scheduler::run();
$sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
$before = glob("$root3/blog/*");
$res = JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success', 'article' => ['title' => 'Başka yazı'] + $article]);
check($res['ok'] === false && str_contains($res['message'], 'blog-panel:liste') && glob("$root3/blog/*") === $before, 'liste işareti silinirse yazı yayınlanmadı, hiçbir dosya yazılmadı');

// 11) Siteden kaldır: site şablonu (dosya elle silinmiş olsa bile kart/sitemap/rss temizlenir)
file_put_contents("$root3/rehber.html", $reh);
$sitePost = App::db()->one("SELECT * FROM posts WHERE domain_id = ? AND status = 'published'", [$id3]);
$d3 = DomainService::find($id3);
unlink("$root3/blog/" . basename((string) parse_url($sitePost['remote_url'], PHP_URL_PATH)));
$msg = BlogPanel\Publisher\PublisherFactory::for($d3)->unpublish($d3, $sitePost, []);
$reh2 = (string) file_get_contents("$root3/rehber.html");
check(!str_contains($reh2, 'otel-nevresim-takimi-secimi.html') && str_contains($reh2, 'llm-bilgi-tabani-rag.html') && str_contains($reh2, '<!-- blog-panel:liste -->'), 'kaldırınca rehber.html kartı silindi, diğer kartlar ve işaret duruyor');
check(!str_contains((string) file_get_contents("$root3/sitemap.xml"), 'otel-nevresim') && str_contains((string) file_get_contents("$root3/sitemap.xml"), 'https://site3.com/') && !str_contains((string) file_get_contents("$root3/rss.xml"), 'otel-nevresim') && str_contains((string) file_get_contents("$root3/rss.xml"), 'eski'), 'sitemap ve rss kaydı temizlendi, eskiler duruyor');
check(str_contains($msg, 'zaten yoktu') && is_file("$root3/blog/llm-bilgi-tabani-rag.html"), 'dosya önceden silinmişse de temizlik yapıldı: ' . $msg);
try {
    BlogPanel\Publisher\PublisherFactory::for($d3)->unpublish($d3, ['remote_url' => 'https://site3.com/blog/llm-bilgi-tabani-rag.html'] + $sitePost, []);
    check(false, 'panel dışı dosya silinmedi');
} catch (RuntimeException $e) {
    check(is_file("$root3/blog/llm-bilgi-tabani-rag.html"), 'panelin oluşturmadığı yazı silinmeye çalışılınca reddedildi');
}
// Panel şablonu: iki yazıdan biri kaldırılınca liste yeniden üretilir
$panelPosts = App::db()->all("SELECT * FROM posts WHERE domain_id = ? AND status = 'published' ORDER BY id", [$id]);
$d1 = DomainService::find($id);
$msg = BlogPanel\Publisher\PublisherFactory::for($d1)->unpublish($d1, $panelPosts[0], [$panelPosts[1]]);
check(!is_file("$tmp/docroot/blog/{$panelPosts[0]['slug']}.html") && is_file("$tmp/docroot/blog/{$panelPosts[1]['slug']}.html") && !str_contains((string) file_get_contents("$tmp/docroot/blog/index.html"), '"' . $panelPosts[0]['slug'] . '"') && substr_count((string) file_get_contents("$tmp/docroot/blog/sitemap.xml"), '<url>') === 2, 'panel şablonunda yazı silindi, liste ve sitemap kalan yazıyla yenilendi');
$msg = BlogPanel\Publisher\PublisherFactory::for($d1)->unpublish($d1, $panelPosts[1], []);
check(!is_file("$tmp/docroot/blog/index.html") && !is_file("$tmp/docroot/blog/.htaccess"), 'son yazı da kaldırılınca panel dosyaları temizlendi');

// 12) Öne çıkan görsel: site şablonu + panel şablonu, geçersiz görsel yazıyı engellemez
$im = imagecreatetruecolor(1536, 1024);
imagefill($im, 0, 0, imagecolorallocate($im, 33, 92, 243));
ob_start(); imagewebp($im, null, 80); $webp = (string) ob_get_clean();
file_put_contents("$root3/blog/_sablon-yazi.html", (string) file_get_contents("$root3/blog/_sablon-yazi.html") . '{{#image}}<meta property="og:image" content="{{image_url}}"><img class="kapak" src="{{image_url}}" alt="{{image_alt}}" width="{{image_width}}" height="{{image_height}}">{{/image}}{{^image}}<meta property="og:image" content="/logo.png">{{/image}}');
file_put_contents("$root3/blog/_sablon-kart.html", '<article class="article-card">{{#image}}<a class="article-art" href="/{{relative_url}}"><img src="{{image_url}}" alt="{{image_alt}}"></a>{{/image}}{{^image}}<div class="article-art"><span>{x}</span></div>{{/image}}<h3>{{title}}</h3><a href="/{{relative_url}}">oku</a></article>');
$runJob = function (int $domainId, array $extra) use ($tmp, $article) {
    App::db()->update('domains', ['next_post_at' => date('Y-m-d H:i:s', time() - 60), 'is_active' => 1], 'id = :id', ['id' => $domainId]);
    Scheduler::run();
    $sent = json_decode((string) file_get_contents("$tmp/n8n-last.json"), true);
    return JobService::handleCallback(['job_id' => $sent['body']['job_id'], 'token' => $sent['body']['token'], 'status' => 'success'] + $extra);
};
App::db()->update('domains', ['is_active' => 0], 'id > 0');
$res = $runJob($id3, ['article' => ['title' => 'Görselli yazı', 'slug' => 'gorselli-yazi', 'image_alt' => 'yedek alt'] + $article, 'image' => ['b64' => base64_encode($webp), 'alt' => 'Otel nevresim takımı seçimi için kumaş örnekleri']]);
check($res['ok'] && $res['image_url'] === 'https://site3.com/blog/img/gorselli-yazi.webp' && file_get_contents("$root3/blog/img/gorselli-yazi.webp") === $webp, 'görsel bozulmadan blog/img/gorselli-yazi.webp olarak yüklendi');
$page = (string) file_get_contents("$root3/blog/gorselli-yazi.html");
check(str_contains($page, '<img class="kapak" src="https://site3.com/blog/img/gorselli-yazi.webp" alt="Otel nevresim takımı seçimi için kumaş örnekleri" width="1536" height="1024">') && !str_contains($page, '/logo.png') && str_contains($page, '"image":{"@type":"ImageObject"'), 'sayfada kapak (alt/width/height), og:image ve JSON-LD görseli var');
check(str_contains((string) file_get_contents("$root3/rehber.html"), '<a class="article-art" href="/blog/gorselli-yazi.html"><img src="https://site3.com/blog/img/gorselli-yazi.webp"'), 'rehber.html kartı görselli');
$row = App::db()->one("SELECT * FROM posts WHERE slug = 'gorselli-yazi'");
check($row['image_alt'] === 'Otel nevresim takımı seçimi için kumaş örnekleri' && str_contains((string) $row['seo_report'], 'Öne çıkan görsel'), 'görsel adresi/alt metni kaydedildi, SEO kontrolüne girdi');
$res = $runJob($id3, ['article' => ['title' => 'Bozuk görselli yazı', 'slug' => 'bozuk-gorsel'] + $article, 'image' => ['b64' => base64_encode('bu bir resim değil'), 'alt' => 'x']]);
$page = (string) file_get_contents("$root3/blog/bozuk-gorsel.html");
check($res['ok'] && empty($res['image_url']) && str_contains($page, '/logo.png') && !str_contains($page, '{{'), 'geçersiz görsel yazıyı engellemedi; görselsiz şablon bölümü kullanıldı');
$d3 = DomainService::find($id3);
BlogPanel\Publisher\PublisherFactory::for($d3)->unpublish($d3, $row, []);
check(!is_file("$root3/blog/img/gorselli-yazi.webp") && !is_file("$root3/blog/gorselli-yazi.html"), 'siteden kaldırınca görsel de silindi');
$res = $runJob($id, ['article' => ['title' => 'Panel şablonlu görsel', 'slug' => 'panel-gorsel'] + $article, 'image' => ['b64' => base64_encode($webp), 'alt' => 'Kapak alt metni']]);
$page = (string) file_get_contents("$tmp/docroot/blog/panel-gorsel.html");
check($res['ok'] && is_file("$tmp/docroot/blog/img/panel-gorsel.webp") && str_contains($page, 'property="og:image" content="https://ornek-tekstil.com/blog/img/panel-gorsel.webp"') && str_contains($page, 'alt="Kapak alt metni" width="1536" height="1024"'), 'panel şablonunda da kapak görseli ve og:image var');

// 13) Eski şablonla görselsiz çıkan yazı, şablon güncellenip "yeniden oluştur" ile görselli olur
file_put_contents("$root3/blog/_sablon-yazi.html", "<html><head><title>{{meta_title}}</title></head><body><h1>{{title}}</h1>{{content}}</body></html>");
file_put_contents("$root3/blog/_sablon-kart.html", '<article class="article-card"><div class="article-art"><span>{x}</span></div><h3>{{title}}</h3><a href="/{{relative_url}}">oku</a></article>');
$res = $runJob($id3, ['article' => ['title' => 'Eski şablonlu yazı', 'slug' => 'eski-sablon'] + $article, 'image' => ['b64' => base64_encode($webp), 'alt' => 'Kapak alt']]);
check($res['ok'] && is_file("$root3/blog/img/eski-sablon.webp") && !str_contains((string) file_get_contents("$root3/blog/eski-sablon.html"), 'eski-sablon.webp'), 'eski şablonda görsel yüklendi ama sayfada yok (sizin durumunuz)');
file_put_contents("$root3/blog/_sablon-yazi.html", "<html><head><title>{{meta_title}}</title>{{#image}}<meta property=\"og:image\" content=\"{{image_url}}\">{{/image}}</head><body><h1>{{title}}</h1>{{#image}}<figure class=\"article-cover\"><img src=\"{{image_url}}\" alt=\"{{image_alt}}\" width=\"{{image_width}}\" height=\"{{image_height}}\"></figure>{{/image}}{{content}}</body></html>");
file_put_contents("$root3/blog/_sablon-kart.html", '<article class="article-card">{{#image}}<a class="article-art" href="/{{relative_url}}"><img src="{{image_url}}" alt="{{image_alt}}"></a>{{/image}}{{^image}}<div class="article-art"><span>{x}</span></div>{{/image}}<h3>{{title}}</h3><a href="/{{relative_url}}">oku</a></article>');
$row = App::db()->one("SELECT * FROM posts WHERE slug = 'eski-sablon'");
$before = (string) file_get_contents("$root3/rehber.html");
$msg = BlogPanel\Publisher\PublisherFactory::for(DomainService::find($id3))->rebuild(DomainService::find($id3), JobService::rowToPost($row), []);
$page = (string) file_get_contents("$root3/blog/eski-sablon.html");
$reh = (string) file_get_contents("$root3/rehber.html");
check(str_contains($page, '<figure class="article-cover"><img src="https://site3.com/blog/img/eski-sablon.webp" alt="Kapak alt" width="1536" height="1024">') && str_contains($page, 'og:image') && str_contains($page, StaticPublisher::MARKER), 'yeniden oluşturunca sayfada kapak görseli ve og:image çıktı');
$cardAt = static fn (string $h) => strrpos(substr($h, 0, (int) strpos($h, 'eski-sablon.html')), '<article');
check(substr_count($reh, '<article') === substr_count($before, '<article') && $cardAt($reh) === $cardAt($before)
    && str_contains($reh, '<img src="https://site3.com/blog/img/eski-sablon.webp"') && !str_contains(substr($reh, (int) $cardAt($reh), (int) strpos($reh, '</article>', (int) $cardAt($reh)) - (int) $cardAt($reh)), '{x}'), 'rehber.html kartı aynı yerde görselli kartla değişti, kopya oluşmadı: ' . $msg);

// 14) Klasör başına yazı (/blog/{slug}/index.html), <a> kartı ve kaldırma
file_put_contents("$root3/blog/_sablon-yazi.html", "<!-- blog-panel:klasor --><html><head><link rel=\"canonical\" href=\"{{url}}\"></head><body><h1>{{title}}</h1>{{#image}}<img src=\"{{image_url}}\">{{/image}}{{content}}{{related}}</body></html>");
file_put_contents("$root3/blog/_sablon-kart.html", '<a class="post-card" href="/{{relative_url}}"><h3>{{title}}</h3></a>');
mkdir("$root3/blog/el-yapimi-yazi");
file_put_contents("$root3/blog/el-yapimi-yazi/index.html", '<html>elle yazılmış</html>');
$res = $runJob($id3, ['article' => ['title' => 'Klasörlü yazı', 'slug' => 'klasorlu-yazi'] + $article, 'image' => ['b64' => base64_encode($webp), 'alt' => 'Kapak']]);
$page = (string) @file_get_contents("$root3/blog/klasorlu-yazi/index.html");
$reh = (string) file_get_contents("$root3/rehber.html");
check($res['ok'] && $res['url'] === 'https://site3.com/blog/klasorlu-yazi/' && str_contains($page, 'href="https://site3.com/blog/klasorlu-yazi/"') && !str_contains($page, 'blog-panel:klasor') && str_contains($page, StaticPublisher::MARKER)
    && str_contains($page, 'blog/img/klasorlu-yazi.webp') && str_contains($page, 'href="/blog/eski-sablon/"'), 'yazı blog/klasorlu-yazi/index.html olarak yazıldı, adres /blog/klasorlu-yazi/');
check(str_contains($reh, '<!-- blog-panel:kart blog/klasorlu-yazi/ --><a class="post-card" href="/blog/klasorlu-yazi/">') && str_contains((string) file_get_contents("$root3/sitemap.xml"), '<loc>https://site3.com/blog/klasorlu-yazi/</loc>'), 'liste kartı işaretli eklendi, sitemap güncellendi');
$res = $runJob($id3, ['article' => ['title' => 'Elle yazılmış', 'slug' => 'el-yapimi-yazi'] + $article]);
check(!$res['ok'] && file_get_contents("$root3/blog/el-yapimi-yazi/index.html") === '<html>elle yazılmış</html>', 'panel dışı klasördeki index.html ezilmedi');
$row = App::db()->one("SELECT * FROM posts WHERE slug = 'klasorlu-yazi'");
$d3 = DomainService::find($id3);
$msg = BlogPanel\Publisher\PublisherFactory::for($d3)->rebuild($d3, JobService::rowToPost($row), []);
$reh2 = (string) file_get_contents("$root3/rehber.html");
check(substr_count($reh2, 'href="/blog/klasorlu-yazi/"') === 1 && is_file("$root3/blog/klasorlu-yazi/index.html"), 'klasörlü yazı yeniden oluşturuldu, kart kopyalanmadı: ' . $msg);
$msg = BlogPanel\Publisher\PublisherFactory::for($d3)->unpublish($d3, $row, []);
check(!is_file("$root3/blog/klasorlu-yazi/index.html") && !str_contains((string) file_get_contents("$root3/rehber.html"), 'klasorlu-yazi') && !str_contains((string) file_get_contents("$root3/sitemap.xml"), 'klasorlu-yazi/') && !is_file("$root3/blog/img/klasorlu-yazi.webp"), 'klasörlü yazı kaldırıldı (sayfa, kart, sitemap, görsel): ' . $msg);

// 15) Footer blog sütunu: ilk yazıda açılır, her yazıyla güncellenir, yazı kalmayınca kalkar
$region = StaticPublisher::FOOTER_START . StaticPublisher::FOOTER_END;
file_put_contents("$root3/blog/_sablon-yazi.html", "<!-- blog-panel:klasor --><html><head><title>{{title}}</title></head><body><h1>{{title}}</h1>{{content}}<footer><div class=\"footer-cols\">$region</div></footer></body></html>");
file_put_contents("$root3/blog/_sablon-footer.html", '<div class="footer-blog"><h2>Blog</h2><ul>{{links}}<li><a href="{{list_url}}">Tüm yazılar</a></li></ul></div>');
file_put_contents("$root3/blog/_footer-sayfalar.txt", "# footer'ı olan sayfalar\nindex.html\n/hakkimizda/index.html\nyok/index.html\n");
@mkdir("$root3/hakkimizda");
foreach (['index.html', 'hakkimizda/index.html'] as $f) {
    file_put_contents("$root3/$f", "<html><body><footer><div class=\"footer-cols\"><div><h2>Keşfet</h2></div>\n$region\n</div></footer></body></html>");
}
file_put_contents("$root3/rehber.html", str_replace('</body>', "<footer>$region</footer></body>", (string) file_get_contents("$root3/rehber.html")));
$d3 = DomainService::find($id3);
$msg = BlogPanel\Publisher\PublisherFactory::for($d3)->test($d3);
check(str_contains($msg, 'footer blog sütunu: 3/4 sayfa hazır') && str_contains($msg, 'yok/index.html'), 'yayın testi footer sayfalarını raporladı: ' . $msg);
$res = $runJob($id3, ['article' => ['title' => 'Footer yazısı bir', 'slug' => 'footer-yazisi-bir'] + $article]);
$home = (string) file_get_contents("$root3/index.html");
check($res['ok'] && str_contains($home, '<h2>Blog</h2>') && str_contains($home, '<li><a href="/blog/footer-yazisi-bir/">Footer yazısı bir</a></li>')
    && str_contains($home, 'href="/blog/eski-sablon.html"') && str_contains($home, '<a href="/rehber.html">Tüm yazılar</a>') && str_contains($home, '<h2>Keşfet</h2>'), 'ilk yazıyla footer\'da Blog sütunu açıldı (yeni ve eski yazılar, tüm yazılar linki)');
check(str_contains((string) file_get_contents("$root3/hakkimizda/index.html"), '/blog/footer-yazisi-bir/') && str_contains((string) file_get_contents("$root3/rehber.html"), '/blog/footer-yazisi-bir/')
    && str_contains((string) file_get_contents("$root3/blog/footer-yazisi-bir/index.html"), '<li><a href="/blog/footer-yazisi-bir/">'), 'footer listedeki sayfalarda, liste sayfasında ve yazının kendisinde güncellendi');
$res = $runJob($id3, ['article' => ['title' => 'Footer yazısı iki', 'slug' => 'footer-yazisi-iki'] + $article]);
$home = (string) file_get_contents("$root3/index.html");
$first = (string) file_get_contents("$root3/blog/footer-yazisi-bir/index.html");
check($res['ok'] && strpos($home, 'footer-yazisi-iki') < strpos($home, 'footer-yazisi-bir') && str_contains($first, 'footer-yazisi-iki') && substr_count($home, '<h2>Blog</h2>') === 1, 'ikinci yazı footer\'a en üste eklendi, önceki yazının sayfası da güncellendi, sütun tek');
foreach (App::db()->all("SELECT * FROM posts WHERE domain_id = ? AND status = 'published' ORDER BY id", [$id3]) as $row) {
    $remaining = App::db()->all("SELECT title, slug, excerpt, published_at, remote_url FROM posts WHERE domain_id = ? AND status = 'published' AND id <> ? ORDER BY published_at DESC, id DESC", [$id3, $row['id']]);
    $msg = BlogPanel\Publisher\PublisherFactory::for($d3)->unpublish($d3, $row, $remaining);
    App::db()->run('DELETE FROM posts WHERE id = ?', [$row['id']]);
}
$home = (string) file_get_contents("$root3/index.html");
check(!str_contains($home, '<h2>Blog</h2>') && str_contains($home, $region) && str_contains($home, '<h2>Keşfet</h2>'), 'yazılar kaldırılınca footer\'daki Blog sütunu da kalktı: ' . $msg);

// 17) Sondaki "/" olmadan klasör adresi (/blog/slug): sunucusu /sayfa/'yı /sayfa'ya yönlendiren siteler
file_put_contents("$root3/blog/_sablon-yazi.html", "<!-- blog-panel:klasor --><!-- blog-panel:egik-cizgisiz --><html><head><link rel=\"canonical\" href=\"{{url}}\"></head><body><h1>{{title}}</h1>{{content}}{{related}}<footer>$region</footer></body></html>");
$res = $runJob($id3, ['article' => ['title' => 'Eğik çizgisiz yazı', 'slug' => 'egik-cizgisiz'] + $article]);
$res2 = $runJob($id3, ['article' => ['title' => 'Eğik çizgisiz yazı iki', 'slug' => 'egik-cizgisiz-iki'] + $article]);
$page2 = (string) @file_get_contents("$root3/blog/egik-cizgisiz-iki/index.html");
$reh = (string) file_get_contents("$root3/rehber.html");
$home = (string) file_get_contents("$root3/index.html");
check($res['ok'] && $res['url'] === 'https://site3.com/blog/egik-cizgisiz' && $res2['url'] === 'https://site3.com/blog/egik-cizgisiz-iki'
    && str_contains($page2, 'href="https://site3.com/blog/egik-cizgisiz-iki"') && str_contains($page2, 'href="/blog/egik-cizgisiz"') && !str_contains($page2, 'egik-cizgisiz/"') && !str_contains($page2, 'blog-panel:egik'),
    'adresler sondaki "/" olmadan üretildi, sayfa blog/egik-cizgisiz-iki/index.html');
check(str_contains($reh, '<!-- blog-panel:kart blog/egik-cizgisiz -->') && str_contains($reh, '<!-- blog-panel:kart blog/egik-cizgisiz-iki -->')
    && str_contains($home, '<a href="/blog/egik-cizgisiz">') && str_contains((string) file_get_contents("$root3/blog/egik-cizgisiz/index.html"), '/blog/egik-cizgisiz-iki"'), 'iki kart da eklendi (ön ek çakışmadı), footer linkleri "/" olmadan, ilk yazının footer\'ı güncellendi');
check(StaticPublisher::listUrl(['domain' => 'x.com', 'list_page' => 'blog/index.html', 'static_dir' => 'blog', '_no_slash' => true]) === 'https://x.com/blog'
    && StaticPublisher::listUrl(['domain' => 'x.com', 'list_page' => 'index.html', 'static_dir' => 'blog', '_no_slash' => true]) === 'https://x.com/', 'liste adresi de "/" olmadan (kök sayfa hariç)');
$row = App::db()->one("SELECT * FROM posts WHERE slug = 'egik-cizgisiz'");
$msg = BlogPanel\Publisher\PublisherFactory::for($d3)->rebuild($d3, JobService::rowToPost($row), App::db()->all("SELECT title, slug, excerpt, published_at, remote_url FROM posts WHERE domain_id = ? AND status = 'published' ORDER BY published_at DESC, id DESC", [$id3]));
check(str_contains($msg, 'blog/egik-cizgisiz yeniden oluşturuldu') && substr_count((string) file_get_contents("$root3/rehber.html"), '<!-- blog-panel:kart blog/egik-cizgisiz -->') === 1, 'yeniden oluşturma klasörü buldu, kart kopyalanmadı: ' . $msg);
$remaining = App::db()->all("SELECT title, slug, excerpt, published_at, remote_url FROM posts WHERE domain_id = ? AND status = 'published' AND id <> ? ORDER BY published_at DESC, id DESC", [$id3, $row['id']]);
$msg = BlogPanel\Publisher\PublisherFactory::for($d3)->unpublish($d3, $row, $remaining);
$reh = (string) file_get_contents("$root3/rehber.html");
$home = (string) file_get_contents("$root3/index.html");
check(!is_file("$root3/blog/egik-cizgisiz/index.html") && is_file("$root3/blog/egik-cizgisiz-iki/index.html") && !str_contains($reh, 'kart blog/egik-cizgisiz -->') && str_contains($reh, 'kart blog/egik-cizgisiz-iki -->')
    && !str_contains($home, '"/blog/egik-cizgisiz"') && str_contains($home, '"/blog/egik-cizgisiz-iki"') && str_contains($msg, 'blog/egik-cizgisiz/index.html silindi'), 'ilk yazı kaldırıldı, ikincisinin kartı ve footer linki kaldı: ' . $msg);

// 16) Başka sunucudaki cPanel hesabı (API token): sahte cPanel sunucusuyla uçtan uca
mkdir("$tmp/cp/home/tuser/public_html", 0777, true);
file_put_contents("$tmp/cpanel.php", <<<'PHP'
<?php
header('Content-Type: application/json');
if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'cpanel tuser:ttoken') { http_response_code(401); echo '{"status":0}'; exit; }
$fs = fn ($d) => __DIR__ . '/cp' . $d;
$p = $_POST;
$ok = function ($data = null) { echo json_encode(['status' => 1, 'data' => $data, 'errors' => null]); };
$fail = function ($m) { echo json_encode(['status' => 0, 'data' => null, 'errors' => [$m]]); };
switch (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)) {
    case '/execute/Fileman/save_file_content':
        is_dir($fs($p['dir'])) ? (file_put_contents($fs($p['dir']) . '/' . $p['file'], $p['content']) && $ok()) : $fail('Directory does not exist');
        break;
    case '/execute/Fileman/get_file_content':
        $f = $fs($p['dir']) . '/' . $p['file'];
        is_file($f) ? $ok(['content' => file_get_contents($f)]) : $fail('The file does not exist.');
        break;
    case '/execute/Fileman/upload_files':
        move_uploaded_file($_FILES['file-1']['tmp_name'], $fs($p['dir']) . '/' . $_FILES['file-1']['name']);
        $ok(['uploads' => []]);
        break;
    case '/json-api/cpanel':
        if ($p['cpanel_jsonapi_func'] === 'mkdir') {
            $d = $fs($p['path']) . '/' . $p['name'];
            echo json_encode(is_dir($d) ? ['cpanelresult' => ['error' => 'File exists']] : (mkdir($d, 0777, true) ? ['cpanelresult' => ['data' => [['result' => 1]]]] : []));
        } else {
            $f = $fs($p['sourcefiles']);
            if (is_file($f)) { unlink($f); }
            echo json_encode(['cpanelresult' => ['data' => [['result' => 1, 'err' => '']]]]);
        }
        break;
    default:
        http_response_code(404);
        echo '{}';
}
PHP);
$cpPort = random_int(40001, 50000);
$cpServer = proc_open(['php', '-S', "127.0.0.1:$cpPort", "$tmp/cpanel.php"], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $cpPipes);
usleep(400000);
$id4 = App::db()->insert('domains', [
    'domain' => 'site4.com', 'docroot' => '/home/tuser/public_html', 'publish_method' => 'static_cpanel', 'static_dir' => 'blog',
    'cpanel_host' => BlogPanel\CpanelClient::normalizeHost("http://127.0.0.1:$cpPort"), 'cpanel_user' => 'tuser', 'cpanel_token' => App::crypto()->encrypt('ttoken'),
    'language' => 'tr', 'post_interval_days' => 3, 'publish_hour' => 10, 'created_at' => $now, 'updated_at' => $now,
]);
$d4 = DomainService::find($id4);
$msg = BlogPanel\Publisher\PublisherFactory::for($d4)->test($d4);
check(str_contains($msg, 'Yazma testi başarılı') && is_file("$tmp/cp/home/tuser/public_html/blog/.blogpanel-test.txt"), 'cPanel token ile yayın testi geçti: ' . $msg);
$res = $runJob($id4, ['article' => ['title' => 'Uzak sunucu yazısı', 'slug' => 'uzak-sunucu-yazisi'] + $article, 'image' => ['b64' => base64_encode($webp), 'alt' => 'Kapak']]);
check($res['ok'] && str_contains((string) @file_get_contents("$tmp/cp/home/tuser/public_html/blog/uzak-sunucu-yazisi.html"), 'Uzak sunucu yazısı')
    && @file_get_contents("$tmp/cp/home/tuser/public_html/blog/img/uzak-sunucu-yazisi.webp") === $webp && is_file("$tmp/cp/home/tuser/public_html/blog/sitemap.xml"), 'yazı ve görsel cPanel API\'siyle uzak hesaba yazıldı');
$row = App::db()->one("SELECT * FROM posts WHERE slug = 'uzak-sunucu-yazisi'");
BlogPanel\Publisher\PublisherFactory::for($d4)->unpublish($d4, $row, []);
check(!is_file("$tmp/cp/home/tuser/public_html/blog/uzak-sunucu-yazisi.html") && !is_file("$tmp/cp/home/tuser/public_html/blog/img/uzak-sunucu-yazisi.webp"), 'uzak hesaptan yazı ve görsel kaldırıldı');
App::db()->update('domains', ['cpanel_token' => App::crypto()->encrypt('yanlis')], 'id = :id', ['id' => $id4]);
try {
    BlogPanel\Publisher\PublisherFactory::for(DomainService::find($id4))->test(DomainService::find($id4));
    check(false, 'yanlış token reddedilmeliydi');
} catch (RuntimeException $e) {
    check(str_contains($e->getMessage(), 'yetkilendirme'), 'yanlış token anlaşılır hatayla reddedildi: ' . $e->getMessage());
}
proc_terminate($cpServer);

// 18) Panelden yazı düzenleme: metin, SSS, kapak görseli; yayında değilse elle yayınlama
$jpg = "$tmp/kapak.jpg";
$im = imagecreatetruecolor(2000, 1600);
imagefill($im, 0, 0, imagecolorallocate($im, 200, 120, 60));
imagejpeg($im, $jpg, 90);
$row = App::db()->one("SELECT * FROM posts WHERE slug = 'egik-cizgisiz-iki'");
$form = [
    'title' => 'Düzenlenmiş başlık', 'excerpt' => 'Yeni özet', 'meta_title' => '', 'meta_description' => 'Yeni meta açıklama',
    'focus_keyword' => 'otel nevresim', 'keywords' => 'a, b, a', 'tags' => 'x, y',
    'content_html' => '<p>Yeni <strong>içerik</strong> <script>alert(1)</script></p><h2>Ara başlık</h2><p>Metin.</p>',
    'faq' => [['question' => 'Yeni soru?', 'answer' => 'Yeni cevap.'], ['question' => '', 'answer' => 'boş soru atlanır']],
    'image_alt' => 'Turuncu deneme görseli',
];
$msg = BlogPanel\PostEditor::save((int) $row['id'], $form, $jpg);
$fresh = App::db()->one('SELECT * FROM posts WHERE id = ?', [$row['id']]);
$page = (string) file_get_contents("$root3/blog/egik-cizgisiz-iki/index.html");
$size = @getimagesize("$root3/blog/img/egik-cizgisiz-iki.webp");
check(str_contains($msg, 'sitede güncellendi') && str_contains($msg, 'kapak görseli değiştirildi') && $fresh['title'] === 'Düzenlenmiş başlık' && $fresh['meta_title'] === 'Düzenlenmiş başlık'
    && !str_contains($fresh['content_html'], 'script') && $fresh['keywords'] === 'a, b' && count(json_decode($fresh['faq_json'], true)) === 1, 'düzenleme kaydedildi, içerik temizlendi, boş SSS atlandı: ' . $msg);
check($size && $size[0] === 1536 && $size[1] === 1024 && str_contains((string) $fresh['image_url'], 'blog/img/egik-cizgisiz-iki.webp?v=') && $fresh['image_alt'] === 'Turuncu deneme görseli',
    'yüklenen 2000×1600 JPG ortadan kırpılıp 1536×1024 WebP oldu, adrese ?v= eklendi');
check(str_contains($page, '<h1>Düzenlenmiş başlık</h1>') && str_contains($page, 'Yeni <strong>içerik</strong>') && str_contains((string) file_get_contents("$root3/rehber.html"), 'Düzenlenmiş başlık')
    && str_contains((string) file_get_contents("$root3/index.html"), '>Düzenlenmiş başlık</a>'), 'yazı sayfası, liste kartı ve footer linki yeni başlıkla güncellendi');
try {
    BlogPanel\PostEditor::save((int) $row['id'], ['title' => ' '] + $form);
    check(false, 'boş başlık reddedilmeliydi');
} catch (RuntimeException $e) {
    check(str_contains($e->getMessage(), 'Başlık boş'), 'boş başlık reddedildi');
}
$failedId = App::db()->insert('posts', [
    'domain_id' => $id, 'title' => 'SEO puanı düşük kalan yazı', 'slug' => 'elle-yayin', 'meta_title' => '', 'meta_description' => '', 'focus_keyword' => '',
    'keywords' => '', 'excerpt' => '', 'content_html' => '<p>Kısa</p>', 'faq_json' => '[]', 'tags' => '', 'seo_score' => 20, 'seo_report' => '{}',
    'status' => 'failed', 'error' => 'SEO puanı (20) minimum değerin (40) altında; yayınlanmadı.', 'created_at' => Database::now(),
]);
$failed = App::db()->one('SELECT * FROM posts WHERE id = ?', [$failedId]);
$msg = BlogPanel\PostEditor::save((int) $failed['id'], ['title' => 'Elle yayınlanan yazı'] + $form, $jpg);
$pendingPath = BlogPanel\PostEditor::pendingImagePath((int) $failed['id']);
check(str_contains($msg, 'henüz yayında değil') && $pendingPath !== null && is_file($pendingPath), 'yayında olmayan yazı kaydedildi, görsel yayına kadar panelde bekliyor');
$msg = BlogPanel\PostEditor::save((int) $failed['id'], ['title' => 'Elle yayınlanan yazı'] + $form, null, true);
$fresh = App::db()->one('SELECT * FROM posts WHERE id = ?', [$failed['id']]);
check($fresh['status'] === 'published' && $fresh['error'] === null && str_contains($msg, 'Yazı yayınlandı') && !empty($fresh['image_url'])
    && BlogPanel\PostEditor::pendingImagePath((int) $failed['id']) === null && str_contains((string) @file_get_contents("$tmp/docroot/blog/elle-yayin.html"), 'Elle yayınlanan yazı')
    && is_file("$tmp/docroot/blog/img/elle-yayin.webp"),
    'yayınlanmamış yazı bekleyen görseliyle elle yayınlandı: ' . $msg);

// 19) Giriş kilidi: aynı IP'den 5 hatalı denemeden sonra 15 dakika
@session_start();
for ($i = 0; $i < 5; $i++) {
    BlogPanel\Auth::attempt('admin', 'yanlis-sifre', '203.0.113.7');
}
check(BlogPanel\Auth::lockedFor('203.0.113.7') > 0 && !BlogPanel\Auth::attempt('admin', 'cok-gizli-sifre', '203.0.113.7') && BlogPanel\Auth::attempt('admin', 'cok-gizli-sifre', '198.51.100.2')
    && BlogPanel\Auth::lockedFor('198.51.100.2') === 0, '5 hatalı denemeden sonra o IP kilitlendi (doğru şifre de reddedildi), başka IP girebildi');

proc_terminate($server);
echo "\nTüm testler başarılı. (geçici klasör: $tmp)\n";
