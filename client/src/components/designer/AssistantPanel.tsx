/*
 * Tasarım asistanı: müşteri brandasını yazarak tarif eder, asistan editördeki
 * tasarımı doldurur. İstenirse tarife göre bir baskı görseli üretir.
 * Tasarımın kendisi editörde durur; bu panel yalnızca değişiklik önerir.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { DesignState } from "@/lib/designState";
import { MAX_PROMPT_LENGTH, PENDING_PROMPT_KEY } from "@/lib/assistant";
import { trpc } from "@/lib/trpc";

export { PENDING_PROMPT_KEY };
const MAX_LENGTH = MAX_PROMPT_LENGTH;

type Message = { role: "user" | "assistant"; content: string };

const EXAMPLES = [
  "Kafem için 4×3 şeffaf branda",
  "Kamyonuma lacivert branda, üstünde firma adım yazsın",
  "Dükkanımın önüne kırmızı indirim afişi",
];

const formatPrice = (value: number) => `${value.toLocaleString("tr-TR")} ₺`;

type Props = {
  design: DesignState;
  /** Müşteri editöre logo yüklediyse true; asistan logoyu ancak o zaman yerleştirebilir. */
  hasLogo: boolean;
  /** Asistanın önerdiği alanları editördeki tasarıma uygular. */
  onApply: (partial: Partial<DesignState>) => void;
  /** Müşterinin tarifini siparişe eklenmek üzere editöre bildirir. */
  onPrompt: (prompt: string) => void;
};

