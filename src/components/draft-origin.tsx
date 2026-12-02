import type { readRecall } from "@/services/recall";
import { SafeMarkdown } from "./safe-markdown";
import { PublisherNotices } from "./publisher-notices";
export function DraftOrigin({
  origin,
  cardId,
}: {
  origin: NonNullable<Awaited<ReturnType<typeof readRecall>>["origin"]>;
  cardId: string;
}) {
  return (
    <details>
      <summary>Original source receipt for this card</summary>
      <p>
        Captured at initial reviewed save{" "}
        {new Date(origin.reviewedAt).toLocaleString()}. Later source/card edits
        do not rewrite this receipt. This is user review, not independent
        validation.
      </p>
      <p>
        {origin.source.title} · {origin.source.version} · {origin.engine}.
        Source fingerprint {origin.source.fingerprint}.
      </p>
      <SafeMarkdown
        body={
          origin.source.text || "Topic template; no source answer supplied."
        }
      />
      {origin.source.reference && (
        <a
          href={origin.source.reference}
          target="_blank"
          rel="noopener noreferrer"
        >
          Captured source reference
        </a>
      )}
      {origin.source.notices && (
        <PublisherNotices
          bundle={origin.source.notices}
          label={"Captured draft source notices for " + cardId}
        />
      )}
      <p>
        The full original proposal and initial reviewed card are included in
        private deck JSON exports and backups.
      </p>
    </details>
  );
}
