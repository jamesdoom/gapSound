# Native accessibility review — November 29–30, 2026

Status: partial acceptance; GS-002 remains in progress. This record separates native observations, user listening reports and automated regression evidence. It is not WCAG certification.

## Environment and isolation

Windows 11 23H2 build 22631.6199; Microsoft Edge installed version 158.0.4370.45; Narrator executable version 10.0.22621.5262. The dedicated local review window used http://127.0.0.1:3102 with synthetic temporary data and provider cooldowns. No personal database or development server on port 3000 was used. Window captures were 960×820 restored and 1920×1032 maximized; OS DPI was not verified.

An initial unrelated signed-in browser capture was rejected by automatic approval review. Inspection stopped, and the user supplied a dedicated local-app window. The subsequent review stayed on the local app. UI Automation sometimes reported stale focus/element coordinates after scrolling/zoom; screenshots and refreshed observations were used instead. This tool limitation is not recorded as an application defect.

## Speech and keyboard observations

The user confirmed Narrator was audible: “I hear Narrator speaking.” In Daily Training, a synthetic objective was entered and saved with Enter, then its checkbox was reached with Shift+Tab and toggled with Space. Asked about entry/save/toggle speech, the user reported “It sounded accurate.” No exact utterance transcript was captured. Status text was present in the accessibility tree; this alone is not spoken-output evidence.

The checkbox lost focus during its asynchronous save because the input became disabled. The fix retains focus with aria-disabled and an event guard. Review of the reusable plan editor also exposed replaced input keys and a disabled pending fieldset; a failing browser keyboard-save regression reproduced the loss. Stable keys on save and read-only pending inputs now retain the editor. Pending save/apply/reload actions ignore repeat activation. Explicit reload still replaces the draft.

At the user's request, Narrator was stopped with Insert+Escape and its process exit verified. It will remain off unless requested again. This short speech sequence does not sign off heading/landmark traversal, notebook edit/error speech, CVE error/details speech, timer silence or session recovery announcements.

## Zoom and reflow

Edge's actual menu controls verified 200% and 400% zoom. At 200%, all six screen layouts were inspected in selected top/bottom regions without observed clipping. This was limited fixture coverage, not every expanded or populated state. At 400%, Notebook/navigation was inspected in the maximized window. Restoring to 960 pixels exposed horizontal overflow at roughly 240 CSS pixels.

New automated cases reproduced overflow on all six screens before fixes. Below 320 pixels, navigation/metrics now use one column, grid children can shrink, long text wraps, controls fit their containers and objective/progress rows wrap. No overflow hiding was added. On November 30, the corrected build was checked again in the restored window using actual Edge zoom, with the native popup confirming 200% and 400%. At 400%, single-column navigation, the Command Center heading/footer, feed grid heading/source selector and category/saved/watchlist filters fitted the window in the inspected regions without a horizontal scrollbar. This confirms the targeted narrow-grid regression, not every expanded/populated state on every screen. Edge was reset to 100%, confirmed by its native popup. Broader expanded/populated-state coverage remains pending.

## Contrast themes

On November 30, the user reported the original Windows contrast setting was None (unchanged), then reported applying Night sky. Night sky was inspected natively in the local app. Active navigation, field/control borders, purple keyboard focus, gray disabled buttons, underlined links and checked/unchecked objective states were distinguishable in the inspected regions. The corrected checkbox retained its focus outline after Space. The empty progress track initially disappeared into the forced background; a CanvasText border with Canvas/Highlight track/value colors corrected it and was confirmed in a subsequent native capture. The user subsequently reported “Desert Sky applied” after being asked for Desert. Native captures showed a light cream/brown contrast palette; the exact Settings theme label was not independently inspected. The local app showed distinguishable active navigation, brown focus outlines, gray disabled controls, field borders and underlined article links. The empty progress track remained visible. A new synthetic objective was added with Enter, reached with Shift+Tab and toggled with Space; checked state, strike-through and retained focus were visible. This is representative light/dark native control review, not exhaustive theme/WCAG certification. The user confirmed restoration to the original None setting. This restoration is user-reported; Settings was not independently captured. Edge was already confirmed at 100%, Narrator remains off, and the owned temporary review server on 3102 was stopped.

## Verification

167 unit/component tests across 29 files, typecheck, lint and production build passed. The complete 56-case Chrome browser run passed with exit code 0 after an approved rerun allowed child-process cleanup. Earlier restricted-shell runs completed assertions but stalled during teardown and were interrupted. A final CSS-only disabled-button palette refinement passed production build; all 12 targeted forced-colors cases passed with exit code 0. The redacted secret scan passed for all 22 available commits and 143 non-ignored workspace files after a restricted-network attempt failed; the approved network retry succeeded. No dependencies, schema, network integrations, deployment settings or personal records changed.

## Continuation checks

