import type { EpssView } from "@/lib/epss";
import { epssPercent } from "@/lib/epss-format";
export function EpssSummary({ value }: { value?: EpssView }) {
  return (
    <div>
      {value?.probability !== null && value?.probability !== undefined ? (
        <>
          <p>
            <strong>FIRST EPSS probability:</strong>{" "}
            {epssPercent(value.probability)} · Percentile rank:{" "}
            {value.percentile === null
              ? "Unknown"
              : (value.percentile * 100).toFixed(6) + " / 100"}
          </p>
          <p className="small muted">
            Score date (UTC): {value.scoreDate} · Retrieved:{" "}
            {value.retrievedAt
              ? new Date(value.retrievedAt).toLocaleString()
              : "Unknown"}{" "}
            · API version: {value.apiVersion ?? "Unknown"}. Model version is not
            supplied by this endpoint.
          </p>
          {value.stale && (
            <p className="health-error">
              Stale EPSS data: the score predates yesterday UTC or retrieval is
              at least 48 hours old.
            </p>
          )}
          {value.sourceUrl && (
            <a href={value.sourceUrl} target="_blank" rel="noopener noreferrer">
              FIRST EPSS source response
            </a>
          )}
        </>
      ) : (
        <p>
          <strong>FIRST EPSS:</strong> Unknown / no validated score stored.
          Missing data is not zero.
        </p>
      )}
      {value?.error && (
        <p className="health-error">
          {value.error}
          {value.probability !== null
            ? " Showing the last successfully stored score."
            : ""}
        </p>
      )}
      {value?.nextAttemptAt && (
        <p className="small muted">
          EPSS refresh eligible:{" "}
          {new Date(value.nextAttemptAt).toLocaleString()}
        </p>
      )}
    </div>
  );
}
