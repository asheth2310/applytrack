import { NextResponse } from "next/server";
import { getRepo } from "@/lib/repo";
import { createSchema, fieldErrors, STATUSES, type Status } from "@/lib/schema";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const s = sp.get("status");
  if (s && !STATUSES.includes(s as Status)) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }
  const q = sp.get("q")?.slice(0, 100) || undefined;
  const repo = getRepo();
  const [items, counts] = await Promise.all([
    repo.list({ status: (s as Status) || undefined, q }),
    repo.counts(),
  ]);
  return NextResponse.json({ items, counts });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", fields: fieldErrors(parsed.error) }, { status: 422 });
  }
  const created = await getRepo().create(parsed.data);
  return NextResponse.json(created, { status: 201 });
}
