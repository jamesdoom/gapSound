# Native defensive-tool accessibility — December 4, 2026

Status: **pending actual observations**. The user approved temporary Narrator testing when the review app is ready. Narrator has not been enabled by the agent. Current native contrast/zoom will be confirmed before review; restoration will be recorded, not inferred.

The gated disposable manual app at `http://127.0.0.1:3102` contains only original synthetic data: one completed captured-log SOC case with saved analyst report, one active advanced case, saved PhishGuard analysis/report and a defensive study deck/note/concept/card. Normal startup and ordinary e2e seeding do not run this manual-only fixture. All seed writes use its passed database, source cooldowns prevent routine live refresh and personal port-3000 data is untouched.

Review is planned as user-operated/listening observations, following earlier native typing limitations. No accessibility tree, automated viewport or CSS media emulation will be presented as proof of actual speech, native zoom or Windows theme behavior.

## N41 speech samples

1. **SOC Simulator:** on the active advanced case, navigate question legends/radios and reveal a progressive hint; listen for the hint action/status and browse the revealed text. Save a partial answer and verify save feedback. In case history, inspect the completed multi-source log case, open captured log filters/source details, and inspect its authored feedback and saved analyst investigation/report. Distinguish authored grading, analyst severity and unknowns.
2. **PhishGuard:** load the fictional sample into empty fields, confirm sanitization and analyze. Check result-heading focus, indicator/unknown/authentication-claim labels and temporary/saved distinction. Load saved history, inspect the synthetic saved analysis and preview a report with a synthetic title/notes. Verify retained-source/read-only labels, renewed retention review, disabled save until checked and explicit save feedback. No real email is used.
3. **Learning connections:** load a saved PhishGuard source, manually author a concept or card in the synthetic defensive deck, and preview. Check field labels, source assessment/fingerprint, metadata-only provenance, review checkbox and create feedback. Editing authored content should clear the old preview/review. Creation must not be announced as graded mastery or training minutes.

Actual listening findings: pending.

## N42 visual samples

With Narrator off, inspect populated SOC/log/journal, PhishGuard report/preview and learning connection views at actual browser 200% and 400%. Check readable wrapping, reachable controls, visible keyboard focus and no clipped content or two-direction page scrolling. Restore 100%.

Apply Windows Night sky, then Desert. In the same populated views check text, selected choices, disabled/review controls, read-only source fields, disclosures and keyboard focus. Restore the original contrast setting and Narrator off; confirm actual restoration.

Actual zoom/theme/restoration findings: pending.

## Evidence record

| Item                                           | Observation                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| Temporary Narrator permission                  | Approved December 4: “Allow temporary Narrator testing when the review app is ready.” |
| Dedicated local app readiness/current settings | Pending                                                                               |
| Narrator speaking confirmed                    | Pending                                                                               |
| SOC speech sample                              | Pending                                                                               |
| PhishGuard speech sample                       | Pending                                                                               |
| Learning connection speech sample              | Pending                                                                               |
| Native 200%/400% zoom                          | Pending                                                                               |
| Night sky and Desert                           | Pending                                                                               |
| Narrator off, zoom/contrast restored           | Pending                                                                               |

Representative passes will be recorded as user-reported when supplied; this is not exhaustive accessibility certification. Automated evidence remains separate in [Phase 4 acceptance](PHASE_4_ACCEPTANCE.md).
