/*
 * Kartvizit asistanı: müşteri kartını yazarak tarif eder, asistan bilgileri ve tasarım tercihlerini
 * editördeki karta işler. Tasarımın kendisi editörde durur; bu panel yalnızca değişiklik önerir.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import type { CardDesign } from "@shared/cards";

const MAX_LENGTH = 600;

type Message = { role: "user" | "assistant"; content: string };

const EXAMPLES = ["Avukatım, koyu ve ciddi bir kart", "Kahve dükkânım için kraft ve sıcak tonlar", "Ad: Ayşe Yılmaz, Mimar, 0555 111 22 33"];

type Props = {
  design: CardDesign;
  /** Müşteri logo yüklediyse true; asistan logoyu ancak o zaman hesaba katar. */
  hasLogo: boolean;
  /** Asistanın hazırladığı tasarımı editöre uygular. */
  onApply: (design: CardDesign) => void;
};

export default function CardAssistant({ design, hasLogo, onApply }: Props) {
  const status = trpc.ai.status.useQuery(undefined, { staleTime: 5 * 60_000 });
  const mutation = trpc.ai.card.useMutation();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const designRef = useRef(design);
  designRef.current = design;
  const busy = mutation.isPending;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy]);

  const send = (raw: string) => {
    const content = raw.trim().slice(0, MAX_LENGTH);
    if (!content || busy) return;
    const history: Message[] = [...messages, { role: "user", content }];
    setMessages(history);
    setInput("");
    mutation.mutate(
      { messages: history, design: designRef.current, logoUploaded: hasLogo },
      {
        onSuccess: (result) => {
          onApply(result.design);
          const lines = [result.reply, result.price !== null ? `Paket fiyatı: ${result.price.toLocaleString("tr-TR")} ₺` : null, result.question].filter(Boolean);
          setMessages((current) => [...current, { role: "assistant", content: lines.join("\n") || "Kartınızı güncelledim." }]);
        },
        onError: (error) => {
          setMessages((current) => [...current, { role: "assistant", content: error.message }]);
        },
      },
    );
  };

  if (status.isLoading || !status.data?.enabled) return null;

  return (
    <section aria-label="Kartvizit asistanı" className="rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> Kartvizit asistanı
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Kartınızı yazarak tarif edin; bilgileri, şablonu, renkleri ve kâğıdı sizin için hazırlayalım.</p>

      {messages.length === 0 ? (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Örnek tarifler">
          {EXAMPLES.map((example) => (
            <li key={example}>
              <button
                type="button"
                onClick={() => send(example)}
                disabled={busy}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-left text-xs text-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
              >
                {example}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div ref={listRef} className="custom-scrollbar mt-3 max-h-64 space-y-2 overflow-y-auto pr-1" role="log" aria-live="polite" aria-label="Asistanla konuşma">
          {messages.map((message, index) => (
            <p
              key={index}
              className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${
                message.role === "user" ? "ml-6 bg-primary text-primary-foreground" : "mr-6 border border-border bg-card text-foreground"
              }`}
            >
              <span className="sr-only">{message.role === "user" ? "Siz: " : "Asistan: "}</span>
              {message.content}
            </p>
          ))}
          {busy ? (
            <p className="mr-6 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Kartınız hazırlanıyor…
            </p>
          ) : null}
        </div>
      )}

      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <label htmlFor="card-assistant-input" className="sr-only">
          Kartvizitinizi tarif edin
        </label>
        <div className="flex items-end gap-2">
          <Textarea
            id="card-assistant-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(input);
              }
            }}
            maxLength={MAX_LENGTH}
            rows={2}
            placeholder={messages.length ? "Değişiklik isteyin: rengi lacivert yap, arkaya karekod koy…" : "Örn. diş hekimiyim, ferah ve açık renkli bir kart; arkasında karekod olsun"}
            className="min-h-0 resize-none bg-card text-sm"
          />
          <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Gönder" className="h-10 w-10 shrink-0">
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
          </Button>
        </div>
      </form>

      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        Yazdıklarınız ve karttaki bilgiler tasarım üretmek için yapay zeka sağlayıcımıza (OpenAI) gönderilir; paylaşmak istemediğiniz bilgiyi yazmayın.{" "}
        <Link href="/gizlilik" className="underline underline-offset-2">
          Gizlilik
        </Link>
      </p>
    </section>
  );
}
