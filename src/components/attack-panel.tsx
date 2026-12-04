"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { listAttack } from "@/services/attack";
import { PublisherNotices } from "./publisher-notices";
type Data = Awaited<ReturnType<typeof listAttack>>;
export const AttackPanel = memo(function AttackPanel() {
  const [query, setQuery] = useState(""),
    [kind, setKind] = useState(""),
    [tactic, setTactic] = useState(""),
    [inactive, setInactive] = useState(false),
    [page, setPage] = useState(1);
  const [result, setResult] = useState<{ key: string; data: Data }>(),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const key = JSON.stringify([query, kind, tactic, inactive, page]),
    version = useRef(0),
    heading = useRef<HTMLHeadingElement>(null),
    data = result?.key === key ? result.data : undefined;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const current = ++version.current;
      const response = await fetch(
        "/api/attack?" +
          new URLSearchParams({
            q: query,
            kind,
            tactic,
            inactive: String(inactive),
            page: String(page),
          }),
        { signal },
      );
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      if (current === version.current) {
        setResult({ key, data: body });
        setError("");
      }
    },
    [query, kind, tactic, inactive, page, key],
  );
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        void load(controller.signal).catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        }),
      250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load]);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  }, [load]);
  async function importCatalog() {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/attack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import" }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      setMessage(body.message);
      await latestLoad.current();
      heading.current?.focus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Catalog import failed");
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      className="panel cve-panel spaced-review"
      aria-labelledby="attack-catalog-title"
    >
      <h2 id="attack-catalog-title" ref={heading} tabIndex={-1}>
        MITRE ATT&CK® reference catalog
      </h2>
      <p className="muted">
        Enterprise 20.1 tactics, techniques and sub-techniques. Import is
        explicit and downloads about 55 MB from MITRE’s pinned public GitHub
        release; no research text is sent. Browsing is local. Mobile and ICS
        catalogs remain planned. GapSound is not endorsed by MITRE.
      </p>
      <div className="input-row">
        <button disabled={pending} onClick={() => void importCatalog()}>
          {pending ? "Importing catalog…" : "Import Enterprise catalog"}
        </button>
        <button
          disabled={pending}
          onClick={() => void load().catch((e) => setError(e.message))}
        >
          Reload stored catalog
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message}</p>
      <p className="small muted">
        {data?.catalog?.importedAt
          ? `Stored release ${data.catalog.release} · Source modified ${new Date(data.catalog.modifiedAt!).toLocaleString()} · Imported ${new Date(data.catalog.importedAt).toLocaleString()} · ${data.catalog.total} references`
          : "Catalog not imported / unavailable. No live data is fabricated."}
      </p>
      {data?.catalog?.error && (
        <p className="health-error">{data.catalog.error}</p>
      )}
      {data?.catalog?.nextAttemptAt && (
        <p className="small muted">
          Import next eligible:{" "}
          {new Date(data.catalog.nextAttemptAt).toLocaleString()}. Imports have
          a 24-hour floor; longer provider backoff wins. Stored release is
          pinned and may be outdated.
        </p>
      )}
      {data?.catalog?.sourceUrl && (
        <details>
          <summary>Catalog provenance</summary>
          <p>
            Source:{" "}
            <a
              href={data.catalog.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Pinned official release
            </a>
          </p>
          <p>SHA-256: {data.catalog.sha256}</p>
          <p>Bundle: {data.catalog.bundleId}</p>
        </details>
      )}
      <div className="filter-grid">
        <label>
          Search ATT&CK references
          <input
            maxLength={200}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Reference type
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All types</option>
            <option value="tactic">Tactics</option>
            <option value="technique">Techniques</option>
            <option value="subtechnique">Sub-techniques</option>
          </select>
        </label>
        <label>
          Tactic filter
          <select
            value={tactic}
            onChange={(e) => {
              setTactic(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All tactics</option>
            {result?.data.tactics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={inactive}
            onChange={(e) => {
              setInactive(e.target.checked);
              setPage(1);
            }}
          />{" "}
          Include revoked and deprecated references
        </label>
      </div>
      {!data && !error && <p>Loading stored references…</p>}
      {data?.total === 0 && (
        <p>
          No matching stored references. Import the catalog or adjust filters.
        </p>
      )}
      {data?.items.map((entry) => (
        <article className="article" key={entry.id}>
          <h3>
            <a href={entry.url} target="_blank" rel="noopener noreferrer">
              {entry.id} · {entry.name}
            </a>
          </h3>
          <p>
            {entry.kind} · Object version {entry.objectVersion} · Release{" "}
            {entry.release}
            {entry.revoked ? " · REVOKED" : ""}
            {entry.deprecated ? " · DEPRECATED" : ""}
          </p>
          <p>
            Modified {new Date(entry.modifiedAt).toLocaleString()}
            {entry.parentId ? " · Parent " + entry.parentId : ""}
          </p>
          <p>
            Tactics: {entry.tactics.join(", ") || "Not specified"} · Platforms:{" "}
            {entry.platforms.join(", ") || "Not specified"}
          </p>
          <details>
            <summary>Reference description</summary>
            <p style={{ whiteSpace: "pre-wrap" }}>
              {entry.description || "Description unavailable."}
            </p>
          </details>
        </article>
      ))}
      {data && (
        <div className="input-row">
          <button
            disabled={data.page <= 1}
            onClick={() => setPage(data.page - 1)}
          >
            Previous ATT&CK references
          </button>
          <span>
            ATT&CK page {data.page} of {data.totalPages} · {data.total} matching
          </span>
          <button
            disabled={data.page >= data.totalPages}
            onClick={() => setPage(data.page + 1)}
          >
            Next ATT&CK references
          </button>
        </div>
      )}
      <PublisherNotices
        ids={["attack"]}
        label="MITRE ATT&CK catalog publisher notices"
      />
    </section>
  );
});
