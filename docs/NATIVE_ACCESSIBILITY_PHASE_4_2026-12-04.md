# Native defensive-tool accessibility — December 4, 2026

Status: **representative native review passed December 4, 2026, user-operated/reported**. Speech, actual zoom, corrected layouts in Night sky/Desert and final settings restoration were confirmed by the user. No agent-observed speech or exhaustive accessibility certification is claimed.

The gated disposable manual app at `http://127.0.0.1:3102` contains only original synthetic data: one completed captured-log SOC case with saved analyst report, one active advanced case, saved PhishGuard analysis/report and a defensive study deck/note/concept/card. Normal startup and ordinary e2e seeding do not run this manual-only fixture. All seed writes use its passed database, source cooldowns prevent routine live refresh and personal port-3000 data is untouched.

Review is planned as user-operated/listening observations, following earlier native typing limitations. No accessibility tree, automated viewport or CSS media emulation will be presented as proof of actual speech, native zoom or Windows theme behavior.

## N41 speech samples

1. **SOC Simulator:** on the active advanced case, navigate question legends/radios and reveal a progressive hint; listen for the hint action/status and browse the revealed text. Save a partial answer and verify save feedback. In case history, inspect the completed multi-source log case, open captured log filters/source details, and inspect its authored feedback and saved analyst investigation/report. Distinguish authored grading, analyst severity and unknowns.
2. **PhishGuard:** load the fictional sample into empty fields, confirm sanitization and analyze. Check result-heading focus, indicator/unknown/authentication-claim labels and temporary/saved distinction. Load saved history, inspect the synthetic saved analysis and preview a report with a synthetic title/notes. Verify retained-source/read-only labels, renewed retention review, disabled save until checked and explicit save feedback. No real email is used.
3. **Learning connections:** load a saved PhishGuard source, manually author a concept or card in the synthetic defensive deck, and preview. Check field labels, source assessment/fingerprint, metadata-only provenance, review checkbox and create feedback. Editing authored content should clear the old preview/review. Creation must not be announced as graded mastery or training minutes.

Actual listening findings: all three representative speech samples passed, user-operated/reported. The user answered “SOC samples clear; Narrator speaking; contrast theme None.” No missing/repeated speech was reported for that sample. Asked about the PhishGuard analysis/report and learning-card preview/create samples, the user replied “It sounds great.” This is recorded as a representative user-reported pass for both requested samples; no agent speech observation is claimed.

## N42 visual samples

With Narrator off, inspect populated SOC/log/journal, PhishGuard report/preview and learning connection views at actual browser 200% and 400%. Check readable wrapping, reachable controls, visible keyboard focus and no clipped content or two-direction page scrolling. Restore 100%.

Apply Windows Night sky, then Desert. In the same populated views check text, selected choices, disabled/review controls, read-only source fields, disclosures and keyboard focus. Restore the original contrast setting and Narrator off; confirm actual restoration.

Actual zoom finding: passed, user-operated/reported. Asked to review populated SOC, PhishGuard and learning views at actual 200%/400% browser zoom, the user replied “It looks as expected.” The final corrected layouts passed Night sky and Desert, and the user explicitly confirmed Contrast themes None, browser zoom 100% and Narrator off restored.

## Evidence record

| Item                                           | Observation                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Temporary Narrator permission                  | Approved December 4: “Allow temporary Narrator testing when the review app is ready.”      |
| Dedicated local app readiness/current settings | Separate review app window confirmed; current contrast None, user-reported                 |
| Narrator speaking confirmed                    | Confirmed speaking by the user                                                             |
| SOC speech sample                              | Passed, user-operated/reported; no missing/repeated speech reported                        |
| PhishGuard speech sample                       | Passed, user-operated/reported: “It sounds great” in response to the two requested samples |
| Learning connection speech sample              | Passed, user-operated/reported in the same response                                        |
| Native 200%/400% zoom                          | Passed, user-operated/reported: “It looks as expected”                                     |
| Night sky and Desert                           | Passed, user-operated/reported                                                             |
| Narrator off, zoom/contrast restored           | Confirmed: off / 100% / None                                                               |

Representative passes will be recorded as user-reported when supplied; this is not exhaustive accessibility certification. Automated evidence remains separate in [Phase 4 acceptance](PHASE_4_ACCEPTANCE.md).

Readiness report: user stated “app opened in separate window and narrator on.” SOC speech sample subsequently passed; contrast None and actual speech were confirmed. PhishGuard/learning samples subsequently passed, user-reported. Narrator-off and actual browser zoom checks are requested next.

## Native layout issue and focused correction

During contrast review the user supplied a screenshot showing inline learning-form labels, a narrow textarea and touching field groups, then requested correction and stated it was the only issue found. N42 was held open until the corrected-layout recheck recorded below. The learning editor now has separate source/authoring/review sections, grid-stacked labels, full-width textareas and explicit field/section spacing using the existing system-color palette. Field names, data flow and behavior are unchanged.

Automated geometry/reflow checks cover notebook/review/card destinations at 1280/320/240px in normal, forced-dark and forced-light modes, with draft preservation and axe checks. The agent inspected a synthetic forced-light render; this is not a substitute for the user's Windows theme recheck. The existing manual workspace and saved synthetic records were preserved through the test-owned review-server restart. The user is asked to refresh and recheck the corrected section in Night sky/Desert and explicitly confirm None, 100% and Narrator off restoration.

A subsequent user screenshot exposed a second layout issue: SOC radio controls were centered on full-width rows above their answer text. The shared full-width input selector incorrectly included radio inputs. The corrected selector excludes choice inputs; radio labels use compact native controls beside wrapping answer text, with separated SOC question fieldsets. Existing label text/associations and grading handlers are unchanged. SOC/learning/quiz targeted browser checks passed, including actual control/text geometry, label click, keyboard focus and axe. A new combined release run replaces the earlier learning-only full run, which was interrupted after this new report. The user has not yet confirmed corrected SOC layout, final theme checks or settings restoration.

Further screenshot follow-up: PhishGuard textareas and ThreatLens/quiz action/history spacing are corrected with scoped grid form/section spacing and stacked full-width fields. Geometry checks span three widths and normal/dark/light forced-color schemes; related workflows pass. Native final review now includes these three views plus Learning connections and SOC. Final theme/restoration confirmation and latest exact CI remain required.

Latest screenshot follow-up also covers CVE research, ATT&CK catalog, learning queues/analytics and spaced card review. Shared scoped spacing now separates disclosures, record fields and action rows. Synthetic render review additionally found dark status badge fills under the light forced-color palette; Canvas backgrounds and a computed-color regression correct them. All 19 related final-artifact browser cases, relevant components, build, lint and typecheck pass. Earlier commits 3b368d7 and 84c9b54 passed exact hosted CI; the latest runtime changes still require their own run. Final native review/restoration remains open.

Further attached screenshots extended the correction to ATT&CK filter-toggle alignment, outer CyberRecall/Scenario quiz section spacing and local AI-settings action rows. The redundant quiz frame is replaced by a divider; labels/handlers and disabled live-AI policy are unchanged. Regression coverage now includes the whole authoring/quiz roots and 1600px filter layout as well as narrower sizes. Native final confirmation/restoration subsequently passed as recorded below.

## Final user signoff

After all screenshot-driven corrections were live, the user confirmed: “corrected layouts pass in Night sky and Desert, and I have restored Contrast themes None, browser zoom 100% and Narrator off”. Together with the earlier actual 200%/400% zoom and representative speech observations, N41 and N42 are passed. The screenshot reports above are the defect/fix history; they were not counted as passes before this explicit confirmation.
