"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { readLearning } from "@/services/learning";
type Data = Awaited<ReturnType<typeof readLearning>>;
export const LearningPanel = memo(function LearningPanel({
  day,
  analytics = false,
  onRecall,
  onAnalytics,
}: {
  day: string;
  analytics?: boolean;
  onRecall: () => void;
  onAnalytics?: () => void;
}) {
  const [data, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [page, setPage] = useState(1),
    [topicPage, setTopicPage] = useState(1);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const id = ++generation.current;
    setPending(true);
    try {
      const r = await fetch(
        "/api/learning?" +
          new URLSearchParams({
            day,
            page: String(page),
            topicPage: String(topicPage),
          }),
      );
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      if (id === generation.current) {
        setData(value);
        setError("");
      }
    } catch (e) {
      if (id === generation.current)
        setError(e instanceof Error ? e.message : "Learning data unavailable");
    } finally {
      if (id === generation.current) setPending(false);
    }
  }, [day, page, topicPage]);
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
    <section
      className="panel spaced-review"
      aria-label={
        analytics ? "Measured learning analytics" : "Daily learning queues"
      }
    >
      <div className="panel-heading">
        <h2>
          {analytics ? "Recorded learning activity" : "Your learning queues"}
        </h2>
        <button disabled={pending} onClick={() => void load()}>
          Refresh learning counts
        </button>
      </div>
      <p className="small muted">
        Read-only counts as of{" "}
        {data ? new Date(data.generatedAt).toLocaleString() : "loading"}.
        Refresh after study actions or date changes. Card due instants use UTC;
        manual reviews use the selected local day. No mastery or predicted
        retention is calculated.
      </p>
      {error && (
        <p role="alert">
          {error}
          {data ? " Previously loaded counts remain visible." : ""}
        </p>
      )}
      {!data && !error && <p role="status">Loading learning counts…</p>}
      {data && (
        <>
          <p>
            {data.counts.dueCards} due cards, including{" "}
            {data.counts.overdueCards} strictly overdue; {data.counts.newCards}{" "}
            ungraded new cards; {data.counts.activeCards} cards in active decks.
          </p>
          <p>
            {data.manual.due} manual reviews due on or before {data.day},
            including {data.manual.overdue} from earlier days. These remain
            separate from adaptive card schedules.
          </p>
          <p>
            {data.counts.activeQuizzes} active authored quizzes;{" "}
            {data.counts.unfinishedQuizAttempts} unfinished saved quiz attempts.
            Quizzes have no automatic due schedule.
          </p>
          {data.cardSession && (
            <p>
              Saved card queue: {data.cardSession.position} of{" "}
              {data.cardSession.total} positions advanced. Resume in
              CyberRecall; remaining positions may require skip if their source
              changed.
            </p>
          )}
          {data.quizSession && (
            <p>
              Saved quiz: {data.quizSession.position} of{" "}
              {data.quizSession.total} questions advanced. Resume the frozen
              attempt in CyberRecall.
            </p>
          )}
          <button onClick={onRecall}>
            Open CyberRecall queues and quizzes
          </button>
          {onAnalytics && (
            <button onClick={onAnalytics}>Open measured analytics</button>
          )}
          <h3>Deck queues</h3>
          <p className="small muted">
            Due counts are not a promise of queue size. Existing per-session,
            new-card and UTC-day limits still apply. Opening this view never
            starts or grades a review.
          </p>
          {!data.decks.length && (
            <p>No active decks. Create one in CyberRecall.</p>
          )}
          <ul>
            {data.decks.map((d) => (
              <li key={d.id}>
                {d.title} · {d.dueCards} due · {d.newCards} new
              </li>
            ))}
          </ul>
          <div className="pagination">
            <button
              disabled={pending || data.pagination.page <= 1}
              onClick={() => setPage(data.pagination.page - 1)}
            >
              Previous deck queues
            </button>
            <span>
              Deck page {data.pagination.page} of {data.pagination.totalPages}
            </span>
            <button
              disabled={
                pending || data.pagination.page >= data.pagination.totalPages
              }
              onClick={() => setPage(data.pagination.page + 1)}
            >
              Next deck queues
            </button>
          </div>
          {analytics && (
            <>
              <h3>Completed study time</h3>
              <p>
                {data.study.minutes} completed study minutes overlapping the
                last 7 days, across {data.study.sessions} completed sessions.
                Window: {new Date(data.windowStart).toLocaleString()} to{" "}
                {new Date(data.generatedAt).toLocaleString()}. Active timers are
                excluded; boundary sessions are clipped. Academy links, card
                reviews and quizzes add no inferred minutes.
              </p>
              <h3>Recorded card ratings · all retained history</h3>
              <p>
                {data.reviewTotals.grades} graded reviews;{" "}
                {data.reviewTotals.corrections} correction events;{" "}
                {data.reviewTotals.practice} ungraded practice events.
                Corrections replace the earlier rating in the distribution and
                topic counts, without adding a review.
              </p>
              <ul>
                {[0, 1, 2, 3, 4, 5].map((q) => (
                  <li key={q}>
                    Self-rating {q}:{" "}
                    {data.ratings.find((r) => r.rating === q)?.total ?? 0} of{" "}
                    {data.reviewTotals.grades} graded reviews
                  </li>
                ))}
              </ul>
              <h3>Recorded quiz attempts · all retained history</h3>
              <p>
                {data.quizTotals.attempts} attempts: {data.quizTotals.completed}{" "}
                completed, {data.quizTotals.abandoned} ended early,{" "}
                {data.quizTotals.active} active. Submitted answers from all
                these attempts are included below; retakes are separate
                observations.
              </p>
              <p>
                Authored-key multiple choice: {data.answers.choiceCorrect}{" "}
                correct of {data.answers.choiceAnswered} submitted answers.{" "}
                {data.answers.skipped} skipped questions across all types;
                drafts and unanswered questions receive no correctness score.
              </p>
              <p>
                Written: {data.answers.writtenSubmitted} submitted;{" "}
                {data.answers.needsWork +
                  data.answers.partial +
                  data.answers.confident}{" "}
                self-assessed ({data.answers.needsWork} needs work,{" "}
                {data.answers.partial} partial, {data.answers.confident}{" "}
                confident). Written responses are not automatically graded.
              </p>
              <h3>Academy records</h3>
              <p>
                {data.academy.attempts} recorded attempts;{" "}
                {data.academy.completedLabs} of {data.academy.activeLabs} active
                lab entries self-reported completed. This is your local tracked
                set, not the publisher’s full catalog.
              </p>
              <h3>Topic observations · frozen authoring tags</h3>
              <p className="small muted">
                Counts use the version studied, including now archived records.
                A record with several tags contributes to each; untagged records
                have no topic row. Self-ratings below 3, wrong authored choices
                and written needs-work self-assessments are separate signals,
                not a combined weakness or mastery score.
              </p>
              {!data.topics.length && (
                <p>No tagged submitted study observations yet.</p>
              )}
              <ul>
                {data.topics.map((t) => (
                  <li key={t.tag}>
                    <strong>{t.tag}</strong>
                    <p>
                      Cards: {t.difficult} self-ratings below 3 of{" "}
                      {t.cardRatings}. Multiple choice: {t.choiceWrong} wrong of{" "}
                      {t.choiceAnswered} submitted. Written: {t.needsWork}{" "}
                      needs-work of {t.writtenAssessed} self-assessed.
                    </p>
                  </li>
                ))}
              </ul>
              <div className="pagination">
                <button
                  disabled={pending || data.topicPagination.page <= 1}
                  onClick={() => setTopicPage(data.topicPagination.page - 1)}
                >
                  Previous topic observations
                </button>
                <span>
                  Topic page {data.topicPagination.page} of{" "}
                  {data.topicPagination.totalPages}
                </span>
                <button
                  disabled={
                    pending ||
                    data.topicPagination.page >= data.topicPagination.totalPages
                  }
                  onClick={() => setTopicPage(data.topicPagination.page + 1)}
                >
                  Next topic observations
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
});
