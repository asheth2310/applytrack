"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { STATUS_LABELS, STATUSES, type Application, type Status } from "@/lib/schema";

type Counts = Record<Status, number>;
type Errors = Partial<Record<"company" | "role" | "appliedOn" | "url" | "notes" | "form", string>>;

const FIELD_ORDER = ["company", "role", "appliedOn", "url", "notes"] as const;

export default function Board({ initialItems, initialCounts }: { initialItems: Application[]; initialCounts: Counts }) {
  const [items, setItems] = useState(initialItems);
  const [counts, setCounts] = useState(initialCounts);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [query, setQuery] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [announcement, setAnnouncement] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Application | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const uid = useId();
  const [summaryTick, setSummaryTick] = useState(0);

  // Focus the error summary after it renders so screen readers announce it first.
  useEffect(() => {
    if (summaryTick) summaryRef.current?.focus();
  }, [summaryTick]);

  const announce = (msg: string) => {
    // Clear first so repeated identical messages are still read out.
    setAnnouncement("");
    requestAnimationFrame(() => setAnnouncement(msg));
  };

  const refresh = useCallback(async (status: Status | "all", q: string) => {
    const sp = new URLSearchParams();
    if (status !== "all") sp.set("status", status);
    if (q.trim()) sp.set("q", q.trim());
    const res = await fetch(`/api/applications?${sp}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { items: Application[]; counts: Counts };
    setItems(data.items);
    setCounts(data.counts);
    return data.items;
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      refresh(filter, query).then((list) => {
        if (list && (filter !== "all" || query)) {
          announce(`${list.length} ${list.length === 1 ? "application" : "applications"} shown`);
        }
      });
    }, 200);
    return () => clearTimeout(t);
  }, [filter, query, refresh]);

  async function onCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = {
      company: String(fd.get("company") ?? ""),
      role: String(fd.get("role") ?? ""),
      status: String(fd.get("status") ?? "saved"),
      appliedOn: fd.get("appliedOn") ? String(fd.get("appliedOn")) : null,
      url: String(fd.get("url") ?? ""),
      notes: String(fd.get("notes") ?? ""),
    };
    setBusy(true);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 422) {
        const data = (await res.json()) as { fields: Errors };
        setErrors(data.fields);
        setSummaryTick((n) => n + 1);
        return;
      }
      if (!res.ok) {
        setErrors({ form: "Something went wrong. Please try again." });
        setSummaryTick((n) => n + 1);
        return;
      }
      const created = (await res.json()) as Application;
      setErrors({});
      formRef.current?.reset();
      await refresh(filter, query);
      announce(`Added ${created.role} at ${created.company}.`);
      (formRef.current?.elements.namedItem("company") as HTMLInputElement | null)?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function onStatusChange(app: Application, status: Status) {
    const res = await fetch(`/api/applications/${app.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      await refresh(filter, query);
      announce(`${app.company} moved to ${STATUS_LABELS[status]}.`);
    } else {
      announce(`Could not update ${app.company}.`);
    }
  }

  function askDelete(app: Application) {
    setPendingDelete(app);
    dialogRef.current?.showModal();
  }

  async function confirmDelete() {
    const app = pendingDelete;
    dialogRef.current?.close();
    if (!app) return;
    const res = await fetch(`/api/applications/${app.id}`, { method: "DELETE" });
    setPendingDelete(null);
    if (res.ok) {
      await refresh(filter, query);
      announce(`Deleted ${app.role} at ${app.company}.`);
      listHeadingRef.current?.focus();
    } else {
      announce(`Could not delete ${app.company}.`);
    }
  }

  const errorList = FIELD_ORDER.filter((f) => errors[f]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const err = (f: (typeof FIELD_ORDER)[number]) => (errors[f] ? `${uid}-${f}-err` : undefined);

  return (
    <div className="board">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <section aria-labelledby={`${uid}-summary-h`} className="panel">
        <h2 id={`${uid}-summary-h`}>Pipeline</h2>
        <dl className="counts">
          <div>
            <dt>Total</dt>
            <dd>{total}</dd>
          </div>
          {STATUSES.map((s) => (
            <div key={s} data-status={s}>
              <dt>{STATUS_LABELS[s]}</dt>
              <dd>{counts[s]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby={`${uid}-add-h`} className="panel">
        <h2 id={`${uid}-add-h`}>Add an application</h2>

        {(errorList.length > 0 || errors.form) && (
          <div ref={summaryRef} tabIndex={-1} className="error-summary" role="alert" aria-labelledby={`${uid}-err-h`}>
            <h3 id={`${uid}-err-h`}>Please fix {errorList.length || 1} {errorList.length > 1 ? "problems" : "problem"}</h3>
            <ul>
              {errors.form && <li>{errors.form}</li>}
              {errorList.map((f) => (
                <li key={f}>
                  <a href={`#${uid}-${f}`}>{errors[f]}</a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <form ref={formRef} onSubmit={onCreate} noValidate className="add-form">
          <p className="hint">
            Fields marked <span aria-hidden="true">*</span>
            <span className="sr-only">with an asterisk</span> are required.
          </p>
          <div className="field">
            <label htmlFor={`${uid}-company`}>
              Company <span aria-hidden="true">*</span>
            </label>
            <input id={`${uid}-company`} name="company" autoComplete="organization" required aria-required="true"
              aria-invalid={!!errors.company} aria-describedby={err("company")} maxLength={120} />
            {errors.company && <p id={err("company")} className="field-error">{errors.company}</p>}
          </div>
          <div className="field">
            <label htmlFor={`${uid}-role`}>
              Role <span aria-hidden="true">*</span>
            </label>
            <input id={`${uid}-role`} name="role" autoComplete="organization-title" required aria-required="true"
              aria-invalid={!!errors.role} aria-describedby={err("role")} maxLength={160} />
            {errors.role && <p id={err("role")} className="field-error">{errors.role}</p>}
          </div>
          <div className="field">
            <label htmlFor={`${uid}-status`}>Status</label>
            <select id={`${uid}-status`} name="status" defaultValue="saved">
              {STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-appliedOn`}>Date applied</label>
            <input id={`${uid}-appliedOn`} name="appliedOn" type="date"
              aria-invalid={!!errors.appliedOn} aria-describedby={err("appliedOn")} />
            {errors.appliedOn && <p id={err("appliedOn")} className="field-error">{errors.appliedOn}</p>}
          </div>
          <div className="field field-wide">
            <label htmlFor={`${uid}-url`}>Job posting link</label>
            <input id={`${uid}-url`} name="url" type="url" inputMode="url" placeholder="https://"
              aria-invalid={!!errors.url} aria-describedby={err("url")} />
            {errors.url && <p id={err("url")} className="field-error">{errors.url}</p>}
          </div>
          <div className="field field-wide">
            <label htmlFor={`${uid}-notes`}>Notes</label>
            <textarea id={`${uid}-notes`} name="notes" rows={3} maxLength={2000}
              aria-invalid={!!errors.notes} aria-describedby={err("notes")} />
            {errors.notes && <p id={err("notes")} className="field-error">{errors.notes}</p>}
          </div>
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy} aria-disabled={busy}>
              {busy ? "Adding…" : "Add application"}
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby={`${uid}-list-h`} className="panel list-panel">
        <h2 id={`${uid}-list-h`} ref={listHeadingRef} tabIndex={-1}>
          Your applications
        </h2>
        <div className="toolbar">
          <div className="field">
            <label htmlFor={`${uid}-search`}>Search company or role</label>
            <input id={`${uid}-search`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <fieldset className="filters">
            <legend>Filter by status</legend>
            <div className="filter-buttons">
              {(["all", ...STATUSES] as const).map((s) => (
                <button key={s} type="button" className="chip" aria-pressed={filter === s} onClick={() => setFilter(s)}>
                  {s === "all" ? "All" : STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {items.length === 0 ? (
          <p className="empty">No applications match. Add one with the form, or change the filter.</p>
        ) : (
          <ul className="cards" aria-label="Applications">
            {items.map((a) => (
              <li key={a.id} className="card" data-status={a.status}>
                <article aria-labelledby={`${uid}-${a.id}-h`}>
                  <h3 id={`${uid}-${a.id}-h`}>
                    {a.role} <span className="at">at</span> {a.company}
                  </h3>
                  <p className="meta">
                    <span className={`badge badge-${a.status}`}>{STATUS_LABELS[a.status]}</span>
                    {a.appliedOn && (
                      <span>
                        Applied <time dateTime={a.appliedOn}>{formatDate(a.appliedOn)}</time>
                      </span>
                    )}
                  </p>
                  {a.notes && <p className="notes">{a.notes}</p>}
                  <div className="card-actions">
                    <label className="sr-only" htmlFor={`${uid}-${a.id}-st`}>
                      Status for {a.role} at {a.company}
                    </label>
                    <select id={`${uid}-${a.id}-st`} value={a.status}
                      onChange={(e) => onStatusChange(a, e.target.value as Status)}>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                      ))}
                    </select>
                    {a.url && (
                      <a className="btn btn-link" href={a.url} target="_blank" rel="noopener noreferrer">
                        Posting<span className="sr-only"> for {a.role} at {a.company} (opens in new tab)</span>
                      </a>
                    )}
                    <button type="button" className="btn btn-danger" onClick={() => askDelete(a)}>
                      Delete<span className="sr-only"> {a.role} at {a.company}</span>
                    </button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>

      <dialog ref={dialogRef} aria-labelledby={`${uid}-dlg-h`} aria-describedby={`${uid}-dlg-d`}
        onClose={() => setPendingDelete(null)}>
        <h2 id={`${uid}-dlg-h`}>Delete application?</h2>
        <p id={`${uid}-dlg-d`}>
          {pendingDelete ? `${pendingDelete.role} at ${pendingDelete.company} will be removed. This can't be undone.` : ""}
        </p>
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={confirmDelete}>
            Delete
          </button>
        </div>
      </dialog>
    </div>
  );
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
