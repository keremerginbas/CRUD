import { Link, useLocation } from "wouter";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/stores/cartStore";
import {
  Menu,
  X,
  ShoppingCart,
  Layers,
  Phone,
  PenTool,
  Moon,
  Sun,
} from "lucide-react";

const navItems = [
  { href: "/", label: "Ana Sayfa" },
  { href: "/katalog", label: "Ürünler" },
  { href: "/tasarim-editoru", label: "Hemen Tasarla" },
  { href: "/blog", label: "Blog / Haber" },
  { href: "/iletisim", label: "İletişim" },
];

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [location] = useLocation();
  const totalItems = useCartStore((state) => state.getTotalItems());

  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem("theme") === "dark";
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  }, [darkMode]);

  return (
    <nav className="fixed left-0 right-0 top-0 z-50 border-b border-border/70 bg-background/88 backdrop-blur-xl">
      <div className="container">
        <div className="flex h-20 items-center justify-between gap-4">
          <Link href="/">
            <div className="flex cursor-pointer items-center gap-3">
              <div className="orange-glow flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <Layers className="h-6 w-6" />
              </div>
              <div>
                <div className="display-font text-xl font-bold tracking-tight">
                  Brandan
                </div>
                <div className="text-xs text-muted-foreground">
                  Özel ölçü üretim ve tasarım
                </div>
              </div>
            </div>
          </Link>

          <div className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => {
              const active =
                location === item.href ||
                (item.href !== "/" && location.startsWith(item.href));

              return (
                <Link key={item.href} href={item.href}>
                  <span
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            <button
              type="button"
              onClick={() => setDarkMode((value) => !value)}
              aria-label="Tema değiştir"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/60 text-muted-foreground transition hover:border-primary/50 hover:bg-primary/10 hover:text-primary"
            >
              {darkMode ? (
                <Sun className="h-4 w-4 text-yellow-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <a
              href="tel:+905418663030"
              className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"
            >
              <Phone className="h-4 w-4" /> Teklif Al
            </a>

            <Link href="/sepet">
              <Button variant="outline" size="sm" className="relative border-border bg-card/60">
                <ShoppingCart className="mr-2 h-4 w-4" /> Sepet
                {totalItems > 0 && (
                  <Badge className="absolute -right-2 -top-2 h-5 min-w-5 rounded-full px-1 text-[10px]">
                    {totalItems}
                  </Badge>
                )}
              </Button>
            </Link>

            <Link href="/tasarim-editoru">
              <Button size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90">
                <PenTool className="mr-2 h-4 w-4" /> Hemen Tasarla
              </Button>
            </Link>
          </div>

          <button
            className="lg:hidden"
            onClick={() => setIsOpen((value) => !value)}
            aria-label="Menüyü aç/kapat"
          >
            {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {isOpen && (
          <div className="border-t border-border py-4 lg:hidden">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setDarkMode((value) => !value)}
                className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card/60 px-4 py-3 text-sm font-semibold text-muted-foreground hover:border-primary/50 hover:text-primary"
              >
                {darkMode ? (
                  <>
                    <Sun className="h-4 w-4 text-yellow-400" />
                    Light Mode
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4" />
                    Dark Mode
                  </>
                )}
              </button>

              {navItems.map((item) => (
                <Link key={item.href} href={item.href}>
                  <span
                    onClick={() => setIsOpen(false)}
                    className="block rounded-xl px-4 py-3 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {item.label}
                  </span>
                </Link>
              ))}

              <Link href="/sepet">
                <Button
                  variant="outline"
                  className="mt-2 w-full justify-center bg-card/60"
                  onClick={() => setIsOpen(false)}
                >
                  <ShoppingCart className="mr-2 h-4 w-4" /> Sepetim ({totalItems})
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}