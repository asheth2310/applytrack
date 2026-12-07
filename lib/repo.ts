import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { Application, ApplicationPatch, NewApplication, Status } from "./schema";

export interface ListOptions {
  status?: Status;
  q?: string;
}

export interface Repo {
  list(opts?: ListOptions): Promise<Application[]>;
  get(id: string): Promise<Application | null>;
  create(input: NewApplication): Promise<Application>;
  update(id: string, patch: ApplicationPatch): Promise<Application | null>;
  remove(id: string): Promise<boolean>;
  counts(): Promise<Record<Status, number>>;
  ping(): Promise<void>;
}

const emptyCounts = (): Record<Status, number> => ({
  saved: 0, applied: 0, screening: 0, interview: 0, offer: 0, rejected: 0,
});

/** In-memory repo for local development and tests. */
export class MemoryRepo implements Repo {
  private rows = new Map<string, Application>();

  async list(opts: ListOptions = {}) {
    const q = opts.q?.toLowerCase();
    return [...this.rows.values()]
      .filter((r) => !opts.status || r.status === opts.status)
      .filter((r) => !q || r.company.toLowerCase().includes(q) || r.role.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async create(input: NewApplication) {
    const now = new Date().toISOString();
    const row: Application = {
      id: randomUUID(), company: input.company, role: input.role, status: input.status,
      appliedOn: input.appliedOn, url: input.url, notes: input.notes, createdAt: now, updatedAt: now,
    };
    this.rows.set(row.id, row);
    return row;
  }
  async update(id: string, patch: ApplicationPatch) {
    const row = this.rows.get(id);
    if (!row) return null;
    const next = { ...row, ...stripUndefined(patch), updatedAt: new Date().toISOString() } as Application;
    this.rows.set(id, next);
    return next;
  }
  async remove(id: string) {
    return this.rows.delete(id);
  }
  async counts() {
    const c = emptyCounts();
    for (const r of this.rows.values()) c[r.status]++;
    return c;
  }
  async ping() {}
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = {
  id: string; company: string; role: string; status: Status; applied_on: string | null;
  url: string | null; notes: string; created_at: Date; updated_at: Date;
};

const toApp = (r: Row): Application => ({
  id: r.id, company: r.company, role: r.role, status: r.status, appliedOn: r.applied_on,
  url: r.url, notes: r.notes, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
});

const COLS = "id, company, role, status, to_char(applied_on, 'YYYY-MM-DD') AS applied_on, url, notes, created_at, updated_at";

/** PostgreSQL repo (Cloud SQL in production). All queries are parameterized. */
export class PgRepo implements Repo {
  constructor(private pool: Pool) {}

  async list(opts: ListOptions = {}) {
    const where: string[] = [];
    const args: unknown[] = [];
    if (opts.status) {
      args.push(opts.status);
      where.push(`status = $${args.length}`);
    }
    if (opts.q) {
      args.push(`%${opts.q.replace(/[\\%_]/g, (m) => "\\" + m)}%`);
      where.push(`(company ILIKE $${args.length} OR role ILIKE $${args.length})`);
    }
    const sql = `SELECT ${COLS} FROM applications ${where.length ? "WHERE " + where.join(" AND ") : ""}
                 ORDER BY created_at DESC, id DESC LIMIT 500`;
    const { rows } = await this.pool.query<Row>(sql, args);
    return rows.map(toApp);
  }
  async get(id: string) {
    if (!UUID_RE.test(id)) return null;
    const { rows } = await this.pool.query<Row>(`SELECT ${COLS} FROM applications WHERE id = $1`, [id]);
    return rows[0] ? toApp(rows[0]) : null;
  }
  async create(i: NewApplication) {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO applications (company, role, status, applied_on, url, notes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLS}`,
      [i.company, i.role, i.status, i.appliedOn, i.url, i.notes],
    );
    return toApp(rows[0]);
  }
  async update(id: string, patch: ApplicationPatch) {
    if (!UUID_RE.test(id)) return null;
    const map: Record<string, string> = {
      company: "company", role: "role", status: "status", appliedOn: "applied_on", url: "url", notes: "notes",
    };
    const sets: string[] = [];
    const args: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || !map[k]) continue;
      args.push(v);
      sets.push(`${map[k]} = $${args.length}`);
    }
    if (!sets.length) return this.get(id);
    args.push(id);
    const { rows } = await this.pool.query<Row>(
      `UPDATE applications SET ${sets.join(", ")}, updated_at = now() WHERE id = $${args.length} RETURNING ${COLS}`,
      args,
    );
    return rows[0] ? toApp(rows[0]) : null;
  }
  async remove(id: string) {
    if (!UUID_RE.test(id)) return false;
    const { rowCount } = await this.pool.query("DELETE FROM applications WHERE id = $1", [id]);
    return (rowCount ?? 0) > 0;
  }
  async counts() {
    const c = emptyCounts();
    const { rows } = await this.pool.query<{ status: Status; n: string }>(
      "SELECT status, count(*)::text AS n FROM applications GROUP BY status",
    );
    for (const r of rows) c[r.status] = Number(r.n);
    return c;
  }
  async ping() {
    await this.pool.query("SELECT 1");
  }
}

// Next.js compiles route handlers and pages into separate bundles, so a
// module-level variable would give each bundle its own store (and its own
// Postgres pool). Keeping the instance on globalThis shares one per process.
const g = globalThis as typeof globalThis & { __applytrackRepo?: Repo };

/** Uses Postgres when DATABASE_URL is set, otherwise an in-memory store. */
export function getRepo(): Repo {
  if (!g.__applytrackRepo) {
    const url = process.env.DATABASE_URL;
    g.__applytrackRepo = url ? new PgRepo(new Pool({ connectionString: url, max: 5 })) : new MemoryRepo();
  }
  return g.__applytrackRepo;
}

/** Test hook. */
export function setRepo(r: Repo | undefined) {
  g.__applytrackRepo = r;
}