This continuation changed evidence documentation only. The application code remains at 5906612, with its previously recorded 167 unit/component tests, 56 full browser cases, 12 final forced-color cases, typecheck, lint, production build and secret scan. No new automated application run was needed for this documentation-only observation record. Remaining manual work includes the broader screen-reader cases above, expanded/populated zoom states and nonzero progress fill inspection.

## Subsequent automated expanded-content evidence

The expanded-content follow-up in [ACCESSIBILITY.md](ACCESSIBILITY.md) covers long drafts, open CVE/notices/recovery, objective focus transitions and a nonzero progress fill in headless normal/forced-dark/forced-light profiles. It does not close this record’s native expanded-state zoom or nonzero-fill inspection, and does not add any screen-reader speech evidence. Narrator remains off and the user’s restored contrast/zoom settings were not changed. Earlier revision-specific check counts above describe the earlier review; HANDOFF.md records current code/checks.

## Additional user-confirmed speech review — November 30

With explicit permission to use Narrator temporarily, a fresh disposable manual workspace was populated with a Markdown note, two plan objectives, a daily checkbox, a scheduled review, an unfinished session and 450 completed study minutes. These fixtures are gated by GAPSOUND_MANUAL_REVIEW and do not change routine browser fixtures or personal data. The application under review was the production build from 157c0dc. Provider cooldowns prevented outbound lookup/refresh requests.

The user dismissed Narrator's higher-integrity startup dialog and confirmed audible speech. A fresh page load followed by Tab exposed Skip to content; Enter moved into the main region. Selecting Research Notebook and tabbing through Title, Tags and Research note produced the user's report, “It seemed to work great.” This confirms that sequence, not exhaustive landmark or current-page-state traversal.

Editing the synthetic note focused its title. The title was changed, Markdown preview expanded, Source evidence focused without following the external link, and Save note changes submitted. The user confirmed the expanded state, link name and Research note saved announcement. No exact speech transcript was captured.

A valid synthetic uncached CVE lookup returned the persisted provider cooldown alert without an external request. Cached CVE details were expanded. In Daily Training, Add plan objective focused the new third input; Move up moved that same objective to position two and retained input focus. The plan was saved, the daily checkbox checked, and Recover a forgotten session expanded followed by Tab into Actual session end (local time). The user reported all listed error/details, new/moved objective, plan-save, checkbox and recovery/date announcements were clear. Recovery was not submitted. No objective was removed.

Narrator was stopped with Insert+Escape and its process exit verified. No Windows contrast or browser zoom setting was changed in this continuation. A click intended to inspect progress instead returned the viewport to the top; no reliable progress speech observation resulted. UI Automation continued to report stale address-bar focus while screenshots showed the actual web focus, so that field was not treated as proof of spoken focus.

Remaining N01 work: explicit landmark/current-page and navigation expanded/collapsed states, notebook conflict/error speech, CVE UNKNOWN, objective removal focus, progress speech and a deliberate timer-silence observation. N02 expanded native zoom/contrast cases remain open. This partial review does not close Phase 1 acceptance.

## Visual-only continuation — November 30

Speech was deferred by the user and Narrator remained off. Native Edge popup values verified 200% and 400% in a dedicated maximized 1920×1032 GapSound window. At 200%, Notebook editor fields, actions, stored note/export/paging and an expanded preview were inspected. At 400%, a synthetic unsaved Markdown draft containing a 396-character unbroken identifier wrapped in the editor and expanded preview; the focused Save note changes control fitted the panel. In Training, the expanded recovery explanation/date input/action and a half-filled 450/900-minute bar fitted the inspected 200%/400% views. Session history/footer were also inspected. CVE filters/record details at 200% and expanded assessments/vector text at 400% fitted the inspected views. No horizontal scrollbar or clipped control was observed in these regions. This does not cover every screen or every intermediate scroll position. Ctrl+0 reset zoom afterward.

The user reported applying Night sky, but the next capture showed Windows Settings instead of the selected Edge window. A fresh selection/activation then caused Computer Use to stop because the current browser URL could not be verified confidently enough for policy enforcement. Automation stopped immediately. No Night sky application-control/progress result or light-theme result is claimed for this continuation. The user subsequently confirmed None was restored. Remaining N02 work is retained rather than substituted with emulated evidence.

After the user requested continuation and confirmed None, fresh window selection verified the dedicated GapSound URL. A generated version-3 briefing and expanded assessment were inspected at 200%; its policy text/actions were also inspected at 400%. Threat Intelligence filters and populated article/CVE-mention/notice text fitted sampled 400% views; restoring the window to 960 pixels confirmed stacked source/category/saved/watchlist controls at roughly 240 CSS pixels. Settings fields at 400%, retention guidance at 200%, an expanded CISA notice at 200% and an expanded BleepingComputer notice at 400% fitted the sampled views. Native zoom values were observed and the browser was returned to a verified 100%; the window was returned to maximized. These representative inspections supplement earlier six-screen checks and do not claim every state/scroll position. No new visual defect was observed. The native populated dark/light contrast pass is pending; Narrator remains off.
