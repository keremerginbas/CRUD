import re, sys, os, json
src, out = sys.argv[1], sys.argv[2]
SITE = 'https://www.switchzonepilates.com'
REGION = '<!-- blog-panel:footer --><!-- /blog-panel:footer -->'

def read(p): return open(os.path.join(src, p), encoding='utf-8', newline='').read()
def write(p, s):
    os.makedirs(os.path.dirname(os.path.join(out, p)) or out, exist_ok=True)
    open(os.path.join(out, p), 'w', encoding='utf-8', newline='').write(s)

def add_footer_region(s, name):
    i = s.find('<h2>Dersler</h2>')
    assert i > 0, name
    j = s.find('</div>', s.find('</ul>', i))
    assert j > 0, name
    j += len('</div>')
    assert REGION not in s, name
    nl = '\r\n' if s[j:j + 2] == '\r\n' else '\n'  # karışık satır sonlu dosyalarda bulunduğu satıra uy
    return s[:j] + nl + '        ' + REGION + s[j:]

# 1) Footer'ı olan tüm sayfalar: işaret eklenmiş kopyalar + _footer-sayfalar.txt
pages = []
for root, _, files in os.walk(src):
    for f in files:
        if f.endswith('.html'):
            rel = os.path.relpath(os.path.join(root, f), src).replace(os.sep, '/')
            s = read(rel)
            if '<h2>Dersler</h2>' in s:
                write('site/' + rel, add_footer_region(s, rel))
                pages.append(rel)
pages.sort(key=lambda p: (p != 'index.html', p))
write('site/blog/_footer-sayfalar.txt', '# Footer\'ında blog sütunu güncellenecek sayfalar (site köküne göre). blog/index.html ve yazılar otomatik eklenir.\n' + '\n'.join(pages) + '\n')

# 2) Ortak iskelet: hakkimizda sayfasından
base = add_footer_region(read('hakkimizda/index.html'), 'base').replace(' aria-current="page"', '')
head_end = base.find('</head>')
main_s, main_e = base.find('<main id="main">'), base.find('</main>') + len('</main>')
closing = re.search(r'<section class="closing".*?</section>', base, re.S).group(0)

def page(head_fn, main_html):
    h = head_fn(base[:head_end])
    return h + base[head_end:main_s] + main_html + base[main_e:]

def strip_page_meta(h):
    h = re.sub(r'<meta property="og:image:(?:type|width|height|alt)" content="[^"]*">\r?\n?', '', h)
    h = re.sub(r'<meta name="(?:twitter:card|keywords)" content="[^"]*">\r?\n?', '', h)
    return h

def sub(s, pattern, repl, count=1):
    new, n = re.subn(pattern, lambda m: repl, s, count=count, flags=re.S)
    assert n == count, pattern
    return new

BLOG_CSS = '''.post-title{max-width:24ch!important}
.post-body{font-size:17px;line-height:1.7;color:var(--charcoal)}
.post-body>*+*{margin-top:1.1em}
.post-body h2{font-family:var(--serif);font-weight:400;letter-spacing:-.03em;color:var(--forest);font-size:clamp(1.7rem,1.2rem + 1.6vw,2.4rem);line-height:1.08;margin-top:2.2em;scroll-margin-top:calc(var(--header-h) + 2rem)}
.post-body h3{font-family:var(--serif);font-weight:500;color:var(--forest);font-size:1.35rem;margin-top:1.8em}
.post-body p,.post-body li{max-width:64ch}
.post-body ul,.post-body ol{padding-left:1.3em}
.post-body ul{list-style:disc}.post-body ol{list-style:decimal}
.post-body li+li{margin-top:.45em}
.post-body li::marker{color:var(--green-deep)}
.post-body a{color:var(--green-deep);text-decoration:underline;text-underline-offset:3px}
.post-body strong{color:var(--forest);font-weight:600}
.post-body blockquote{border-left:3px solid var(--green);padding:.2em 0 .2em 1.1em;font-family:var(--serif);font-size:1.25rem;color:var(--forest)}
.post-body table{width:100%;border-collapse:collapse;font-size:15px}
@media (width<=700px){.post-body table{display:block;overflow-x:auto}}
.post-body th,.post-body td{border-bottom:1px solid var(--line-strong);padding:.7em .8em;text-align:left;vertical-align:top}
.post-body th{color:var(--forest);font-weight:600}
.faq-list{margin-top:1rem}
.faq-list details{border-top:1px solid var(--line-strong);padding:1.1rem 0}
.faq-list details:last-child{border-bottom:1px solid var(--line-strong)}
.faq-list summary{cursor:pointer;font-family:var(--serif);font-size:1.2rem;color:var(--forest);list-style:none;display:flex;justify-content:space-between;gap:1rem}
.faq-list summary::after{content:"+";color:var(--green-deep)}
.faq-list details[open] summary::after{content:"–"}
.faq-list details p{margin-top:.7rem}
.post-toc ul{margin-top:1.2rem;border-left:1px solid var(--line-strong)}
.post-toc li a{display:block;padding:.45rem 0 .45rem 1rem;font-size:14px;color:#30332fcc;line-height:1.4}
.post-toc li a:hover{color:var(--forest)}
.post-related{margin-top:3.5rem!important;padding-top:2rem;border-top:1px solid var(--line-strong)}
.post-related h2{margin-top:0!important;font-size:1.6rem}
.post-related ul{list-style:none;padding:0}
.post-related:not(:has(li)){display:none}
.blog-empty{grid-column:1/-1;color:#30332fb3;font-size:17px}
.cards-3:has(.card-link) .blog-empty{display:none}
.footer-cols:has(.footer-blog){grid-template-columns:repeat(4,minmax(0,1fr))}
@media (width<=900px){.footer-cols:has(.footer-blog){grid-template-columns:1fr 1fr}}
@media (width<=520px){.footer-cols:has(.footer-blog){grid-template-columns:1fr}}
'''
CSS_VERSION = '1'
CSS_LINK = '<link rel="stylesheet" href="/blog/blog.css?v=' + CSS_VERSION + '">'

