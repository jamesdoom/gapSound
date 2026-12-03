# Lint tooling review — November 30, 2026

GS-308 rechecked official npm metadata December 3: react 7.37.5, import 2.32.0 and jsx-a11y 6.10.2 remain latest with ESLint peer ranges excluding 10. Audit returned zero vulnerabilities; tested integration and strict lint remain unchanged. Existing user-approved D01 continues to apply.

## Accepted local-MVP limitation — November 30

Update 8 rechecked official registry metadata December 1: react 7.37.5, import 2.32.0 and jsx-a11y 6.10.2 remain latest and still exclude ESLint 10. The installed tree still reports ELSPROBLEMS; the existing user-approved D01 limitation remains visible. Current npm audit returned zero vulnerabilities. No dependency, override or rule change was made for this acceptance review.

The user explicitly accepted D01 if no compatible update exists. A fresh official npm registry check still returned react 7.37.5, import 2.32.0 and jsx-a11y 6.10.2 with peer ranges excluding ESLint 10. The tested Next integration is therefore accepted for this local MVP, with warnings and ELSPROBLEMS disclosed and upstream support tracked. No dependency override or disabled rule was added. This acceptance does not make the peer tree clean.

ESLint is pinned to 10.16.0, replacing unsupported 9.39.5. The existing eslint-config-next 16.4.6 and all runtime dependencies retain their versions. The flat configuration, enabled rules and private/generated-file ignores are unchanged. npm run lint now uses --max-warnings=0 so warnings fail both local and CI lint checks.

## Compatibility and remaining warnings

The [ESLint support table](https://eslint.org/version-support/) identifies version 10 as current and version 9 as EOL. The [migration guide](https://eslint.org/docs/latest/use/migrate-to-10.0.0) documents removed rule-context APIs, parser/global changes and the Node requirement (^20.19, ^22.13 or >=24). The documented project requirement remains Node 22.18+; the local Node 22.18.0 and CI Node 22 satisfy the requirement.

The npm registry reports eslint-config-next 16.4.6 accepts ESLint >=9. Its installed parser adds the scope-manager globals API needed by ESLint 10. Its [published source](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/eslint-config-next/src/rule-context.ts) also restores removed rule-context methods for React/import rules. No application shim, plugin fork, npm override, force or legacy-peer-deps flag was introduced.

Three bundled plugins still declare peer ranges ending at ESLint 9: eslint-plugin-import 2.32.0, eslint-plugin-jsx-a11y 6.10.2 and eslint-plugin-react 7.37.5. These are still their registry latest versions on the review date. npm install and isolated npm ci --ignore-scripts succeed with ERESOLVE peer warnings. npm ls eslint reports ELSPROBLEMS for those declared ranges. These warnings are a remaining upstream compatibility-metadata limitation, not a clean dependency-tree result. The lockfile contains one ESLint copy, version 10.16.0. Recheck the plugins/Next config before future updates; do not hide these warnings or weaken lint rules.

## Verification

The new tests/lint-config.test.ts exercises the actual repository configuration with in-memory fixtures. A JSX fixture with an inline global triggers React display-name/key, JSX accessibility, import and Next image rules without a parser crash. A TypeScript fixture still reports unused variables, a valid component has no diagnostics, and private/generated paths remain ignored. These probes catch silent rule loss and parser integration failures; they do not audit every plugin rule.

170 unit/component tests across 30 files, typecheck and lint passed. Production build and all 56 Chrome browser cases passed with exit code 0. Gitleaks scanned all 25 available commits and 145 non-ignored workspace files without findings. No hosted CI success is claimed. A fresh isolated lockfile install succeeded with scripts disabled. Its own ESLint/config also detected the expected JSX rules; the intentionally empty fixture directory produced a missing-Pages-directory notice. No such notice occurs in repository lint. No user server was stopped or personal database used. The changed lockfile paths are development-only and add no install-script declarations. Their license metadata is MIT, ISC, Apache-2.0, BSD-2-Clause or BlueOak-1.0.0. npm audit reported zero known vulnerabilities. This is advisory/metadata review, not dependency source-code certification.

## December 1 cross-spawn security patch

During GS-201 verification, npm audit newly reported GHSA-ghv9-86vm-4v8m / CVE-2026-137199 against cross-spawn 7.0.6, used only by development dependency ESLint. The [maintainer advisory](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-ghv9-86vm-4v8m) identifies a Windows batch-file argument injection issue and a patched 7.x floor of 7.1.0. ESLint declares ^7.0.6. A targeted project-local update with lifecycle scripts disabled resolved to 7.1.2 within that existing range.

Only the lockfile version/resolved/integrity fields for cross-spawn changed; package.json, runtime dependencies and all other package versions are unchanged. Registry metadata confirms MIT, Node >=8 and the existing which/path-key/shebang-command dependencies. The published package lists a prepare script; scripts were disabled for the update and isolated install. No new root install hook, override, force or direct dependency was added.

Full npm audit returned zero vulnerabilities afterward. An isolated temporary npm ci --ignore-scripts succeeded (542 installed/549 audited), preserving the accepted D01 peer warnings. Production build and strict lint passed with the patched installation. A lint compatibility probe exceeded its existing five-second timeout while build/lint ran concurrently; no timeout or rule was relaxed. The final serialized full test result is recorded in HANDOFF.md. The 85-case browser run passed before this development-only lockfile change; no application source changed afterward. Hosted CI verifies the complete pushed revision.

## December 1 lint-configuration test setup

GS-202 verification again exposed cold lazy ESLint/Next plugin loading exceeding the default five-second test budget. The compatibility fixture now calls the real calculateConfigForFile once in beforeAll with a bounded 20-second integration-setup budget. Configuration/import failures still fail setup; React/accessibility/import/Next/TypeScript/ignore assertions and their normal test deadlines are unchanged. No lint rule or parser behavior is bypassed. This separates cold configuration loading from the rule-execution checks instead of repeatedly relying on a warm operating-system cache. Final results are in HANDOFF.md.
