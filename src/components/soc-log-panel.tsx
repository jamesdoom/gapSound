"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { socLogKinds, socLogLabels } from "@/lib/soc-logs";
import type { readSocLogs } from "@/services/soc-logs";
type Data = Awaited<ReturnType<typeof readSocLogs>>;
const empty = {
  query: "",
  kind: "",
  asset: "",
  outcome: "",
  from: "",
  to: "",
  sort: "oldest",
};
export const SocLogPanel = memo(function SocLogPanel({
  caseId,
}: {
  caseId: string;
}) {
  const [draft, setDraft] = useState({ ...empty }),
    [applied, setApplied] = useState({ ...empty, page: 1, refresh: 0 }),
    [savedData, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [zone, setZone] = useState("utc");
  const data = savedData?.caseId === caseId ? savedData : undefined;
  const generation = useRef(0);
  const load = useCallback(async () => {
    const token = ++generation.current;
    setPending(true);
    try {
      const p = new URLSearchParams({
        caseId,
        q: applied.query,
        kind: applied.kind,
        asset: applied.asset,
        outcome: applied.outcome,
        from: applied.from,
        to: applied.to,
        sort: applied.sort,
        page: String(applied.page),
      });
      const response = await fetch("/api/soc/logs?" + p);
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (token === generation.current) {
        setData(value);
        setError("");
      }
    } catch (e) {
      if (token === generation.current)
        setError(e instanceof Error ? e.message : "Captured logs unavailable");
    } finally {
      if (token === generation.current) setPending(false);
    }
  }, [caseId, applied]);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate]);
  return (
    <section aria-labelledby="soc-logs-title">
      <h4 id="soc-logs-title">Captured log timeline</h4>
      <p>
        Read-only synthetic records frozen when this case started.
        Search/filter/page changes never alter saved answers or grading. Missing
        events are not proof that activity did not occur.
      </p>
      {error && (
        <p role="alert">
          {error}
          {data
            ? " Previously loaded results remain visible with their successful filter snapshot below."
            : ""}
        </p>
      )}
      {!data && !error && <p role="status">Loading captured log events…</p>}
      {data && !data.available ? (
        <p>
          This case has no captured log dataset. Its original evidence and
          results remain unchanged; start the multi-source log review scenario
          for captured logs.
        </p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setApplied({ ...draft, page: 1, refresh: applied.refresh + 1 });
            }}
          >
            <div className="stack">
              <label>
                Search captured log text
                <input
                  value={draft.query}
                  maxLength={120}
                  disabled={pending}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, query: e.target.value }))
                  }
                />
              </label>
              <label>
                Log source format
                <select
                  value={draft.kind}
                  disabled={pending}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, kind: e.target.value }))
                  }
                >
                  <option value="">All formats</option>
                  {socLogKinds.map((k) => (
                    <option key={k} value={k}>
                      {socLogLabels[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Log asset
                <select
                  value={draft.asset}
                  disabled={pending}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, asset: e.target.value }))
                  }
                >
                  <option value="">All captured assets</option>
                  {data?.facets.assets.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Log outcome
                <select
                  value={draft.outcome}
                  disabled={pending}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, outcome: e.target.value }))
                  }
                >
                  <option value="">All outcomes</option>
                  {["success", "failure", "allowed", "blocked", "observed"].map(
                    (o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Log from (ISO time with UTC or offset)
                <input
                  value={draft.from}
                  disabled={pending}
                  maxLength={35}
                  placeholder="2026-01-07T09:00:00Z"
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, from: e.target.value }))
                  }
                />
              </label>
              <label>
                Log to (ISO time with UTC or offset)
                <input
                  value={draft.to}
                  disabled={pending}
                  maxLength={35}
                  placeholder="2026-01-07T09:05:00Z"
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, to: e.target.value }))
                  }
                />
              </label>
              <label>
                Log time order
                <select
                  value={draft.sort}
                  disabled={pending}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, sort: e.target.value }))
                  }
                >
                  <option value="oldest">Oldest first</option>
                  <option value="newest">Newest first</option>
                </select>
              </label>
              <p className="small muted">
                Literal, case-insensitive search across normalized fields; no
                regex or query language. Time boundaries are inclusive and
                accept explicit UTC/offset ISO timestamps with at most
                millisecond precision. The display-time choice does not change
                filtering.
              </p>
              <button disabled={pending} type="submit">
                Apply log filters
              </button>
              <button
                disabled={pending}
                type="button"
                onClick={() => {
                  setDraft({ ...empty });
                  setApplied({
                    ...empty,
                    page: 1,
                    refresh: applied.refresh + 1,
                  });
                }}
              >
                Reset log filters
              </button>
              <button
                disabled={pending}
                type="button"
                onClick={() =>
                  setApplied((a) => ({ ...a, refresh: a.refresh + 1 }))
                }
              >
                Reload captured logs
              </button>
            </div>
          </form>
          <label>
            Log time display
            <select value={zone} onChange={(e) => setZone(e.target.value)}>
              <option value="utc">UTC</option>
              <option value="local">My local time</option>
            </select>
          </label>
          {data && (
            <>
              <p role="status">
                {data.pagination.total} matching captured events of{" "}
                {data.manifest?.total ?? 0} · Page {data.pagination.page} of{" "}
                {data.pagination.totalPages}
              </p>
              <p className="small muted">
                Successful result filters: text {data.filters.query || "(none)"}
                , format {data.filters.kind || "all"}, asset{" "}
                {data.filters.asset || "all"}, outcome{" "}
                {data.filters.outcome || "all"}, from{" "}
                {data.filters.from || "unbounded"}, to{" "}
                {data.filters.to || "unbounded"}, order {data.filters.sort}.
                Draft/pending filters do not change this displayed snapshot
                until a read succeeds.
              </p>
              {!data.items.length && (
                <p>
                  No captured events match these filters. This is not proof that
                  unobserved activity did not occur.
                </p>
              )}
              <ol>
                {data.items.map((r) => (
                  <li key={r.id}>
                    <h5>
                      {r.id} · {socLogLabels[r.kind]}
                    </h5>
                    <p>
                      <time dateTime={r.at}>
                        {zone === "utc"
                          ? r.at
                          : new Date(r.at).toLocaleString()}
                      </time>
                      {zone === "local" ? ` (local); UTC ${r.at}` : " (UTC)"}
                    </p>
                    <p>{r.summary}</p>
                    <p>
                      Asset: {r.asset} · Actor: {r.actor} · Outcome: {r.outcome}
                    </p>
                    {r.evidenceIds.length > 0 && (
                      <p>
                        Curated evidence links:{" "}
                        {r.evidenceIds.map((id) => id.toUpperCase()).join(", ")}
                      </p>
                    )}
                    <details>
                      <summary>Source fields for {r.id}</summary>
                      <dl>
                        {Object.entries(r.details).map(([key, value]) => (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </li>
                ))}
              </ol>
              <div className="pagination">
                <button
                  disabled={pending || data.pagination.page <= 1}
                  onClick={() =>
                    setApplied((a) => ({
                      ...a,
                      page: data.pagination.page - 1,
                    }))
                  }
                >
                  Previous log events
                </button>
                <span>
                  Log page {data.pagination.page} of{" "}
                  {data.pagination.totalPages}
                </span>
                <button
                  disabled={
                    pending ||
                    data.pagination.page >= data.pagination.totalPages
                  }
                  onClick={() =>
                    setApplied((a) => ({
                      ...a,
                      page: data.pagination.page + 1,
                    }))
                  }
                >
                  Next log events
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
});
