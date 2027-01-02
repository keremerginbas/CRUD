import { useMemo, useRef, useState } from "react";
import { Check, Edit3, Plus, Square } from "lucide-react";
import { toast } from "sonner";
import {
  openCount,
  next,
  activityBucket,
  dateForBucket,
  openRecordsForLead,
  type CrmActivityBucket,
  type CrmOpenRecord,
  istanbulDateTimeLabel,
} from "../../../../shared/crm-activities";
import type { Lead } from "../data";
import type { Activity, Task } from "../suite";
import { useStore } from "../store";
import { ActivityEditor, TaskEditor } from "./Work";
import { CRMContactCard } from "../components/CRMViews";
import { KanbanBoard, KanbanCard, KanbanColumn, KanbanSlot } from "../components/KanbanDnd";
import { Empty } from "../components/ui";

// Bitrix24'teki sütun sırası: geciken, bugün, bu hafta, gelecek hafta, boş, iki haftadan sonra.
const bucketOrder: CrmActivityBucket[] = ["overdue", "today", "this-week", "next-week", "none", "later"];
const BOARD_LABELS: Record<string, string> = {
  overdue: "Geciken",
  today: "Son tarihi bugün",
  "this-week": "Son tarihi bu hafta",
  "next-week": "Gelecek hafta",
  none: "Boş",
  later: "Son tarihi iki haftadan sonra",
};

// Sürüklerken sütunun vurgu rengi (başlık renkleriyle aynı, crm-views.css).
const BUCKET_COLOR: Record<string, string> = {
  overdue: "#d13835",
  today: "#47800d",
  "this-week": "#0a78a6",
  "next-week": "#127a88",
  none: "#65707c",
  later: "#2f68a8",
};

type EditorState = {
  activity?: Activity;
  task?: Task;
  leadId?: string;
  date?: Date;
};

export type CRMActivitiesProps = {
  leads?: Lead[];
  pipeline?: string;
  query?: string;
  owner?: string;
  source?: string;
  onLead?: (lead: Lead) => void;
  onMessage?: (id: string) => void;
  navigate?: (path: string) => void;
  /** The parent CRM page can own the shared ActivityEditor state. */
  onActivity?: (leadId?: string, date?: Date) => void;
  onEditActivity?: (activity: Activity) => void;
  onEditTask?: (task: Task) => void;
};

const matchesLead = (
  lead: Lead,
  query: string,
  owner: string,
  source: string,
  pipeline: string,
) =>
  (pipeline === "all" || (lead.pipelineId || "sales") === pipeline) &&
  (owner === "all" || !owner || lead.owner === owner) &&
  (source === "all" || !source || lead.source === source) &&
  `${lead.name} ${lead.dealTitle || ""} ${lead.company} ${lead.phone}`
    .toLocaleLowerCase("tr")
    .includes(query.toLocaleLowerCase("tr"));

