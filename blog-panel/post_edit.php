<?php
declare(strict_types=1);
require __DIR__ . '/app/bootstrap.php';

use BlogPanel\App;
use BlogPanel\Auth;
use BlogPanel\PostEditor;

Auth::require();
$id = (int) ($_GET['id'] ?? 0);
$post = App::db()->one('SELECT p.*, d.domain, d.publish_method FROM posts p JOIN domains d ON d.id = p.domain_id WHERE p.id = ?', [$id]);
if (!$post) {
    http_response_code(404);
    exit('Yazı bulunamadı.');
}
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    csrf_check();
    $file = $_FILES['image'] ?? null;
    $upload = null;
    try {
        if ($file && ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            if ($file['error'] !== UPLOAD_ERR_OK) {
                throw new RuntimeException(in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
                    ? 'Görsel sunucunun yükleme sınırını aşıyor (' . ini_get('upload_max_filesize') . '). Daha küçük bir dosya seçin.'
                    : 'Görsel yüklenemedi (hata kodu ' . (int) $file['error'] . ').');
            }
            $upload = (string) $file['tmp_name'];
        }
        $message = PostEditor::save($id, $_POST, $upload, ($_POST['do'] ?? '') === 'publish');
        flash('ok', $message);
        redirect('post_view.php?id=' . $id);
    } catch (Throwable $e) {
        $error = $e->getMessage();
        // Formdaki değişiklikler kaybolmasın
        $post = array_merge($post, array_intersect_key($_POST, array_flip(['title', 'meta_title', 'meta_description', 'focus_keyword', 'keywords', 'excerpt', 'content_html', 'tags', 'image_alt'])));
        $post['faq_json'] = json_encode(array_values((array) ($_POST['faq'] ?? [])), JSON_UNESCAPED_UNICODE);
    }
}

$faq = json_decode((string) $post['faq_json'], true) ?: [];
$published = $post['status'] === 'published';
$pending = PostEditor::pendingImagePath($id);
$serpUrl = $post['remote_url'] ?: 'https://' . $post['domain'] . '/blog/' . $post['slug'];

$pageTitle = 'Düzenle: ' . $post['title'];
$active = 'posts';
require __DIR__ . '/app/views/layout_top.php';
?>
<div class="page-head" data-head>
  <div>
    <div class="eyebrow"><a href="post_view.php?id=<?= $id ?>">Yazıya dön</a></div>
    <h1>Yazıyı düzenle</h1>
    <p class="muted"><?= e($post['domain']) ?> · <?= status_badge($post['status']) ?> · <span class="mono"><?= e(parse_url($serpUrl, PHP_URL_PATH) ?: '') ?></span></p>
  </div>
</div>
<?php if ($error): ?><div class="alert alert-err"><?= icon('circle-x') ?><?= e($error) ?></div><?php endif; ?>
<?php if (!$published): ?>
  <div class="alert alert-warn"><?= icon('triangle-alert') ?>Bu yazı sitede yayında değil<?= $post['error'] ? ' (' . e($post['error']) . ')' : '' ?>. Düzeltip <strong>Kaydet ve yayınla</strong> ile elle yayınlayabilirsiniz.</div>
<?php endif; ?>

