# Accessibility and persistence review

Updated November 30, 2026. Phase 1 scope is the six implemented screens: Command Center, Threat Intelligence, CVE Watchtower, Daily Training, Research Notebook and Settings. Passing automation or reviewing screenshots is not a WCAG conformance certification.

## Completed automated checks

- The normal Chrome matrix uses 1280, 640, 320 and 240 CSS-pixel widths, default axe rules with no excluded regions and page-overflow checks. Narrow navigation is also checked for internal horizontal overflow. A desktop 1280-pixel baseline narrowed to 640/320 exercises the layout associated with 200%/400% zoom, but this is **not an executed native browser-zoom session**. See [W3C reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow).
- Forced-colors emulation runs all six screens at 1280 and 320, verifies the media query, keyboard focus outline, default axe rules and no horizontal page overflow. Chromium emulation is **not a Windows contrast-theme test**. See [Playwright media emulation](https://playwright.dev/docs/api/class-page#page-emulate-media).
- Keyboard coverage includes skip link, search shortcut, navigation heading focus, collapsed names/current-page semantics, form success feedback/focus retention and collapsed-desktop-to-mobile navigation labels.
- The clock is not a live region. Forms retain explicit names, progress has a minutes-based description, successes use polite status regions and errors use alerts. These assertions do not prove spoken output in a particular screen reader.

## Changes from this review

Forced-colors checks flagged the primary button's author color against the forced background. Explicit system colors now govern controls, fields, links, disabled states and focus. Active navigation gets a border/font-weight cue; no forced-color-adjust override disables the user's palette. Keyboard-mode focus tests use keyboard input before checking :focus-visible.

Agent visual inspection of captured emulation images exposed clipped neighboring navigation labels in the old horizontally scrolling mobile strip. Mobile navigation now wraps into two columns, including when the desktop sidebar had been collapsed. Native accessible names/current state are retained. The primary-button/control boundaries and focus ring were inspected in captured dark forced-color images; this is image review rather than a native desktop assistive-technology pass.

## Expanded-content follow-up — November 30, 2026

The new e2e/expanded-accessibility.spec.ts adds 25 cases: Notebook, Training and CVE expanded states at 1280/640 normal, and at 320/240 under normal, forced-dark and forced-light preferences, plus a keyboard objective-editing sequence. Default axe rules remain enabled with no excluded regions. Bounds checks cover page overflow, open details, fieldsets, code previews and progress. Browser media emulation is not native zoom or Windows contrast-theme acceptance.

Notebook uses an unsaved draft with a long title, URL, quote and code line; its preview is expanded using Enter and its safe link is focusable. CVE details and a publisher notice are expanded using Enter. Training includes a long objective, populated reusable-plan draft, expanded session recovery field and a 450/900-minute progress display. Training and CVE GET responses are augmented with explicitly synthetic in-browser data for these rendering cases. Nothing is saved or looked up externally; existing service/restart tests separately cover persistence. A displayed nonzero progress value here is not a real study record.

The matrix reproduced training overflow at both 320 and 1280 pixels. Panel/grid children now shrink and long text wraps at every width, with controls bounded to their containers. No page overflow hiding was introduced. Initial forced-light images already showed system-colored painted text, but axe reported author-color contrast against the forced background. Explicit system text tokens, palette-aware color-scheme and targeted text styles now align computed styles with that palette; disabled/control rules retain precedence. Captured forced-dark/light progress images showed a visible half-filled bar. This is emulated image evidence, not a new native theme pass.

Objective Add now focuses the new field. Move focuses the same objective at its new position; Remove focuses the next field, then the previous field, or Add if none remain. Stable entry IDs and a post-commit ref focus request preserve the target without stealing focus on initial load or ordinary saves. Coverage includes reaching the 20-item limit and deleting the last item. The React review checked ref cleanup, stable keys, functional updates and event-triggered focus.

186 unit/component tests, typecheck, strict lint and production build passed. The new 19-case narrow matrix passed before the final wide-layout/stylesheet refinement; the final complete 83-case suite passed with exit code 0 (3.2 minutes), including all 25 new cases and existing persistence/security workflows. One concurrent unit run timed out the ESLint integration probe under CPU load; a full serialized run passed. Earlier new-test failures used unsupported DOM matchers and were corrected to the repository's native DOM assertions. No hosted CI success or full native signoff is claimed.

## Full application restart test

The normal browser suite now includes e2e/restart.spec.ts. It seeds a new temporary SQLite database, starts an actual production Next.js child process on 127.0.0.1:3101, performs same-origin writes and stops that process. It verifies the endpoint stops responding before launching a new PID against the same file. It then verifies:

- Article bookmark/read flags, completed daily objective and both preferences.
- The same unfinished study session and the stored source retry deadline.
- Edited notebook body, revision and normalized tag index.
- Watchlist/terms, scheduled review, saved vulnerability and cached CVE metadata.
- Identical saved briefing contents and identity.

After completing the session/review and archiving the briefing, it performs another whole-server restart and checks those completed/archived states and snapshot contents again. This tests application-process persistence after committed writes, not machine power loss, mid-transaction crashes, backup recovery or all possible datasets. Test-owned children and ports are cleaned up; the user's port 3000/database are not used. The regular suite still uses its separate fixture server on 3100. Browser fixtures place a provider cooldown on new CVE lookups to avoid accidental live queries.

## Native manual review

A dedicated local-app window allowed a limited native Edge/Narrator review after the earlier safety block. The user reported accurate speech for the short training entry/save/toggle sequence; Narrator was then turned off at their request. Actual Edge zoom exposed narrow-window overflow and an asynchronous checkbox focus loss, now covered by regressions and fixes. Representative native dark/light contrast controls and targeted post-fix 400% navigation/feed reflow have now been inspected; Edge was restored to 100%. Full native signoff remains open. See [the dated evidence and remaining checks](NATIVE_ACCESSIBILITY_2026-11-30.md). Automated media emulation remains distinct from native contrast-theme evidence.

## Isolated manual review kit

In the VS Code terminal:

    npm run build
    npm run test:a11y:manual

Open http://127.0.0.1:3102. The script creates synthetic data in a new temporary directory, overrides data/port only within that process, uses the existing loopback trust boundary, sets feed and provider cooldowns two days ahead and sets automatic refresh to 24 hours. It does not touch your personal database or change desktop/browser settings. Stop with Ctrl+C. Cooldowns are a review-session safeguard, not a permanent offline mode. The kit was smoke-tested: refresh left feed attempt times unchanged, a new CVE lookup returned 429 before networking, and preferences showed 1440 minutes.

Record browser/Windows/screen-reader versions, viewport/DPI, chosen contrast theme, actual announcement text and pass/fail observations for:

1. Enable an already-installed screen reader yourself. Tab to Skip to content and enter the main landmark; traverse headings/navigation and verify names/current-page/expanded states. Use the reader's normal browse/form modes. Microsoft's [Narrator command reference](https://support.microsoft.com/en-gb/accessibility/windows/narrator/appendix-b-narrator-keyboard-commands-and-touch-gestures) documents heading navigation and Speech Recap where supported.
2. In Daily Training, add a synthetic objective from the keyboard and check that its success is spoken without losing input focus. Check the minutes-based progress announcement, checkbox state and unfinished-session recovery controls.
3. In Notebook, verify title/tags/body labels, preview/summary expansion, note editing, success/conflict/error speech and link names. In Watchtower, check UNKNOWN/state labels, CVE details expansion and a blocked lookup error. Verify the timer does not produce continuous announcements.
4. Use the browser's actual zoom control at 200% and 400% across all six screens. Verify text and controls can be read/reached without content loss or two-dimensional scrolling; reset to the original zoom afterward. Also check open details, long titles/URLs and populated forms.
5. With a native Windows contrast theme, check active/current navigation, focused/disabled buttons, links, input borders, checkbox state and progress in light and dark variants. Restore the prior theme afterward.

No credentials, privileged installation, public deployment or security relaxation is required. Record any actual barrier instead of marking an unchecked item passed. Backup/restore and final release security review remain separate tasks.

## Native progress correction — November 30

Native Desert exposed a missing fill that earlier emulation did not reproduce. The final named ARIA progressbar has explicit min/now/max and minutes value text, with a clamped proportional aria-hidden fill. Canvas/CanvasText styling remains subject to automatic forced-color adjustment. Native Desert/Night sky, normal palette and final 200%/400% views were checked; None/100% were restored. Browser regressions assert accessible value, painted geometry and distinct fill/track colors across profiles. Representative visual N02 is complete; N01 subsequently completed with user-confirmed scan reading of a complete visible minutes-based summary. Narrator still read the bar itself only as a percentage; the summary provides its full context without relying on that metadata. See the detailed native record for scope and failed prototypes.

## GS-501 native disclosure styling — December 7, 2026

Existing details/summary controls share 48px minimum-height padded rows, borders/backgrounds, larger native markers and visible hover/open/focus cues. Open/closed state remains browser-owned; summary labels, focus order and Enter/Space behavior are unchanged. Windows contrast palettes use ButtonFace/ButtonText/Highlight. This adds no runtime JavaScript or icon text to accessible names.

Browser regression covers actual nested quiz-history disclosures, wrapped labels and unsaved drafts at 1280/320/240 CSS pixels in normal and forced-dark/light emulation. It checks row-padding clicks, keyboard toggles/focus, target and marker size, nested state, reflow and axe. Captured synthetic images were visually reviewed. These checks do not claim new native screen-reader speech, actual zoom or Windows theme signoff; representative native Phase 5 release acceptance remains GS-508.
