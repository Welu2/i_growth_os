# Topic-to-course implementation plan

## Intended experience

Enter a topic (for example, beginner chess), daily minutes and 1–90 days. Review a module/lesson outline, save the course, and learn inside the app. Lesson material contains original explanations, worked examples, practice and a quiz with answers. Web sources support the teaching; videos are optional and play inline. Ordinary video search remains independent.

## Implementation sequence

1. **Course data and persistence.** Add validated research-course outlines and lesson material, retaining existing curricula. Upgrade state/sync protocol with migration from version 7. Keep owner-scoped sync, explicit saves, stable practice IDs and existing reward rules. Use IndexedDB/state/sync version 8; reject older sync clients before mutation. Reject malformed citations, duplicate lesson IDs, unsafe links and invalid time budgets.
2. **Backend research and authoring.** Reuse the configured Gemini provider, atomic allowances and concurrency lease. Plan outlines in resumable modules of up to 15 lessons per request; separate outline generation from per-lesson retrieval/authoring so 90 days does not require a huge request. Use AI-proposed public reading pages per module, then URL Context to retrieve and author lessons. Only successfully retrieved pages may be cited. This is targeted web retrieval, not a full search engine. Google Search grounding was removed from the design after checking its free-tier availability and storage restrictions. Do not fetch arbitrary URLs from the application server. Treat topics/web content as untrusted context. Bound time, response size and retries; return actionable errors without silently substituting templates. Keep page citations and retrieval date visible; allow replacing inaccessible module reading links.
3. **Creation and classroom.** A topic-first form requires no video selection. Explain 1–90-day validation inline. Review/save the outline, open the classroom, and explicitly generate/review/save each lesson. Show modules, reading, examples, quiz, independent practice, source links and optional verified video playback. Retry/cancel retain user input; account changes/unmount cancel pending work. Saved material works offline; ungenerated lessons clearly need a connection.
4. **Validation and delivery.** Test migration, save/retry idempotency, ownership, AI output/citation checks, quotas and malformed research. Run build, lint, backend/API checks and browser journeys for creation, lesson material, offline reload and narrow mobile layouts. Record live-service limitations separately. Commit implementation; no deployment or push.

## Limits and acceptance

- Initial creation saves an outline, not 90 fully authored lessons. The UI must state that lessons are written on demand and each request uses the shared AI allowance (up to six for a 90-day outline, two per generated lesson: retrieval and authoring).
- Candidate reading links are proposed by AI, are labeled unverified, and can be edited. They are never citations until the provider reports successful retrieval; failed page reads cannot become teaching evidence. Citation validation checks source identity; it cannot prove every educational claim is true.
- No automatic production credentials/configuration changes or paid-tier activation. Unsupported tools/models and unavailable quota produce an actionable error. Model/tool availability depends on the owner's provider account.
- Existing video curricula, transcripts, notes, progress and rewards remain available. Reading/watching/quiz interactions award nothing; only explicit independent practice uses existing reward commands.
- Reading must contain substantive teaching and a worked example, not instructions to visit another site. Provider restrictions can still prevent embedding some videos.

Status: implementation and local acceptance checks complete; commit prepared for user-controlled publication. Nothing pushed or deployed.

## Acceptance record

Build, lint, Worker types and the compiled Vercel API checks pass. All 190 unit/database/backend tests pass. All 33 learning browser journeys passed across desktop Chromium, Android layout and iPhone WebKit; the six new course journeys passed again after adding module-by-module planning and resume-after-failure coverage. Mobile screenshots were reviewed. Browser provider responses are fixtures. Separate live provider checks using the configured model produced a complete 90-day outline (six modules of 15 lessons) and a researched chess lesson with two retrieved sources, three teaching sections, six example steps and two quiz questions. Those checks did not create production accounts or save production documents. Initial live failures exposed skipped URL retrieval in combined requests, canonicalized source URLs and provider schema limits; retrieval/authoring are now separate, citations use actual retrieved URLs, and outlines use bounded modules. The existing large-bundle warning remains. Hosted rollout, physical-phone playback, broad subject quality and long-term quota availability remain unverified.

Provider references: [Google Search grounding](https://ai.google.dev/gemini-api/docs/google-search), [URL Context](https://ai.google.dev/gemini-api/docs/url-context), [pricing and tool quotas](https://ai.google.dev/gemini-api/docs/pricing). Checked during implementation; no model migration or billing change is implied.
