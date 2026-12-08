import { useState } from "react";
import { Link, useLocation } from "wouter";
import PageLayout from "@/components/PageLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { company } from "@shared/site";
import { PackageSearch, Search } from "lucide-react";

/** Sipariş sorgulama: üyelik yoktur, sipariş numarasıyla durum görüntülenir. */
function readRecentOrderNumbers(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem("brandan-order-numbers") || "[]") as unknown;
    return Array.isArray(saved) ? saved.filter((value): value is string => typeof value === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

export default function MyOrders() {
  const [, navigate] = useLocation();
  const [recentOrders] = useState(readRecentOrderNumbers);
  const [orderNumber, setOrderNumber] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = orderNumber.trim().replace(/^#/, "");
    if (value.length < 6 || value.length > 32) {
      setError("Lütfen sipariş numaranızı eksiksiz yazın.");
      return;
    }
    navigate(`/siparis/${encodeURIComponent(value)}`);
  };

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container">
        <div className="industrial-card mx-auto max-w-xl rounded-3xl p-8">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <PackageSearch className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="display-font text-3xl font-bold">Sipariş Sorgula</h1>
          <p className="mt-3 text-muted-foreground">
            Sipariş numaranızı yazarak siparişinizin güncel durumunu görüntüleyebilirsiniz.
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <Label htmlFor="order-number" className="mb-1.5 block">
                Sipariş numarası
              </Label>
              <Input
                id="order-number"
                name="orderNumber"
                autoComplete="off"
                value={orderNumber}
                onChange={(event) => {
                  setOrderNumber(event.target.value);
                  setError("");
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "order-number-error" : undefined}
              />
              {error && (
                <p id="order-number-error" className="mt-1 text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" className="w-full">
              <Search className="h-4 w-4" aria-hidden="true" /> Siparişi Sorgula
            </Button>
          </form>

          {recentOrders.length > 0 && (
            <div className="mt-6 border-t border-border pt-5">
              <h2 className="text-sm font-semibold">Bu cihazdan verdiğiniz son siparişler</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {recentOrders.map((number) => (
                  <li key={number}>
                    <Link
                      href={`/siparis/${encodeURIComponent(number)}`}
                      className="inline-block rounded-full border border-border bg-background px-3 py-1 font-mono text-xs hover:border-primary/50 hover:text-primary"
                    >
                      {number}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-6 text-sm text-muted-foreground">
            Sipariş numaranızı bulamıyorsanız{" "}
            <a href={`tel:${company.phoneE164}`} className="font-semibold text-primary hover:underline">
              {company.phone}
            </a>{" "}
            numarasından veya{" "}
            <Link href="/iletisim" className="font-semibold text-primary hover:underline">
              iletişim sayfasından
            </Link>{" "}
            bize ulaşabilirsiniz.
          </p>
        </div>
      </div>
    </PageLayout>
  );
}
