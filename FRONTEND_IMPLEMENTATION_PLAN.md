# Frontend maintainability implementation plan

Status: implemented and locally verified, 21 December 2026. Changes stay within the existing React/TypeScript application and preserve account boundaries, offline storage and protocol 9.

## Assessment

The foundation is useful: domain rules and runtime validation are separate from React, persistence is transactional, provider calls go through services, major tabs load lazily, and meaningful unit/browser tests already exist. It does not need another framework or state-management library.

The main maintainability gaps found in the source are:

- `App.tsx` combines navigation, layout, appearance effects, account gates and notifications in dense JSX.
- `useGrowth.ts` combines authentication, database subscriptions, synchronization, command dispatch and activity observation. Late subscription errors are not consistently guarded after an account change.
- `Learn.tsx` combines navigation, transcript subscriptions, library editing, uploads and individual practice. It repeatedly scans resources and transcripts while rendering, and its compressed handlers make draft/conflict behavior difficult to review.
- Frontend TypeScript strict checking is disabled. A diagnostic run with `--strict` currently passes, so this can be enforced without a broad migration.
- The lint configuration checks hook ordering, but does not enforce the existing layer boundaries or effect dependencies in the app orchestration code.

## Implementation order and acceptance criteria

1. **Enforce type and dependency boundaries.** Enable frontend TypeScript strict mode. Add focused lint rules for domain/data/service imports and effect dependencies in the app hooks and new Learn modules. Keep runtime schemas and existing server validation. Acceptance: production build and lint pass without blanket suppressions or weakened types.
2. **Separate app composition from side effects.** Extract typed navigation/header/layout, notifications and browser appearance effects. Extract owner-scoped database observation and synchronization hooks, retaining the public controller used by existing features. Keep explicit logout clearing, protocol recovery, queued commands and dispatch guards. Acceptance: old-account callbacks cannot populate the next workspace; navigation, account entry, sign-out, pending sync and recovery journeys still work.
3. **Split Learn by responsibility.** Keep `Learn.tsx` responsible for learning-view navigation. Move the library, resource card/editor, save form and personal-practice panel into focused modules. Share owner-scoped transcript observation through a hook. Use typed selectors and maps/sets for repeated lookups. Keep library editors and personal practice mounted while hidden so drafts, conflicts and expanded state survive view/filter changes. Acceptance: saving, duplicate detection, notes conflicts, transcript import, courses and independent practice behave as before, including offline use.
4. **Load optional tools when requested.** Lazy-load chess and Drive upload within the Learn feature, with visible loading feedback. Keep service-worker registration in the app shell and retain all required app assets in the offline cache. Acceptance: optional tools still open, players stop when hidden, and saved learning remains usable offline; inspect build output without claiming an arbitrary performance gain.
5. **Verify and document the result.** Add regression coverage for owner-scoped subscriptions and retained library drafts. Run build, lint, unit/database/backend tests, Worker/API checks and relevant production-preview browser journeys on desktop, Android layout and iPhone WebKit. Record results and remaining limits here, then commit locally. No deployment or service configuration changes are part of this work.

## Boundaries to preserve

Dependencies flow from UI/app orchestration to services/data/domain. Domain modules do not import UI, services or storage; data modules do not import UI or services; services do not import UI. Feature selectors stay with their feature unless they implement a shared business rule. New components receive the data and actions they actually need where practical; the existing controller stays compatible during this incremental refactor.

Account ownership must be checked before applying asynchronous results. Rendering, selectors and navigation never award rewards. UI preferences and drafts remain separate from durable domain commands. No migration, new backend infrastructure, global store, routing framework or wholesale stylesheet rewrite is needed for this pass.

## Implementation record

- [x] Type and dependency safeguards
- [x] App composition and lifecycle hooks
- [x] Learn feature modules and selectors
- [x] Optional tool loading
- [x] Regression verification and local commit

Strict TypeScript checking is now permanent. Focused lint rules enforce layer imports and effect dependencies; temporary invalid-import and missing-dependency probes were rejected and removed. `AppShell`, `AppAlerts`, navigation and browser effects have separate modules. `useGrowth` coordinates `useWorkspace` and `useAccountSync`; database subscriptions deliver owner-scoped snapshots and ignore callbacks after unsubscribe. Command completion also checks the active owner before reporting success.

Learn now coordinates views while its library, resource editor, save dialog, personal practice, selectors and transcript hook have distinct responsibilities. Library drafts remain mounted across filters and learning views. Lookup maps/sets replace repeated scans. Chess and Drive upload load on demand with local loading/error feedback. The production Learn chunk changed from 109.78 kB to 86.38 kB before compression; this is a loading boundary improvement, not evidence of faster overall startup. The existing service-worker cache policy is retained.

New regression tests cover owner isolation, consistent document/outbox snapshots, late subscription completion and errors, transcript cleanup, and library draft/conflict behavior. Broader browser checks also exposed an existing CSS rule hiding meaningful return-after-a-break guidance and older multi-tab tests bypassing the explicit guest choice. The guidance is now visible, while generic introductory copy remains hidden; the tests enter guest mode in each new tab. The Drive fixture now accommodates WebKit's interception limitations for HTTP 308 responses and Blob bodies, retaining checks on consent, actual upload bytes, token storage and revocation. Production Drive code is unchanged.

Verification: final production build and lint pass, as do all 206 unit/database/backend tests, Worker type checking and compiled API checks. The full production-preview browser run covered 174 cases on desktop Chromium, Android layout and iPhone WebKit: 161 passed initially and 13 exposed the issues above. After correction and rebuilding, 29 of 30 focused rechecks passed; the remaining WebKit Blob assertion was corrected and all three Drive rechecks passed. Every affected case therefore has a passing final result; no known browser failure remains. The other 144 browser cases passed in the broad run. `git diff --check` is clean. Provider responses are fixtures; these checks do not establish live credentials, service availability or real-device performance. No push, deployment or service configuration changes were made.

Remaining candidates for later work: further decomposition of course-generation/classroom handlers, gradual formatting of untouched feature modules, and profiling the initial bundle before choosing additional splits. This pass improves maintainability; it does not establish unlimited frontend capacity, live-provider reliability or production security certification.
