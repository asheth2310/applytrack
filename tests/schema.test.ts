import { describe, expect, it } from "vitest";
import { createSchema, fieldErrors, updateSchema } from "@/lib/schema";

describe("createSchema", () => {
  it("accepts a minimal application and applies defaults", () => {
    const r = createSchema.parse({ company: "  Acme ", role: "SWE I" });
    expect(r).toEqual({ company: "Acme", role: "SWE I", status: "saved", appliedOn: null, url: null, notes: "" });
  });

  it("normalizes an empty url to null and keeps a valid one", () => {
    expect(createSchema.parse({ company: "A", role: "B", url: "" }).url).toBeNull();
    expect(createSchema.parse({ company: "A", role: "B", url: "https://x.io/j/1" }).url).toBe("https://x.io/j/1");
  });

  it("returns one readable message per invalid field", () => {
    const r = createSchema.safeParse({ company: "", role: "", appliedOn: "2026-13-45", url: "javascript:alert(1)" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(fieldErrors(r.error)).toEqual({
      company: "Company is required",
      role: "Role is required",
      appliedOn: "Enter a real date",
      url: "Enter a link starting with http:// or https://",
    });
  });

  it("rejects unknown statuses and oversized fields", () => {
    expect(createSchema.safeParse({ company: "A", role: "B", status: "hired" }).success).toBe(false);
    expect(createSchema.safeParse({ company: "x".repeat(121), role: "B" }).success).toBe(false);
    expect(createSchema.safeParse({ company: "A", role: "B", notes: "n".repeat(2001) }).success).toBe(false);
  });
});

describe("updateSchema", () => {
  it("requires at least one field", () => {
    expect(updateSchema.safeParse({}).success).toBe(false);
    expect(updateSchema.safeParse({ status: "offer" }).success).toBe(true);
  });
});
