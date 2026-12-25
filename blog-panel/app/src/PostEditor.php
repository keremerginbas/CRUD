<?php
declare(strict_types=1);

namespace BlogPanel;

use BlogPanel\Publisher\PublisherFactory;

/**
 * Panelden yazı düzenleme: alanları temizler, SEO puanını yeniden hesaplar, kapak görselini işler ve
 * yazı yayındaysa siteyi günceller. Yayında olmayan yazı (ör. SEO puanı düşük kaldığı için) elle yayınlanabilir.
 */
final class PostEditor
{
    /**
     * @param array       $in      formdan gelen alanlar
     * @param string|null $upload  yüklenen kapak görselinin geçici dosya yolu
     * @param bool        $publish yayında olmayan yazıyı yayınla
     * @return string kullanıcıya gösterilecek sonuç
     */
    public static function save(int $id, array $in, ?string $upload = null, bool $publish = false): string
    {
        $db = App::db();
        $row = $db->one('SELECT * FROM posts WHERE id = ?', [$id]);
        $domain = $row ? $db->one('SELECT * FROM domains WHERE id = ?', [$row['domain_id']]) : null;
        if (!$row || !$domain) {
            throw new \RuntimeException('Yazı bulunamadı.');
        }

        $fields = self::normalize($in);
        $image = $upload !== null ? PostImage::fromUpload($upload, (string) $row['slug'], $fields['image_alt'] ?: $fields['title']) : null;
        $pending = self::pendingImagePath($id);
        $hasImage = $image !== null || !empty($row['image_url']) || ($pending !== null && is_file($pending));
        $seo = SeoAnalyzer::analyze($fields + ['slug' => $row['slug'], 'has_image' => $hasImage], max(300, App::settings()->int('min_word_count')));

        $db->update('posts', [
            'title' => $fields['title'], 'meta_title' => $fields['meta_title'], 'meta_description' => $fields['meta_description'],
            'focus_keyword' => $fields['focus_keyword'], 'keywords' => $fields['keywords'], 'excerpt' => $fields['excerpt'],
            'content_html' => $fields['content_html'], 'faq_json' => json_encode($fields['faq'], JSON_UNESCAPED_UNICODE),
            'tags' => implode(', ', $fields['tags']), 'image_alt' => $fields['image_alt'] !== '' ? $fields['image_alt'] : $row['image_alt'],
            'seo_score' => $seo['score'], 'seo_report' => json_encode($seo, JSON_UNESCAPED_UNICODE),
        ], 'id = :id', ['id' => $id]);

        $publisher = PublisherFactory::for($domain);
        $score = " SEO puanı: {$seo['score']}.";

        if ($row['status'] === 'published') {
            $notes = [];
            if ($image) {
                $post = JobService::rowToPost(self::row($id)) + ['image' => $image];
                $res = $publisher->replaceImage($domain, $post);
                $db->update('posts', [
                    'image_url' => $res['image_url'], 'image_alt' => $image['alt'],
                    'image_width' => $image['width'], 'image_height' => $image['height'],
                ], 'id = :id', ['id' => $id]);
                $notes[] = 'kapak görseli değiştirildi';
            }
            $notes[] = $publisher->rebuild($domain, JobService::rowToPost(self::row($id)), self::published((int) $domain['id']));
            Logger::info('publish', "{$domain['domain']}: \"{$fields['title']}\" panelden düzenlendi.");
            return 'Kaydedildi ve sitede güncellendi: ' . rtrim(implode('; ', $notes), '.') . '.' . $score;
        }

        // Yayında değil: görseli yayına kadar panelde sakla
        if ($image) {
            self::storePending($id, $image);
        }
        if (!$publish) {
            return 'Kaydedildi (yazı henüz yayında değil).' . $score;
        }

        $now = Database::now();
        $post = JobService::rowToPost(self::row($id)) + ['published_at' => $now, 'image' => $image ?? self::loadPending($id, $fields['image_alt'] ?: $fields['title'], (string) $row['slug'])];
        $published = self::published((int) $domain['id']);
        array_unshift($published, ['title' => $post['title'], 'slug' => $post['slug'], 'excerpt' => $post['excerpt'], 'published_at' => $now]);
        $result = $publisher->publish($domain, $post, $published);
        $img = $post['image'];
        $db->update('posts', [
            'status' => 'published', 'error' => null, 'remote_id' => $result['remote_id'], 'remote_url' => $result['url'], 'published_at' => $now,
            'image_url' => $result['image_url'] ?? null, 'image_alt' => !empty($result['image_url']) ? $img['alt'] : null,
            'image_width' => !empty($result['image_url']) ? $img['width'] : null, 'image_height' => !empty($result['image_url']) ? $img['height'] : null,
        ], 'id = :id', ['id' => $id]);
        if ($pending !== null) {
            @unlink($pending);
        }
        Logger::info('publish', "{$domain['domain']}: \"{$post['title']}\" panelden elle yayınlandı {$result['url']}");
        return "Yazı yayınlandı: {$result['url']}." . $score;
    }

