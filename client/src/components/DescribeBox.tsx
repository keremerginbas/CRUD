import { useState } from "react";
import { Sparkles } from "lucide-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_PROMPT_LENGTH, PENDING_PROMPT_KEY } from "@/lib/assistant";
import { trpc } from "@/lib/trpc";

/**
 * Ana sayfadaki "brandanı tarif et" kutusu. Tarifi editöre taşır;
 * editördeki asistan tasarımı hazırlar. Asistan kapalıysa görünmez.
 */
export default function DescribeBox() {
  const [, navigate] = useLocation();
  const [value, setValue] = useState("");
  const status = trpc.ai.status.useQuery(undefined, { staleTime: 5 * 60_000 });

  if (!status.data?.enabled) return null;

  return (
    <form
      className="mt-8 max-w-2xl rounded-2xl border border-primary/30 bg-card/70 p-3 shadow-sm backdrop-blur"
      onSubmit={(event) => {
        event.preventDefault();
        const prompt = value.trim().slice(0, MAX_PROMPT_LENGTH);
        if (!prompt) return;
        try {
          window.sessionStorage.setItem(PENDING_PROMPT_KEY, prompt);
        } catch {
          // Depolama kapalıysa editör boş açılır; müşteri tarifi orada yazabilir.
        }
        navigate("/tasarim-editoru");
      }}
    >
      <label htmlFor="describe-input" className="flex items-center gap-2 px-1 text-sm font-semibold">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
        Brandanızı tarif edin, biz tasarlayalım
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input
          id="describe-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={MAX_PROMPT_LENGTH}
          placeholder="Örn. kafem için 4×3 şeffaf branda, üstünde Kahve Durağı yazsın"
          className="h-11 bg-background"
        />
        <Button type="submit" size="lg" className="h-11 shrink-0" disabled={!value.trim()}>
          Tasarla
        </Button>
      </div>
    </form>
  );
}
