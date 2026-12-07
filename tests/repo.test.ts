import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { MemoryRepo, PgRepo, type Repo } from "@/lib/repo";
import { createSchema } from "@/lib/schema";

const url = process.env.TEST_DATABASE_URL;
const pool = url ? new Pool({ connectionString: url }) : undefined;
afterAll(async () => pool?.end());

const impls: [string, () => Promise<Repo>][] = [["memory", async () => new MemoryRepo()]];
if (pool) {
  impls.push([
    "postgres",
    async () => {
      await pool.query("TRUNCATE applications");
      return new PgRepo(pool);
    },
  ]);
}

const make = (o: Record<string, unknown>) => createSchema.parse({ company: "Acme", role: "SWE", ...o });

describe.each(impls)("%s repo", (_name, factory) => {
  let repo: Repo;
  beforeEach(async () => {
    repo = await factory();
  });

  it("creates, reads, updates and deletes", async () => {
    const a = await repo.create(make({ status: "applied", appliedOn: "2026-11-20", url: "https://acme.io/jobs/1" }));
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.appliedOn).toBe("2026-11-20");

    expect(await repo.get(a.id)).toMatchObject({ company: "Acme", status: "applied" });

    const u = await repo.update(a.id, { status: "interview", notes: "Onsite Dec 10" });
    expect(u).toMatchObject({ status: "interview", notes: "Onsite Dec 10", company: "Acme" });

    expect(await repo.remove(a.id)).toBe(true);
    expect(await repo.get(a.id)).toBeNull();
    expect(await repo.remove(a.id)).toBe(false);
  });

  it("filters by status and searches company/role case-insensitively", async () => {
    await repo.create(make({ company: "Globex", role: "Backend Engineer", status: "applied" }));
    await repo.create(make({ company: "Initech", role: "Frontend Dev", status: "rejected" }));
    await repo.create(make({ company: "Umbrella", role: "backend intern", status: "applied" }));

    expect((await repo.list({ status: "applied" })).map((r) => r.company).sort()).toEqual(["Globex", "Umbrella"]);
    expect((await repo.list({ q: "BACKEND" })).length).toBe(2);
    expect((await repo.list({ q: "front", status: "rejected" })).map((r) => r.company)).toEqual(["Initech"]);
  });

  it("treats LIKE wildcards in search as literal text", async () => {
    await repo.create(make({ company: "100% Remote Co" }));
    await repo.create(make({ company: "Other" }));
    expect((await repo.list({ q: "%" })).map((r) => r.company)).toEqual(["100% Remote Co"]);
  });

  it("counts by status", async () => {
    await repo.create(make({ status: "offer" }));
    await repo.create(make({ status: "offer" }));
    await repo.create(make({ status: "saved" }));
    const c = await repo.counts();
    expect(c.offer).toBe(2);
    expect(c.saved).toBe(1);
    expect(c.rejected).toBe(0);
  });

  it("returns null/false for unknown or malformed ids", async () => {
    expect(await repo.get("not-a-uuid")).toBeNull();
    expect(await repo.update("00000000-0000-4000-8000-000000000000", { status: "offer" })).toBeNull();
    expect(await repo.remove("'; DROP TABLE applications; --")).toBe(false);
  });
});
