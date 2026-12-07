import { z } from "zod";

export const STATUSES = ["saved", "applied", "screening", "interview", "offer", "rejected"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<Status, string> = {
  saved: "Saved",
  applied: "Applied",
  screening: "Screening",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((s) => !Number.isNaN(Date.parse(s)), "Enter a real date");

const optionalUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((s) => s === "" || /^https?:\/\/\S+$/i.test(s), "Enter a link starting with http:// or https://")
  .transform((s) => (s === "" ? null : s));

export const createSchema = z.object({
  company: z.string().trim().min(1, "Company is required").max(120, "Keep it under 120 characters"),
  role: z.string().trim().min(1, "Role is required").max(160, "Keep it under 160 characters"),
  status: z.enum(STATUSES).default("saved"),
  appliedOn: isoDate.nullable().optional().transform((v) => v ?? null),
  url: optionalUrl.optional().transform((v) => v ?? null),
  notes: z.string().trim().max(2000, "Keep notes under 2000 characters").optional().default(""),
});

export const updateSchema = z
  .object({
    company: createSchema.shape.company.optional(),
    role: createSchema.shape.role.optional(),
    status: z.enum(STATUSES).optional(),
    appliedOn: isoDate.nullable().optional(),
    url: optionalUrl.optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, "Nothing to update");

export type CreateInput = z.input<typeof createSchema>;
export type NewApplication = z.output<typeof createSchema>;
export type ApplicationPatch = z.output<typeof updateSchema>;

export interface Application {
  id: string;
  company: string;
  role: string;
  status: Status;
  appliedOn: string | null;
  url: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** Flattens zod issues into { field: message } for accessible form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
