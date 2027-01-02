// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  activityBucket,
  dateForBucket,
  next,
  openCount,
  type CrmOpenRecord,
} from "../shared/crm-activities";
import { CRMViews } from "../client/src/workspace/components/CRMViews";

describe("CRM v6 activity helpers", () => {
  it("counts only open tasks and activities and selects the closest dated record", () => {
    const tasks = [
      { id: "undated", leadId: "lead-1", title: "Tarihsiz görev", status: "todo" },
      { id: "done", leadId: "lead-1", title: "Bitti", status: "done", dueAt: "2026-10-13T08:00:00.000Z" },
      { id: "later", leadId: "lead-1", title: "Sonra", status: "progress", dueAt: "2026-10-15T08:00:00.000Z" },
    ];
    const activities = [
      { id: "cancelled", leadId: "lead-1", title: "İptal", startAt: "2026-10-13T09:00:00.000Z", completed: false, cancelled: true },
      { id: "soon", leadId: "lead-1", title: "Yakın etkinlik", startAt: "2026-10-14T08:00:00.000Z", completed: false },
    ];
    expect(openCount("lead-1", tasks, activities)).toBe(3);
    expect(next("lead-1", tasks, activities)).toMatchObject({ id: "soon", kind: "activity" });
    expect(next("other", tasks, activities)).toBeUndefined();
  });

  it("uses the exact Istanbul time before assigning today versus overdue", () => {
    const make = (date: string): CrmOpenRecord => ({
      id: date,
      leadId: "lead-1",
      title: "Takip",
      date,
      kind: "task",
      record: { id: date, leadId: "lead-1", dueAt: date, status: "todo" },
    });
    const now = new Date("2026-10-13T10:00:00.000Z"); // 13:00 in Istanbul
    expect(activityBucket(make("2026-10-13T09:59:00.000Z"), now)).toBe("overdue");
    expect(activityBucket(make("2026-10-13T10:00:00.000Z"), now)).toBe("today");
    expect(activityBucket(undefined, now)).toBe("none");
  });

  it("uses Monday calendar weeks for next week and two weeks later", () => {
    const now = new Date("2026-10-13T08:00:00.000Z"); // Tuesday in Istanbul
    const make = (date: string): CrmOpenRecord => ({
      id: date,
      leadId: "lead-1",
      title: "Takip",
      date,
      kind: "activity",
      record: { id: date, leadId: "lead-1", startAt: date, completed: false },
    });
    expect(activityBucket(make("2026-10-19T08:00:00.000Z"), now)).toBe("next-week");
    expect(activityBucket(make("2026-10-26T08:00:00.000Z"), now)).toBe("two-weeks");
  });
});

describe("Etkinlikler: karti tarih sutununa birakma", () => {
  const now = new Date("2026-10-13T10:00:00.000Z"); // salı 13:00
  const bucketAfter = (date: string, at = now) =>
    activityBucket({ id: "x", leadId: "l", title: "", date, kind: "task", record: { id: "x" } }, at);

  it("kaydın saati korunur ve kart bırakıldığı sütuna düşer", () => {
    const old = "2026-10-01T12:30:00.000Z"; // 15:30
    expect(dateForBucket("today", old, now)).toBe("2026-10-13T12:30:00.000Z");
    expect(dateForBucket("this-week", old, now)).toBe("2026-10-14T12:30:00.000Z");
    expect(dateForBucket("next-week", old, now)).toBe("2026-10-19T12:30:00.000Z");
    expect(dateForBucket("later", old, now)).toBe("2026-10-26T12:30:00.000Z");
    for (const bucket of ["today", "this-week", "next-week"] as const)
      expect(bucketAfter(dateForBucket(bucket, old, now)!)).toBe(bucket);
  });

  it("bugün için saat geçmişse sıradaki yarım saat seçilir, gün değişmez", () => {
    expect(dateForBucket("today", "2026-10-01T06:00:00.000Z", now)).toBe("2026-10-13T10:30:00.000Z");
    const late = new Date("2026-10-13T20:50:00.000Z"); // 23:50
    expect(dateForBucket("today", undefined, late)).toBe("2026-10-13T20:59:00.000Z");
  });

  it("gece yarısı sonrası saat doğru güne yazılır", () => {
    expect(dateForBucket("next-week", "2026-10-01T22:15:00.000Z", now)).toBe("2026-10-18T22:15:00.000Z"); // pazartesi 01:15
  });

  it("Geciken, Boş ve pazar günü bu hafta hedef değildir", () => {
    expect(dateForBucket("overdue", undefined, now)).toBeNull();
    expect(dateForBucket("none", undefined, now)).toBeNull();
    const sunday = new Date("2026-10-18T09:00:00.000Z");
    expect(dateForBucket("this-week", undefined, sunday)).toBeNull();
    expect(bucketAfter(dateForBucket("next-week", undefined, sunday)!, sunday)).toBe("next-week");
  });
});

describe("CRMViews", () => {
  it("exposes four accessible tabs and routes each tab to its main CRM path", () => {
    const navigate = vi.fn();
    render(<CRMViews view="kanban" count={4} navigate={navigate} />);
    expect(screen.getByRole("heading", { name: /Müşteriler/ })).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    fireEvent.click(screen.getByRole("tab", { name: /Etkinlikler/ }));
    expect(navigate).toHaveBeenCalledWith("/activities");
    expect(screen.getByRole("tab", { name: /Kanban/ }).getAttribute("aria-selected")).toBe("true");
  });
});
