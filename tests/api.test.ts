import { beforeEach, describe, expect, it } from "vitest";
import { MemoryRepo, setRepo } from "@/lib/repo";
import * as collection from "@/app/api/applications/route";
import * as item from "@/app/api/applications/[id]/route";
import * as health from "@/app/api/health/route";

const base = "http://localhost/api/applications";
const json = (method: string, body: unknown, url = base) =>
  new Request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => setRepo(new MemoryRepo()));

describe("POST /api/applications", () => {
  it("creates and returns 201", async () => {
    const res = await collection.POST(json("POST", { company: "Acme", role: "SWE I", status: "applied" }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ company: "Acme", status: "applied" });
  });

  it("returns 422 with per-field messages", async () => {
    const res = await collection.POST(json("POST", { company: "", role: "x", url: "ftp://nope" }));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.fields).toEqual({ company: "Company is required", url: "Enter a link starting with http:// or https://" });
  });

  it("returns 400 on malformed JSON", async () => {
    const res = await collection.POST(new Request(base, { method: "POST", body: "{nope" }));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/applications", () => {
  it("lists with counts and filters by status", async () => {
    await collection.POST(json("POST", { company: "A", role: "r", status: "applied" }));
    await collection.POST(json("POST", { company: "B", role: "r", status: "offer" }));
    const all = await (await collection.GET(new Request(base))).json();
    expect(all.items).toHaveLength(2);
    expect(all.counts).toMatchObject({ applied: 1, offer: 1 });
    const offers = await (await collection.GET(new Request(`${base}?status=offer`))).json();
    expect(offers.items.map((i: { company: string }) => i.company)).toEqual(["B"]);
  });

  it("rejects unknown status filters", async () => {
    expect((await collection.GET(new Request(`${base}?status=hired`))).status).toBe(400);
  });
});

describe("/api/applications/[id]", () => {
  it("patches, fetches and deletes", async () => {
    const created = await (await collection.POST(json("POST", { company: "Acme", role: "SWE" }))).json();
    const patched = await item.PATCH(json("PATCH", { status: "interview" }, `${base}/${created.id}`), ctx(created.id));
    expect(patched.status).toBe(200);
    expect((await patched.json()).status).toBe("interview");

    expect((await item.GET(new Request(`${base}/${created.id}`), ctx(created.id))).status).toBe(200);
    expect((await item.DELETE(new Request(`${base}/${created.id}`), ctx(created.id))).status).toBe(204);
    expect((await item.GET(new Request(`${base}/${created.id}`), ctx(created.id))).status).toBe(404);
  });

  it("validates patches and 404s unknown ids", async () => {
    expect((await item.PATCH(json("PATCH", {}), ctx("x"))).status).toBe(422);
    expect((await item.PATCH(json("PATCH", { status: "offer" }), ctx("missing"))).status).toBe(404);
    expect((await item.DELETE(new Request(base), ctx("missing"))).status).toBe(404);
  });
});

describe("GET /api/health", () => {
  it("reports ok", async () => {
    const res = await health.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "memory" });
  });
});
