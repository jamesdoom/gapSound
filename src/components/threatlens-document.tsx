"use client";
import { useState } from "react";
import type { ThreatDocument } from "@/lib/threatlens";
import { PublisherNotices } from "./publisher-notices";
function Items({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3>{title}</h3>
      {items.length ? (
        <ul>
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : (
        <p>Unknown / not assessed by this local worksheet.</p>
      )}
    </div>
  );
}
export function ThreatLensDocument({ document }: { document: ThreatDocument }) {
  const [level, setLevel] = useState(document.level),
    output = document.output;
  return (
    <article className="article cve-panel">
      <h2>Local review worksheet</h2>
      <p className="tag">
        No AI analysis · Source claims are not independent verification
      </p>
      <h3>Executive summary</h3>
      <p>{output.executiveSummary}</p>
      <label>
        Explanation level
        <select
          value={level}
          onChange={(event) => setLevel(event.target.value as typeof level)}
        >
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
      </label>
      <p>{output.explanations[level]}</p>
      <Items title="Source-reported facts" items={output.sourceReportedFacts} />
      <Items title="Inferences" items={output.inferences} />
      <Items title="Unverified claims" items={output.unverifiedClaims} />
      <Items
        title="Affected technologies reported by the source"
        items={output.affectedTechnologies}
      />
      <h3>Initial attack vector</h3>
      <p>{output.initialAttackVector ?? "Unknown / not assessed."}</p>
      <h3>Vulnerability classification</h3>
      <p>{output.vulnerabilityClassification ?? "Unknown / not assessed."}</p>
      <Items title="Attack prerequisites" items={output.attackPrerequisites} />
      <h3>Potential impact</h3>
      <p>{output.potentialImpact ?? "Unknown / not assessed."}</p>
      <Items
        title="MITRE ATT&CK techniques"
        items={output.attackTechniques.map((t) => t.id + " · " + t.name)}
      />
      <p className="small muted">
        Catalog existence would validate an identifier, not prove a technique
        applies to this source. No technique mappings are inferred here.
      </p>
      <Items
        title="Source-reported CWE classifications"
        items={output.cweClassifications}
      />
      <p className="small muted">
        CWE identifiers are reported by the selected CVE source; a separate
        authoritative CWE catalog is not integrated.
      </p>
      <Items
        title="Indicators supported by selected text"
        items={output.indicators.map((i) => i.value)}
      />
      <Items
        title="Detection opportunities"
        items={output.detectionOpportunities}
      />
      <Items
        title="Mitigation recommendations / source guidance"
        items={output.mitigationRecommendations}
      />
      <Items title="Secure coding lessons" items={output.secureCodingLessons} />
      <h3>Important terminology</h3>
      <dl>
        {output.terminology.map((item) => (
          <div key={item.term}>
            <dt>{item.term}</dt>
            <dd>{item.definition}</dd>
          </div>
        ))}
      </dl>
      <h3>Learning resources</h3>
      {output.learningResources.length ? (
        <ul>
          {output.learningResources.map((r) => (
            <li key={r.url}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                {r.label || r.url}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p>No verified learning-resource reference is supplied.</p>
      )}
      <Items
        title="Knowledge assessment questions"
        items={output.assessmentQuestions}
      />
      <h3>Supporting references</h3>
      {output.supportingReferences.length ? (
        <ul>
          {output.supportingReferences.map((r) => (
            <li key={r.url}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                {r.label || r.url}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No supporting reference supplied. Pasted URLs are not automatically
          fetched or treated as evidence.
        </p>
      )}
      <Items
        title="Uncertainties and missing evidence"
        items={output.uncertainties}
      />
      <details>
        <summary>Captured source and provenance</summary>
        <p>
          {document.source.title} · {document.source.kind} ·{" "}
          {document.source.cveId ?? "User-selected text"}
        </p>
        <p>
          Source fetched:{" "}
          {document.source.fetchedAt
            ? new Date(document.source.fetchedAt).toLocaleString()
            : "Unknown / not applicable"}
          . Snapshot may be stale.
        </p>
        <pre className="notice-text">{document.source.text}</pre>
        <p className="small muted">
          Engine: local worksheet · Provider/model: none · Version{" "}
          {document.version} · Template {document.promptVersion}
        </p>
      </details>
      {document.turns.length > 0 && (
        <section aria-label="Worksheet follow-up history">
          <h3>Follow-up history</h3>
          {document.turns.map((turn, index) => (
            <div className="article" key={index}>
              <h4>
                Question {index + 1} · {turn.focus}
              </h4>
              <p>{turn.question}</p>
              <p>{turn.answer}</p>
            </div>
          ))}
        </section>
      )}
      <PublisherNotices
        bundle={document.publisherNotices}
        label="ThreatLens snapshot publisher notices"
      />
    </article>
  );
}
