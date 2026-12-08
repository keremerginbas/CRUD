import type { ReactNode } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { cn } from "@/lib/utils";

/** Tüm sayfaların ortak iskeleti: sabit üst menü, ana içerik ve alt bilgi. */
export default function PageLayout({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main id="icerik" className={cn("flex-1", className)}>
        {children}
      </main>
      <Footer />
    </div>
  );
}
