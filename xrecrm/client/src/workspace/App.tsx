import { ThemeProvider, ThemeButton } from "./components/ThemePreferences";
import { CustomerCallDialog } from "./components/LeadQuickActions";
import "./communication.css";
import "./crm-upgrade.css";
import WorktimeMini from "./components/WorktimeMini";
import type { AccessModule } from "../../../shared/access";
import AppointmentNotifications from "./components/AppointmentNotifications";
import IncomingCall from "./components/IncomingCall";
import CallWindow from "./components/CallWindow";
import Webphone from "./components/Webphone";
import { useState, useEffect, lazy, Suspense } from "react";
import {
  LayoutDashboard,
  Users,
  Columns3,
  MessageCircle,
  Phone,
  Radio,
  Workflow,
  Webhook,
  Link2,
  Blocks,
  Settings,
  Search,
  Bell,
  ChevronDown,
  Plus,
  ArrowUpRight,
  Menu,
  X,
  PanelLeftClose,
  HelpCircle,
  Command,
  LogIn,
  ShieldCheck,
  Check,
  Activity,
  Clock,
  ExternalLink,
  CalendarDays,
  CheckSquare,
  Building2,
  Building,
  FileSignature,
  Percent,
  ScrollText,
  Store,
  MessagesSquare,
  BarChart3,
  ContactRound,
  Sparkles,
  History,
  DatabaseBackup,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { StoreProvider, useStore } from "./store";
import { Lead, Stage } from "./data";
import { Avatar, Badge, Modal, PageTitle } from "./components/ui";
import {
  AssistantProvider,
  GlobalAssistant,
  useAssistant,
} from "./components/Assistant";
import LeadModal from "./components/LeadModal";
import "./style.css";
import "./bitrix.css";
import "./customer.css";
import "./kanban-refresh.css";
import "./night-polish.css";
import "./design/tokens.css";
import "./design/base.css";
import "./design/shell.css";
import "./design/dashboard.css";
import "./design/crm.css";
import "./design/crm-detail.css";
import "./design/suite.css";
import "./design/admin.css";
import "./design/insights.css";
import "./design/comms.css";
import "./design/mobile-fixes.css";
import "./design/kanban-float.css";
import LeadDrawer from "./components/LeadDrawer";
import { SidebarGroup, useSidebarGroups } from "./components/SidebarGroup";
import { PREVIEW, WORKSPACE_SLUG, currentPath, withBase } from "./nav";
import InviteAccept from "./components/InviteAccept";
import { InboxList, useInbox } from "./components/InboxNotifications";
import { usePendingQuotes } from "./quotes";
import { useBranding } from "./branding";
import PasswordReset from "./components/PasswordReset";
import { SignupScreen, WorkspaceLocked, WorkspaceMissing } from "./components/Signup";
import LoginScreen, { QrApprove, type AuthStatus } from "./components/LoginScreen";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const OnlineMeeting = lazy(() => import("./components/OnlineMeeting"));
const CRM = lazy(() => import("./pages/CRM"));
const WhatsApp = lazy(() => import("./pages/WhatsApp"));
const WhatsAppInbox = lazy(() => import("./components/WhatsAppInbox"));
// Bitrix24 yerel uygulaması içinde açılış: yalnızca WhatsApp gelen kutusu.
const embedParams = new URLSearchParams(
  typeof location === "undefined" ? "" : location.search,
);
const EMBED = embedParams.get("embed") === "bitrix";
const EMBED_PHONE = embedParams.get("phone") || undefined;
const Automations = lazy(() => import("./pages/Automations"));
const Lines = lazy(() => import("./pages/Lines"));
const Integrations = lazy(() => import("./pages/Integrations"));
const Directory = lazy(() => import("./pages/Directory"));
const Projects = lazy(() => import("./pages/Projects"));
const Quotes = lazy(() => import("./pages/Quotes"));
const CostOfMoney = lazy(() => import("./pages/CostOfMoney"));
const Senets = lazy(() => import("./pages/Senets"));
const Dealers = lazy(() => import("./pages/Dealers"));
const Work = lazy(() => import("./pages/Work"));
const Feed = lazy(() => import("./pages/Feed"));
const Reports = lazy(() => import("./pages/Reports"));
const AI = lazy(() => import("./pages/AI"));
const N8n = lazy(() => import("./pages/N8n"));
const Access = lazy(() => import("./pages/Access"));
const Employees = lazy(() => import("./pages/Employees"));
const Profile = lazy(() => import("./pages/Profile"));
const DataQuality = lazy(() => import("./pages/DataQuality"));
const Worktime = lazy(() => import("./pages/Worktime"));
const AuditLog = lazy(() => import("./pages/AuditLog"));
const SystemBackups = lazy(() => import("./pages/SystemBackups"));
const Workspaces = lazy(() => import("./pages/Workspaces"));
const Fleet = lazy(() => import("./pages/Fleet"));
const navGroups = [
  {
    id: "work",
    label: "Çalışma alanı",
    items: [
      ["/", "Genel bakış", LayoutDashboard],
      ["/kanban", "CRM", Columns3],
      ["/activities", "Etkinlikler", CalendarDays],
      ["/tasks", "Görevler & projeler", CheckSquare],
      ["/calendar", "Takvim", CalendarDays],
      ["/contacts", "Kişiler", ContactRound],
      ["/companies", "Şirketler", Building2],
      ["/feed", "Akış", MessagesSquare],
    ],
  },
  {
    id: "sales",
    label: "Satış",
    items: [
      ["/projects", "Projeler", Building],
      ["/quotes", "Teklifler", FileSignature],
      ["/senets", "Senetler", ScrollText],
      ["/cost-of-money", "Para maliyeti", Percent],
      ["/dealers", "Bayiler", Store],
    ],
  },
  {
    id: "comms",
    label: "İletişim merkezi",
    items: [
      ["/whatsapp", "WhatsApp", MessageCircle],
      ["/calls", "Aramalar & Yapay Zekâ", Phone],
      ["/lines", "Hat yönetimi", Radio],
    ],
  },
  {
    id: "team",
    label: "Ekip",
    items: [
      ["/worktime", "XRE Mesai", Clock],
      ["/employees", "Çalışanlar", Users],
      ["/structure", "Şirket yapısı", Building2],
    ],
  },
  {
    id: "reports",
    label: "Raporlar",
    items: [
      ["/reports", "CRM analitiği", BarChart3],
      ["/data-quality", "Veri kalitesi", ShieldCheck],
      ["/ai", "XRE Asistan", Sparkles],
    ],
  },
  {
    id: "flows",
    label: "İş akışları",
    items: [
      ["/automations", "Otomasyonlar", Workflow],
      ["/integrations", "Entegrasyonlar", Link2],
    ],
  },
  {
    id: "admin",
    label: "Yönetim",
    items: [
      ["/access", "Erişim izinleri", ShieldCheck],
      ["/audit", "Denetim günlüğü", History],
      ["/system", "Sunucu & yedekler", DatabaseBackup],
      ["/workspaces", "Firmalar", Building2],
      ["/fleet", "Müşteri kurulumları", DatabaseBackup],
    ],
  },
] as const;
// İlk açılışta açık gelen menü grupları; kullanıcı değiştirince tercihi saklanır.
const OPEN_GROUPS = ["work", "sales", "comms"];
// Kenar çubuğunda tek bağlantı altında toplanan sayfalar: sayfanın üstünde sekme olarak görünür.
const pageTabs: Record<string, [string, string][]> = {
  "/integrations": [["/integrations", "Entegrasyonlar"], ["/n8n", "n8n iş akışları"], ["/webhooks", "Webhooklar"]],
  "/employees": [["/employees", "Çalışanlar"], ["/team", "Ekip dizini"]],
};
const tabParent: Record<string, string> = { "/n8n": "/integrations", "/webhooks": "/integrations", "/team": "/employees" };
function Workspace() {
  const { data, demo, user, workspace, setDemo, loading, request } = useStore();
  // Kayıtla açılan firmalarda ortak altyapıya bağlı modüller (WhatsApp, santral, n8n…) kapalıdır.
  const tenant = Boolean(!demo && workspace && !workspace.isDefault);
  const tenantHidden = new Set(["/whatsapp", "/calls", "/lines", "/n8n", "/webhooks", "/integrations", "/apps", "/ai", "/system", "/workspaces", "/fleet"]);
  // Yönetim paneli yalnız panel olarak kurulan sunucuda ve sahibine görünür.
  const [fleetEnabled, setFleetEnabled] = useState(false);
  useEffect(() => {
    if (demo || !user?.isOwner) return void setFleetEnabled(false);
    request("/api/fleet")
      .then((r: { enabled?: boolean }) => setFleetEnabled(Boolean(r?.enabled)))
      .catch(() => setFleetEnabled(false));
  }, [demo, user?.openId]);
  const routeModules: Record<string, AccessModule> = {
    "/feed": "feed",
    "/kanban": "crm",
    "/leads": "crm",
    "/projects": "crm",
    "/quotes": "quotes",
    "/cost-of-money": "quotes",
    "/senets": "quotes",
    "/dealers": "crm",
    "/activities": "crm",
    "/contacts": "contacts",
    "/companies": "companies",
    "/tasks": "tasks",
    "/calendar": "calendar",
    "/team": "users",
    "/employees": "users",
    "/structure": "departments",
    "/worktime": "worktime",
    "/access": "access",
    "/audit": "access",
    "/system": "access",
    "/reports": "reports",
    "/ai": "ai",
    "/whatsapp": "whatsapp",
    "/calls": "calls",
    "/lines": "integrations",
    "/automations": "automations",
    "/n8n": "integrations",
    "/webhooks": "integrations",
    "/integrations": "integrations",
    "/apps": "integrations",
  };
  // Bitrix aktarımı ve uygulama ayarları yalnız çalışma alanı sahibine görünür.
  const ownerOnly = new Set(["/apps", "/workspaces"]);
  const permitted = (url: string) =>
    tenant && tenantHidden.has(url) ? false :
    url === "/workspaces" ? Boolean(!demo && user?.isOwner && workspace?.isDefault) :
    url === "/fleet" ? Boolean(!demo && user?.isOwner && fleetEnabled) :
    ownerOnly.has(url) ? Boolean(user?.isOwner) :
    // Para maliyeti yalnız yöneticiye (Teklifler: yazma) açıktır.
    url === "/cost-of-money" ? Boolean(demo || user?.isOwner || user?.permissions?.quotes?.write) :
    (url === "/data-quality" &&
      Boolean(
        user?.permissions?.crm?.read ||
          user?.permissions?.contacts?.read ||
          user?.permissions?.companies?.read,
      )) ||
    demo ||
    user?.isOwner ||
    (!routeModules[url] && url !== "/data-quality") ||
    Boolean(user?.permissions?.[routeModules[url]]?.read);
  const [path, setPath] = useState(currentPath());
  const [leadModal, setLeadModal] = useState<Lead | undefined | null>(null);
  const [newContext, setNewContext] = useState<{
    stage: Stage;
    pipeline: string;
  }>({ stage: "new", pipeline: "sales" });
  const newLead = (stage: Stage = "new", pipeline = "sales") => {
    setNewContext({ stage, pipeline });
    setLeadModal(undefined);
  };
  const [sidebar, setSidebar] = useState(false);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const inbox = useInbox();
  const pendingQuotes = usePendingQuotes();
  const branding = useBranding();
  // Firmaya özel (tek firmalı) kurulumda "Firmalar" bağlantısı gösterilmez.
  const inSidebar = (url: string) => permitted(url) && !(url === "/workspaces" && branding.name);
  const isActive = (url: string) =>
    url === "/kanban" ? ["/kanban", "/leads", "/activities", "/calendar"].includes(path) : path === url || tabParent[path] === url;
  const activeGroup = navGroups.find((g) => g.items.some(([url]) => isActive(url)))?.id;
  const groups = useSidebarGroups(OPEN_GROUPS, activeGroup);
  // Menüde bağlantının yanında görünen sayılar; 0 da gösterilen bağlantılar null dönmez.
  const navCount = (url: string): number | null =>
    url === "/whatsapp"
      ? data.messages.filter((m) => m.direction === "inbound").length
      : url === "/tasks"
        ? data.tasks.filter((t) => t.status !== "done").length
        : url === "/quotes" && pendingQuotes.pending > 0
          ? pendingQuotes.pending
          : null;
  // Telefonda menü açıkken arkadaki sayfa kaymasın (CSS'te kök :has() yerine sınıf kullanılır).
  useEffect(() => {
    document.documentElement.classList.toggle("xre-drawer-open", sidebar);
    return () => document.documentElement.classList.remove("xre-drawer-open");
  }, [sidebar]);
  const [help, setHelp] = useState(false);
  const [messageLead, setMessageLead] = useState<string | undefined>();
  const [profile, setProfile] = useState(false);
  const [callLead, setCallLead] = useState<string>();
  const [meeting, setMeeting] = useState<{ leadId?: string } | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const navigate = (p: string) => {
    history.pushState({}, "", withBase(p));
    setPath(p);
    setSidebar(false);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const pop = () => setPath(currentPath());
    const meetingEvent = (e: Event) =>
      setMeeting((e as CustomEvent).detail || {});
    const callEvent = (e: Event) =>
      setCallLead((e as CustomEvent).detail?.leadId);
    window.addEventListener("xre:meeting", meetingEvent);
    window.addEventListener("xre:call", callEvent);
    window.addEventListener("popstate", pop);
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
        document
          .querySelector<HTMLInputElement>(".global-search input")
          ?.focus();
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifications(false);
        setLeadModal(null);
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("xre:meeting", meetingEvent);
      window.removeEventListener("xre:call", callEvent);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const name = user?.name || "XRE Ekibi";
  const message = (id: string) => {
    setMessageDraft("");
    setMessageLead(id);
    navigate("/whatsapp");
  };
  const current =
    navGroups
      .flatMap((g) => [...g.items])
      .find(
        (i) =>
          i[0] ===
          (["/leads", "/activities", "/calendar"].includes(path)
            ? "/kanban"
            : path),
      )?.[1] || ({ "/profile": "Profilim", "/n8n": "n8n iş akışları", "/webhooks": "Webhooklar", "/team": "Ekip dizini" } as Record<string, string>)[path] || "Ayarlar";
  // Bitrix içinde her zaman canlı veri gösterilir.
  useEffect(() => {
    if (EMBED && user && demo) setDemo(false);
  }, [user, demo]);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authChecked, setAuthChecked] = useState(PREVIEW);
  const [authOpen, setAuthOpen] = useState(false);
  const [dismissedNow, setDismissedNow] = useState(false);
  const [dismissedSession] = useState(() => {
    try {
      return sessionStorage.getItem("xre-login-dismissed") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (PREVIEW) return;
    fetch("/api/auth/status", { credentials: "include" })
      .then((r) => r.json())
      .then((s) => {
        if (!s || typeof s !== "object" || !s.providers) return;
        setAuthStatus(s as AuthStatus);
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);
  // Ücretsiz kayıt ayarı ve (firma adresindeyse) o firmanın adı.
  const [signupConfig, setSignupConfig] = useState({ signup: false, trialDays: 5 });
  const [slugInfo, setSlugInfo] = useState<{ slug: string; name: string } | "missing" | null>(null);
  useEffect(() => {
    if (PREVIEW || EMBED) return;
    fetch("/api/workspaces/config")
      .then((r) => r.json())
      .then((c) => setSignupConfig({ signup: Boolean(c?.signup), trialDays: Number(c?.trialDays) || 5 }))
      .catch(() => {});
    if (!WORKSPACE_SLUG) return;
    fetch(`/api/workspaces/public/${WORKSPACE_SLUG}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((w) => setSlugInfo(w && !w.isDefault ? { slug: w.slug, name: w.name } : w ? null : "missing"))
      .catch(() => setSlugInfo("missing"));
  }, []);
  // Giriş ekranı gerekip gerekmediği ilk çizimde bilinir; arada pano görünmez.
  const params = new URLSearchParams(location.search);
  const autoLogin = Boolean(
    authStatus &&
      !user &&
      !loading &&
      !dismissedNow &&
      (!dismissedSession ||
        Boolean(WORKSPACE_SLUG) ||
        authStatus.needsSetup ||
        params.has("login_error") ||
        params.has("giris")),
  );
  const login = () => {
    if (PREVIEW) {
      toast.info(
        "Bu bir önizleme: giriş ve canlı CRM için uygulamayı kendi bilgisayarınızda veya sunucunuzda çalıştırın.",
      );
      return;
    }
    if (authStatus) {
      setAuthOpen(true);
      return;
    }
    // Durum henüz gelmediyse tekrar sor; gelmezse yerel giriş ekranını varsayılanla aç.
    fetch("/api/auth/status", { credentials: "include" })
      .then((r) => r.json())
      .then((s) => (s?.providers ? (s as AuthStatus) : null))
      .catch(() => null)
      .then((s) => {
        setAuthStatus(
          s || {
            needsSetup: false,
            providers: { local: true, qr: true, manus: false, google: false, facebook: false, apple: false },
          },
        );
        setAuthOpen(true);
      });
  };
  const dismissLogin = () => {
    try {
      sessionStorage.setItem("xre-login-dismissed", "1");
    } catch {
      /* depolama kapalı */
    }
    setDismissedNow(true);
    setAuthOpen(false);
  };
  if (EMBED) {
    if (!PREVIEW && loading) return <BootSplash />;
    if (!user) return <EmbedNoSession />;
    return (
      <div className="bitrix-embed">
        <Suspense fallback={<BootSplash />}>
          <WhatsAppInbox
            initialPhone={EMBED_PHONE}
            onLead={(l) =>
              window.open(`/whatsapp?lead=${encodeURIComponent(l.id)}`, "_blank", "noopener")
            }
          />
        </Suspense>
      </div>
    );
  }
  if (!PREVIEW && !dismissedSession && (loading || !authChecked))
    return <BootSplash />;
  const logout = () => void request("/api/auth/logout", {}).finally(() => location.reload());
  // E-postadaki şifre sıfırlama bağlantısı: oturum açık olsa da olmasa da bu sayfa açılır.
  const resetToken = /^\/sifre-sifirla\/([A-Za-z0-9_-]{30,80})$/.exec(location.pathname)?.[1];
  if (resetToken) return <PasswordReset token={resetToken} />;
  const inviteToken = /^\/davet\/([A-Za-z0-9_-]{30,80})$/.exec(location.pathname)?.[1];
  if (inviteToken && !WORKSPACE_SLUG) {
    if (user && !demo)
      return (
        <div className="login-screen qr-approve">
          <section className="login-card">
            <h1>Zaten oturum açıksınız</h1>
            <p className="login-sub">Daveti kabul etmek için önce bu hesaptan çıkış yapın.</p>
            <button className="btn primary login-submit" onClick={logout}>Çıkış yap ve daveti aç</button>
            <a className="login-signup-link" href="/">CRM'e dön</a>
          </section>
        </div>
      );
    return <InviteAccept token={inviteToken} />;
  }
  if (!user && path === "/kayit" && !WORKSPACE_SLUG && signupConfig.signup && authStatus && !authStatus.needsSetup)
    return <SignupScreen trialDays={signupConfig.trialDays} />;
  if (!user && WORKSPACE_SLUG && !dismissedNow) {
    if (slugInfo === "missing") return <WorkspaceMissing slug={WORKSPACE_SLUG} signup={signupConfig.signup} />;
    if (!slugInfo || !authStatus) return <BootSplash />;
  }
  if (user && !demo && workspace && (workspace.state === "expired" || workspace.state === "suspended"))
    return <WorkspaceLocked workspace={workspace} onLogout={logout} />;
  if (path === "/qr-onay" && !authOpen && !autoLogin)
    return (
      <QrApprove loggedIn={Boolean(user)} onLogin={() => setAuthOpen(true)} />
    );
  if ((authOpen || autoLogin) && authStatus && !user)
    return (
      <LoginScreen
        status={authStatus}
        onDemo={dismissLogin}
        onClose={authStatus.needsSetup ? undefined : dismissLogin}
        workspace={slugInfo && slugInfo !== "missing" ? slugInfo : null}
        signup={signupConfig.signup && !WORKSPACE_SLUG}
      />
    );
  return (
    <AssistantProvider path={path} leadId={leadModal?.id}>
      <div className="app-shell">
        <aside className={`sidebar ${sidebar ? "open" : ""}`}>
          <div
            className="brand"
            onClick={() => navigate("/")}
            role="button"
            tabIndex={0}
          >
            {branding.logoUrl ? (
              <span className="brand-custom">
                <img src={branding.logoUrl} alt={branding.name || "Firma logosu"} />
                {branding.name && <strong>{branding.name}</strong>}
              </span>
            ) : (
              <img
                src="/xre-crm-logo-white.png"
                alt="XRE CRM"
                className="cx-brand-logo"
              />
            )}
            <button
              className="sidebar-close icon-button"
              onClick={() => setSidebar(false)}
              aria-label="Menüyü kapat"
            >
              <X size={17} />
            </button>
          </div>
          <button
            className="workspace-switch"
            onClick={() => setProfile(!profile)}
          >
            <span className="workspace-avatar">{((tenant ? workspace?.name : branding.name) || "X").slice(0, 1).toLocaleUpperCase("tr-TR")}</span>
            <span>
              <strong>{tenant ? workspace?.name : branding.name || "XRE Real Estate"}</strong>
              <small>Çalışma alanı</small>
            </span>
            <ChevronDown size={15} />
          </button>
          <nav aria-label="Çalışma alanı menüsü">
            {navGroups.map((g) => {
              const items = g.items.filter(([url]) => inSidebar(url));
              if (!items.length) return null;
              return (
                <SidebarGroup
                  key={g.id}
                  id={g.id}
                  label={g.label}
                  open={groups.open.has(g.id)}
                  active={g.id === activeGroup}
                  count={items.reduce((total, [url]) => total + (navCount(url) || 0), 0)}
                  onToggle={() => groups.toggle(g.id)}
                >
                  {items.map(([url, label, Icon]) => {
                    const count = navCount(url);
                    return (
                      <button key={url} className={`nav-item ${isActive(url) ? "active" : ""}`} onClick={() => navigate(url)}>
                        <Icon size={18} />
                        <span>{branding.name ? label.replace(/^XRE /, "") : label}</span>
                        {count !== null && (
                          <b className="nav-count" title={url === "/quotes" ? (pendingQuotes.manager ? "Onay bekleyen teklifler" : "Onay bekleyen teklifleriniz") : undefined}>
                            {count}
                          </b>
                        )}
                      </button>
                    );
                  })}
                </SidebarGroup>
              );
            })}
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-status">
              <span className="green-dot" />
              <div>
                <strong>
                  {demo ? "Demo çalışma alanı" : "CRM çalışma alanı"}
                </strong>
                <small>
                  {demo
                    ? "Örnek verilerle keşfedin"
                    : "Kimliği doğrulanmış veriler"}
                </small>
              </div>
              <ShieldCheck size={15} />
            </div>
            <button
              className={`nav-item ${path === "/settings" ? "active" : ""}`}
              onClick={() => navigate("/settings")}
            >
              <Settings size={18} />
              <span>Ayarlar</span>
            </button>
            <button className="nav-item" onClick={() => setHelp(true)}>
              <HelpCircle size={18} />
              <span>Yardım & kaynaklar</span>
              <ArrowUpRight size={14} />
            </button>
            <button
              className="user-profile"
              onClick={() => setProfile(!profile)}
            >
              <Avatar name={name} size={34} />
              <span>
                <strong>{name}</strong>
                <small>{user ? "Yetkili kullanıcı" : "Demo görünümü"}</small>
              </span>
              <ChevronDown size={14} />
            </button>
          </div>
        </aside>
        {sidebar && (
          <div className="sidebar-overlay" onClick={() => setSidebar(false)} />
        )}
        <div className="workspace-main">
          <header className="topbar">
            <button
              className="mobile-menu icon-button"
              onClick={() => setSidebar(true)}
              aria-label="Menüyü aç"
            >
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              <span>Çalışma alanı</span>
              <span>/</span>
              <strong>{branding.name ? String(current).replace(/^XRE /, "") : current}</strong>
            </div>
            <div className="topbar-actions">
              <ThemeButton />
              {!tenant && <AssistantTopbar />}
              <div className="global-search">
                <Search size={16} />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  placeholder="Her yerde ara…"
                  // Tarayıcının şifre yöneticisi bu kutuyu kullanıcı adı alanı sanıp e-posta yazmasın.
                  type="search"
                  name="xre-arama"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore
                />
                <kbd>⌘ K</kbd>
                {searchOpen && (
                  <div className="search-results">
                    <div className="search-results-title">
                      {search ? "MÜŞTERİ SONUÇLARI" : "HIZLI ERİŞİM"}
                      <button
                        className="icon-button"
                        onClick={() => setSearchOpen(false)}
                        aria-label="Aramayı kapat"
                      >
                        <X size={13} />
                      </button>
                    </div>
                    {search
                      ? data.leads
                          .filter((l) =>
                            `${l.name} ${l.phone} ${l.company}`
                              .toLocaleLowerCase("tr")
                              .includes(search.toLocaleLowerCase("tr")),
                          )
                          .slice(0, 6)
                          .map((l) => (
                            <button
                              key={l.id}
                              onClick={() => {
                                setLeadModal(l);
                                setSearchOpen(false);
                              }}
                            >
                              <Avatar name={l.name} size={27} />
                              <span>
                                {l.name}
                                <small>{l.company}</small>
                              </span>
                              <ArrowUpRight size={14} />
                            </button>
                          ))
                      : [
                          ["/leads", "Müşterilere git"],
                          ["/whatsapp", "WhatsApp gelen kutusu"],
                          ["/integrations", "Entegrasyonları yönet"],
                        ].map(([p, t]) => (
                          <button
                            key={p}
                            onClick={() => {
                              navigate(p);
                              setSearchOpen(false);
                            }}
                          >
                            <ArrowUpRight size={15} />
                            {t}
                          </button>
                        ))}
                    {search &&
                      !data.leads.some((l) =>
                        l.name.toLowerCase().includes(search.toLowerCase()),
                      ) && (
                        <p className="search-empty">
                          Aramanızı telefon veya portföy adıyla
                          daraltabilirsiniz.
                        </p>
                      )}
                  </div>
                )}
              </div>
              <span className="topbar-separator" />
              {tenant && workspace?.state === "trial" && (
                <span className={`trial-chip ${(workspace.daysLeft ?? 9) <= 1 ? "urgent" : ""}`} title="Deneme süresi dolunca verileriniz saklanır; devam etmek için bize yazmanız yeterli.">
                  Deneme: {workspace.daysLeft} gün kaldı
                </span>
              )}
              {/* Giriş yapmış kullanıcıda veri modu düğmesi gösterilmez: gerçek veriyle çalışırken demo
                  görünümüne geçmek kafa karıştırıyordu. Yalnız demo gezilirken "çıkış" olarak görünür. */}
              {demo && (
                <button
                  className="demo-switch"
                  onClick={() => {
                    if (!user) login();
                    else setDemo(false);
                  }}
                >
                  <span className="amber-dot" />
                  {user ? "Demo modu · gerçek veriye dön" : "Demo modu · giriş yap"}
                </button>
              )}
              <AppointmentNotifications
                onLead={(id) =>
                  setLeadModal(data.leads.find((l) => l.id === id) || null)
                }
              />
              <IncomingCall
                onLead={(id) =>
                  setLeadModal(data.leads.find((l) => l.id === id) || null)
                }
              />
              <CallWindow
                onLead={(id) =>
                  setLeadModal(data.leads.find((l) => l.id === id) || null)
                }
              />
              <Webphone
                onLead={(id) =>
                  setLeadModal(data.leads.find((l) => l.id === id) || null)
                }
              />
              <div className="notification-wrap">
                <button
                  className={`icon-button bell ${notifications ? "selected" : ""}`}
                  onClick={() => {
                    if (!notifications) {
                      inbox.reload();
                      inbox.markRead();
                    }
                    setNotifications(!notifications);
                  }}
                  aria-label={inbox.unread ? `Bildirimler (${inbox.unread} okunmamış)` : "Bildirimler"}
                >
                  <Bell size={19} />
                  {(inbox.unread > 0 || data.events.length > 0) && <i />}
                </button>
                {notifications && (
                  <div className="notification-panel">
                    <InboxList
                      items={inbox.items}
                      onLead={(id) => {
                        setLeadModal(data.leads.find((l) => l.id === id) || null);
                        setNotifications(false);
                      }}
                    />
                    <h3>
                      Son hareketler<Badge>{data.events.length}</Badge>
                    </h3>
                    {data.events.slice(0, 5).map((e) => (
                      <button
                        key={e.id}
                        onClick={() => {
                          navigate("/webhooks");
                          setNotifications(false);
                        }}
                      >
                        <span className="activity-icon">
                          <Activity size={16} />
                        </span>
                        <span>
                          <strong>{e.title}</strong>
                          <small>{e.detail}</small>
                        </span>
                      </button>
                    ))}
                    <button
                      className="notification-footer"
                      onClick={() => {
                        navigate("/webhooks");
                        setNotifications(false);
                      }}
                    >
                      Tüm olayları görüntüle
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                )}
              </div>
              <button
                className="top-avatar"
                onClick={() => setProfile(!profile)}
                aria-label="Hesap menüsü"
              >
                <Avatar name={name} size={31} />
              </button>
            </div>
          </header>
          <main
            className={`page-content ${path === "/kanban" ? "kanban-page" : ""}`}
          >
            {permitted(path) && pageTabs[tabParent[path] || path] && (
              <div className="page-tabs" role="tablist">
                {pageTabs[tabParent[path] || path]
                  .filter(([url]) => permitted(url))
                  .map(([url, label]) => (
                    <button key={url} type="button" role="tab" aria-selected={path === url} className={path === url ? "active" : ""} onClick={() => navigate(url)}>
                      {label}
                    </button>
                  ))}
              </div>
            )}
            {!permitted(path) ? (
              <>
                <PageTitle
                  title="Bu modüle erişiminiz yok"
                  description="Çalışma alanı sahibi Erişim izinleri ekranından rolünüzü düzenleyebilir."
                />
                <button
                  className="btn secondary"
                  onClick={() => navigate("/profile")}
                >
                  Profilime git
                </button>
              </>
            ) : path === "/data-quality" ? (
              <DataQuality navigate={navigate} onLead={setLeadModal} />
            ) : path === "/audit" ? (
              <AuditLog
                onLead={(id) =>
                  setLeadModal(data.leads.find((l) => l.id === id) || null)
                }
              />
            ) : path === "/system" ? (
              <SystemBackups />
            ) : path === "/workspaces" ? (
              <Workspaces />
            ) : path === "/access" ? (
              <Access />
            ) : path === "/employees" || path === "/structure" ? (
              <Employees structure={path === "/structure"} />
            ) : path === "/profile" ? (
              <Profile />
            ) : path === "/worktime" ? (
              <Worktime navigate={navigate} />
            ) : path === "/" ? (
              <Dashboard
                navigate={navigate}
                onLead={setLeadModal}
                onNew={() => newLead()}
              />
            ) : ["/leads", "/kanban", "/activities", "/calendar"].includes(
                path,
              ) ? (
              <CRM
                key={path}
                kanban={path === "/kanban"}
                view={
                  path === "/kanban"
                    ? "kanban"
                    : path === "/leads"
                      ? "list"
                      : path === "/activities"
                        ? "activities"
                        : "calendar"
                }
                onMessage={message}
                navigate={navigate}
                onNewAt={(stage, pipeline) => newLead(stage, pipeline)}
                onLead={setLeadModal}
                onNew={() => newLead()}
              />
            ) : path === "/contacts" ||
              path === "/companies" ||
              path === "/team" ? (
              <Directory
                type={
                  path === "/contacts"
                    ? "contacts"
                    : path === "/companies"
                      ? "companies"
                      : "members"
                }
                onLead={setLeadModal}
                navigate={navigate}
              />
            ) : path === "/projects" ? (
              <Projects />
            ) : path === "/quotes" ? (
              <Quotes />
            ) : path === "/cost-of-money" ? (
              <CostOfMoney />
            ) : path === "/senets" ? (
              <Senets />
            ) : path === "/dealers" ? (
              <Dealers />
            ) : path === "/tasks" ? (
              <Work onLead={setLeadModal} />
            ) : path === "/feed" ? (
              <Feed onLead={setLeadModal} />
            ) : path === "/ai" ? (
              <AI
                navigate={navigate}
                onLead={(id) =>
                  setLeadModal(data.leads.find((l) => l.id === id) || null)
                }
              />
            ) : path === "/fleet" ? (
              <Fleet />
            ) : path === "/n8n" ? (
              <N8n navigate={navigate} />
            ) : path === "/reports" ? (
              <Reports onLead={setLeadModal} navigate={navigate} />
            ) : path === "/whatsapp" ? (
              <WhatsApp
                initialLead={
                  messageLead ||
                  new URLSearchParams(location.search).get("lead") ||
                  undefined
                }
                initialDraft={messageDraft}
                onDraftConsumed={() => setMessageDraft("")}
                onLead={setLeadModal}
              />
            ) : path === "/automations" ? (
              <Automations />
            ) : path === "/lines" || path === "/calls" ? (
              <Lines calls={path === "/calls"} navigate={navigate} />
            ) : path === "/integrations" ||
              path === "/webhooks" ||
              path === "/apps" ? (
              <Integrations
                webhooks={path === "/webhooks"}
                local={path === "/apps"}
              />
            ) : path === "/settings" ? (
              <>
                <PageTitle
                  eyebrow="ÇALIŞMA ALANI AYARLARI"
                  title="Kontrol sizde."
                  description="Çalışma modunuzu ve güvenli entegrasyon ayarlarınızı yönetin."
                />
                <section className="panel settings-panel">
                  {demo && (
                  <div className="setting-row">
                    <div>
                      <h3>Veri modu</h3>
                      <p>
                        Demo verileri yalnızca bu tarayıcıda saklanır. Canlı
                        CRM, kimlik doğrulaması ve kalıcı veritabanı kullanır.
                      </p>
                    </div>
                    <button
                      className="btn secondary"
                      onClick={() => (demo && !user ? login() : setDemo(!demo))}
                    >
                      {demo ? "Canlı CRM’ye geç" : "Demo görünümüne geç"}
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                  )}
                  <div className="setting-row">
                    <div>
                      <h3>Güvenli entegrasyonlar</h3>
                      <p>
                        WhatsApp, Vapi ve SIP anahtarları yalnızca sunucuda
                        tutulur.
                      </p>
                    </div>
                    <button
                      className="btn secondary"
                      onClick={() => navigate("/integrations")}
                    >
                      Entegrasyonları aç
                      <ArrowUpRight size={15} />
                    </button>
                  </div>
                  <div className="setting-row">
                    <div>
                      <h3>Hesap oturumu</h3>
                      <p>
                        {user
                          ? `${user.name || "Kullanıcı"} olarak giriş yapıldı.`
                          : "Şu anda demo modundasınız. Gerçek veri için giriş gerekir."}
                      </p>
                    </div>
                    <button className="btn primary" onClick={login}>
                      <LogIn size={16} />
                      {user ? "Oturumu doğrula" : "Güvenli giriş"}
                    </button>
                  </div>
                </section>
              </>
            ) : (
              <>
                <PageTitle
                  title="Bu sayfa bulunamadı."
                  description="Çalışma alanınıza geri dönerek devam edebilirsiniz."
                />
                <button className="btn primary" onClick={() => navigate("/")}>
                  Genel bakışa dön
                </button>
              </>
            )}
            <footer className="workspace-footer">
              <span>
                {branding.name ? `© 2026 ${branding.name}` : (
                  <>
                    © 2026 XRE CRM <i /> Bağlantıdan fırsata.
                  </>
                )}
              </span>
              <span>
                <span className={demo ? "amber-dot" : "green-dot"} />
                {demo
                  ? "Demo verileri · Gerçek iletişim gönderilmez"
                  : "CRM çalışma alanı"}
              </span>
            </footer>
          </main>
        </div>
        {leadModal === undefined && (
          <LeadModal
            initialStage={newContext.stage}
            initialPipeline={newContext.pipeline}
            onClose={() => setLeadModal(null)}
            onMessage={message}
          />
        )}
        {leadModal && (
          <LeadDrawer
            key={leadModal.id}
            lead={leadModal}
            onClose={() => setLeadModal(null)}
            onMessage={(id) => {
              setLeadModal(null);
              message(id);
            }}
          />
        )}
        {callLead && (
          <CustomerCallDialog
            key={`call-${callLead}`}
            leadId={callLead}
            onClose={() => setCallLead(undefined)}
          />
        )}
        {meeting && (
          <Suspense fallback={null}>
            <OnlineMeeting
              key={`meet-${meeting.leadId || "new"}`}
              leadId={meeting.leadId}
              onClose={() => setMeeting(null)}
              onShare={(id, text) => {
                setMessageLead(id);
                setMessageDraft(text);
                navigate("/whatsapp");
              }}
            />
          </Suspense>
        )}
        {profile && (
          <Modal
            title="XRE çalışma alanı"
            subtitle="Güvenli CRM ve iletişim yönetimi"
            onClose={() => setProfile(false)}
          >
            <div className="modal-content profile-modal">
              <Avatar name={name} size={54} />
              <h3>{name}</h3>
              <p>
                {user
                  ? "Kimliği doğrulanmış oturum"
                  : "Demo modunda örnek verileri görüntülüyorsunuz."}
              </p>
              <Badge tone="green">{branding.name || "XRE Real Estate"}</Badge>
              <WorktimeMini
                navigate={(p) => {
                  setProfile(false);
                  navigate(p);
                }}
              />
              <div className="cx-profile-links">
                <ThemeButton />
                <button
                  className="btn secondary"
                  onClick={() => {
                    setProfile(false);
                    navigate("/profile");
                  }}
                >
                  Profilimi düzenle
                </button>
                {permitted("/access") && (
                  <button
                    className="btn secondary"
                    onClick={() => {
                      setProfile(false);
                      navigate("/access");
                    }}
                  >
                    <ShieldCheck size={14} />
                    Erişim izinleri
                  </button>
                )}
              </div>
              {user && (
                <button
                  className="text-button"
                  onClick={() =>
                    void request("/api/auth/logout", {})
                      .catch(() => undefined)
                      .finally(() => location.reload())
                  }
                >
                  Güvenli çıkış
                </button>
              )}
              <button className="btn primary full-width" onClick={login}>
                <LogIn size={16} />
                {loading
                  ? "Oturum kontrol ediliyor…"
                  : user
                    ? "Güvenli oturumu yenile"
                    : "Canlı CRM için giriş yap"}
              </button>
            </div>
          </Modal>
        )}
        {help && (
          <Modal
            title="CRM kullanım rehberi"
            subtitle="İletişim ve satış süreçlerini birlikte yönetin."
            onClose={() => setHelp(false)}
          >
            <div className="modal-content help-content">
              <h3>1. Müşteri ekleyin</h3>
              <p>
                Yeni müşteri düğmesiyle ad, telefon, portföy ve fırsat değerini
                kaydedin.
              </p>
              <h3>2. Aşamalar arasında taşıyın</h3>
              <p>
                Satış Kanbanı’nda kartları sürükleyin. İlgili aşama kuralları
                otomatik tetiklenir.
              </p>
              <h3>3. İletişim kanallarını bağlayın</h3>
              <p>
                Entegrasyonlar bölümünde gerekli güvenli sunucu değişkenlerini
                görebilirsiniz. QR için Evolution API, mesajlaşma için Meta
                Cloud API, telefon için PBX ve Vapi gerekir.
              </p>
              <div className="info-banner slim">
                <ShieldCheck size={17} />
                <p>
                  Demo işlemleri gerçek mesaj veya arama göndermez. Canlı
                  işlemler için doğrulanmış oturum ve sağlayıcı kurulumu
                  gerekir.
                </p>
              </div>
            </div>
          </Modal>
        )}
        {!tenant && <GlobalAssistant
          navigate={navigate}
          onLead={(id) =>
            setLeadModal(data.leads.find((l) => l.id === id) || null)
          }
        />}
      </div>
    </AssistantProvider>
  );
}
function AssistantTopbar() {
  const ai = useAssistant();
  return (
    <button
      className="ai-topbar-button"
      onClick={() => ai.setOpen(!ai.open)}
      aria-label="Üst menüden asistanı aç"
    >
      <Sparkles size={15} />
      <span>Asistan</span>
    </button>
  );
}
export default function App() {
  return (
    <StoreProvider>
      <ThemeProvider>
        <Suspense
          fallback={
            <div className="initial-loading">
              <img src="/xre-crm-logo-white.png" alt="XRE CRM" />
              <p>Çalışma alanınız hazırlanıyor…</p>
            </div>
          }
        >
          <Workspace />
        </Suspense>
        <Toaster position="bottom-right" richColors closeButton />
      </ThemeProvider>
    </StoreProvider>
  );
}

function BootSplash() {
  return (
    <div className="initial-loading boot-splash" role="status">
      <img src="/xre-crm-logo-white.png" alt="XRE CRM" />
      <p>Çalışma alanınız hazırlanıyor…</p>
    </div>
  );
}

function EmbedNoSession() {
  return (
    <div className="initial-loading boot-splash embed-no-session" role="status">
      <img src="/xre-crm-logo-white.png" alt="XRE CRM" />
      <p>
        CRM oturumu açılamadı. Tarayıcınız Bitrix içindeki çerezleri engelliyor
        olabilir.
      </p>
      <a className="btn primary" href="/whatsapp" target="_blank" rel="noopener">
        WhatsApp'ı yeni sekmede aç
      </a>
    </div>
  );
}