    /** @return array{title:string,meta_title:string,meta_description:string,focus_keyword:string,keywords:string,excerpt:string,content_html:string,faq:list<array>,tags:list<string>,image_alt:string} */
    public static function normalize(array $in): array
    {
        $text = static fn (string $k) => trim((string) preg_replace('/\s+/u', ' ', strip_tags((string) ($in[$k] ?? ''))));
        $title = $text('title');
        $html = HtmlSanitizer::clean((string) ($in['content_html'] ?? ''));
        if ($title === '') {
            throw new \RuntimeException('Başlık boş olamaz.');
        }
        if (trim(strip_tags($html)) === '') {
            throw new \RuntimeException('İçerik boş olamaz.');
        }
        $faq = [];
        foreach ((array) ($in['faq'] ?? []) as $f) {
            $q = trim(strip_tags((string) ($f['question'] ?? '')));
            $a = trim(strip_tags((string) ($f['answer'] ?? '')));
            if ($q !== '' && $a !== '') {
                $faq[] = ['question' => $q, 'answer' => $a];
            }
        }
        $list = static fn (string $k) => array_values(array_unique(array_filter(array_map('trim', explode(',', $text($k))))));
        $excerpt = $text('excerpt') ?: mb_substr(trim(strip_tags($html)), 0, 200);
        return [
            'title' => $title,
            'meta_title' => $text('meta_title') ?: $title,
            'meta_description' => $text('meta_description') ?: mb_substr($excerpt, 0, 160),
            'focus_keyword' => $text('focus_keyword'),
            'keywords' => implode(', ', $list('keywords')),
            'excerpt' => mb_substr($excerpt, 0, 300),
            'content_html' => $html,
            'faq' => $faq,
            'tags' => array_slice($list('tags'), 0, 8),
            'image_alt' => mb_substr($text('image_alt'), 0, 200),
        ];
    }

    /** Yayında olmayan yazının panelde bekleyen kapak görseli (yayınlanınca siteye yüklenir). */
    public static function pendingImagePath(int $id): ?string
    {
        foreach (['webp', 'jpg', 'png'] as $ext) {
            $p = APP_ROOT . "/storage/pending/post-$id.$ext";
            if (is_file($p)) {
                return $p;
            }
        }
        return null;
    }

    private static function storePending(int $id, array $image): void
    {
        $dir = APP_ROOT . '/storage/pending';
        if (!is_dir($dir) && !mkdir($dir, 0750, true)) {
            throw new \RuntimeException('Görsel panelde saklanamadı (storage/pending yazılamıyor).');
        }
        if (($old = self::pendingImagePath($id)) !== null) {
            @unlink($old);
        }
        file_put_contents("$dir/post-$id.{$image['ext']}", $image['bytes']);
    }

    private static function loadPending(int $id, string $alt, string $slug): ?array
    {
        $path = self::pendingImagePath($id);
        return $path !== null ? PostImage::fromUpload($path, $slug, $alt) : null;
    }

    private static function row(int $id): array
    {
        return App::db()->one('SELECT * FROM posts WHERE id = ?', [$id]);
    }

    private static function published(int $domainId): array
    {
        return App::db()->all("SELECT title, slug, excerpt, published_at, remote_url FROM posts WHERE domain_id = ? AND status = 'published' ORDER BY published_at DESC, id DESC", [$domainId]);
    }
}
