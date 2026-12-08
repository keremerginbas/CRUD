import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { ADMIN_HOME_PATH } from "@/const";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { company } from "@shared/site";
import { Layers, Loader2, LogIn } from "lucide-react";

export default function AdminLogin() {
  const [, navigate] = useLocation();
  const { isAdmin, loading, login, loginPending, loginError } = useAuth();
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!loading && isAdmin) navigate(ADMIN_HOME_PATH, { replace: true });
  }, [loading, isAdmin, navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) return;
    try {
      await login(password);
      navigate(ADMIN_HOME_PATH, { replace: true });
    } catch {
      // Hata mesajı loginError üzerinden gösterilir.
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <main id="icerik" className="industrial-card w-full max-w-sm rounded-3xl p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Layers className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <h1 className="display-font text-xl font-bold">Yönetim Girişi</h1>
            <p className="text-xs text-muted-foreground">{company.name} yönetim paneli</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="admin-password" className="mb-1.5 block">
              Parola
            </Label>
            <Input
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(loginError)}
              aria-describedby={loginError ? "admin-login-error" : undefined}
            />
          </div>

          {loginError && (
            <p id="admin-login-error" role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {loginError}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={loginPending || !password}>
            {loginPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Giriş yapılıyor...
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" aria-hidden="true" /> Giriş Yap
              </>
            )}
          </Button>
        </form>

        <Link href="/" className="mt-6 block rounded text-center text-sm text-muted-foreground hover:text-primary">
          Siteye dön
        </Link>
      </main>
    </div>
  );
}
