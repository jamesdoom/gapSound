"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Entry = { id: string; title: string };
type Plan = { revision: number; titles: string[] };
export function ObjectivePanel({
  day,
  onApplied,
}: {
  day: string;
  onApplied: () => Promise<void>;
}) {
  const [saved, setSaved] = useState<Plan>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const addButton = useRef<HTMLButtonElement>(null);
  const requestedFocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    const target = requestedFocus.current;
    requestedFocus.current = null;
    if (target === "add") addButton.current?.focus();
    else if (target) inputs.current.get(target)?.focus();
  }, [entries]);
  function accept(plan: Plan, preserveKeys = false) {
    setSaved(plan);
    setEntries((current) =>
      plan.titles.map((title, index) => ({
        id: preserveKeys
          ? (current[index]?.id ?? crypto.randomUUID())
          : crypto.randomUUID(),
        title,
      })),
    );
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/objectives", { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        if (!controller.signal.aborted) accept(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error ? e.message : "Could not load objective plan",
          );
      });
    return () => controller.abort();
  }, []);
  const dirty =
    saved &&
    JSON.stringify(entries.map((e) => e.title.trim())) !==
      JSON.stringify(saved.titles);
  async function send(action: "save" | "apply" | "reload") {
    if (pending) return;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response =
        action === "reload"
          ? await fetch("/api/objectives")
          : await fetch("/api/objectives", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                action === "save"
                  ? {
                      action,
                      revision: saved?.revision,
                      titles: entries.map((e) => e.title),
                    }
                  : {
                      action,
                      revision: saved?.revision,
                      day,
                      timeZone:
                        Intl.DateTimeFormat().resolvedOptions().timeZone,
                    },
              ),
            });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (action !== "apply") accept(result, action === "save");
      else await onApplied();
      setMessage(
        action === "apply"
          ? "Saved plan added to today's checklist."
          : action === "save"
            ? "Objective plan saved. Existing daily checklists are unchanged."
            : "Saved plan reloaded.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Objective plan update failed");
    } finally {
      setPending(false);
    }
  }
  function move(index: number, delta: number) {
    requestedFocus.current = entries[index].id;
    setEntries((current) => {
      const next = [...current];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      return next;
    });
  }
  function add() {
    const entry = { id: crypto.randomUUID(), title: "" };
    requestedFocus.current = entry.id;
    setEntries((current) => [...current, entry]);
  }
  function remove(index: number) {
    const id = entries[index].id;
    requestedFocus.current =
      entries[index + 1]?.id ?? entries[index - 1]?.id ?? "add";
    setEntries((current) => current.filter((entry) => entry.id !== id));
  }
  return (
    <section className="panel" aria-labelledby="objective-plan-heading">
      <h2 id="objective-plan-heading">Reusable objective plan</h2>
      <p className="muted">
        Save up to 20 objectives in your preferred order. Apply the saved plan
        once per local day. Changes never rewrite existing checklists,
        completions or saved briefings.
      </p>
      {error && <p role="alert">{error}</p>}
      <p role="status" aria-live="polite">
        {message}
      </p>
      {!saved && !error && <p>Loading objective plan…</p>}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void send("save");
        }}
      >
        <fieldset
          className="objective-plan-fields"
          disabled={!saved}
          aria-busy={pending}
        >
          <legend>Plan objectives</legend>
          {entries.length === 0 && (
            <p className="muted">
              No reusable objectives configured. You can still add one-off daily
              objectives.
            </p>
          )}
          {entries.map((entry, index) => (
            <div key={entry.id} className="stack">
              <label>
                Plan objective {index + 1}
                <input
                  ref={(element) => {
                    if (element) inputs.current.set(entry.id, element);
                    else inputs.current.delete(entry.id);
                  }}
                  value={entry.title}
                  readOnly={pending}
                  maxLength={200}
                  required
                  onChange={(e) =>
                    setEntries((current) =>
                      current.map((item) =>
                        item.id === entry.id
                          ? { ...item, title: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <div className="objective-plan-actions">
                <button
                  type="button"
                  aria-label={`Move up objective ${index + 1}`}
                  disabled={pending || index === 0}
                  onClick={() => move(index, -1)}
                >
                  Move up
                </button>
                <button
                  type="button"
                  aria-label={`Move down objective ${index + 1}`}
                  disabled={pending || index === entries.length - 1}
                  onClick={() => move(index, 1)}
                >
                  Move down
                </button>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove objective ${index + 1} from plan`}
                  onClick={() => remove(index)}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            ref={addButton}
            disabled={pending || entries.length >= 20}
            onClick={add}
          >
            Add plan objective
          </button>
          <button type="submit" aria-disabled={pending}>
            Save objective plan
          </button>
          <button
            type="button"
            aria-disabled={pending}
            disabled={!!dirty || !saved?.titles.length}
            onClick={() => void send("apply")}
          >
            Apply saved plan to today
          </button>
        </fieldset>
      </form>
      {dirty && (
        <p className="muted">
          Save your changes before applying the plan. Reloading discards this
          editor’s unsaved changes.
        </p>
      )}
      <button
        type="button"
        aria-disabled={pending}
        onClick={() => void send("reload")}
      >
        Reload saved plan
      </button>
    </section>
  );
}
