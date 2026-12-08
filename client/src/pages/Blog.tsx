import { useState, useEffect } from "react";
import { Link } from "wouter";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarDays, Clock, SearchCheck, ArrowRight } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { usePageSeo } from "@/hooks/usePageSeo";

export default function Blog() {
  usePageSeo({
    title: "Blog - Branda Seçimi, Ölçü Alma ve Bakım Rehberleri",
    description: "Branda seçimi, ölçü alma, bakım ve temizlik rehberleri. Online branda tasarımı ve PayTR ödeme süreci hakkında bilgiler.",
    keywords: "branda rehberi, branda seçimi, branda bakımı, branda temizliği, online branda tasarımı",
    ogTitle: "Blog - Branda Rehberleri",
    ogDescription: "Branda seçimi ve bakımı hakkında kapsamlı rehberler.",
    ogType: "website",
  });
  
  const { data: blogPosts = [], isLoading } = trpc.blog.list.useQuery();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="pt-28 pb-16">
        <div className="container">
          <div className="mb-10 max-w-3xl">
            <Badge className="mb-3 bg-primary/12 text-primary">Blog / Haber</Badge>
            <h1 className="display-font text-4xl font-bold md:text-6xl">
              Branda seçimi, ölçü alma ve bakım rehberleri
            </h1>
            <p className="mt-4 text-muted-foreground">
              Bu bölüm siteyi arama motorlarında güçlendirmek için hazırlandı. Yeni haberler ve rehber yazıları veritabanından otomatik olarak yüklenir.
            </p>
          </div>

          {isLoading ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground">Blog yazıları yükleniyor...</p>
            </div>
          ) : blogPosts.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground">Henüz blog yazısı yok.</p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-3">
              {blogPosts.map((post) => (
                <Link key={post.slug} href={`/blog/${post.slug}`}>
                  <a className="group h-full block">
                    <Card className="industrial-card h-full transition-all duration-300 hover:shadow-lg hover:border-primary/50 cursor-pointer">
                      <CardContent className="p-6 h-full flex flex-col">
                        <SearchCheck className="mb-5 h-8 w-8 text-primary transition-transform duration-300 group-hover:scale-110" />
                        <div className="mb-3 flex gap-3 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <CalendarDays className="h-3 w-3" /> {post.date}
                          </span>
                          {post.readTime && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {post.readTime}
                            </span>
                          )}
                        </div>
                        <h2 className="display-font text-2xl font-bold group-hover:text-primary transition-colors duration-300">
                          {post.title}
                        </h2>
                        <p className="mt-3 text-sm leading-6 text-muted-foreground flex-grow">
                          {post.excerpt}
                        </p>
                        
                        {/* Etiketler */}
                        {post.tags && Array.isArray(post.tags) && post.tags.length > 0 && (
                          <div className="mt-5 flex flex-wrap gap-2">
                            {post.tags.map((tag: string) => (
                              <Badge key={tag} variant="outline">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {/* Devamını Oku Butonu */}
                        <div className="mt-6 flex items-center gap-2 text-primary font-semibold group-hover:gap-3 transition-all duration-300">
                          <span>Devamını Oku</span>
                          <ArrowRight className="h-4 w-4" />
                        </div>
                      </CardContent>
                    </Card>
                  </a>
                </Link>
              ))}
            </div>
          )}

          <div className="industrial-card mt-10 rounded-3xl p-6">
            <h2 className="display-font text-2xl font-bold">Blog yazıları nasıl eklenir?</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Yeni blog yazıları artık veritabanından otomatik olarak yüklenmektedir. Admin panelinden veya API aracılığıyla yeni yazılar ekleyebilirsiniz. Her yazı başlık, açıklama, tarih, etiketler ve diğer SEO bilgilerini içerebilir.
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
