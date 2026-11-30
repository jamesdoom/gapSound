# Lint tooling review — November 30, 2026

## Accepted local-MVP limitation — November 30

The user explicitly accepted D01 if no compatible update exists. A fresh official npm registry check still returned react 7.37.5, import 2.32.0 and jsx-a11y 6.10.2 with peer ranges excluding ESLint 10. The tested Next integration is therefore accepted for this local MVP, with warnings and ELSPROBLEMS disclosed and upstream support tracked. No dependency override or disabled rule was added. This acceptance does not make the peer tree clean.

ESLint is pinned to 10.16.0, replacing unsupported 9.39.5. The existing eslint-config-next 16.4.6 and all runtime dependencies retain their versions. The flat configuration, enabled rules and private/generated-file ignores are unchanged. npm run lint now uses --max-warnings=0 so warnings fail both local and CI lint checks.

## Compatibility and remaining warnings

The [ESLint support table](https://eslint.org/version-support/) identifies version 10 as current and version 9 as EOL. The [migration guide](https://eslint.org/docs/latest/use/migrate-to-10.0.0) documents removed rule-context APIs, parser/global changes and the Node requirement (^20.19, ^22.13 or >=24). The documented project requirement remains Node 22.18+; the local Node 22.18.0 and CI Node 22 satisfy the requirement.

The npm registry reports eslint-config-next 16.4.6 accepts ESLint >=9. Its installed parser adds the scope-manager globals API needed by ESLint 10. Its [published source](https://raw.githubusercontent.com/vercel/next.js/v16.4.6/packages/eslint-config-next/src/rule-context.ts) also restores removed rule-context methods for React/import rules. No application shim, plugin fork, npm override, force or legacy-peer-deps flag was introduced.

Three bundled plugins still declare peer ranges ending at ESLint 9: eslint-plugin-import 2.32.0, eslint-plugin-jsx-a11y 6.10.2 and eslint-plugin-react 7.37.5. These are still their registry latest versions on the review date. npm install and isolated npm ci --ignore-scripts succeed with ERESOLVE peer warnings. npm ls eslint reports ELSPROBLEMS for those declared ranges. These warnings are a remaining upstream compatibility-metadata limitation, not a clean dependency-tree result. The lockfile contains one ESLint copy, version 10.16.0. Recheck the plugins/Next config before future updates; do not hide these warnings or weaken lint rules.

## Verification

The new tests/lint-config.test.ts exercises the actual repository configuration with in-memory fixtures. A JSX fixture with an inline global triggers React display-name/key, JSX accessibility, import and Next image rules without a parser crash. A TypeScript fixture still reports unused variables, a valid component has no diagnostics, and private/generated paths remain ignored. These probes catch silent rule loss and parser integration failures; they do not audit every plugin rule.

170 unit/component tests across 30 files, typecheck and lint passed. Production build and all 56 Chrome browser cases passed with exit code 0. Gitleaks scanned all 25 available commits and 145 non-ignored workspace files without findings. No hosted CI success is claimed. A fresh isolated lockfile install succeeded with scripts disabled. Its own ESLint/config also detected the expected JSX rules; the intentionally empty fixture directory produced a missing-Pages-directory notice. No such notice occurs in repository lint. No user server was stopped or personal database used. The changed lockfile paths are development-only and add no install-script declarations. Their license metadata is MIT, ISC, Apache-2.0, BSD-2-Clause or BlueOak-1.0.0. npm audit reported zero known vulnerabilities. This is advisory/metadata review, not dependency source-code certification.
