import fs from "node:fs";
import fsp from "node:fs/promises";
import type http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createApp } from "../server/app";
import { FileStore, createMemoryStore } from "../server/db";

const dirs: string[] = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xre-olay-"));
  dirs.push(dir);
  return dir;
};
let server: http.Server | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (server) await new Promise((done) => server!.close(done));
  server = undefined;
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

it("işlenen WhatsApp mesajının dosyası diske yazılır, olay kaydında kopyası kalmaz", async () => {
  const dir = tempDir();
  vi.stubEnv("XRE_DATA_DIR", dir);
  vi.stubEnv("OWNER_OPEN_ID", "sahip");
  vi.stubEnv("EVOLUTION_WEBHOOK_SECRET", "hook-secret");
  const store = createMemoryStore();
  await store.claimOwner({ openId: "sahip", name: "Sahip" } as any);
  const owner = (await store.resolveOwner())!;
  server = createApp({ store, background: false }).listen(0, "127.0.0.1");
  await new Promise((done) => server!.once("listening", done));
  const file = Buffer.alloc(60_000, 7);
  const response = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/webhooks/evolution?token=hook-secret`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      event: "messages.upsert",
      instance: "deneme",
      data: {
        key: { id: "M1", remoteJid: "905550000000@s.whatsapp.net", fromMe: false },
        pushName: "Deneme",
        message: { imageMessage: { mimetype: "image/jpeg", caption: "foto" }, base64: file.toString("base64") },
      },
    }),
  });
  expect(response.status).toBe(200);
  const event = (await store.listEvents(owner)).find((e) => (e.payload as any).provider === "evolution")!;
  expect(event.status).toBe("completed");
  expect(JSON.stringify(event).length).toBeLessThan(5000);
  expect((event.payload as any).payload.data.message.imageMessage.caption).toBe("foto");
  const media = (await store.list<any>("media", owner))[0].payload;
  expect(fs.readFileSync(path.join(dir, "media", media.id)).equals(file)).toBe(true);
});

it("yavaş diskte üst üste yazım başlamaz ve son değişiklik kaybolmaz", async () => {
  // Depo süreç kapanırken de yazar; klasör bu yüzden test sonunda silinmez.
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "xre-olay-")), "veri.json");
  const store = new FileStore(file);
  await store.init();
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const real = fsp.writeFile.bind(fsp);
  let active = 0;
  let most = 0;
  vi.spyOn(fsp, "writeFile").mockImplementation(async (...args: any[]) => {
    most = Math.max(most, ++active);
    await new Promise((done) => setTimeout(done, 1800));
    await (real as any)(...args);
    active--;
  });
  await store.put("lead", "1", { a: 1 }, "s");
  await new Promise((done) => setTimeout(done, 1100));
  await store.put("lead", "2", { a: 2 }, "s");
  await new Promise((done) => setTimeout(done, 6500));
  expect(most).toBe(1);
  expect(errors).not.toHaveBeenCalled();
  expect(JSON.parse(fs.readFileSync(file, "utf8")).records.map((r: any) => r.id)).toEqual(["1", "2"]);
}, 15_000);