# 3) Yazı şablonu (her yazı kendi klasöründe: /blog/yazi-adi/)
def post_head(h):
    h = strip_page_meta(h.replace('<head>', '<head>\n<!-- blog-panel:klasor --><!-- blog-panel:egik-cizgisiz -->', 1))
    h = sub(h, r'<title>.*?</title>', '<title>{{meta_title}}</title>')
    h = sub(h, r'<meta name="description" content="[^"]*">', '<meta name="description" content="{{meta_description}}">\n<meta name="keywords" content="{{keywords}}">')
    h = sub(h, r'<link rel="canonical" href="[^"]*">', '<link rel="canonical" href="{{url}}">')
    h = sub(h, r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="{{meta_title}}">')
    h = sub(h, r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="{{meta_description}}">')
    h = sub(h, r'<meta property="og:url" content="[^"]*">', '<meta property="og:url" content="{{url}}">')
    h = sub(h, r'<meta property="og:type" content="website">', '<meta property="og:type" content="article">\n<meta property="article:published_time" content="{{date_iso}}">')
    h = sub(h, r'<meta property="og:image" content="[^"]*">',
            '{{#image}}<meta property="og:image" content="{{image_url}}">\n<meta property="og:image:width" content="{{image_width}}">\n<meta property="og:image:height" content="{{image_height}}">\n<meta property="og:image:alt" content="{{image_alt}}">\n<meta name="twitter:image" content="{{image_url}}">{{/image}}'
            '{{^image}}<meta property="og:image" content="' + SITE + '/img/og/ana-sayfa.jpg">{{/image}}\n<meta name="twitter:card" content="summary_large_image">')
    h = sub(h, r'<script type="application/ld\+json">.*?</script>', '{{jsonld}}')
    return h.rstrip() + '\n' + CSS_LINK + '\n'

post_main = '''<main id="main">
  <article>
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Sayfa yolu" data-intro="fade"><a href="/">Ana sayfa</a><span aria-hidden="true">/</span><a href="/blog">Blog</a><span aria-hidden="true">/</span><span>{{title}}</span></nav>
      <h1 class="h-hero h-hero--sm post-title" data-intro="lines"><span class="line"><span>{{title}}</span></span></h1>
      <div class="page-hero-foot">
        <p class="lede" data-intro="fade">{{excerpt}}</p>
        <dl class="facts" data-intro="fade">
          <div class="fact"><dt>Yayın</dt><dd><time datetime="{{date_iso}}">{{date_long}}</time></dd></div>
          <div class="fact"><dt>Okuma</dt><dd>{{reading_minutes}} dakika</dd></div>
        </dl>
      </div>
    </div>
  </section>

  {{#image}}<figure class="wide-media" data-clip>
    <img src="{{image_url}}" width="{{image_width}}" height="{{image_height}}" alt="{{image_alt}}" fetchpriority="high" decoding="async">
  </figure>{{/image}}

  <section class="section">
    <div class="wrap split">
      <div class="split-head"><div class="sticky"><span class="eyebrow">İçindekiler</span><nav class="post-toc" aria-label="İçindekiler">{{toc}}</nav></div></div>
      <div class="split-body post-body">
        {{content}}
        {{faq}}
        <div class="post-related"><h2>Diğer yazılar</h2>{{related}}</div>
      </div>
    </div>
  </section>
  </article>

  ''' + closing + '''

</main>'''
write('site/blog/_sablon-yazi.html', page(post_head, post_main))

# 4) Liste sayfası: /blog
def list_head(h):
    h = strip_page_meta(h)
    h = sub(h, r'<title>.*?</title>', '<title>Blog · Switch Zone Pilates Ankara</title>')
    desc = "Reformer pilates, klinik pilates, fonksiyonel antrenman ve sağlıklı hareket üzerine Switch Zone eğitmenlerinden yazılar."
    h = sub(h, r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{desc}">')
    h = sub(h, r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/blog">')
    h = sub(h, r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="Blog · Switch Zone">')
    h = sub(h, r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{desc}">')
    h = sub(h, r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/blog">')
    h = sub(h, r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/img/og/ana-sayfa.jpg">\n<meta name="twitter:card" content="summary_large_image">')
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": "Blog", "@id": SITE + "/blog#blog", "name": "Switch Zone Blog", "url": SITE + "/blog", "inLanguage": "tr-TR",
         "publisher": {"@id": SITE + "/#brand"}},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Ana sayfa", "item": SITE + "/"},
            {"@type": "ListItem", "position": 2, "name": "Blog", "item": SITE + "/blog"}]}]}
    h = sub(h, r'<script type="application/ld\+json">.*?</script>', '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False, separators=(',', ':')) + '</script>')
    return h.rstrip() + '\n' + CSS_LINK + '\n'

list_main = '''<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Sayfa yolu" data-intro="fade"><a href="/">Ana sayfa</a><span aria-hidden="true">/</span><span>Blog</span></nav>
      <h1 class="h-hero" data-intro="lines">
        <span class="line"><span>Hareket</span></span>
        <span class="line"><span><em>üzerine.</em></span></span>
      </h1>
      <div class="page-hero-foot">
        <p class="lede" data-intro="fade">Reformer pilates, klinik pilates, fonksiyonel antrenman ve günlük hayatta daha iyi hareket etmek üzerine yazılar.</p>
      </div>
    </div>
  </section>

  <section class="section pt-0">
    <div class="wrap">
      <div class="cards-3">
<!-- blog-panel:liste -->
        <p class="blog-empty">İlk yazılar çok yakında burada.</p>
      </div>
    </div>
  </section>

  ''' + closing + '''

</main>'''
write('site/blog/index.html', page(list_head, list_main))

# 5) Kart ve footer şablonları
write('site/blog/_sablon-kart.html',
      '<a class="card-link" href="/{{relative_url}}" data-reveal>'
      '{{#image}}<div class="frame" data-clip><img src="{{image_url}}" width="{{image_width}}" height="{{image_height}}" alt="{{image_alt}}" loading="lazy" decoding="async"></div>{{/image}}'
      '<h2 class="h4">{{title}} <span class="muted card-tag">{{date}}</span></h2><p>{{excerpt}}</p></a>')
write('site/blog/_sablon-footer.html',
      CSS_LINK + '\n'
      '<div class="footer-blog">\n          <h2>Blog</h2>\n          <ul>\n{{links}}            <li><a href="{{list_url}}">Tüm yazılar →</a></li>\n          </ul>\n        </div>')

write('site/blog/blog.css', '/* Switch Zone blog sayfaları ve footer blog sütunu (Blog Panel). Değiştirince ?v= numarasını artırın. */\n' + BLOG_CSS)

# 6) sitemap ve llms.txt
sm = read('sitemap.xml')
assert '/blog<' not in sm
write('site/sitemap.xml', sm.replace('</urlset>', f'  <url><loc>{SITE}/blog</loc></url>\n</urlset>'))
llms = read('llms.txt')
anchor = '## Diğer sayfalar\n'
assert anchor in llms
write('site/llms.txt', llms.replace(anchor, anchor + f'- [Blog]({SITE}/blog): Reformer pilates, klinik pilates, fonksiyonel antrenman ve sağlıklı hareket üzerine yazılar.\n', 1))
print('sayfalar:', len(pages))