<form method="post" class="form" enctype="multipart/form-data" data-post-editor>
  <?= csrf_field() ?>
  <div class="grid-side gap">
    <div>
      <section class="card">
        <h2><?= icon('file-text') ?>İçerik</h2>
        <label>Başlık <span class="count" data-count-for="title" data-min="20" data-max="70"></span>
          <input name="title" value="<?= e($post['title']) ?>" required maxlength="200" data-serp-source="title">
        </label>
        <label>Özet <span class="count" data-count-for="excerpt" data-min="80" data-max="300"></span>
          <textarea name="excerpt" rows="3" maxlength="300"><?= e($post['excerpt']) ?></textarea>
          <small>Liste sayfasındaki kartta ve yazının girişinde görünür.</small>
        </label>
        <div class="editor-field">
          <span class="editor-label">Yazı metni</span>
          <div class="editor" data-editor>
            <div class="editor-toolbar" role="toolbar" aria-label="Biçimlendirme">
              <button type="button" data-cmd="formatBlock" data-arg="h2" title="Ara başlık (H2)">H2</button>
              <button type="button" data-cmd="formatBlock" data-arg="h3" title="Alt başlık (H3)">H3</button>
              <button type="button" data-cmd="formatBlock" data-arg="p" title="Paragraf">¶</button>
              <span class="sep"></span>
              <button type="button" data-cmd="bold" title="Kalın"><?= icon('bold') ?></button>
              <button type="button" data-cmd="italic" title="İtalik"><?= icon('italic') ?></button>
              <button type="button" data-cmd="insertUnorderedList" title="Madde işaretli liste"><?= icon('list') ?></button>
              <button type="button" data-cmd="insertOrderedList" title="Numaralı liste"><?= icon('list-ordered') ?></button>
              <button type="button" data-cmd="formatBlock" data-arg="blockquote" title="Alıntı"><?= icon('quote') ?></button>
              <span class="sep"></span>
              <button type="button" data-cmd="createLink" title="Link ekle"><?= icon('link') ?></button>
              <button type="button" data-cmd="unlink" title="Linki kaldır"><?= icon('unlink') ?></button>
              <button type="button" data-cmd="removeFormat" title="Biçimi temizle"><?= icon('remove-formatting') ?></button>
              <span class="grow"></span>
              <button type="button" data-source-toggle title="HTML kodunu göster"><?= icon('code') ?><span>HTML</span></button>
            </div>
            <div class="editor-area preview" contenteditable="true" data-editor-area></div>
            <textarea class="editor-source mono" name="content_html" data-editor-source hidden><?= e($post['content_html']) ?></textarea>
          </div>
          <small>Tablo gibi gelişmiş öğeler için <strong>HTML</strong> görünümünü kullanın. İzin verilmeyen kodlar kaydederken temizlenir.</small>
        </div>
      </section>

      <section class="card">
        <h2><?= icon('message-circle-question') ?>Sıkça sorulan sorular <span class="muted">· yazının sonunda ve Google'da</span></h2>
        <div class="faq-editor" data-faq>
          <?php foreach ($faq ?: [['question' => '', 'answer' => '']] as $i => $f): ?>
            <div class="faq-row" data-faq-row>
              <input name="faq[<?= $i ?>][question]" value="<?= e($f['question'] ?? '') ?>" placeholder="Soru">
              <textarea name="faq[<?= $i ?>][answer]" rows="2" placeholder="Cevap"><?= e($f['answer'] ?? '') ?></textarea>
              <button type="button" class="btn btn-ghost btn-sm" data-faq-remove title="Soruyu sil"><?= icon('trash-2') ?></button>
            </div>
          <?php endforeach; ?>
        </div>
        <button type="button" class="btn btn-sm" data-faq-add><?= icon('plus') ?>Soru ekle</button>
      </section>
    </div>

    <aside>
      <section class="card">
        <h2><?= icon('image') ?>Kapak görseli</h2>
        <div class="cover-preview" data-cover-preview>
          <?php if (!empty($post['image_url'])): ?>
            <img src="<?= e($post['image_url']) ?>" alt="<?= e($post['image_alt']) ?>">
          <?php elseif ($pending): ?>
            <span class="muted">Yüklenmiş bir görsel yayınlanmayı bekliyor.</span>
          <?php else: ?>
            <span class="muted">Görsel yok</span>
          <?php endif; ?>
        </div>
        <label class="file-drop">
          <input type="file" name="image" accept="image/jpeg,image/png,image/webp" data-cover-input>
          <span><?= icon('upload') ?><b>Yeni görsel seç</b><small>JPG, PNG veya WebP · ortadan 3:2 kırpılır, 1536×1024 WebP'ye çevrilir</small></span>
        </label>
        <label>Alt metin <span class="count" data-count-for="image_alt" data-min="10" data-max="125"></span>
          <input name="image_alt" value="<?= e((string) $post['image_alt']) ?>" maxlength="200" placeholder="Görselde ne var? (ör. Reformer aletinde plank yapan kadın)">
          <small>Görme engelliler ve Google için görseli tarif edin.</small>
        </label>
      </section>

      <section class="card">
        <h2><?= icon('search') ?>SEO</h2>
        <div class="serp serp-live">
          <div class="serp-url"><?= e($serpUrl) ?></div>
          <div class="serp-title" data-serp="meta_title"><?= e($post['meta_title']) ?></div>
          <div class="serp-desc" data-serp="meta_description"><?= e($post['meta_description']) ?></div>
        </div>
        <label>Odak anahtar kelime <input name="focus_keyword" value="<?= e($post['focus_keyword']) ?>"></label>
        <label>Meta başlık <span class="count" data-count-for="meta_title" data-min="30" data-max="65"></span>
          <input name="meta_title" value="<?= e($post['meta_title']) ?>" maxlength="120">
        </label>
        <label>Meta açıklama <span class="count" data-count-for="meta_description" data-min="120" data-max="160"></span>
          <textarea name="meta_description" rows="3" maxlength="300"><?= e($post['meta_description']) ?></textarea>
        </label>
        <label>Anahtar kelimeler <input name="keywords" value="<?= e($post['keywords']) ?>"><small>Virgülle ayırın.</small></label>
        <label>Etiketler <input name="tags" value="<?= e($post['tags']) ?>"><small>Virgülle ayırın.</small></label>
      </section>

      <div class="editor-actions">
        <?php if ($published): ?>
          <button class="btn btn-primary btn-block" type="submit" name="do" value="save"><?= icon('save') ?>Kaydet ve sitede güncelle</button>
        <?php else: ?>
          <button class="btn btn-primary btn-block" type="submit" name="do" value="publish" data-confirm-submit="Yazı şimdi sitede yayınlansın mı?"><?= icon('send') ?>Kaydet ve yayınla</button>
          <button class="btn btn-block" type="submit" name="do" value="save"><?= icon('save') ?>Yalnızca kaydet</button>
        <?php endif; ?>
        <a class="btn btn-ghost btn-block" href="post_view.php?id=<?= $id ?>">Vazgeç</a>
      </div>
    </aside>
  </div>
</form>
<?php require __DIR__ . '/app/views/layout_bottom.php'; ?>