export default function AssistantPanel({ design, hasLogo, onApply, onPrompt }: Props) {
  const status = trpc.ai.status.useQuery(undefined, { staleTime: 5 * 60_000 });
  const designMutation = trpc.ai.design.useMutation();
  const imageMutation = trpc.ai.printImage.useMutation();
  const utils = trpc.useUtils();
  const [imagePending, setImagePending] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const designRef = useRef(design);
  designRef.current = design;
  const hasLogoRef = useRef(hasLogo);
  hasLogoRef.current = hasLogo;

  const busy = designMutation.isPending || imagePending;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy]);

  /** Sunucuya giden tasarımda gömülü (data:) görsel taşınmaz. */
  const outgoingDesign = () => {
    const current = designRef.current;
    return { ...current, printImageUrl: current.printImageUrl?.startsWith("/uploads/") ? current.printImageUrl : null };
  };

  const describe = (history: Message[]) =>
    history
      .filter((message) => message.role === "user")
      .map((message) => message.content)
      .join(". ")
      .slice(-MAX_LENGTH);

  const send = useCallback(
    (raw: string) => {
      const content = raw.trim().slice(0, MAX_LENGTH);
      if (!content || designMutation.isPending) return;
      const history: Message[] = [...messages, { role: "user", content }];
      setMessages(history);
      setInput("");
      onPrompt(describe(history));
      designMutation.mutate(
        { messages: history, design: outgoingDesign(), logoUploaded: hasLogoRef.current },
        {
          onSuccess: (result) => {
            // Baskı görseli ve logo yerleşimi editörde kalır; asistan yalnızca tasarım alanlarını değiştirir.
            const { printImageUrl: _ignored, ...fields } = result.design;
            onApply(fields);
            const lines = [
              result.reply,
              `${result.design.width.toLocaleString("tr-TR")}×${result.design.height.toLocaleString("tr-TR")} m · ${result.price.area.toLocaleString("tr-TR")} m² · ${formatPrice(result.price.totalPrice)}`,
              result.question,
            ].filter(Boolean);
            setMessages((current) => [...current, { role: "assistant", content: lines.join("\n") }]);
          },
          onError: (error) => {
            setMessages((current) => [...current, { role: "assistant", content: error.message }]);
          },
        },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, designMutation.isPending, onApply, onPrompt],
  );

  // Ana sayfadaki "Brandanı tarif et" kutusundan gelen tarifi açılışta bir kez gönder.
  const pendingHandled = useRef(false);
  useEffect(() => {
    if (pendingHandled.current || !status.data?.enabled) return;
    pendingHandled.current = true;
    let pending: string | null = null;
    try {
      pending = window.sessionStorage.getItem(PENDING_PROMPT_KEY);
      if (pending !== null) window.sessionStorage.removeItem(PENDING_PROMPT_KEY);
    } catch {
      return;
    }
    if (pending) send(pending);
  }, [status.data?.enabled, send]);

  const generateImage = () => {
    const description = describe(messages) || input.trim();
    if (description.length < 3) {
      toast.info("Önce brandanızı birkaç kelimeyle tarif edin.", { description: "Örneğin: kahve temalı sıcak renkli bir kafe afişi." });
      return;
    }
    setImagePending(true);
    const fail = (message: string) => {
      if (!mounted.current) return;
      setImagePending(false);
      toast.error("Görsel üretilemedi.", { description: message });
    };
    imageMutation.mutate(
      { description, design: outgoingDesign() },
      {
        onError: (error) => fail(error.message),
        onSuccess: async ({ jobId }) => {
          // Üretim arka planda sürer; hazır olana kadar birkaç saniyede bir sorulur.
          for (let attempt = 0; attempt < 130; attempt++) {
            await new Promise((resolve) => window.setTimeout(resolve, 3000));
            if (!mounted.current) return;
            let result;
            try {
              result = await utils.ai.printImageResult.fetch({ jobId }, { staleTime: 0 });
            } catch {
              continue; // Geçici ağ hatası: bir sonraki denemede tekrar sor.
            }
            if (result.status === "pending") continue;
            if (result.status === "error" || !result.url) return fail(result.message ?? "Lütfen tekrar deneyin.");
            if (!mounted.current) return;
            setImagePending(false);
            onApply({ printImageUrl: result.url });
            onPrompt(description);
            setMessages((current) => [
              ...current,
              {
                role: "assistant",
                content:
                  "Baskı görselini brandaya yerleştirdim. Bu bir taslak görseldir; büyük ebat baskıdan önce atölyemiz görseli sizinle teyit eder. Beğenmediyseniz yeniden üretebilir veya Logo sekmesinden kaldırabilirsiniz.",
              },
            ]);
            return;
          }
          fail("Görsel üretimi çok uzun sürdü. Lütfen tekrar deneyin.");
        },
      },
    );
  };

  if (status.isLoading) return null;
  if (!status.data?.enabled) return null;

  return (
    <section aria-label="Tasarım asistanı" className="rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> Tasarım asistanı
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Brandanızı yazarak tarif edin; ürünü, ölçüyü, rengi ve yazıyı sizin için hazırlayalım.</p>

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
        <div
          ref={listRef}
          className="custom-scrollbar mt-3 max-h-64 space-y-2 overflow-y-auto pr-1"
          role="log"
          aria-live="polite"
          aria-label="Asistanla konuşma"
        >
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
          {designMutation.isPending ? (
            <p className="mr-6 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Tasarım hazırlanıyor…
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
        <label htmlFor="assistant-input" className="sr-only">
          Brandanızı tarif edin
        </label>
        <div className="flex items-end gap-2">
          <Textarea
            id="assistant-input"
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
            placeholder={messages.length ? "Değişiklik isteyin: rengi lacivert yap, 5 metre olsun…" : "Örn. kafem için 4×3 şeffaf branda, üstünde Kahve Durağı yazsın"}
            className="min-h-0 resize-none bg-card text-sm"
          />
          <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Gönder" className="h-10 w-10 shrink-0">
            {designMutation.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
          </Button>
        </div>
      </form>

      <Button type="button" variant="outline" size="sm" className="mt-2 w-full" onClick={generateImage} disabled={busy}>
        {imagePending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
        {imagePending ? "Görsel üretiliyor, bir dakikayı bulabilir…" : design.printImageUrl ? "Baskı görselini yeniden üret" : "Tarife göre baskı görseli üret"}
      </Button>

      <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
        Yazdıklarınız tasarım üretmek için yapay zeka sağlayıcımıza (OpenAI) gönderilir; ad, telefon gibi kişisel bilgi yazmayın.{" "}
        <Link href="/gizlilik" className="underline underline-offset-2">
          Gizlilik
        </Link>
      </p>
    </section>
  );
}
