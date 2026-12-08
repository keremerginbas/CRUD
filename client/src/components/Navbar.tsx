import { Link, useLocation } from "wouter";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/stores/cartStore";
import { useTheme } from "@/contexts/ThemeContext";
import { company } from "@shared/site";
import { Menu, X, ShoppingCart, Layers, Phone, PenTool, Moon, Sun } from "lucide-react";

const navItems = [
  { href: "/", label: "Ana Sayfa" },
  { href: "/katalog", label: "Ürünler" },
  { href: "/tasarim-editoru", label: "Tasarım Editörü" },
  { href: "/kartvizit", label: "Kartvizit" },
  { href: "/blog", label: "Blog" },
  { href: "/iletisim", label: "İletişim" },
];

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [location] = useLocation();
  const totalItems = useCartStore((state) => state.items.reduce((sum, item) => sum + item.quantity, 0));
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const themeLabel = isDark ? "Açık temaya geç" : "Koyu temaya geç";

  useEffect(() => {
    setIsOpen(false);
  }, [location]);

  const isActive = (href: string) => location === href || (href !== "/" && location.startsWith(href));

  return (
    <header className="fixed left-0 right-0 top-0 z-50 border-b border-border/70 bg-background/90 backdrop-blur-xl">
      <a
        href="#icerik"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        İçeriğe geç
      </a>
      <nav className="container" aria-label="Ana menü">
        <div className="flex h-20 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 rounded-xl">
            <span className="orange-glow flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <Layers className="h-6 w-6" aria-hidden="true" />
            </span>
            <span>
              <span className="display-font block text-xl font-bold tracking-tight">{company.name}</span>
              <span className="block whitespace-nowrap text-xs text-muted-foreground">Özel ölçü üretim ve tasarım</span>
            </span>
          </Link>

          <div className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition xl:px-4 ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeLabel}
              title={themeLabel}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/60 text-muted-foreground transition hover:border-primary/50 hover:bg-primary/10 hover:text-primary"
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>

            <a
              href={`tel:${company.phoneE164}`}
              aria-label={`Telefon: ${company.phone}`}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold text-muted-foreground hover:text-primary"
            >
              <Phone className="h-4 w-4" aria-hidden="true" /> <span className="hidden 2xl:inline">{company.phone}</span>
            </a>

            <Button asChild variant="outline" size="sm" className="relative border-border bg-card/60">
              <Link href="/sepet" aria-label={`Sepet, ${totalItems} ürün`}>
                <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Sepet
                {totalItems > 0 && (
                  <Badge className="absolute -right-2 -top-2 h-5 min-w-5 rounded-full px-1 text-[10px]">{totalItems}</Badge>
                )}
              </Link>
            </Button>

            {/* Dar masaüstü ekranlarda menüdeki "Tasarım Editörü" bağlantısı yeterlidir. */}
            <Button asChild size="sm" className="hidden xl:inline-flex">
              <Link href="/tasarim-editoru">
                <PenTool className="h-4 w-4" aria-hidden="true" /> Hemen Tasarla
              </Link>
            </Button>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href="/sepet"
              aria-label={`Sepet, ${totalItems} ürün`}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/60 text-foreground"
            >
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
              {totalItems > 0 && (
                <Badge className="absolute -right-1 -top-1 h-5 min-w-5 rounded-full px-1 text-[10px]">{totalItems}</Badge>
              )}
            </Link>
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/60"
              onClick={() => setIsOpen((value) => !value)}
              aria-label={isOpen ? "Menüyü kapat" : "Menüyü aç"}
              aria-expanded={isOpen}
              aria-controls="mobil-menu"
            >
              {isOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {isOpen && (
          <div id="mobil-menu" className="border-t border-border py-4 lg:hidden">
            <div className="flex flex-col gap-2">
              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-xl px-4 py-3 text-sm font-semibold ${
                      active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={toggleTheme}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card/60 px-4 py-3 text-sm font-semibold text-muted-foreground hover:border-primary/50 hover:text-primary"
              >
                {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
                {isDark ? "Açık tema" : "Koyu tema"}
              </button>

              <a
                href={`tel:${company.phoneE164}`}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card/60 px-4 py-3 text-sm font-semibold text-muted-foreground hover:text-primary"
              >
                <Phone className="h-4 w-4" aria-hidden="true" /> {company.phone}
              </a>

              <Button asChild className="w-full justify-center">
                <Link href="/tasarim-editoru">
                  <PenTool className="h-4 w-4" aria-hidden="true" /> Hemen Tasarla
                </Link>
              </Button>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
}
