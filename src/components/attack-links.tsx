"use client";
import { useRef, useState } from "react";
import type { listAttackLinks } from "@/services/attack";
import { PublisherNotices } from "./publisher-notices";
type Data = Awaited<ReturnType<typeof listAttackLinks>>;
export function AttackLinks({
  targetKind,
  targetId,
}: {
  targetKind: "cve" | "note" | "analysis";
  targetId: string;
}) {
  const summary = useRef<HTMLElement>(null);
  const [data, setData] = useState<Data>(),
    [id, setId] = useState(""),
    [assessment, setAssessment] = useState("hypothesis"),
    [rationale, setRationale] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [revision, setRevision] = useState(0),
    [editing, setEditing] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  async function load() {
    const response = await fetch(
      "/api/attack?" + new URLSearchParams({ targetKind, targetId }),
    );
    const body = await response.json();
    if (!response.ok) throw Error(body.error);
    setData(body);
    setError("");
    return body as Data;
  }
  async function reload() {
    setPending(true);
    try {
      await load();
      setEditing("");
      setRevision(0);
      setConfirmed(false);
      setMessage(
        "References reloaded. Draft text retained; select a saved mapping to edit its latest revision.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reference reload failed");
    } finally {
      setPending(false);
    }
  }
  async function save() {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/attack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "link",
          targetKind,
          targetId,
          attackId: id,
          assessment,
          rationale,
          confirmed,
          revision,
          sourceToken: data?.sourceToken,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      await load();
      setConfirmed(false);
      setRevision(0);
      setEditing("");
      setId("");
      setRationale("");
      setMessage(
        "ATT&CK reference saved as your assessment. This is not a MITRE-verified mapping.",
      );
      summary.current?.focus();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Mapping update failed; draft preserved",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !data && !pending) {
          setPending(true);
          void load()
            .catch((e) => setError(e.message))
            .finally(() => setPending(false));
        }
      }}
    >
      <summary ref={summary}>ATT&CK research links</summary>
      <p className="small muted">
        Manual links to the stored Enterprise catalog only. A hypothesis is a
        suggested mapping. An evidence-backed assessment records your rationale,
        not independently verified evidence or proof a CVE uses that technique.
        No automatic mappings. Changes to research require reassessment. Backups
        include these links; notebook note exports do not.
      </p>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message}</p>
      <button disabled={pending} onClick={() => void reload()}>
        Reload ATT&CK links
      </button>
      {data?.items.length === 0 && <p>No saved ATT&CK links.</p>}
      {data?.items.map((link) => (
        <div className="article" key={link.attackId}>
          <p>
            <a href={link.entry.url} target="_blank" rel="noopener noreferrer">
              {link.attackId} · {link.entry.name}
            </a>{" "}
            ·{" "}
            {link.assessment === "hypothesis"
              ? "Hypothesis / suggested mapping"
              : "User evidence-backed assessment — unverified"}
          </p>
          <p>{link.rationale}</p>
          <p className="small muted">
            Release {link.release} · Revision {link.revision} ·{" "}
            {new Date(link.updatedAt).toLocaleString()}
            {link.sourceChanged
              ? " · Research changed since this assessment; reassess before relying on it."
              : " · Linked to the recorded research revision."}
            {link.entry.revoked || link.entry.deprecated
              ? " · Reference is revoked/deprecated."
              : ""}
          </p>
          <button
            disabled={pending}
            onClick={() => {
              setEditing(link.attackId);
              setId(link.attackId);
              setRevision(link.revision);
              setAssessment(link.assessment);
              setRationale(link.rationale);
              setConfirmed(false);
            }}
          >
            Edit ATT&CK mapping {link.attackId}
          </button>
        </div>
      ))}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          ATT&CK identifier for {targetId}
          <input
            required
            maxLength={16}
            value={id}
            disabled={pending || !!editing}
            placeholder="T1059.001 or TA0002"
            onChange={(e) => {
              setId(e.target.value);
              setRevision(0);
              setConfirmed(false);
            }}
          />
        </label>
        <label>
          Mapping assessment for {targetId}
          <select
            value={assessment}
            disabled={pending}
            onChange={(e) => {
              setAssessment(e.target.value);
              setConfirmed(false);
            }}
          >
            <option value="hypothesis">Hypothesis / suggested mapping</option>
            <option value="supported">Evidence-backed — user assessment</option>
          </select>
        </label>
        <label>
          Mapping rationale for {targetId}
          <textarea
            required
            maxLength={1000}
            value={rationale}
            disabled={pending}
            onChange={(e) => {
              setRationale(e.target.value);
              setConfirmed(false);
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            required
            checked={confirmed}
            disabled={pending}
            onChange={(e) => setConfirmed(e.target.checked)}
          />{" "}
          I reviewed this identifier and rationale and confirm saving this
          assessment.
        </label>
        <button disabled={pending || !data || !confirmed}>
          Save ATT&CK research link
        </button>
        {editing && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setEditing("");
              setRevision(0);
              setConfirmed(false);
              setId("");
              setRationale("");
            }}
          >
            Cancel mapping edit
          </button>
        )}
      </form>
      <PublisherNotices
        ids={["attack"]}
        label={`ATT&CK mapping notices for ${targetKind} ${targetId}`}
      />
    </details>
  );
}
