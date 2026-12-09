import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { ADMIN_HOME_PATH, ADMIN_LOGIN_PATH } from "@/const";
import { useTheme } from "@/contexts/ThemeContext";
import { company } from "@shared/site";
import { ExternalLink, Layers, LayoutDashboard, LogOut, Mail, Newspaper, Moon, Package, Sun } from "lucide-react";

const menuItems = [
  { icon: LayoutDashboard, label: "Genel Bakış", path: ADMIN_HOME_PATH, exact: true },
  { icon: Package, label: "Siparişler", path: "/yonetim/siparisler", exact: false },
  { icon: Mail, label: "Mesajlar", path: "/yonetim/mesajlar", exact: false },
  { icon: Newspaper, label: "Blog", path: "/yonetim/blog", exact: false },
];

/** Yönetim paneli iskeleti: oturum yoksa giriş sayfasına yönlendirir. */
export default function DashboardLayout({ title, children }: { title: string; children: ReactNode }) {
  const { loading, isAdmin, user, logout, logoutPending } = useAuth();
  const [location, navigate] = useLocation();
  const { theme, toggleTheme } = useTheme();
  const themeLabel = theme === "dark" ? "Açık temaya geç" : "Koyu temaya geç";

  useEffect(() => {
    if (!loading && !isAdmin) navigate(ADMIN_LOGIN_PATH, { replace: true });
  }, [loading, isAdmin, navigate]);

  if (loading || !isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background" role="status">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <span className="sr-only">Oturum kontrol ediliyor</span>
      </div>
    );
  }

  const isActive = (path: string, exact: boolean) =>
    exact ? location === path : location.startsWith(path) || (path === "/yonetim/siparisler" && location.startsWith("/yonetim/siparis/"));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-xl">
        <div className="container flex flex-wrap items-center justify-between gap-3 py-3">
          <Link href={ADMIN_HOME_PATH} className="flex items-center gap-3 rounded-xl">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="display-font text-lg font-bold">{company.name} Yönetim</span>
          </Link>

          <nav aria-label="Yönetim menüsü" className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
            {menuItems.map((item) => {
              const active = isActive(item.path, item.exact);
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="hidden items-center gap-1 rounded-full px-3 py-2 text-sm text-muted-foreground hover:text-primary sm:inline-flex"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> Siteyi Gör
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeLabel}
              title={themeLabel}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/60 text-muted-foreground hover:text-primary"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              disabled={logoutPending}
              onClick={() => {
                void logout().then(() => navigate(ADMIN_LOGIN_PATH, { replace: true }));
              }}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-2 text-sm font-semibold text-muted-foreground hover:border-destructive/50 hover:text-destructive disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" /> Çıkış
            </button>
          </div>
        </div>
      </header>

      <main id="icerik" className="container py-8">
        <div className="mb-6">
          <h1 className="display-font text-3xl font-bold">{title}</h1>
          {user?.name && <p className="mt-1 text-sm text-muted-foreground">Oturum: {user.name}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}
