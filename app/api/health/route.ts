import { NextResponse } from "next/server";
import { getRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";

/** Liveness + database readiness probe for Cloud Run. */
export async function GET() {
  try {
    await getRepo().ping();
    return NextResponse.json({ status: "ok", db: process.env.DATABASE_URL ? "postgres" : "memory" });
  } catch {
    return NextResponse.json({ status: "degraded" }, { status: 503 });
  }
}