export default function CRMActivities({
  leads: suppliedLeads,
  pipeline = "all",
  query = "",
  owner = "all",
  source = "all",
  onLead,
  onMessage,
  navigate,
  onActivity,
  onEditActivity,
  onEditTask,
}: CRMActivitiesProps) {
  const { data, saveRecord, saveLead } = useStore();
  const [editor, setEditor] = useState<EditorState | null>(null);
  const leads = useMemo(
    () =>
      (suppliedLeads || data.leads).filter((lead) =>
        matchesLead(lead, query, owner, source, pipeline),
      ),
    [data.leads, owner, pipeline, query, source, suppliedLeads],
  );
  // Binlerce müşteride her kart için tüm görev ve etkinlikleri taramamak adına kayıtlar müşteri başına dizinlenir.
  const byLead = useMemo(() => {
    const tasks = new Map<string, typeof data.tasks>();
    const activities = new Map<string, typeof data.activities>();
    for (const t of data.tasks) if (t.leadId) (tasks.get(t.leadId) || tasks.set(t.leadId, []).get(t.leadId)!).push(t);
    for (const a of data.activities) if (a.leadId) (activities.get(a.leadId) || activities.set(a.leadId, []).get(a.leadId)!).push(a);
    return { tasks, activities };
  }, [data.tasks, data.activities]);
  const NONE_T: typeof data.tasks = [];
  const NONE_A: typeof data.activities = [];
  const tasksFor = (id: string) => byLead.tasks.get(id) || NONE_T;
  const activitiesFor = (id: string) => byLead.activities.get(id) || NONE_A;
  const BUCKET_PAGE = 60;
  const [bucketLimit, setBucketLimit] = useState<Record<string, number>>({});
  const addActivity = (leadId?: string, date?: Date) =>
    onActivity ? onActivity(leadId, date) : setEditor({ leadId, date });
  const editRecord = (record: CrmOpenRecord) => {
    if (record.kind === "activity") {
      if (onEditActivity) onEditActivity(record.record as unknown as Activity);
      else setEditor({ activity: record.record as unknown as Activity });
    } else if (onEditTask) onEditTask(record.record as unknown as Task);
    else setEditor({ task: record.record as unknown as Task });
  };
  const toggleRecord = async (record: CrmOpenRecord) => {
    try {
      if (record.kind === "activity") {
        const activity = record.record as unknown as Activity;
        await saveRecord("activities", {
          ...activity,
          completed: !activity.completed,
          updatedAt: new Date().toISOString(),
        });
      } else {
        const task = record.record as unknown as Task;
        await saveRecord("tasks", {
          ...task,
          status: task.status === "done" ? "todo" : "done",
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (error) {
      toast.error((error as Error).message);
    }
  };
  const groups = useMemo(() => {
    const grouped = new Map<CrmActivityBucket, Lead[]>();
    bucketOrder.forEach((bucket) => grouped.set(bucket, []));
    leads.forEach((lead) => {
      const record = next(lead.id, tasksFor(lead.id), activitiesFor(lead.id));
      const raw = activityBucket(record);
      // "İki hafta sonra" ve "daha sonra" tek sütunda toplanır.
      grouped.get(raw === "two-weeks" ? "later" : raw)!.push(lead);
    });
    const nextOf = new Map(leads.map((lead) => [lead.id, next(lead.id, tasksFor(lead.id), activitiesFor(lead.id))] as const));
    grouped.forEach((items) =>
      items.sort((left, right) => {
        const leftNext = nextOf.get(left.id);
        const rightNext = nextOf.get(right.id);
        if (leftNext && rightNext) {
          const difference =
            Date.parse(leftNext.date) - Date.parse(rightNext.date);
          if (difference) return difference;
        }
        return left.name.localeCompare(right.name, "tr");
      }),
    );
    return grouped;
  }, [byLead, leads]);
  // Kartı tarih sütununa bırakmak, müşterinin en yakın kaydını o güne alır.
  const [dragId, setDragId] = useState<string | null>(null);
  const bucketOf = (leadId: string) => bucketOrder.find((bucket) => groups.get(bucket)!.some((lead) => lead.id === leadId));
  const latest = useRef({ data, saveRecord, saveLead });
  latest.current = { data, saveRecord, saveLead };
  const reschedule = async (record: CrmOpenRecord, date: string) => {
    const { data: current, saveRecord: save, saveLead: saveCustomer } = latest.current;
    const updatedAt = new Date().toISOString();
    if (record.kind === "task") {
      const task = current.tasks.find((item) => item.id === record.id);
      if (!task) throw new Error("Görev bulunamadı; silinmiş olabilir.");
      return save("tasks", { ...task, dueAt: date, updatedAt });
    }
    const activity = current.activities.find((item) => item.id === record.id);
    if (!activity) throw new Error("Etkinlik bulunamadı; silinmiş olabilir.");
    const length = Date.parse(activity.endAt) - Date.parse(activity.startAt);
    // Randevu aşamasının etkinliği müşterinin randevu saatinden gelir: saat müşteride değişir, ikisi birlikte güncellenir.
    const lead = activity.appointmentLinked ? current.leads.find((item) => item.id === activity.leadId) : undefined;
    if (lead?.appointmentAt) await saveCustomer({ ...lead, appointmentAt: date, lastActivity: updatedAt });
    return save("activities", { ...activity, startAt: date, endAt: new Date(Date.parse(date) + (length > 0 ? length : 3600000)).toISOString(), updatedAt });
  };
  const moveTo = async (leadId: string, bucket: CrmActivityBucket) => {
    setDragId(null);
    const lead = leads.find((item) => item.id === leadId);
    if (!lead || bucketOf(leadId) === bucket) return;
    const record = next(leadId, tasksFor(leadId), activitiesFor(leadId));
    const date = dateForBucket(bucket, record?.date);
    if (!date) return;
    // Tarihli kaydı yoksa o güne yeni etkinlik planlama penceresi açılır.
    if (!record) return addActivity(leadId, new Date(date));
    if (record.kind === "activity" && (record.record as unknown as Activity).googleEventId) {
      toast.info("Bu toplantı Google Takvim'e bağlı; tarihini buradan düzenleyin.");
      return editRecord(record);
    }
    try {
      await reschedule(record, date);
    } catch (error) {
      return void toast.error((error as Error).message);
    }
    const others = openRecordsForLead(leadId, tasksFor(leadId), activitiesFor(leadId)).filter((item) => item.id !== record.id);
    const stays = others.some((item) => Date.parse(item.date) < Date.parse(date));
    toast.success(`${lead.name}: “${record.title}” ${istanbulDateTimeLabel(date)} tarihine alındı.`, {
      duration: 7000,
      description: stays ? "Daha erken tarihli başka kaydı olduğu için kart o kaydın sütununda görünür." : undefined,
      action: {
        label: "Geri al",
        onClick: () =>
          void reschedule(record, record.date).then(
            () => toast.success("Eski tarihine alındı."),
            (error) => toast.error((error as Error).message),
          ),
      },
    });
  };
  const totalOpen = leads.reduce(
    (total, lead) => total + openCount(lead.id, tasksFor(lead.id), activitiesFor(lead.id)),
    0,
  );

  return (
    <section className="crm-activities-view" aria-label="CRM etkinlikleri">
      <header className="crm-subview-heading">
        <div>
          <span className="crm-eyebrow">MÜŞTERİ TAKİBİ</span>
          <h2>Etkinlikler</h2>
          <p>
            {totalOpen} açık görev ve etkinlik, en yakın kayda göre sıralanır.
          </p>
        </div>
      </header>
      {!leads.length && (
        <Empty
          title="Müşteri bulunamadı"
          description="Filtreleri temizleyin veya yeni bir müşteri ekleyin."
        />
      )}
      <KanbanBoard
        className="crm-activity-board"
        activeId={dragId}
        activeStage={dragId ? bucketOf(dragId) : undefined}
        manual={false}
        onStart={setDragId}
        onCancel={() => setDragId(null)}
        onMove={(id, bucket) => void moveTo(id, bucket as CrmActivityBucket)}
      >
      {bucketOrder.map((bucket) => {
        const items = groups.get(bucket)!;
        const closed = !dateForBucket(bucket);
        return (
          <KanbanColumn
            id={bucket}
            key={bucket}
            disabled={closed}
            className={`crm-activity-group ${bucket} ${closed ? "no-drop" : ""}`}
            style={{ ["--stage" as string]: BUCKET_COLOR[bucket] }}
          >
            <header>
              <div>
                <h3>{BOARD_LABELS[bucket]}</h3>
                <span>{items.length}</span>
              </div>
            </header>
            <div className="crm-activity-cards">
              <KanbanSlot stage={bucket} />
              {items.slice(0, bucketLimit[bucket] || BUCKET_PAGE).map((lead) => {
                const record = next(lead.id, tasksFor(lead.id), activitiesFor(lead.id));
                const records = openRecordsForLead(lead.id, tasksFor(lead.id), activitiesFor(lead.id));
                const count = openCount(lead.id, tasksFor(lead.id), activitiesFor(lead.id));
                return (
                  <KanbanCard key={lead.id} id={lead.id} stage={bucket} dropDisabled={closed} className="crm-activity-drag">
                  <CRMContactCard
                    lead={lead}
                    nextRecord={record}
                    openCount={count}
                    onLead={onLead}
                    onMessage={onMessage}
                    onActivity={() => addActivity(lead.id)}
                    navigate={navigate}
                  >
                    {!record &&
                      tasksFor(lead.id)
                        .filter(
                          (t) =>
                            t.leadId === lead.id &&
                            t.status !== "done" &&
                            !t.dueAt,
                        )
                        .map((task) => (
                          <button
                            type="button"
                            className="crm-record-edit"
                            key={task.id}
                            onClick={() =>
                              editRecord({
                                id: task.id,
                                leadId: lead.id,
                                title: task.title,
                                date: "",
                                kind: "task",
                                record: task,
                              })
                            }
                          >
                            {task.title} · Tarih belirlenmedi{" "}
                            <Edit3 size={14} />
                          </button>
                        ))}
                    {record ? (
                      <div className="crm-activity-card-records">
                        {records.map((entry) => (
                          <div
                            className="crm-activity-record-row"
                            key={`${entry.kind}-${entry.id}`}
                          >
                            <button
                              type="button"
                              className="crm-record-check"
                              aria-label={`${entry.title} tamamlanma durumunu değiştir`}
                              onClick={() => void toggleRecord(entry)}
                            >
                              {entry.kind === "activity" &&
                              (entry.record as unknown as Activity)
                                .completed ? (
                                <Check size={14} />
                              ) : entry.kind === "task" &&
                                (entry.record as unknown as Task).status ===
                                  "done" ? (
                                <Check size={14} />
                              ) : (
                                <Square size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="crm-record-edit"
                              onClick={() => editRecord(entry)}
                              aria-label={`${entry.title} kaydını düzenle`}
                            >
                              <span>
                                <strong>{entry.title}</strong>
                                <small>
                                  {entry.kind === "task" ? "Görev" : "Etkinlik"}{" "}
                                  ·{" "}
                                  <time className={Date.parse(entry.date) < Date.now() ? "is-late" : ""}>{istanbulDateTimeLabel(entry.date)}</time>
                                </small>
                              </span>
                              <Edit3 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="crm-add-activity"
                        onClick={() => addActivity(lead.id)}
                      >
                        <Plus size={14} /> İlk etkinliği planla
                      </button>
                    )}
                  </CRMContactCard>
                  </KanbanCard>
                );
              })}
              {items.length > (bucketLimit[bucket] || BUCKET_PAGE) && (
                <button
                  type="button"
                  className="add-card column-more"
                  onClick={() => setBucketLimit((c) => ({ ...c, [bucket]: (c[bucket] || BUCKET_PAGE) + BUCKET_PAGE }))}
                >
                  {items.length - (bucketLimit[bucket] || BUCKET_PAGE)} müşteri daha · göster
                </button>
              )}
            </div>
          </KanbanColumn>
        );
      })}
      </KanbanBoard>
      {editor?.activity && (
        <ActivityEditor
          requireLead
          activity={editor.activity}
          onClose={() => setEditor(null)}
        />
      )}
      {editor && !editor.activity && !editor.task && (
        <ActivityEditor
          requireLead
          leadId={editor.leadId}
          date={editor.date}
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.task && (
        <TaskEditor task={editor.task} onClose={() => setEditor(null)} />
      )}
    </section>
  );
}
