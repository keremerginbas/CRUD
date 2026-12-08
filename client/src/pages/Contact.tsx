import { useState } from "react";
import PageLayout from "@/components/PageLayout";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { company } from "@shared/site";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, Clock, Loader2, Mail, MapPin, Phone, Send } from "lucide-react";

type FormState = { name: string; phone: string; email: string; message: string; website: string };
type FormErrors = Partial<Record<"name" | "phone" | "email" | "message", string>>;

const emptyForm: FormState = { name: "", phone: "", email: "", message: "", website: "" };

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (form.name.trim().length < 2) errors.name = "Lütfen adınızı ve soyadınızı yazın.";
  if (form.phone.replace(/\D/g, "").length < 10) errors.phone = "Lütfen geçerli bir telefon numarası yazın.";
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = "Lütfen geçerli bir e-posta adresi yazın.";
  }
  if (form.message.trim().length < 10) errors.message = "Lütfen talebinizi en az 10 karakterle açıklayın.";
  return errors;
}

export default function Contact() {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [sent, setSent] = useState(false);

  const sendMessage = trpc.contact.send.useMutation({
    onSuccess: () => {
      setSent(true);
      setForm(emptyForm);
    },
  });

  const update = (field: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (field !== "website" && errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    sendMessage.mutate({
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || undefined,
      message: form.message.trim(),
      website: form.website,
    });
  };

  return (
    <PageLayout className="pb-16 pt-28">
      <div className="container grid gap-10 lg:grid-cols-[.9fr_1.1fr]">
        <div>
          <h1 className="display-font text-4xl font-bold md:text-6xl">İletişim ve teklif</h1>
          <p className="mt-5 text-lg leading-8 text-muted-foreground">
            Ölçü, renk, kullanım alanı ve montaj detaylarını paylaşın; size uygun brandayı birlikte belirleyelim.
          </p>

          <ul className="mt-8 space-y-4">
            <li className="flex items-start gap-3">
              <Phone className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="text-xs text-muted-foreground">Telefon</div>
                <a href={`tel:${company.phoneE164}`} className="font-semibold hover:text-primary">
                  {company.phone}
                </a>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <Mail className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="text-xs text-muted-foreground">E-posta</div>
                <a href={`mailto:${company.email}`} className="font-semibold hover:text-primary">
                  {company.email}
                </a>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="text-xs text-muted-foreground">Adres</div>
                <div className="font-semibold">{company.address}</div>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="text-xs text-muted-foreground">Çalışma saatleri</div>
                <div className="font-semibold">{company.hours}</div>
              </div>
            </li>
          </ul>

          <Button asChild size="lg" className="mt-8">
            <a href={`https://wa.me/${company.whatsapp}`} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="h-5 w-5" /> WhatsApp’tan Yazın
            </a>
          </Button>
        </div>

        <Card className="industrial-card">
          <CardContent className="px-6">
            <h2 className="display-font mb-5 text-2xl font-bold">Teklif Formu</h2>

            {sent ? (
              <div role="status" className="rounded-2xl border border-success/30 bg-success/10 p-6 text-center">
                <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-success" aria-hidden="true" />
                <p className="text-lg font-bold">Mesajınız bize ulaştı</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Teşekkür ederiz. Çalışma saatlerimiz içinde size dönüş yapacağız.
                </p>
                <Button variant="outline" className="mt-5" onClick={() => setSent(false)}>
                  Yeni Mesaj Gönder
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="grid gap-4">
                <div>
                  <Label htmlFor="contact-name" className="mb-1.5 block">
                    Ad Soyad <span aria-hidden="true">*</span>
                  </Label>
                  <Input
                    id="contact-name"
                    name="name"
                    autoComplete="name"
                    required
                    maxLength={120}
                    value={form.name}
                    onChange={(event) => update("name", event.target.value)}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? "contact-name-error" : undefined}
                  />
                  {errors.name && (
                    <p id="contact-name-error" className="mt-1 text-sm text-destructive">
                      {errors.name}
                    </p>
                  )}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label htmlFor="contact-phone" className="mb-1.5 block">
                      Telefon <span aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id="contact-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      maxLength={20}
                      placeholder="05XX XXX XX XX"
                      value={form.phone}
                      onChange={(event) => update("phone", event.target.value)}
                      aria-invalid={Boolean(errors.phone)}
                      aria-describedby={errors.phone ? "contact-phone-error" : undefined}
                    />
                    {errors.phone && (
                      <p id="contact-phone-error" className="mt-1 text-sm text-destructive">
                        {errors.phone}
                      </p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="contact-email" className="mb-1.5 block">
                      E-posta <span className="text-muted-foreground">(isteğe bağlı)</span>
                    </Label>
                    <Input
                      id="contact-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={320}
                      placeholder="ornek@eposta.com"
                      value={form.email}
                      onChange={(event) => update("email", event.target.value)}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? "contact-email-error" : undefined}
                    />
                    {errors.email && (
                      <p id="contact-email-error" className="mt-1 text-sm text-destructive">
                        {errors.email}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <Label htmlFor="contact-message" className="mb-1.5 block">
                    Mesajınız <span aria-hidden="true">*</span>
                  </Label>
                  <Textarea
                    id="contact-message"
                    name="message"
                    required
                    rows={6}
                    maxLength={2000}
                    placeholder="Ürün tipi, yaklaşık ölçü (örn. 3 × 2 m), renk, kullanım alanı ve teslimat notları"
                    value={form.message}
                    onChange={(event) => update("message", event.target.value)}
                    aria-invalid={Boolean(errors.message)}
                    aria-describedby={errors.message ? "contact-message-error" : undefined}
                  />
                  {errors.message && (
                    <p id="contact-message-error" className="mt-1 text-sm text-destructive">
                      {errors.message}
                    </p>
                  )}
                </div>

                {/* Bot tuzağı: gerçek ziyaretçiler bu alanı görmez ve doldurmaz. */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="contact-website">Web sitesi</label>
                  <input
                    id="contact-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={form.website}
                    onChange={(event) => update("website", event.target.value)}
                  />
                </div>

                {sendMessage.error && (
                  <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                    Mesajınız gönderilemedi: {sendMessage.error.message} Dilerseniz bize telefon veya WhatsApp
                    üzerinden ulaşabilirsiniz.
                  </p>
                )}

                <Button type="submit" size="lg" disabled={sendMessage.isPending}>
                  {sendMessage.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Gönderiliyor...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" /> Mesajı Gönder
                    </>
                  )}
                </Button>
                <p className="text-xs text-muted-foreground">
                  Paylaştığınız bilgiler yalnızca talebinize dönüş yapmak için kullanılır.
                </p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}
