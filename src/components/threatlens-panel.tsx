"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type {
  prepareThreatLens,
  readThreatLens,
  listThreatLens,
} from "@/services/threatlens";
import type { ThreatDocument, ThreatQuestions } from "@/lib/threatlens";
import { ThreatLensDocument } from "./threatlens-document";
import { AttackLinks } from "./attack-links";
type Preview = Awaited<ReturnType<typeof prepareThreatLens>>;
type Saved = Awaited<ReturnType<typeof readThreatLens>>;
type History = Awaited<ReturnType<typeof listThreatLens>>;
function download(value: unknown, id: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = "gapsound-threatlens-" + id + ".json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const ThreatLensPanel = memo(function ThreatLensPanel() {
  const [kind, setKind] = useState("cve"),
    [cve, setCve] = useState(""),
    [title, setTitle] = useState(""),
    [text, setText] = useState(""),
    [level, setLevel] = useState<ThreatDocument["level"]>("beginner"),
    [preview, setPreview] = useState<Preview>(),
    [document, setDocument] = useState<ThreatDocument>(),
    [saved, setSaved] = useState<Saved>();
  const [question, setQuestion] = useState(""),
    [focus, setFocus] = useState<ThreatQuestions[number]["focus"]>("evidence"),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [history, setHistory] = useState<{ key: string; data: History }>();
  const heading = useRef<HTMLHeadingElement>(null),
    saveId = useRef(""),
    historyVersion = useRef(0),
    key = JSON.stringify([query, page]);
  const loadHistory = useCallback(
    async (signal?: AbortSignal) => {
      const version = ++historyVersion.current;
      const response = await fetch(
        "/api/threatlens?" +
          new URLSearchParams({ q: query, page: String(page) }),
        { signal },
      );
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      if (version === historyVersion.current) setHistory({ key, data: body });
    },
    [query, page, key],
  );
  const latestHistory = useRef(loadHistory);
  useEffect(() => {
    latestHistory.current = loadHistory;
  }, [loadHistory]);
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(
      () =>
        void loadHistory(abort.signal).catch((e) => {
          if (!abort.signal.aborted) setError(e.message);
        }),
      250,
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [loadHistory]);
  const selection =
    kind === "cve" ? { kind: "cve", id: cve } : { kind: "text", title, text };
  const questions = (doc: ThreatDocument): ThreatQuestions =>
    doc.turns.map(({ focus, question }) => ({ focus, question }));
  function invalidate() {
    setPreview(undefined);
    setDocument(undefined);
    setSaved(undefined);
    saveId.current = "";
    setQuestion("");
    setMessage("");
    setError("");
  }
  async function post(input: unknown) {
    const response = await fetch("/api/threatlens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = await response.json();
    if (!response.ok) throw Error(body.error);
    return body;
  }
  async function perform(work: () => Promise<void>) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      await work();
      heading.current?.focus();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "ThreatLens update failed. Your draft was preserved.",
      );
    } finally {
      setPending(false);
    }
  }
  async function prepare() {
    await perform(async () => {
      const body = await post({ action: "preview", source: selection, level });
      setPreview(body);
      setDocument(undefined);
      setSaved(undefined);
      saveId.current = "";
      setMessage(
        "Selected material is ready for local review. Nothing was sent externally or saved.",
      );
    });
  }
  async function review() {
    if (!preview) return;
    await perform(async () => {
      const body = await post({
        action: "review",
        source: selection,
        level,
        previewToken: preview.previewToken,
        engine: "local",
        questions: [],
      });
      setDocument(body.document);
      saveId.current = crypto.randomUUID();
      setMessage(
        "Local worksheet prepared. No AI model analyzed this material. Save explicitly to retain it.",
      );
    });
  }
  async function followup() {
    if (!document) return;
    await perform(async () => {
      const context = [...questions(document), { focus, question }];
      const body = await post(
        saved
          ? {
              action: "review-saved",
              id: saved.id,
              revision: saved.revision,
              questions: context,
            }
          : {
              action: "review",
              source: selection,
              level,
              previewToken: preview?.previewToken,
              engine: "local",
              questions: context,
            },
      );
      setDocument(body.document);
      setQuestion("");
      setMessage(
        "Local follow-up added to the unsaved draft. No AI interpreted the question.",
      );
    });
  }
  async function save() {
    if (!document) return;
    await perform(async () => {
      const result = await post(
        saved
          ? {
              action: "save-followups",
              id: saved.id,
              revision: saved.revision,
              questions: questions(document),
              confirmed: true,
            }
          : {
              action: "save",
              saveId: saveId.current,
              source: selection,
              level,
              previewToken: preview?.previewToken,
              questions: questions(document),
              confirmed: true,
            },
      );
      const response = await fetch(
        "/api/threatlens?id=" + encodeURIComponent(result.id),
      );
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      setSaved(body);
      setDocument(body.document);
      await latestHistory.current();
      setMessage(
        "Selected input, worksheet and follow-ups saved locally. No automatic deletion; backups include this content.",
      );
    });
  }
  async function open(id: string) {
    await perform(async () => {
      const response = await fetch(
        "/api/threatlens?id=" + encodeURIComponent(id),
      );
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      setSaved(body);
      setDocument(body.document);
      setPreview(undefined);
      setQuestion("");
      setMessage(
        "Saved worksheet opened. It retains the captured source, not current live data. Opening it replaces any unsaved draft.",
      );
    });
  }
  const listed = history?.key === key ? history.data : undefined;
  return (
    <section
      className="panel cve-panel spaced-review"
      aria-labelledby="threatlens-title"
    >
      <h2 id="threatlens-title" tabIndex={-1} ref={heading}>
        ThreatLens review
      </h2>
      <p>
        <strong>Live AI analysis is unavailable.</strong> The local worksheet
        organizes source-reported data and unknowns. It does not infer an attack
        path, read pasted URLs, or interpret arbitrary follow-up questions.
      </p>
      <p className="small muted">
        Nothing is saved automatically. Save only on request retains selected
        input, result and follow-ups locally, includes them in unencrypted
        backups and allows JSON export. There is no automatic deletion.
        Save/export before changing selection, opening history or navigating
        away; those actions can replace an unsaved draft.
      </p>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message}</p>
      {!saved ? (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void prepare();
          }}
        >
          <label>
            Review source
            <select
              disabled={pending}
              value={kind}
              onChange={(event) => {
                invalidate();
                setKind(event.target.value);
              }}
            >
              <option value="cve">Stored CVE / KEV record</option>
              <option value="text">Sanitized pasted text</option>
            </select>
          </label>
          {kind === "cve" ? (
            <label>
              CVE identifier to review
              <input
                required
                disabled={pending}
                maxLength={64}
                value={cve}
                onChange={(event) => {
                  invalidate();
                  setCve(event.target.value);
                }}
                placeholder="CVE-2021-44228"
              />
            </label>
          ) : (
            <>
              <label>
                Worksheet title
                <input
                  required
                  disabled={pending}
                  maxLength={200}
                  value={title}
                  onChange={(event) => {
                    invalidate();
                    setTitle(event.target.value);
                  }}
                />
              </label>
              <label>
                Sanitized source text
                <textarea
                  required
                  disabled={pending}
                  maxLength={8000}
                  value={text}
                  onChange={(event) => {
                    invalidate();
                    setText(event.target.value);
                  }}
                />
              </label>
            </>
          )}
          <label>
            Audience for review
            <select
              value={level}
              disabled={pending}
              onChange={(event) => {
                invalidate();
                setLevel(event.target.value as typeof level);
              }}
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>
          <button disabled={pending}>Preview selected material</button>
        </form>
      ) : (
        <p>
          Saved worksheet: {saved.title} · Revision {saved.revision} · Saved{" "}
          {new Date(saved.createdAt).toLocaleString()} · Updated{" "}
          {new Date(saved.updatedAt).toLocaleString()}
        </p>
      )}
      <button
        disabled={pending}
        onClick={() => {
          invalidate();
          setMessage(
            "Unsaved worksheet view cleared. Saved history was retained.",
          );
        }}
      >
        Start another worksheet
      </button>
      {preview && !saved && (
        <div className="article">
          <h3>Selected material — local only</h3>
          <pre className="notice-text">{preview.source.text}</pre>
          {preview.source.truncated && (
            <p className="health-error">
              This bounded projection is clipped. Consult its original source
              for omitted information.
            </p>
          )}
          <p>
            No outbound request is enabled. A future live analysis must preview
            and approve the exact outbound content separately.
          </p>
          <button disabled={pending} onClick={() => void review()}>
            Create local worksheet
          </button>
          <button disabled>AI analysis unavailable</button>
        </div>
      )}
      {document && (
        <>
          <ThreatLensDocument
            key={document.source.fingerprint + document.level}
            document={document}
          />
          <div className="input-row">
            <button
              disabled={
                pending ||
                (!!saved &&
                  saved.document.turns.length === document.turns.length)
              }
              onClick={() => void save()}
            >
              Save input, worksheet and follow-ups
            </button>
            <button
              disabled={pending}
              onClick={() =>
                download(
                  {
                    ...(saved
                      ? saved.document.turns.length === document.turns.length
                        ? {
                            id: saved.id,
                            revision: saved.revision,
                            draft: false,
                          }
                        : {
                            id: saved.id,
                            baseRevision: saved.revision,
                            draft: true,
                          }
                      : { draft: true }),
                    document,
                  },
                  saved?.id ?? "draft",
                )
              }
            >
              Export ThreatLens JSON
            </button>
          </div>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              void followup();
            }}
          >
            <h3>Local follow-up</h3>
            <p>
              Questions stay in this draft until saved. The response is a static
              evidence checklist for the chosen focus, not an AI answer. Context
              is limited to ten questions and 10,000 serialized bytes.
            </p>
            <label>
              Follow-up focus
              <select
                disabled={pending}
                value={focus}
                onChange={(event) =>
                  setFocus(event.target.value as typeof focus)
                }
              >
                <option value="evidence">Evidence and unknowns</option>
                <option value="impact">Impact and applicability</option>
                <option value="mitigation">Mitigation verification</option>
                <option value="learning">Learning</option>
              </select>
            </label>
            <label>
              Follow-up question
              <textarea
                required
                disabled={pending}
                maxLength={1000}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
              />
            </label>
            <button disabled={pending || document.turns.length >= 10}>
              Add local follow-up
            </button>
          </form>
          {saved && (
            <AttackLinks
              key={saved.id}
              targetKind="analysis"
              targetId={saved.id}
            />
          )}
          {saved && saved.document.turns.length !== document.turns.length && (
            <p className="small muted">
              ATT&CK links refer to the saved worksheet revision. Unsaved
              follow-ups are not part of that mapping context; save them first
              if they affect your assessment.
            </p>
          )}
        </>
      )}
      <h2>Saved ThreatLens history</h2>
      <label>
        Search saved worksheets
        <input
          maxLength={200}
          disabled={pending}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
      </label>
      {listed?.total === 0 && <p>No saved ThreatLens worksheets.</p>}
      {listed?.items.map((item) => (
        <div className="article" key={item.id}>
          <h3>{item.title}</h3>
          <p>
            {item.cveId ?? "Selected text"} · Local worksheet · Revision{" "}
            {item.revision}
          </p>
          <button disabled={pending} onClick={() => void open(item.id)}>
            Open worksheet {item.title}
          </button>
          <a
            href={`/api/threatlens?id=${encodeURIComponent(item.id)}&export=1`}
            download
          >
            Download saved worksheet JSON
          </a>
        </div>
      ))}
      {listed && (
        <div className="input-row">
          <button
            disabled={pending || listed.page <= 1}
            onClick={() => setPage(listed.page - 1)}
          >
            Previous worksheets
          </button>
          <span>
            Worksheet page {listed.page} of {listed.totalPages} · {listed.total}{" "}
            saved
          </span>
          <button
            disabled={pending || listed.page >= listed.totalPages}
            onClick={() => setPage(listed.page + 1)}
          >
            Next worksheets
          </button>
        </div>
      )}
    </section>
  );
});
