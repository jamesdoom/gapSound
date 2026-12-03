# Native learning accessibility observations — December 3, 2026

**Representative native acceptance passed, user-operated and user-reported.** This is a representative acceptance sample, not an exhaustive accessibility certification.

The user explicitly approved temporary Narrator testing for GS-308. The isolated manual review app uses disposable synthetic data at `http://127.0.0.1:3102`, source cooldowns and a synthetic Academy lab, saved card queue, saved written quiz draft and populated analytics. Personal port-3000 data is untouched. `npm run test:a11y:manual` prepares this fixture; normal e2e/startup does not seed personal learning records.

## Evidence boundaries

- Agent observed the dedicated browser's exact local address and Academy labels/disclosures through Windows accessibility. A screenshot-backed refresh recovered missing input geometry; an offscreen target was refused and brought into view before another input. No unrelated browser page was captured.
- The Narrator launch request returned no targetable Narrator window, but the user confirmed **“Narrator is speaking; contrast is None.”** This confirms actual speech through the user's listening observation.
- A native typing attempt did not visibly enter the note text. Subsequent native study actions are user-operated and user-reported; no API/DOM observation is presented as proof of speech.
- In the first sample, the user typed/saved an Academy study note and revealed/rated the saved card. Asked about field/button labels, journal-save feedback, revealed answer and rating/progress feedback, the user answered **“It worked.”** No missing or repeated announcement was reported for that sample.

The user then answered **“It's working”** to the three requested source-draft, written-quiz and analytics speech samples below. These are accepted as user-reported representative passes; no agent audio capture or exhaustive control audit is claimed.

The user answered **“Yes”** to the populated CyberRecall/Analytics 200%/400% browser-zoom checks and restoration to 100% with Narrator off. The user then answered **“Done”** to Night sky/Desert review of populated CyberRecall/Analytics, selected answers, guides/disclosures, disabled controls and keyboard focus, including restoration to None, 100% and Narrator off. No missing or unreadable state was reported.

## Representative samples

| Sample                                                                                    | Status                     |
| ----------------------------------------------------------------------------------------- | -------------------------- |
| Source-to-question Topic preview, editor labels and unknown-answer guidance               | Passed, user-reported      |
| Saved written quiz submission, guide, explicit self-assessment and next-question feedback | Passed, user-reported      |
| Analytics labels and separate count/denominator meanings                                  | Passed, user-reported      |
| Native 200% and 400% zoom on populated learning views                                     | Passed, user-reported      |
| Windows Night sky and Desert themes with focus, disabled controls and disclosures         | Passed, user-reported      |
| Restore original 100%, None and Narrator off                                              | Confirmed restored by user |

Automated axe/keyboard/reflow/forced-color checks are recorded separately in PHASE_3_ACCEPTANCE.md. Windows contrast themes and native browser zoom are not inferred from CSS media emulation or viewport width.
