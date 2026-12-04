"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { listQuizzes, readQuiz } from "@/services/quizzes";
import type { QuizDocument } from "@/lib/quizzes";
import { QuizAttemptPanel } from "./quiz-attempt-panel";
import { SafeMarkdown } from "./safe-markdown";
type Kind = "choice" | "short-answer" | "interview" | "code-review";
type EditorQuestion = {
  id: string;
  kind: Kind;
  prompt: string;
  guide: string;
  code: string;
  choices: { id: string; text: string; explanation: string }[];
  correctChoiceId: string;
};
type Editor = {
  id: string;
  revision: number;
  title: string;
  description: string;
  tags: string;
  references: string;
  questions: EditorQuestion[];
};
const choice = () => ({ id: crypto.randomUUID(), text: "", explanation: "" });
const question = (): EditorQuestion => ({
  id: crypto.randomUUID(),
  kind: "short-answer",
  prompt: "",
  guide: "",
  code: "",
  choices: [choice(), choice()],
  correctChoiceId: "",
});
const fresh = (): Editor => ({
  id: crypto.randomUUID(),
  revision: 0,
  title: "",
  description: "",
  tags: "",
  references: "",
  questions: [question()],
});
function fromQuiz(quiz: Awaited<ReturnType<typeof readQuiz>>["quiz"]): Editor {
  return {
    id: quiz.id,
    revision: quiz.revision,
    title: quiz.document.title,
    description: quiz.document.description,
    tags: quiz.document.tags.join(", "),
    references: quiz.document.references.join("\n"),
    questions: quiz.document.questions.map((q) => ({
      ...question(),
      ...q,
      ...(q.kind === "choice"
        ? { code: "" }
        : { choices: [choice(), choice()], correctChoiceId: "" }),
    })),
  };
}
function documentFor(d: Editor): QuizDocument {
  return {
    version: 1,
    title: d.title,
    description: d.description,
    tags: d.tags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    references: d.references
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    questions: d.questions.map((q) =>
      q.kind === "choice"
        ? {
            id: q.id,
            kind: "choice",
            prompt: q.prompt,
            guide: q.guide,
            choices: q.choices,
            correctChoiceId: q.correctChoiceId,
          }
        : {
            id: q.id,
            kind: q.kind,
            prompt: q.prompt,
            guide: q.guide,
            code: q.kind === "code-review" ? q.code : "",
          },
    ),
  };
}
export const QuizPanel = memo(function QuizPanel() {
  const [refresh, setRefresh] = useState(0);
  const started = useCallback(() => setRefresh((n) => n + 1), []);
  return (
    <section
      className="panel cve-panel spaced-review quiz-panel"
      aria-labelledby="scenario-quiz-title"
    >
      <h3 id="scenario-quiz-title">Scenario quizzes</h3>
      <p>
        Manual/original learning exercises with versioned authored keys and
        answer guides. Multiple-choice matching is deterministic; written,
        interview and static code-review responses use separate self-assessment.
        No AI, executable lab or automatic mastery measurement.
      </p>
      <QuizAttemptPanel refreshKey={refresh} />
      <QuizLibrary onStarted={started} />
    </section>
  );
});
function QuizLibrary({ onStarted }: { onStarted: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof listQuizzes>>>(),
    [history, setHistory] = useState<Awaited<ReturnType<typeof readQuiz>>>(),
    [draft, setDraft] = useState<Editor | null>(null),
    [dirty, setDirty] = useState(false),
    [reviewed, setReviewed] = useState(false),
    [query, setQuery] = useState(""),
    [state, setState] = useState("active"),
    [page, setPage] = useState(1),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [starterId, setStarterId] = useState(() => crypto.randomUUID());
  const alive = useRef(true),
    generation = useRef(0),
    heading = useRef<HTMLHeadingElement>(null),
    startReceipt = useRef<{ key: string; id: string } | undefined>(undefined);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      invalidate();
    };
  }, [invalidate]);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const response = await fetch(
        "/api/quizzes?" +
          new URLSearchParams({ q: query, state, page: String(page) }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current && ticket === generation.current) setData(value);
    } catch (e) {
      if (alive.current && ticket === generation.current)
        setError(
          e instanceof Error
            ? e.message
            : "Quiz library unavailable; editor preserved",
        );
    }
  }, [query, state, page]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate]);
  function change(update: (d: Editor) => Editor) {
    setDraft((d) => (d ? update(d) : d));
    setDirty(true);
    setReviewed(false);
  }
  function reset() {
    setDraft(null);
    setDirty(false);
    setReviewed(false);
    setError("");
    heading.current?.focus();
  }
  async function read(id: string, historyPage = 1, edit = false) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/quizzes?" +
          new URLSearchParams({ id, page: String(historyPage) }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      setHistory(value);
      if (edit) {
        setDraft(fromQuiz(value.quiz));
        setDirty(false);
        setReviewed(false);
        await load();
        heading.current?.focus();
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error ? e.message : "Quiz read failed; editor preserved",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function post(
    mode: "author" | "attempt",
    payload: Record<string, unknown>,
  ) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, payload }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      if (mode === "attempt") {
        startReceipt.current = undefined;
        onStarted();
        setMessage(
          "Frozen quiz attempt saved. Continue in Saved quiz attempts above.",
        );
      } else {
        if (payload.action === "create" || payload.action === "edit") reset();
        if (payload.action === "starter") setStarterId(crypto.randomUUID());
        await load();
        setMessage(
          "Quiz content saved locally. Previous versions and attempts are retained.",
        );
      }
      heading.current?.focus();
    } catch (e) {
      if (alive.current)
        setError(
          (e instanceof Error ? e.message : "Quiz operation failed") +
            " Editor drafts are preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  function start(row: NonNullable<typeof data>["items"][number]) {
    const key = row.id + ":" + row.revision;
    if (startReceipt.current?.key !== key)
      startReceipt.current = { key, id: crypto.randomUUID() };
    void post("attempt", {
      action: "start",
      id: startReceipt.current.id,
      quizId: row.id,
      quizRevision: row.revision,
    });
  }
  return (
    <details>
      <summary>Quiz authoring library</summary>
      <section aria-labelledby="quiz-library-title">
        <h4 id="quiz-library-title" tabIndex={-1} ref={heading}>
          Quiz library
        </h4>
        <p>
          Create an original four-question sampler explicitly, or author your
          own quiz. Sampler references are links only. Authoring/history can
          reveal keys; this local learning app is not a proctored examination.
          Unsaved editor changes are lost on navigation.
        </p>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="input-row">
          <button
            disabled={pending || dirty}
            onClick={() => {
              setDraft(fresh());
              setDirty(false);
              setReviewed(false);
              setError("");
            }}
          >
            New manual quiz
          </button>
          <button
            disabled={pending || dirty}
            onClick={() =>
              void post("author", { action: "starter", id: starterId })
            }
          >
            Create original starter quiz
          </button>
        </div>
        {draft && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void post("author", {
                action: draft.revision ? "edit" : "create",
                id: draft.id,
                ...(draft.revision ? { revision: draft.revision } : {}),
                document: documentFor(draft),
                reviewed,
              });
            }}
          >
            <h4>
              {draft.revision
                ? `Editing quiz version ${draft.revision}`
                : "New manual quiz editor"}
            </h4>
            <label>
              Quiz title
              <input
                required
                maxLength={200}
                disabled={pending}
                value={draft.title}
                onChange={(e) =>
                  change((d) => ({ ...d, title: e.target.value }))
                }
              />
            </label>
            <label>
              Quiz description
              <textarea
                maxLength={2000}
                disabled={pending}
                value={draft.description}
                onChange={(e) =>
                  change((d) => ({ ...d, description: e.target.value }))
                }
              />
            </label>
            <label>
              Quiz topic tags (comma-separated)
              <input
                maxLength={409}
                disabled={pending}
                value={draft.tags}
                onChange={(e) =>
                  change((d) => ({ ...d, tags: e.target.value }))
                }
              />
            </label>
            <label>
              Quiz reference HTTPS links (one per line)
              <textarea
                maxLength={5004}
                disabled={pending}
                value={draft.references}
                onChange={(e) =>
                  change((d) => ({ ...d, references: e.target.value }))
                }
              />
            </label>
            <p>
              Up to twenty questions, six choices per single-choice question,
              ten tags and five reference links. Entire quiz document is limited
              to 24,000 UTF-8 bytes. Code is stored and displayed only.
            </p>
            {draft.questions.map((q, index) => (
              <fieldset key={q.id}>
                <legend>Question {index + 1}</legend>
                <label>
                  Question {index + 1} type
                  <select
                    disabled={pending}
                    value={q.kind}
                    onChange={(e) =>
                      change((d) => ({
                        ...d,
                        questions: d.questions.map((x) =>
                          x.id === q.id
                            ? { ...x, kind: e.target.value as Kind }
                            : x,
                        ),
                      }))
                    }
                  >
                    {(
                      [
                        "choice",
                        "short-answer",
                        "interview",
                        "code-review",
                      ] as const
                    ).map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Question {index + 1} prompt
                  <textarea
                    required
                    maxLength={2000}
                    disabled={pending}
                    value={q.prompt}
                    onChange={(e) =>
                      change((d) => ({
                        ...d,
                        questions: d.questions.map((x) =>
                          x.id === q.id ? { ...x, prompt: e.target.value } : x,
                        ),
                      }))
                    }
                  />
                </label>
                <label>
                  Question {index + 1} answer guide
                  <textarea
                    required
                    maxLength={2000}
                    disabled={pending}
                    value={q.guide}
                    onChange={(e) =>
                      change((d) => ({
                        ...d,
                        questions: d.questions.map((x) =>
                          x.id === q.id ? { ...x, guide: e.target.value } : x,
                        ),
                      }))
                    }
                  />
                </label>
                {q.kind === "code-review" && (
                  <label>
                    Question {index + 1} static code (never executed)
                    <textarea
                      required
                      maxLength={4000}
                      rows={5}
                      disabled={pending}
                      value={q.code}
                      onChange={(e) =>
                        change((d) => ({
                          ...d,
                          questions: d.questions.map((x) =>
                            x.id === q.id ? { ...x, code: e.target.value } : x,
                          ),
                        }))
                      }
                    />
                  </label>
                )}
                {q.kind === "choice" && (
                  <>
                    {q.choices.map((c, j) => (
                      <fieldset key={c.id}>
                        <legend>
                          Choice {index + 1}.{j + 1}
                        </legend>
                        <label>
                          Choice {index + 1}.{j + 1} text
                          <input
                            required
                            maxLength={400}
                            disabled={pending}
                            value={c.text}
                            onChange={(e) =>
                              change((d) => ({
                                ...d,
                                questions: d.questions.map((x) =>
                                  x.id === q.id
                                    ? {
                                        ...x,
                                        choices: x.choices.map((y) =>
                                          y.id === c.id
                                            ? { ...y, text: e.target.value }
                                            : y,
                                        ),
                                      }
                                    : x,
                                ),
                              }))
                            }
                          />
                        </label>
                        <label>
                          Choice {index + 1}.{j + 1} explanation
                          <textarea
                            required
                            maxLength={600}
                            disabled={pending}
                            value={c.explanation}
                            onChange={(e) =>
                              change((d) => ({
                                ...d,
                                questions: d.questions.map((x) =>
                                  x.id === q.id
                                    ? {
                                        ...x,
                                        choices: x.choices.map((y) =>
                                          y.id === c.id
                                            ? {
                                                ...y,
                                                explanation: e.target.value,
                                              }
                                            : y,
                                        ),
                                      }
                                    : x,
                                ),
                              }))
                            }
                          />
                        </label>
                        <button
                          type="button"
                          disabled={pending || q.choices.length <= 2}
                          onClick={() => {
                            change((d) => ({
                              ...d,
                              questions: d.questions.map((x) =>
                                x.id === q.id
                                  ? {
                                      ...x,
                                      choices: x.choices.filter(
                                        (y) => y.id !== c.id,
                                      ),
                                      correctChoiceId:
                                        x.correctChoiceId === c.id
                                          ? ""
                                          : x.correctChoiceId,
                                    }
                                  : x,
                              ),
                            }));
                            heading.current?.focus();
                          }}
                        >
                          Remove choice {index + 1}.{j + 1} from editor
                        </button>
                      </fieldset>
                    ))}
                    <label>
                      Question {index + 1} reviewed correct choice
                      <select
                        required
                        disabled={pending}
                        value={q.correctChoiceId}
                        onChange={(e) =>
                          change((d) => ({
                            ...d,
                            questions: d.questions.map((x) =>
                              x.id === q.id
                                ? { ...x, correctChoiceId: e.target.value }
                                : x,
                            ),
                          }))
                        }
                      >
                        <option value="">
                          Select the correct authored key
                        </option>
                        {q.choices.map((c, j) => (
                          <option key={c.id} value={c.id}>
                            Choice {j + 1}: {c.text.slice(0, 80)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={pending || q.choices.length >= 6}
                      onClick={() =>
                        change((d) => ({
                          ...d,
                          questions: d.questions.map((x) =>
                            x.id === q.id
                              ? { ...x, choices: [...x.choices, choice()] }
                              : x,
                          ),
                        }))
                      }
                    >
                      Add choice to question {index + 1}
                    </button>
                  </>
                )}
                <div className="input-row">
                  <button
                    type="button"
                    disabled={pending || index === 0}
                    onClick={() =>
                      change((d) => {
                        const qs = [...d.questions];
                        [qs[index - 1], qs[index]] = [qs[index], qs[index - 1]];
                        return { ...d, questions: qs };
                      })
                    }
                  >
                    Move question {index + 1} up
                  </button>
                  <button
                    type="button"
                    disabled={pending || index === draft.questions.length - 1}
                    onClick={() =>
                      change((d) => {
                        const qs = [...d.questions];
                        [qs[index + 1], qs[index]] = [qs[index], qs[index + 1]];
                        return { ...d, questions: qs };
                      })
                    }
                  >
                    Move question {index + 1} down
                  </button>
                  <button
                    type="button"
                    disabled={pending || draft.questions.length <= 1}
                    onClick={() => {
                      change((d) => ({
                        ...d,
                        questions: d.questions.filter((x) => x.id !== q.id),
                      }));
                      heading.current?.focus();
                    }}
                  >
                    Remove question {index + 1} from editor
                  </button>
                </div>
              </fieldset>
            ))}
            <button
              type="button"
              disabled={pending || draft.questions.length >= 20}
              onClick={() =>
                change((d) => ({
                  ...d,
                  questions: [...d.questions, question()],
                }))
              }
            >
              Add quiz question
            </button>
            <label>
              <input
                type="checkbox"
                checked={reviewed}
                disabled={pending}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              I reviewed the prompts, authored keys, guides and every choice
              explanation.
            </label>
            <div className="input-row">
              <button disabled={pending || !reviewed}>
                Save reviewed quiz
              </button>
              <button type="button" disabled={pending} onClick={reset}>
                Discard quiz editor
              </button>
              {draft.revision > 0 && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void read(draft.id, 1, true)}
                >
                  Discard editor and load latest quiz
                </button>
              )}
            </div>
          </form>
        )}
        <div className="input-row">
          <label>
            Search quiz titles and prompts
            <input
              maxLength={200}
              disabled={pending}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            Quiz archive filter
            <select
              disabled={pending}
              value={state}
              onChange={(e) => {
                setState(e.target.value);
                setPage(1);
              }}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All</option>
            </select>
          </label>
          <button disabled={pending} onClick={() => void load()}>
            Reload quiz library
          </button>
        </div>
        {!data ? (
          <p role="status">Loading quiz library…</p>
        ) : (
          <>
            <p>{data.total} matching quizzes</p>
            <ol>
              {data.items.map((row) => (
                <li key={row.id}>
                  <strong>{row.title}</strong>
                  <SafeMarkdown body={row.description} />
                  <p>
                    Version {row.revision} · {row.questions} questions ·{" "}
                    {row.choiceQuestions} single-choice ·{" "}
                    {row.archivedAt ? "Archived" : "Active"}
                  </p>
                  <div className="input-row">
                    <button
                      disabled={pending || dirty || !!row.archivedAt}
                      onClick={() => start(row)}
                    >
                      Start quiz {row.title}
                    </button>
                    <button
                      disabled={pending || dirty || !!row.archivedAt}
                      onClick={() => void read(row.id, 1, true)}
                    >
                      Edit quiz {row.title}
                    </button>
                    <button
                      disabled={pending || dirty}
                      onClick={() =>
                        void post("author", {
                          action: row.archivedAt ? "restore" : "archive",
                          id: row.id,
                          revision: row.revision,
                        })
                      }
                    >
                      {row.archivedAt ? "Restore" : "Archive"} quiz {row.title}
                    </button>
                    <button
                      disabled={pending}
                      onClick={() => void read(row.id)}
                    >
                      History for quiz {row.id}
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <nav className="pagination" aria-label="Quiz library pages">
              <button
                disabled={pending || data.page <= 1}
                onClick={() => setPage(data.page - 1)}
              >
                Previous quizzes
              </button>
              <span>
                Page {data.page} of {data.totalPages}
              </span>
              <button
                disabled={pending || data.page >= data.totalPages}
                onClick={() => setPage(data.page + 1)}
              >
                Next quizzes
              </button>
            </nav>
          </>
        )}
        {history && (
          <details open>
            <summary>
              Quiz version history for {history.quiz.document.title}
            </summary>
            {history.history.map((v) => (
              <details key={v.revision}>
                <summary>
                  Quiz version {v.revision} ·{" "}
                  {v.archivedAt ? "Archived" : "Active"} ·{" "}
                  {new Date(v.savedAt).toLocaleString()}
                </summary>
                <SafeMarkdown body={v.document.description} />
                {v.document.questions.map((q, i) => (
                  <section key={q.id}>
                    <h5>
                      Question {i + 1}: {q.kind}
                    </h5>
                    <SafeMarkdown body={q.prompt} />
                    {q.kind === "code-review" && (
                      <pre className="notice-text">
                        <code>{q.code}</code>
                      </pre>
                    )}
                    <details>
                      <summary>
                        Reveal historical authored guide and key
                      </summary>
                      <SafeMarkdown body={q.guide} />
                      {q.kind === "choice" &&
                        q.choices.map((c) => (
                          <div key={c.id}>
                            <p>
                              {c.id === q.correctChoiceId
                                ? "Keyed choice: "
                                : "Choice: "}
                              {c.text}
                            </p>
                            <SafeMarkdown body={c.explanation} />
                          </div>
                        ))}
                    </details>
                  </section>
                ))}
                {v.document.references.map((url, i) => (
                  <p key={i}>
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      Historical quiz reference {i + 1}
                    </a>
                  </p>
                ))}
              </details>
            ))}
            <nav className="pagination" aria-label="Quiz version history pages">
              <button
                disabled={pending || history.page <= 1}
                onClick={() => void read(history.quiz.id, history.page - 1)}
              >
                Previous quiz versions
              </button>
              <span>
                Page {history.page} of {history.totalPages}
              </span>
              <button
                disabled={pending || history.page >= history.totalPages}
                onClick={() => void read(history.quiz.id, history.page + 1)}
              >
                Next quiz versions
              </button>
            </nav>
          </details>
        )}
      </section>
    </details>
  );
}
