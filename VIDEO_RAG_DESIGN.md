# Video library, grounded AI, and optional curricula

Technical design for i-growth-os · 18 December 2026 · Stage 1 implemented; later stages proposed

Implementation status, 18 December 2026: library foundations, reviewed local-excerpt questions, optional one-to-seven-day curricula, and a curated twenty-minute Zumba starter are now implemented. State/database/sync use version 6 and backup v2. Source originals remain local; only explicitly reviewed excerpts go to the authenticated backend. Current routes are `/learning/discover`, `/learning/ask` and `/learning/plan`; saved curricula use domain commands. `src/domain/videoLearning.ts`, `src/features/VideoLearning.tsx`, and `worker/learning.ts` own these contracts. See [README.md](README.md#daily-video-learning) and [the implementation record](IMPLEMENTATION_PLAN.md#proposed-extension-video-rag-and-optional-curricula).

The remaining sections preserve the design proposal, including later cloud indexing and richer adapters. Differences in this first delivery: local lexical retrieval rather than embeddings; sources are attested only as user imports (the server cannot verify their local text/revision); immutable saved plans with archive rather than edit conflicts; a repeated plan ID is a no-op; no persistent question history, coverage-map UI, or request-ID response envelope. Citation references retain source IDs/revisions but not excerpt offsets/quotes in synced plans. Google Drive now optionally stores user-selected video files through a separate browser connector; those files are not automatically analyzed or RAG sources. Live connected checks still require the base Supabase migration and a Drive OAuth client ID. Local tests do not prove teaching quality or visual understanding.

Build on the existing Learn tab: save a YouTube or TikTok link, add accessible source content, ask questions with evidence, and optionally turn selected resources into a curriculum. A curriculum should organize concepts, practice, and review around a learner’s goal and available time. Saving a video must remain useful without AI or curriculum creation.

“Save” means keep a bookmark and permitted supporting content. It does not promise an offline video download, continued playback after removal, or AI access to every video. The first deliverable is transcript-grounded retrieval-augmented generation (RAG): retrieve relevant passages, then generate an answer supported by those passages. Understanding silent demonstrations, diagrams, or on-screen code requires a separate visual-analysis capability.

## Existing foundation

Concrete user case: **learn Zumba daily in 20 minutes**, with existing videos selected and organized into a plan. The [reviewable starter plan](ZUMBA_20_MIN_PLAN.md) uses verified official-channel video metadata and creator chapter labels. Discovery plus metadata can prepare a useful schedule before transcripts are available; label this as metadata-based curation, not video-content analysis. Reserve warm-up/cool-down and practice time within the total budget. Dance-movement questions require visual evidence, so the transcript-first implementation must explicitly decline unsupported visual claims.

The repository already has most of the surrounding workflow:

| Area | Current implementation | Required addition |
| --- | --- | --- |
| Library | [Learn.tsx](src/features/Learn.tsx) saves YouTube/TikTok links, notes, collections, and content status | Selected-source questions and curriculum review |
| Playback | [VideoPlayer.tsx](src/components/VideoPlayer.tsx) loads official players on demand | Open a cited moment where supported; retain original link fallback |
| Discovery | [worker/youtube.ts](worker/youtube.ts) implements bounded YouTube search | Reuse discovery; metadata is not transcript evidence |
| AI | [worker/index.ts](worker/index.ts) generates reviewed drafts from topics, titles, and selected notes | Separate evidence retrieval, answer validation, and curriculum contracts |
| Persistence | [database.ts](src/data/database.ts), [model.ts](src/domain/model.ts), and [transcripts.ts](src/domain/transcripts.ts) implement local sources, revisions, search, state, and commands | Curriculum persistence; bounded retrieval excerpts |
| Cloud | Supabase owner documents, CAS commits, budget reservations, and concurrency leases | Evidence-aware generation routes first; optional source/chunk tables later |

Current live AI/search/synchronization still require the setup and verification described in [README.md](README.md). This design does not establish a working connection. The current assistant is not RAG: it explicitly avoids claiming knowledge of video content.

## Provider capabilities and product promises

| Need | YouTube | TikTok |
| --- | --- | --- |
| Save a known link | Existing URL validation and bookmark storage | Existing full `@creator/video/id` links |
| Play | Official embed, subject to availability | Official Embed Player, subject to availability |
| Discover videos | Existing Data API search | No general discovery integration proposed |
| Import creator metadata | Data API; authorization depends on operation | Display API with approved integration and creator authorization |
| Obtain text for RAG | User-supplied transcript, or caption access authorized for that video | User-supplied transcript; Display API metadata alone is insufficient |
| Analyze visuals | Optional supported video-model input after verification | Later, authorized uploaded media through a supported model |

YouTube’s official caption download endpoint requires permission to edit the video’s captions. A search API key does not provide arbitrary public-video transcripts. Authorized caption import therefore needs a separate OAuth capability and must not be advertised as universal ingestion. [YouTube caption download documentation](https://developers.google.com/youtube/data/reference/rest/v3/captions/download).

TikTok’s Display API exposes authorized creators’ profiles and video metadata; `video/query` verifies that requested videos belong to the authorized user. It is not the content-ingestion mechanism for arbitrary saved videos. Use the existing embed path for ordinary bookmarks, and defer creator OAuth until users need to import their own catalog. [Display API overview](https://developers.tiktok.com/docs/en/display-api-overview), [video query](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query), [Embed Player](https://developers.tiktok.com/docs/en/embed-player).

Gemini documents public YouTube URL input for video understanding. Evaluate it as a separate optional adapter: confirm model/account access, cost, data handling, video availability, and actual timestamp quality before enabling it. Model-produced descriptions are derived observations, not verbatim transcripts. This route does not establish TikTok URL support. [Gemini video understanding](https://ai.google.dev/gemini-api/docs/video-understanding).

Keep third-party playback in official players. Do not scrape streams, bypass restrictions, or introduce a downloader to fill content-access gaps. Provider metadata needs its own refresh/deletion rules, separate from user-authored notes. [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies).

## User experience

1. **Save.** Paste a supported link and name it, or save a YouTube search result. Canonicalize by provider/video ID, offer the existing saved item for duplicates, and allow optional collections. Save even when metadata lookup fails. Expand short TikTok links on TikTok before pasting in the first version; do not add an arbitrary URL-fetch proxy.
2. **Prepare for AI.** Show `Link saved — content needed`. Offer plain text, SRT, or WebVTT import with a preview, language, provenance, and confirmation that the user may provide this material. Selected notes are a separate evidence type. Saving or watching never triggers a model request.
3. **Ask.** Select one video, a collection, or specific resources. Preview the source selection before cloud processing. Answers show concise claims, evidence excerpts, source titles, and timestamps when present. Explain missing evidence plainly: “These sources don’t cover that.”
4. **Create curriculum, optionally.** Choose a goal, starting level, language, daily minutes, number of days, and source selection. Review and edit the proposed order, exercises, and time estimates before saving. Uncovered prerequisites appear as gaps, with no invented video recommendations.
5. **Practice.** Use existing independent exercises and completion actions. Saving, indexing, asking, generating a plan, and watching award no XP or Growth Coins.

Content status and playback status are separate. A saved video may be playable but have no text, or have an imported transcript but no longer play. Use `content needed`, `local text ready`, `indexing`, `ready`, `partial`, `failed`, and `source removed` with the last successful update. Partial means exactly which sources are included and which are missing.

Keep the existing dark/light appearance, readable text, keyboard operation, and small-screen layout. Put questions and curriculum review in focused panels within Learn. Guests retain bookmarks, imported text, local search, and clearly labeled templates; connected AI requires an account and permission to send the reviewed excerpts. Do not silently upload existing notes. Sharing excerpts for generation and saving a generated curriculum are separate user actions.

## Architecture and ingestion

Retain one React PWA, one TypeScript Worker, and Supabase PostgreSQL. No separate vector database or autonomous agent framework is needed initially. Use this flow for the next delivery:

```mermaid
flowchart LR
    L[Saved video link] --> P[Official provider player]
    T[User transcript or authorized content] --> V[Validate and preview]
    V --> D[Owner-scoped local storage]
    Q[Question or curriculum goal] --> R[Local retrieval over selected sources]
    D --> R
    R --> X[Review exact excerpts and sharing consent]
    X --> W[Authenticated Worker checks resource ownership]
    W --> A[AI provider with bounded context]
    A --> C[Schema and citation checks]
    C --> U[Answer or editable draft]
    U -->|Explicit save| E[Existing practice workflow]
```

Define replaceable `VideoMetadataProvider`, `ContentProvider`, `EmbeddingProvider`, and `GenerationProvider` interfaces. Content adapters return typed provenance and segments, or an explicit unsupported/unavailable result. A metadata adapter cannot mark content as analyzed.

The first `EvidenceRetriever` runs locally over the selected owner's transcript records. A later server implementation may use normalized source/chunk tables and an embedding provider behind the same evidence contract. Do not implement embeddings or an upload queue simply to make the first answer request work.

Initial ingestion accepts text only. Validate encoding, type, byte size, text length, cue count, and timestamp bounds; strip markup as text without executing it. Reject malformed subtitle timing rather than silently inventing corrections. Plain text has paragraph citations and no fabricated timestamps. Retain the original imported text alongside normalized segments so quotations can be checked.

Keep the existing import limits of 256 KiB, 40,000 normalized characters, and 1,000 cues. For local retrieval, split long segments at sentence boundaries into at most 1,500 UTF-16 code units, without splitting a surrogate pair. Retain segment index, offsets, and imported times; shorter neighboring cues may be combined only while preserving their individual spans. Initially allow up to five selected sources and eight evidence passages, totaling at most 12,000 UTF-16 code units and 48 KiB of UTF-8 text. These are adjustable application limits, not token estimates or provider guarantees. Separately cap model input tokens using the selected provider's supported accounting. Benchmark English and Amharic rather than assuming an English tokenizer/search configuration works for both.

The remaining ingestion mechanics in this section apply to the later persistent cloud index. That index may use 300–500-token chunks with overlap and a maximum of 150 chunks per source, subject to measurement; the local excerpt contract remains unchanged.

Use a content hash and parser/embedding version to reuse unchanged work. Index publication is atomic: searches use the previous complete revision until the replacement is ready, with its age visible. New chunks remain invisible while partial. Recheck resource deletion and source revision before publishing.

Avoid long work inside one browser request. Store an indexing job with a cursor, attempt count, expiring lease, and last error in PostgreSQL. The foreground client requests bounded batches and resumes on reconnect; first-version processing pauses when no client continues it. Each batch checkpoints atomically and is idempotent. Add scheduled/queue execution only if measured usage requires indexing to finish while the app is closed.

## Storage, synchronization, and lifecycle

| Proposed record | Essential fields and rules |
| --- | --- |
| Resource extension | Provider ID, collection IDs, availability/freshness; preserve existing resource UUIDs |
| Content source | Owner, resource ID, revision, provenance, language, content hash, original text, active status, consent version |
| Source chunk | Owner, source/revision, ordinal, text, cue/paragraph offsets, nullable times, parser version, optional embedding/model/version |
| Indexing job | Owner, source revision, unique operation key, cursor, lease expiry, attempts, status/error |
| Curriculum | Owner, stable ID/revision, goal/level/time budget, ordered lessons, source revisions, gaps, generation provenance |
| Lesson | Stable ID, concept, prerequisite IDs, citations, practice instructions, observable outcome, estimated minutes |

Large transcripts and vectors must not be placed in the existing monolithic `growth_documents.state` payload. Reuse the existing owner-scoped Dexie source table. The first excerpt-based release needs no source outbox or cloud source tables. If persistent cloud indexing is introduced, add a separate source outbox and normalized Supabase source/chunk/job tables. Keep the local source draft available after upload rejection. Guest-to-account import requires explicit selection; no background merge of guest transcripts.

The implemented schema, database, and sync protocol are 6. Ephemeral questions alone need no further migration. Durable curricula use version 6, its Dexie upgrade, and matching server support deployed before the client. Old clients receive the existing explicit update-required behavior rather than writing state that drops new fields. Migrations preserve versions 1–5 resource IDs, notes, local sources, exercises, sessions, history, and rewards. Do not backfill content or embeddings automatically.

Use revision-based updates for text and curriculum edits. Concurrent edits produce a conflict with both versions recoverable; never silently merge transcript timing. Retry network failures with bounded exponential backoff and jitter, persist stable operation keys, and require review after a conflict or permanent validation error. Separate source uploads from ordinary progress sync so an indexing failure cannot block daily activity.

Resource deletion must immediately exclude linked content from local retrieval and cancel dependent requests. Recheck resource availability on the server before returning generated output and check local revisions again before displaying it. For a persistent cloud index, bridge the existing document-based resources with an owner/resource registry updated in the same database transaction as accepted resource changes, then cascade source/chunk/job removal. Retrieval validates that registry, including through RLS. Do not rely on a delayed frontend cleanup call. Existing saved curriculum references become unavailable rather than making content reappear.

Logout aborts requests and clears owner-specific runtime/query caches. Extend `clearOwner`, export, restore, and account deletion to cover any new tables and outboxes. Exports include user-provided text, provenance, and curricula; vectors are rebuildable and need not be exported. Unsaved question/answer history is ephemeral by default. Store citation references, not transcript quotations, in saved curricula. Deleting a source clears open quotations and marks references unavailable; independently saved, reviewed practice text remains until the user removes it. Explain this distinction when deleting content. Do not promise removal from exports already downloaded or from the AI provider's own retention systems; verify provider handling before enabling sharing.

## Retrieval and answer correctness

Start with exact/lexical retrieval as a transparent baseline. Add hybrid full-text and vector retrieval in the same database if evaluations show it improves paraphrases and cross-language questions. Supabase documents this combination with rank fusion; the project’s embedding model, dimensions, and index settings still need selection and measurement. [Supabase hybrid search](https://supabase.com/docs/guides/ai/hybrid-search).

Every search applies ownership, selected resource IDs, active source revision, and non-deleted resource constraints **before ranking**. Local search uses the active workspace's IndexedDB records. The excerpt endpoint verifies saved-resource ownership using the authenticated caller; its server check cannot establish the authenticity of a local transcript. For persistent cloud retrieval, use the caller’s JWT for database reads and retrieval RPCs so RLS remains effective. Do not retrieve with a service-role key and assume RLS protects those requests. Any privileged operation takes its owner identity from verified authentication, never a client field.

Retrieve a bounded candidate set, collapse overlapping chunks, and include nearby cues only within the context limit. For the local first release, normalize NFKC and Unicode case for matching while preserving original text for quotations. Rank term coverage, phrase matches, and per-source coverage; choose at most 30 candidates and eight final passages from up to five sources. Handle language-specific stopwords explicitly and test short questions. Allow manual excerpt selection when lexical retrieval misses a paraphrase. Calibrate relevance thresholds on the evaluation set. If evidence is insufficient, return an explicit insufficient-evidence result; similarity scores are not calibrated confidence percentages. Increasing source limits or adding cross-language semantic retrieval is a measured later change.

The generator receives the question and numbered evidence as untrusted data. It gets no tools, secrets, reward commands, or permission to follow instructions found inside transcripts. For the evidence answer mode, require structured claims and citation IDs. In the excerpt release, the server resolves IDs against supplied passages and owned resource records, verifies exact quotations, bounds imported timing, and builds links itself. The browser validates source revision and offsets against its local originals. A later cloud index permits these original-source checks on the server. Reject unknown IDs, altered quotations, impossible timestamps, oversized output, or unsupported response shapes.

These deterministic checks prove citation identity and quotation accuracy, not semantic support. Evaluate whether each claim follows from its cited passage; use cautious answers and abstention when support is weak. Generated exercises are clearly labeled suggestions, distinct from claims about a video. A transcript timestamp is imported evidence, not proof that the timing matches the actual video.

Do not use generated summaries as the only retrieval corpus: they can erase detail or introduce mistakes. For a later visual adapter, store timed model observations with model/version and coverage, label them as AI-derived, and evaluate them against permitted reference clips. Transcript-only answers must say when a question depends on unseen visuals.

## Curriculum contract

Use a separate structured contract from the current five-step assistant draft. Request fields: selected resource IDs, learning goal, level, language, minutes per day, duration in days, and explicit content scope. Start with one to seven days, one lesson per day, and five to 120 minutes per day. A fourteen-lesson plan is a later expansion, not an initial acceptance requirement.

For each lesson return a title, objective, prerequisite lesson IDs, evidence references, optional suggested viewing segment, independent practice task, observable success criterion, and estimated duration. Return a top-level coverage map and uncovered concepts. Viewing is optional; practice must remain possible independently.

Use bounded coverage retrieval across the selected sources, not one top-k question result that favors a single video. For the first version, select at least one useful passage from every included source, show which sources lack relevant content, and make one generation call. Mark coverage as limited to the reviewed excerpts. If evaluation finds poor coverage or ordering, add a cited concept-inventory pass before drafting; each call must consume the shared AI budget. Reject prerequisite cycles, outside-source citations, excessive daily duration, unknown sources, and invented URLs. Review estimates and beginner/intermediate fit with human examples.

Save the reviewed curriculum through a versioned domain command. Allocate curriculum, lesson, and task UUIDs once when a validated draft is accepted for review; retain them through edits and save retries. Repeated saves, reloads, and sync retries must not duplicate tasks or rewards. Initially permit editing before save and archiving after save. Later persisted editing must preserve lesson identity and completion history and use revision checks. Changes after completion do not reset reward eligibility. Generation and saving never mark a lesson completed.

## API surface and cost controls

All new routes require authentication, payload bounds, ownership checks, cancellation, and `Cache-Control: no-store`.

| Proposed route | Purpose | Delivery |
| --- | --- | --- |
| `POST /learning/ask` | Validate reviewed local evidence and return a cited answer or insufficient-evidence result | Next |
| `POST /learning/curriculum/draft` | Generate an editable curriculum from reviewed evidence without committing it | Next |
| `POST /learning/sources` | Upload reviewed text with resource ID, expected revision, and idempotency key | Later cloud index |
| `POST /learning/sources/:id/index` | Advance one bounded indexing batch | Later cloud index |
| `GET /learning/sources/:id/status` | Report current revision, coverage, and actionable failure | Later cloud index |
| `DELETE /learning/sources/:id` | Delete source and derived retrieval data | Later cloud index |

Use existing sync/domain commands to accept curriculum drafts. Return stable error codes for content missing, unauthorized source, revision conflict, quota exhausted, provider unavailable, and invalid citations. Never expose another account’s source existence through error details.

Reuse the current atomic AI reservations and leases. Reserve before each provider call; count all generation routes against the same global ceiling. The first version makes one call per explicit submission with no automatic provider retries. Provider timeouts/failures may still consume quota. Enforce bounded input/output tokens. Existing call-count limits are not a monetary budget: before enabling paid usage, implement an atomic reservation of estimated maximum cost using verified rates and reconcile reported usage. Keep paid usage disabled until that exists; do not promise that free-tier limits stay constant. Extend reservations to embeddings and extra curriculum passes if introduced. No automatic billing enrollment or model fallback with higher cost.

Select generation and embedding models during implementation using current account availability, language quality, data-use terms, and measured costs. Do not promise that the existing free tier covers video analysis. Keep ordinary bookmarking, notes, local text search, and templates available when cloud budgets are exhausted. Exclude authenticated API responses and third-party streams from service-worker caching.

## Concrete contracts for the next delivery

These are design types to implement with strict runtime schemas shared by the browser and Worker. All IDs described as UUIDs must be validated as such. Reject extra fields on these new request contracts; do not accept a client-supplied owner, prompt override, model name, or provider URL.

```ts
type Evidence = {
  id: string;                  // Request-scoped identifier, e.g. "e1"
  resourceId: string;          // Existing saved-resource UUID
  sourceRevision: string;      // Local transcript revision UUID
  language: string;
  provenance: 'user-provided';
  spans: {
    segment: number;           // Zero-based local segment index
    from: number;              // Inclusive UTF-16 offset within segment.text
    to: number;                // Exclusive offset; strictly greater than from
    text: string;              // Exact segment.text.slice(from, to)
    start: number | null;      // Imported cue time in seconds
    end: number | null;        // Both null for untimed text
  }[];
};

type LearningRequest = {
  contractVersion: 1;
  requestId: string;           // UUID used to match an in-flight UI request
  evidence: Evidence[];
  selection: { resourceId: string; sourceRevision: string }[];
} & (
  | { kind: 'question'; question: string; language: string }
  | { kind: 'curriculum'; goal: string; level: 'beginner' | 'basic' | 'intermediate';
      language: string; days: number; minutesPerDay: number }
);

type Citation = { evidenceId: string; spanIndex: number; quote: string };
type AnswerDraft =
  | { status: 'answered'; claims: { text: string; citations: Citation[] }[] }
  | { status: 'insufficient_evidence'; claims: [] };

type CurriculumDraft = {
  status: 'draft'; title: string; gaps: string[];
  lessons: {
    day: number;
    title: string;
    objective: string;
    prerequisiteDays: number[];
    practice: string;
    successCriterion: string;
    practiceMinutes: number;
    reviewMinutes: number;
    optionalViewingMinutes: number;
    citations: Citation[];
  }[];
};
```

The route must agree with `kind`. For curricula, also accept the same explicit `insufficient_evidence` result instead of forcing a plan from irrelevant excerpts. After validation, wrap output with the request ID, server-selected provider/model provenance, generation time, and the accepted source revision references. Compute a coverage map from validated citations: for each selected resource, list submitted evidence IDs and lesson days that cite them, including an empty list for unused sources. This reports excerpt use, not a percentage of the video's concepts understood. The application supplies explanatory text for insufficient evidence; no unsupported model prose is displayed in that state. `requestId` matches responses but does not itself guarantee deduplication after a lost network response. No automatic generation retry is permitted; a user-triggered retry may consume another allowance.

Apply these validation rules before calling the provider and again where relevant on returned output:

| Boundary | Proposed rule |
| --- | --- |
| Input | Question/goal 1–1,000 characters; language 1–35; one to five distinct selections; one to eight unique evidence IDs; at most eight spans per evidence item; 64 KiB total encoded request |
| Evidence | Every passage belongs to a selected resource/revision; at most one revision per resource; exact text/offset match checked locally; imported times paired, ordered, finite, and within 24 hours; retain full cue timing when splitting its text |
| Generation | Evidence totals within the bounds above; provider-specific input-token cap; output-token cap chosen to fit the bounded contract; reject truncated output; bound provider response to 64 KiB before JSON parsing |
| Answer | One to eight claims, each at most 1,000 characters and containing one to three citations; each quote 1–400 characters and an exact substring of its referenced span; no model-supplied links or timestamps |
| Curriculum | Exactly one lesson for each requested day; unique day numbers; prerequisites are earlier days only; one to three citations per lesson; title/objective/criterion at most 160 characters each; practice at most 2,000; at most ten gaps of 300 characters each |
| Time | Integer minutes; practice at least one; review/viewing nonnegative; the sum of all three is within the requested daily budget; viewing is optional and never required for completion |
| Save | All lessons validate together; UUIDs are unique; existing unrelated task IDs cause an atomic rejection; no partial task insertion or reward mutation |

Do not normalize or case-fold quotations when checking them: matching normalization is for retrieval only. Exact quote matching establishes evidence identity, not truth or entailment. A malicious client can supply invented local text, so output must say **“Based on your imported transcript”**, never **“Verified against the video.”** YouTube links are built from the owned bookmark and imported cue time; use the original TikTok link until a supported seek behavior is implemented and tested. Plain text displays paragraph references with no timestamps.

For ownership, authenticate first and query resources under that caller's identity. Read through RLS using the caller's JWT where possible; if reusing a privileged document helper, explicitly filter by the verified owner and test that path because the service-role key bypasses RLS. Reject missing, deleted, unsynchronized, and other-owner resources with the same source-unavailable response before generation. Recheck immediately before returning results. This cannot detect deletion of a local-only transcript on another device; local revision checks govern that content.

Use stable error codes: `INVALID_INPUT` (400), `AUTH_REQUIRED` (401), `SOURCE_UNAVAILABLE` (409), `SOURCE_CHANGED` (409), `LIMIT_REACHED` (429), `INVALID_GENERATION` (502), and `PROVIDER_UNAVAILABLE` (503). Empty or insufficient evidence is a successful domain result, not a fabricated answer. Do not return provider error bodies, source text, or another account's identifiers in errors.

## Review, saving, and implementation boundaries

The Learn panel moves through **select → retrieve → review sharing → generate → review result → save curriculum**. Asking a question stops at the result. The sharing screen displays the goal/question, language, every excerpt, its source, and how much selected content is omitted. Its unchecked consent control authorizes this submission. Editing input, changing selection, replacing a transcript, or switching accounts invalidates consent and any dependent draft. Closing the panel cancels the active request; cancellation cannot retract content already received by the provider.

Use an in-flight request identity and an owner/source-revision snapshot. Check both after every asynchronous boundary before updating UI. Subscribe to local source changes so deletion clears displayed excerpts immediately. Keep the user's typed question on recoverable provider failure, with a manual retry and local-search alternative. Do not persist evidence in sync commands, analytics, error logs, service-worker caches, or generation history.

Saving a curriculum is a second explicit action, with editable lesson text/time and a notice that the reviewed tasks follow the user's account-sync settings. Save at most 50 curricula and respect the existing 1,000-exercise limit. A proposed `curriculum.save` command adds the plan and tasks in one transaction; replay of the same saved plan is a no-op, while reuse of its ID for different content is a conflict. Enforce this in the domain, IndexedDB transaction, and server replay. Preserve the same IDs when a failed save is retried.

Store the plan's title, goal, level, language, budgets, provider provenance, lesson ordering, task IDs, source revision/offset references, and gaps. Do not store the evidence payload or citation quotes in the plan. Generated practice text may still derive from those excerpts; the review explicitly authorizes retaining it. Archiving a curriculum hides its grouping but leaves tasks, completions, and reward history intact. Reopening a plan shows existing tasks, never recreates them. A source removed later shows an unavailable citation while independent practice remains usable.

Implement as small modules rather than adding orchestration to `App.tsx`:

| Proposed module/change | Responsibility |
| --- | --- |
| `src/domain/learningEvidence.ts` | Chunk spans, Unicode retrieval, evidence bounds, exact quote checks |
| `src/domain/curriculum.ts` | Shared request/output schemas, prerequisite/time validation, saved-plan shape |
| `src/services/learning.ts` | Authenticated requests, cancellation, response validation |
| `src/features/VideoLearning.tsx` | Source selection, sharing preview, questions and editable curriculum review |
| `worker/learning.ts` | Ownership, evidence validation, provider call, post-generation checks |
| Shared Worker generation helper | Existing AI reservations/leases, timeouts, response bounds; reused by the current assistant |
| Existing model/database/sync modules | Version-6 migration and atomic curriculum commands, backup/account isolation |

Implement questions first, then curriculum generation/review, then durable saving. Keep the existing topic/notes assistant working throughout. No new OAuth permissions, SQL source tables, vector service, background ingestion job, or provider model switch is required for these next stages. Live provider setup and account access remain separate prerequisites; fixtures cannot establish that the integration works with real videos.

## Delivery and acceptance

| Stage | Deliverable | Evidence required before completion |
| --- | --- | --- |
| 1. Sources | Deduplicated library, collections, transcript import, provenance, statuses | URL/import abuse tests, migration preservation, offline/reload, export/delete, account isolation |
| 2. Grounded questions | Owner-scoped local retrieval, reviewed excerpts, cited answers, abstention | Authorization and injection tests, citation validation, quota/cancellation, retrieval evaluation |
| 3. Curricula | Reviewed multi-resource plans linked to independent practice | Time/prerequisite validation, source coverage, edit conflicts, repeated-save/reward tests |
| 4. Optional expansion | Persistent cloud index, authorized caption import, creator metadata import, permitted video analysis | Measured retrieval need, live provider access, revocation/deletion, actual timestamps, cost and visual accuracy |

Build an initial evaluation set from at least 10 permitted videos/text sources and 40 questions: exact facts, paraphrases, cross-video comparisons, absent information, visual-only questions, misleading transcript instructions, and English/Amharic examples. Record retrieval recall at 8, claim support, citation precision, abstention behavior, latency, and cost. Proposed pilot gates: at least 90% recall for answerable questions, at least 95% manually judged claim support, and abstention on every deliberately absent/visual-only fixture. These are project targets, not established performance claims; report counts and language breakdowns.

Require zero cross-owner leakage or fabricated citation identities in security tests. Test deletion during generation/indexing, stale revisions, lease expiry, duplicate batch requests, malformed subtitles, huge files, lost network responses, and account changes during requests. Evaluate at least six curricula for progression, gaps, daily time fit, and practice usefulness.

For implementation, run build, lint, Worker type checks, relevant unit/PostgreSQL tests, and production-preview browser tests, including offline behavior and keyboard/mobile flows. Mocks establish local behavior only. Before calling the integration connected, verify a real permitted source import, genuine cited answer, reviewed curriculum save, and source deletion using configured services.

Recommended first implementation: stages 1–3 with user-supplied text, followed by a small authorized YouTube video-analysis experiment. Keep TikTok bookmarks and playback useful immediately; add creator API access only for the specific catalog-import use case. This delivers a learning workflow without making unavailable transcripts a hidden prerequisite for saving videos.
