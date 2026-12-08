import { useState } from "react";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/orderStatus";
import { toast } from "sonner";
import { Mail, MailOpen, Phone } from "lucide-react";

function MessagesContent() {
  const utils = trpc.useUtils();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { data: messages, isLoading, error } = trpc.admin.messages.useQuery();

  const setRead = trpc.admin.setMessageRead.useMutation({
    onSuccess: () => utils.admin.messages.invalidate(),
    onError: (err) => toast.error("Mesaj güncellenemedi", { description: err.message }),
  });

  const all = messages ?? [];
  const unreadCount = all.filter((message) => !message.isRead).length;
  const visible = onlyUnread ? all.filter((message) => !message.isRead) : all;

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Mesajlar yüklenemedi: {error.message}
      </p>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-2" role="status" aria-label="Mesajlar yükleniyor">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl bg-card" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {all.length} mesaj, {unreadCount} okunmamış
        </p>
        <div className="flex gap-2" role="group" aria-label="Mesaj filtresi">
          <Button size="sm" variant={onlyUnread ? "outline" : "default"} aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>
            Tümü
          </Button>
          <Button size="sm" variant={onlyUnread ? "default" : "outline"} aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
            Okunmamış
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {onlyUnread ? "Okunmamış mesaj yok." : "Henüz mesaj yok."}
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map((message) => (
            <li
              key={message.id}
              className={`rounded-xl border p-5 ${message.isRead ? "border-border bg-card" : "border-primary/40 bg-primary/5"}`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{message.name}</h2>
                    {!message.isRead && <Badge>Yeni</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <a href={`tel:${message.phone}`} className="inline-flex items-center gap-1 hover:text-primary">
                      <Phone className="h-3 w-3" aria-hidden="true" /> {message.phone}
                    </a>
                    {message.email && (
                      <a href={`mailto:${message.email}`} className="inline-flex items-center gap-1 break-all hover:text-primary">
                        <Mail className="h-3 w-3" aria-hidden="true" /> {message.email}
                      </a>
                    )}
                    <span>{formatDate(message.createdAt, true)}</span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  disabled={setRead.isPending && setRead.variables?.id === message.id}
                  onClick={() => setRead.mutate({ id: message.id, isRead: !message.isRead })}
                >
                  {message.isRead ? (
                    <>
                      <Mail className="h-4 w-4" aria-hidden="true" /> Okunmadı İşaretle
                    </>
                  ) : (
                    <>
                      <MailOpen className="h-4 w-4" aria-hidden="true" /> Okundu İşaretle
                    </>
                  )}
                </Button>
              </div>
              <p className="mt-4 whitespace-pre-line text-sm leading-6">{message.message}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminMessages() {
  return (
    <DashboardLayout title="Mesajlar">
      <MessagesContent />
    </DashboardLayout>
  );
}
