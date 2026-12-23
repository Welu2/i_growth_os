# Growth OS

A personal growth PWA with daily habits, automatic in-app activity estimates, an animated companion, learning resources, and fictional Growth Coins. The app runs locally without an account and saves guest progress in IndexedDB.

## Create a course from a topic

In **Learn**, enter a topic and choose **Create a course from this topic**, or open **Courses → Create a course**. Tick **Text**, **Video**, or both, then set 1–90 days and 10–120 minutes daily; no video selection is needed. Invalid fields show their own error and receive focus. Review the proposed modules, then **Save course outline → Open course**.

For Text courses, choose **Write this lesson** and consent to sharing its topic and pace. AI retrieves the module’s proposed public reading pages with Gemini URL Context and writes explanations, a worked example, practice and a quiz. Review and **Save lesson** to keep it for offline reading. For Video courses, **Find lesson videos** searches verified playable results; choose a result and watch inside the lesson. Video-only courses do not request web research or require written material. Mixed courses can add videos before writing text. Video-only independent practice uses a labelled offline reflection template. Complete independent practice explicitly; reading, watching and quizzes do not award coins.

The initial outline is provisional, not 90 fully written lessons. Planning progress is shown module by module; a failed or cancelled request retains completed modules in the open form so Continue can resume. Leaving or reloading the form discards its unsaved modules. An outline uses one shared AI request per module of up to 15 lessons (up to six requests for 90 days); a lesson uses two (page retrieval, then authoring). Pages are AI-proposed candidates until retrieval succeeds; **Module reading sources** lets you replace inaccessible or irrelevant URLs. Citations are shown only for pages the provider reports retrieving, but are not a guarantee that every teaching claim is correct. This is targeted web-page retrieval, not full-web search, unrestricted scraping or video analysis. Blocked/private pages remain unavailable.

The existing server `GEMINI_API_KEY` and `GEMINI_MODEL` are reused; the model/account must support URL Context. No Search-grounding billing, new search key or paid-tier activation is required by this implementation. [URL Context documentation](https://ai.google.dev/gemini-api/docs/url-context) and [current provider limits](https://ai.google.dev/gemini-api/docs/pricing) govern availability. Provider failures leave saved lessons unchanged and show a retryable error. Stored courses share the existing bounded account document, backup and owner-isolation rules.

Deploy the version-9 backend and frontend together. Version-8 and older clients must reload before syncing, preserving their pending changes rather than silently losing new course fields. IndexedDB and account documents migrate old curricula and progress. See [the implementation plan](COURSE_IMPLEMENTATION_PLAN.md) for acceptance checks.

## Recover from “426 Upgrade Required”

This response means the browser app and API use different sync protocols. Sync is rejected before accepting queued commands; keep browser storage and account data intact. Save open form drafts, then use **Update and reload** in the recovery panel (or **Reload and update** in the footer of older versions). If the older app has no visible update action, close all Growth OS tabs and the installed PWA, then reopen online; on desktop try a hard refresh. Avoid signing out or clearing site data while unsynced changes remain.

The recovery panel pauses automatic sync retries, checks/activates the existing service worker and reloads only after the user's explicit action. **Retry sync** checks compatibility again without deleting local data. If the API reports an older protocol than the frontend, the panel explains that the matching backend needs deployment rather than repeatedly reloading. The public health endpoint reports the API protocol; the current frontend and backend must both use version 9. This change adds no storage migration.

## Install on your phone

Open the site directly in Chrome on Android (outside private browsing or another app), then tap **Install app** on the welcome screen or app footer. If Chrome does not offer its prompt, use **⋮ → Install and create shortcut → Install**; older versions may say **Add to Home screen**. See [Chrome's Android instructions](https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DAndroid). On iPhone/iPad, open in Safari and choose **Share → Add to Home Screen**. Browser eligibility and user approval control installation; the site cannot force it. See [browser installation guidance](https://web.dev/learn/pwa/installation-prompt).

Offline setup starts on the first visit, before sign-in or onboarding, after the initial page loads. Keep the site online until **Ready offline** appears. A failed download retries automatically with a 15-second to five-minute backoff, or on reconnect/return; slow in-progress downloads are not restarted. Existing cached assets are reused. The first visit still requires downloading the app; saved lessons and the app shell work offline afterwards, while videos, AI and sync require internet. No account/API responses or video streams are cached by the service worker.

## App updates on refresh

Opening or refreshing the app checks an existing service-worker registration before the workspace mounts. A ready update activates and reloads automatically once, with no second update-button click. Startup waits at most six seconds; failed or slow checks leave the cached app usable. An already downloaded update can also activate on an offline refresh without a network request. A session guard prevents reload loops. Reconnecting or returning to a visible tab also checks for updates, with checks spaced at least five minutes apart after a successful attempt. Failed preparation retries with backoff; nothing reloads a form already open in this tab. Updates do not clear IndexedDB, account sessions or queued commands.

An update becoming available while you are using the app shows **Update downloaded. Applies next time you open or refresh.** Other open tabs keep their drafts when one tab updates. Ordinary browser refresh still discards unsaved form input. The explicit sync-recovery update action remains available for protocol mismatches.

For the first rollout, an installed copy running the older prompt-based version may need its existing **Reload and update** action once to receive this behavior. Subsequent refreshes use the automatic startup flow. Publish a matching frontend/backend; browser tests do not replace hosted or physical-device verification.

## Current verification and setup status

The app includes video curricula, video search directly in Learn, a curated twenty-minute daily Zumba starter, cited answers from reviewed transcripts, and optional personal Drive video upload. See [the latest UI verification record](IMPLEMENTATION_PLAN.md#course-formats-and-creation-recovery--21-december-2026) for results and deployment limitations. The preceding routing correction passed build, lint, Worker/Vercel checks and 35 targeted API, learning and sync tests; the startup correction passed the full 170-test suite and 15 browser checks.

On 18 December 2026, live Supabase sign-in, session refresh, invalid-token rejection, YouTube discovery, cross-account resource/database isolation, a cited answer from synthetic imported test text, and seven-day Zumba curriculum generation/save/reload passed. Repeated curriculum saving created no duplicate tasks or rewards. The generated days were 15 minutes each, within the selected 20-minute maximum; videos remain optional. All temporary test accounts were removed. Gemini 3.1 Flash-Lite is configured locally after unavailable/overloaded model failures; provider output now has explicit daily video/practice bounds. These checks used the local backend connected to real providers. The first inspected Vercel deployment lacked Supabase configuration; a later deployment reached Auth but its API failed at startup. The latest local API correction still needs deployment and verification. Live signup with confirmation disabled, Drive consent/upload, and physical-phone checks remain open.

## Account entry and custom plan lengths

The welcome screen offers Sign in, Create account, or an explicit Continue as guest choice. Guest headers say “Guest · Sign in”; creating a local profile does not create an account. Find videos opens a full-page sign-in form for guests. Signed-in users can use Account → Sign out of this device; sign-out clears that account’s local data and returns to welcome without opening the guest home automatically. Guest progress remains separate.

Account entry uses full-page sign-in and signup forms, with inline validation, Show/Hide password controls, and signup password confirmation. Per the owner's preference, the app does not offer password-reset email, magic-link, or confirmation-resend actions. Email is used as a login identifier. Keep your password safe; a lost password requires help from the project owner.

**Required Supabase setting:** Authentication → Sign In / Providers → Email → turn **Confirm Email off**, then save. See [Supabase's configuration guide](https://supabase.com/docs/guides/auth/general-configuration). The app checks `/auth/v1/settings` before signup and submits only when `mailer_autoconfirm` and the email provider are enabled and signup is not disabled. An unavailable or incompatible setting blocks signup before submitting an email/password. With auto-confirm enabled, signup returns a session immediately. This frontend check is a configuration guard; authorization still uses authenticated user IDs and RLS. Email addresses are not proof of ownership with this setting.

No project-management credential is available here, and the live settings check could not reach the project. The hosted setting therefore remains unverified. Previously unconfirmed accounts may still need owner assistance. Existing recovery links can still open the password-update form, but the app sends no new recovery emails. No SMTP setup is required for the requested signup/sign-in flow.

Number of days accepts any whole number from 1 to 30. One-day sessions and one-time searches remain available without saving a curriculum. Longer AI plans use bounded output (up to 14,000 tokens / 128 KiB), a 35-second provider timeout and the same daily request allowance. Source, citation, prerequisite and daily-time checks remain required. Curated Zumba remains a seven-day starter. Live 30-day provider generation has not yet been verified.

The published `/api/health` returned HTTP 404 on 18 December 2026. Deploy the matching frontend/API with the production environment configured before testing live discovery. This local change does not publish automatically.

## Setup checklist for this version

You can use the new companion, colors, and automatic **in-app** activity without creating any service accounts.

1. **Run the app:** use the commands below, open the preview, and complete onboarding. On Today choose **Enable automatic tracking** once. It resumes on later visits; there is no focus timer to start.
2. **Choose privacy settings:** Settings → Comfort and privacy → Tracking exclusions → exclude any screens you do not want counted. Preferences are excluded by default. Excluding Learn also disables video playback estimates. Guest summaries stay on this device; signed-in summaries synchronize.
3. **Track other desktop apps, optionally:** follow [Desktop collection setup](#desktop-collection-setup). ActivityWatch collects automatically on your computer, but transfer into Growth OS currently requires an import. There is no live desktop connection in this release.
4. **Use live AI and account sync:** follow [Connect accounts and live AI](#connect-accounts-and-live-ai). You need a Supabase project, a Google AI Studio API key, and a local or hosted Cloudflare Worker. Guest use and offline templates do not need these.
5. **Add YouTube search, optionally:** enable YouTube Data API v3 in a Google Cloud project and set the Worker’s `YOUTUBE_API_KEY`. Pasted YouTube and TikTok links need no API key. TikTok account linking and watch history are not implemented.
6. **Connect the hosted version:** for the existing site, follow [Vercel setup](#vercel-setup) to deploy frontend and API together. For Cloudflare hosting, deploy the protocol-9 Worker before its matching frontend. Verify the deployed services before inviting other users.

The frontend is organized around one next step and a living companion garden. Today has a direct, self-reported completion action, a simple daily checklist, and optional activity estimates below. Tap the companion to greet it, switch its scene between moonlight and daylight, or complete an eligible activity to see a local celebration. These interactions work without AI; greetings and scene changes award nothing.

Learn has separate Practice and searchable Library views; unsaved resource notes survive searching and switching between these views. Progress separates Journey, Your home, and Activity. Settings opens one group of controls at a time as needed, and onboarding has two steps with a working Back action. New workspaces default to dark mode; saved appearance preferences, enlarged text, reduced motion, and offline data remain supported.

The visual style uses an ink background, oversized rounded typography, lime action cards, and coral/lilac artwork. Today pairs a bold invitation and one featured habit with a large living garden. Habit cards let users choose their next action without earning rewards; validated XP changes trigger companion celebration, with confetti hidden for reduced motion. Nunito is served locally and cached for offline use; its license is in [public/fonts/OFL-Nunito.txt](public/fonts/OFL-Nunito.txt).

## Video library and local transcripts

Learn → Library now detects duplicate YouTube/TikTok video IDs, lets you assign a named collection to each resource, and filters by collection or title/notes. Existing resource IDs, notes, and any earlier duplicates are preserved. Each resource shows whether it has local text; a playable link alone does not supply a transcript.

Open **Transcript and local search → Add transcript** to paste text or import UTF-8 `.txt`, `.srt`, or `.vtt` files. Preview the text and confirm you may use it before saving. Imports retain the original text, language, source name, import date, and cue timing. Bounds: 256 KiB per input, 40,000 readable characters, 1,000 cues/paragraphs, and 50 sources / 2 MB of raw source text per workspace. Invalid or reversed timestamps are rejected. Imported timing is not verified against the video. Local word search supports Unicode, including Amharic; timed YouTube matches link to the supplied moment, while TikTok matches open the original video. This is local text search, not an AI answer or semantic search.

**Transcripts stay on this device, including for signed-in users.** They are separate from synchronized state. Only excerpts you explicitly review and approve in Learn can be sent for AI; ordinary sync and the existing topic assistant do not send transcripts. Export before signing out: sign-out clears that account’s local transcripts. Backup version 2 includes source text, and older version-1 backups remain restorable into the guest workspace. Backup imports are validated before replacing data and are limited to 12 MB. Transcript replacement uses revision checks across tabs; rejected replacements retain the open draft. Removing a video clears its transcript. If a duplicate link is rejected during sync, its unlinked transcript remains available for download and backup in Library.

State, IndexedDB, and sync protocol are now **9**. Deploy the updated Worker before the frontend; protocol-1–8 clients must update before syncing. Versions 1–8 migrate without changing rewards, notes, or history. Backup v2 preserves originals and curricula and restores older backups. This feature uses the existing document/CAS tables; an unconfigured project still needs [the base migration](supabase/migrations/202610130001_growth.sql).

## Daily video learning

Open **Learn → Videos**, type a topic or describe the video you want, and press **Search**. Results are playable videos with thumbnails and runtimes, directly in the tab. Search uses your prompt without adding “beginner tutorial” or requiring curriculum settings. Each request retrieves up to 12 public, embeddable YouTube videos; **Show more videos** loads another page, up to 48 displayed results. Filtering can leave fewer playable results. Each page uses the existing search allowance; search does not call AI.

**Create a curriculum** is optional after searching. It preselects the first three available results for review (not an AI recommendation); change or remove them, up to five total. Daily minutes and 1–30 days appear beside the selected sources and **Generate course** action, before the video grid. Level/language and movement settings are expandable. Review the sources, enable **Use selected sources with AI**, generate, then choose **Save course** after reviewing the draft. Provider errors appear above the form and preserve the selection for retry. Saved drafts offer **Open course**. **Just watch videos** hides these controls and keeps the search results. Changing plan settings keeps your videos and selection. Source metadata is rechecked before generation; metadata is not visual analysis.

Scrolling plays one mostly visible preview muted. Moving the mouse can choose another visible card on desktop. Leaving view, hiding the app, going offline or leaving Videos removes the player. **Autoplay previews** can be switched off; reduced-motion and data-saving preferences disable it initially. Tap a thumbnail to play manually, and use provider controls for sound. Browsers may require a tap. Watching creates no curriculum, progress records or rewards. Original provider links remain available for blocked embeds. Thumbnails use `i.ytimg.com` and players use `youtube-nocookie.com`; video streams are not cached offline. After deployment, use **Reload and update** if an installed app or old tab still shows the previous UI.

**More learning options → Try curated Zumba starter** works as a guest and offline: review/edit its seven-day, twenty-minute schedule, then save. Source descriptions were checked on 18 December 2026; this is a curated plan, not an AI response. Playback requires connectivity. See [the source notes](ZUMBA_20_MIN_PLAN.md). **More learning options → Use saved transcripts** opens the optional transcript workflow; choose up to five saved YouTube/TikTok sources for a plan or cited question. Imported text is not verified captions; local retrieval is bounded word search, not video understanding. Courses and Library remain separate views. Individual tasks and chess are under **Courses → Individual practice & tools**.

**Learn → Courses** groups each saved curriculum into one course card. Start or continue a course to see an ordered outline and one active lesson step: an embedded video or reading/practice. Desktop shows the outline beside the content; phones have a **Course outline** toggle. **Previous/Next** moves between steps without marking practice complete. Reading-only lessons omit video steps. Saved progress and reflections retain their existing IDs, and Continue resumes the first unpracticed lesson. Earlier curricula use their existing instructions as reading; they are not silently regenerated. New AI drafts request a brief source-supported explanation followed by practice. Course videos use the provider player inside the app; provider restrictions can still block embedding. Reading and practice work offline; video playback needs connectivity. Course options include archiving, with archived courses still accessible.

Use the trash icon on a course card or in its classroom to delete the course, saved lesson material and linked practice tasks. Individual tasks have a trash icon under **Individual practice & tools**. Confirm inline with **Delete**, or choose **Cancel**. Library videos and earned rewards/history remain. Offline deletions are saved locally and queued for account sync; publish the matching backend and frontend so the new deletion commands are accepted. No database migration is required for deletion.

AI requests send at most eight passages / 12,000 characters, use the existing shared daily allowance and concurrency lease, and have no automatic provider retries. The Worker validates source ownership, exact citation quotations, lesson ordering, prerequisites, and daily minutes. Unsupported visual questions should abstain; valid quotations do not establish that every model inference is correct. Closing cancels requests; source/account changes invalidate dependent results. Review before saving. Saving creates one curriculum and its practice tasks atomically, with stable identities and no rewards. Repeated saves cannot recreate completed tasks or rewards. Archiving hides the grouping while retaining practice history. Raw evidence and quotation text are excluded from synced curricula; reviewed practice instructions are retained.

A one-time search requires no plan, collection, transcript or AI-sharing consent. Only explicit generation and saving create a curriculum. Choose one day for a single planned session.

Routes: authenticated `POST /learning/discover`, `/learning/plan`, `/learning/ask`. Raw transcripts remain local. Cloud indexing, automatic caption ingestion, TikTok creator API integration, and visual video analysis remain outside this delivery. [VIDEO_RAG_DESIGN.md](VIDEO_RAG_DESIGN.md) records the design and differences from this first implementation.

## Upload your own videos to Google Drive

Open **Learn → Library → Save a video file to Google Drive**. Connect the Google account that should own the upload, select a local video up to 250 MB, confirm you own it or have permission to store it, then upload. The file goes directly from the browser to that person's Drive; it does not consume this app's backend storage. The app creates no public sharing permission. Files use the Google account's available storage and quotas; availability is not unlimited or guaranteed by this app's free tier.

This optional connector uses Google's [browser token flow](https://developers.google.com/identity/oauth2/web/guides/use-token-model), the narrow [drive.file scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), and [resumable uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads). Tokens and upload sessions stay in memory, separate from Supabase, backups, and account sync. Retry within the open panel resumes the same file identity, including after a lost completion response. Closing or switching workspaces cancels work and clears local credentials; check Drive before starting a new upload. Disconnect revokes authorization; completed files remain in Drive. Google authorization is separate from Growth OS sign-in. Manage deletion and sharing in Drive. This does not download YouTube/TikTok streams, transcribe uploaded files, or add Drive files to RAG automatically.

Owner setup: enable Google Drive API in your Google Cloud project, configure the OAuth consent screen and `drive.file` scope, create an OAuth **Web application** client, and register exact local/published JavaScript origins. Set its public ID as `VITE_GOOGLE_DRIVE_CLIENT_ID` in `.env.local` and your hosting build environment, then rebuild. No Google client secret belongs in the frontend. For personal testing, add your Google account as a test user; other people need access under the consent app's audience/publishing settings. Consult Google's [OAuth setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) before opening it to others. `public/_headers` permits the required Google Identity script/frame/style and API connections and uses `same-origin-allow-popups` for the authorization dialog. Ensure your host actually serves these headers; Vite preview does not emulate hosting header rules. A public OAuth client ID is now saved locally; the hosted origin, consent audience, and real upload still need verification.

## Guided chess lessons

Open **Learn → Courses → Individual practice & tools → Learn chess**, choose Beginner, Some basics, or Intermediate, and allow 5, 10, or 15 minutes. The flow offers one concept: rook movement, bishop diagonals, or a knight fork. Choose an optional short lesson, try the local board exercise, explicitly save your practice completion, then save a small follow-up in Learn → Courses → Individual practice & tools. This is a set of three curated exercises, not a chess engine or a complete course. Movement rules reference the [FIDE Laws of Chess](https://handbook.fide.com/chapter/e012023).

Connected search uses the existing authenticated `/youtube/search` route with optional `maxSeconds` (60–239). It applies [YouTube’s short-video filter](https://developers.google.com/youtube/data/reference/rest/v3/search/list#videoDuration), then verifies actual duration and public/processed/embeddable metadata with [videos.list](https://developers.google.com/youtube/data/reference/rest/v3/videos/list). A five-minute session allows up to two minutes of video; ten/fifteen-minute sessions allow up to 3:59, leaving practice time. Results include verified runtimes, but search relevance is not a teaching-quality review. There are at most five candidates, no automatic retries, and the existing per-user/global search limits remain. Metadata and duration-specific cache entries last at most a day. An older backend without runtime metadata produces an explicit error; deploy the updated Worker before the frontend. The chess flow itself added no migration; use the current protocol-9 Worker/frontend pair.

Guests and offline users can practice without a video. A pasted YouTube link is labeled **length not verified**. Videos require connectivity; opening a player shares information with YouTube. Curated practice is labeled **Offline template**, uses the topic rather than video content, and makes no AI request. Fixed exercise identities preserve unfinished/completed practice across reloads and prevent repeated opening or completion from awarding again. Follow-up saving earns nothing. A video saved before a failed practice save remains in Library; retrying is safe. To resume, reopen Learn chess and choose the same level. Existing tasks retain their original practice-time estimate.

Validation: build, lint, Worker types, all 103 unit/database/backend tests, and 22 production-preview browser checks pass. These include offline resume, keyboard practice, duplicate-reward protection, saved follow-ups, short-search metadata and simulated authenticated search. Live YouTube/search availability still requires the backend setup described below; no new deployment or live integration verification was performed.

## The daily return loop

After the scheduled habits are complete, Today gives you a stopping point and a **See my next visit** action. The preview comes from your existing habit schedule: tomorrow when something is due, or the next scheduled day after a break. Archived habits are excluded. The next visit becomes actionable when its local calendar day arrives; the screen refreshes after sleep or midnight. Choosing a different featured habit applies to the current day.

The companion shows the next garden change and progress toward its existing milestone. Different completed days count even with breaks between them. Returning after a gap keeps earned progress and offers a gentle restart. Progress → Journey includes a seven-day reflection of rewarded habits, practice tasks, and goals, with days without records labeled honestly. These views work from saved data offline and add no rewards, tracking, AI calls, or sync protocol changes. They do not measure app visits or prove retention.

A five-person, seven-day pilot and explicit decision thresholds are recorded in [the implementation plan](IMPLEMENTATION_PLAN.md#current-iteration-a-reason-to-return). Build, lint, Worker types, and all 90 unit/database/backend tests pass. Eighteen initial production-preview browser checks passed; all eight daily-loop checks passed after the final habit-selection fix. The pilot still requires real participants; no user-retention result has been established. Physical-device and live-service release checks remain open.

## Interactive frontend redesign verification

Build, lint, and 25 targeted domain/companion tests pass. All 30 existing production-preview browser journeys passed; the four new interaction checks passed after fixing onboarding Back navigation and correcting test synchronization. Checks cover keyboard/touch greetings, scene lighting, one-time hero completion, habit/goal dialogs, search and unsaved-note preservation, and expanded settings at 320 px with enlarged text. All four main screens were checked from 320 to 1440 px, and desktop/phone screenshots were reviewed. Reduced motion, offline restart, rewards, account recovery, and imports retain regression coverage.

The subsequent warmth refinement passed build, lint, and 10 targeted production-preview browser checks covering responsive layouts, saved appearance, enlarged text, companion interactions, library state, settings, and guest/offline progress. Desktop and phone screenshots were reviewed in addition to the browser checks.

The subsequent energy redesign passed build, lint, and all 12 targeted production-preview browser checks. These include choosing a habit without rewards, completing the chosen habit, persisted XP after reload, reduced-motion celebration, existing companion actions, responsive layouts, enlarged text, library drafts, and offline guest progress. Desktop and phone screenshots were reviewed; no runtime errors occurred during the visual walkthrough.

The main bundle is about 711 kB minified and still triggers Vite’s size warning (total precached assets are about 879 KiB, including the local font). Physical-device performance and live-provider verification remain open. This redesign was built and previewed locally, not deployed.

## October 22 verification

Build, lint, Worker type checks, 72 unit/database/backend tests, and 30 production-preview browser journeys pass. After the final provider-account guard and cancellation cleanup, all six affected browser journeys passed again. Tests cover the new schedule/recovery/import/lifestyle flows and account isolation regressions. The browser build contains none of the configured private provider keys. The main bundle is about 585 kB minified and still triggers Vite's size warning; physical-device performance is not yet measured.

Historical setup blockers in this iteration have since changed; see [Current verification and setup status](#current-verification-and-setup-status). Browser fixtures do not replace live provider or physical-device verification.

## Frontend structure

[The frontend implementation plan](FRONTEND_IMPLEMENTATION_PLAN.md) records the review, acceptance checks and remaining work candidates.

- `src/App.tsx` selects account-entry screens and the active tab. `src/app/AppShell.tsx` owns shared navigation/layout; `AppAlerts.tsx` and `useAppEffects.ts` own notices and browser appearance effects.
- `src/app/useGrowth.ts` coordinates the account and domain commands. `useWorkspace.ts` observes the active owner's data; `useAccountSync.ts` owns sync scheduling and protocol recovery. `src/data/observations.ts` owns cancellable database subscriptions and consistent document/outbox snapshots.
- `src/features/Learn.tsx` coordinates learning views. `src/features/learn/` holds the library, resource editor, save dialog, personal practice, pure selectors and local-transcript hook. Editors stay mounted across learning views/filters to preserve drafts; hidden video players unmount. Chess and Drive upload load when opened.
- `src/domain/` owns validated business rules; `src/data/` owns local persistence; `src/services/` owns external integrations. Lint rules prevent reverse imports from these layers into UI. Keep feature-only selectors beside their feature and pass focused props to new components where practical.

The frontend build enforces TypeScript strict mode. Effect dependencies are checked in the app orchestration and extracted Learn modules. Existing features can continue using the compatible `GrowthController`; loaded feature entry points use `ReadyGrowthController` after the app's loading gate. Account changes reset mounted feature state, and stale asynchronous results must be ignored. No render, selector, animation or navigation action issues rewards.

## Run locally

Requires Node.js 22 or later.

```bash
npm install
npm run dev
```

For the installable offline app, use the production build:

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Open http://localhost:4173. Visit once online before testing offline. Installation depends on browser support; Chromium displays an install action when eligible. An HTTPS deployment is required outside localhost.

## What works without service credentials

- Guest onboarding, a named companion, daily habits, goals, and independent practice tasks.
- XP progression and a transactional coin wallet; purchase and equip three virtual habitats.
- Full-body animal and plant scenes, five persistent story milestones, local reactions, reduced motion, warm light/dark themes, and a larger-text preference. Habits, practice, and goals improve the companion’s world automatically; there is no feeding duty.
- Opt-in automatic activity by observed screen, with pause/exclusions and no timer start. Previously saved focus sessions remain available as historical records; unfinished sessions have pause/resume/finish/cancel recovery controls on Today.
- Saved YouTube/TikTok links with official embeds, notes, and original-provider links.
- Reviewed, editable practice plans with resource links, instructions, estimated minutes, completion criteria, and reflections. Saving a plan is atomic; templates are explicitly labeled.
- Offline progress, backup export/restore, storage persistence request, and automatic updates on refresh.
- Today / 7-day / 30-day reports separating focus, visible app activity, optional embedded playback estimates, and reviewed desktop imports.
- Habit schedules and archived-habit recovery under Today → Manage habit schedules; restoring a habit preserves its reward identity.
- Reviewed JSON/CSV imports, ActivityWatch AFK filtering, app exclusions and category selection.
- Optional manual meal notes, curated shiro/misir wot/gomen preparation instructions, and a personal fasting preference. No fasting-calendar, camera/voice recognition, or nutritional-analysis claims.

Coins are game currency only. They cannot be purchased, withdrawn, transferred, or exchanged for money. Rewards recognize self-reported practice and milestones; they are not proof of attention. Video playback and social engagement never issue rewards.

## Connect accounts and live AI

### Finish this workspace’s setup

Current configuration and live-test results are recorded in [Current verification and setup status](#current-verification-and-setup-status). The earlier public-key/server-key mismatch and missing database prerequisites have been resolved; the final end-to-end check remains incomplete.

The supplied root `.env` used custom names. Its values have been copied into ignored local files using the mapping below; the original file was preserved. Edit the canonical destination files for future key changes. Private provider keys belong only in `worker/.dev.vars`, never in a `VITE_*` variable.

| Original name | Canonical destination |
| --- | --- |
| `supabse_pr_url` | `.env.local`: `VITE_SUPABASE_URL`; `worker/.dev.vars`: `SUPABASE_URL` |
| `supabse_publisher_key` | `.env.local`: `VITE_SUPABASE_ANON_KEY` (supports the public publishable key) |
| `gemeni_api` | `worker/.dev.vars`: `GEMINI_API_KEY` |
| `youtube_api_key` | `worker/.dev.vars`: `YOUTUBE_API_KEY` |

Read-only checks on October 15, 2026 succeeded for Supabase Auth settings, Gemini model metadata (`gemini-2.5-flash`, including `generateContent` support), and a YouTube video lookup. This does not verify generation quota, signed-in AI/search, or account sync. The Growth table lookup returned `404 / PGRST205`, and no backend service-role key was configured.

To finish:

1. In Supabase **Project Settings → API Keys**, copy a server-only secret key (`sb_secret_…`) or the legacy `service_role` JWT into `SUPABASE_SERVICE_ROLE_KEY` in `worker/.dev.vars`. Both formats are supported. Keep it out of the frontend and chat; the public publishable key is not a replacement. See [Supabase key types](https://supabase.com/docs/guides/getting-started/api-keys).
2. In the same project’s **SQL Editor**, run the complete [`202610130001_growth.sql`](supabase/migrations/202610130001_growth.sql) migration once, or apply it through your migration workflow. It creates the tables, owner access rules, sync commit function, and AI budget functions.
3. Enable email/password Auth and set its Site URL to `http://localhost:4173`. Run `npm run worker:dev` in one terminal; run `npm run build` then `npm run preview -- --host 127.0.0.1 --port 4173` in another. Open **http://localhost:4173**. The frontend API URL and Worker allowed origin are configured for this local pairing.
4. Sign up/sign in through Settings, verify sync, then test an AI draft and YouTube search. Review AI drafts before saving them. Provider metadata success alone is not an end-to-end connection test.

Replace the Gemini and YouTube keys shared in chat before public deployment; update the canonical Worker file and restart the Worker. [Google’s key-management guidance](https://ai.google.dev/gemini-api/docs/api-key) describes replacement and revocation. No credentials or project-specific key values are stored in this documentation.

### Check saved service configuration

The original missing-key and database blockers have been resolved locally. See the current verification record above; Vercel requires its own environment configuration.

Run `npm run check:services` after saving `.env.local` and `worker/.dev.vars`. It reads those canonical files and prints only status labels and setup instructions. It checks public Auth settings, server-key format, required table access without requesting records, RPC metadata where available, Gemini model metadata, and a YouTube public lookup. A blocked prerequisite produces a nonzero exit status. It sends no email, creates no account, makes no AI generation request, applies no migration, and deploys nothing. Passing metadata checks do not prove real sign-in, generation quotas, synchronization, or playback.

If you keep credentials under custom names in root `.env`, copy the role key into the canonical Worker file after saving it. Root `.env` is not automatically loaded by Wrangler. Supabase server-secret keys go only in `apikey`; legacy service-role JWTs also use Bearer authorization. User authentication always uses the signed-in user's own access token, independently of the server key. See [Supabase's key migration guide](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).

The role/secret key provides application data access; it does not supply a SQL-editor or database-management session. Apply the existing migration in the SQL Editor, or configure a database/management connection for an automated migration. See [database migrations](https://supabase.com/docs/guides/deployment/database-migrations).

### Run the live integration check

See [Current verification and setup status](#current-verification-and-setup-status) for the latest results. The live checks remain separate from fixture tests; a successful configuration check does not establish a working end-to-end AI flow.

After `npm run check:services` has no blocked prerequisites, start the matching Worker with `npm run worker:dev` and run `npm run test:live`. It reads `.env.local` and `worker/.dev.vars`; `LIVE_APP_ORIGIN` can override the default `http://localhost:4173` origin when testing your configured HTTPS deployment. It does not deploy or apply migrations.

This is an explicit live test, separate from `npm test`: it creates two uniquely tagged temporary accounts, auto-confirms them through the Admin API without sending email, signs in, verifies two independent sessions of one account, duplicate-reward protection, concurrent spending, two-account isolation, denied direct writes/RPC access, and notes conflicts. It requests at most one AI draft through the authenticated Worker and one YouTube search when configured. Those calls consume the normal application/provider quotas; the runner does not enable billing, raise limits, retry generation, or contact other people. It uses a generic practice topic and temporary test data only. Account creation uses Supabase's [server-side Admin API](https://supabase.com/docs/reference/javascript/auth-admin-createuser).

The runner verifies deletion and removes only accounts it created. Cleanup also runs after ordinary failures. `CLEANUP REQUIRED` lists an exact temporary account ID when cleanup fails; `CHECK CREATION` identifies the unique `growth_verification` marker if a creation response was lost. If the process is forcibly stopped, inspect Supabase Auth for that run marker and remove only those test accounts. No credential or password is printed or persisted by the runner. Quota counters may remain until their normal expiry.

A successful run establishes server/API behavior for this configuration, not real email recovery, actual video playback, browser offline conflict handling on two physical devices, deployment readiness, or phone installation/performance. Those release checks remain separate. The runner's isolated fixture tests are also not evidence of live connectivity.

### General service setup

The source includes the shared backend, Vercel API adapter, account UI, sync client, and database migration. Local and hosting environment variables are separate. Do not place server secrets in browser variables.

1. Create a Supabase project on an appropriate plan. Apply `supabase/migrations/202610130001_growth.sql` using the Supabase SQL editor or your migration workflow.
2. Enable email/password authentication and turn Confirm Email off for the requested signup flow without email delivery. Set allowed application URLs. Review the provider's current free limits before public use.
3. Copy `.env.example` to `.env.local`. Set the public project URL, public anon/publishable-compatible API key, and Worker URL:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
VITE_API_URL=http://localhost:8787
```

4. Copy `worker/.dev.vars.example` to `worker/.dev.vars` for local Worker development. Set `SUPABASE_URL`, the **server-only** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and a currently supported `GEMINI_MODEL`. The example model is configurable, not a promise of availability or free quota.
5. Run `npm run worker:dev`. The Worker allows the exact origin configured as `ALLOWED_ORIGIN` in `worker/wrangler.jsonc`; the default is http://localhost:4173. Change it to http://localhost:5173 if using Vite development instead.
6. Restart/rebuild the frontend after changing its environment. Create an account in Settings. An account has a separate workspace; the first connected load downloads existing data before offering onboarding.
7. Ask the assistant for a next step, learning outline, or encouragement. The submitted topic, available time, and assistance type are sent. For a resource-linked assignment, the Worker verifies account ownership and adds the resource title. Notes are excluded unless the user selects and reviews an excerpt in the form. A title or URL does not mean the AI has watched the video. Suggestions require review before becoming practice assignments.

Before choosing the model, create your key in [Google AI Studio](https://ai.google.dev/gemini-api/docs/api-key), check [regional eligibility](https://ai.google.dev/gemini-api/docs/available-regions), and compare the model’s current [pricing and data-use terms](https://ai.google.dev/gemini-api/docs/pricing). Ethiopia is currently listed as supported, but account eligibility and actual quotas still need verification. Choose a model available to your project that supports `generateContent` and structured JSON. Do not treat the example model name as a verified connection.

For an exact local setup, keep both `ALLOWED_ORIGIN` and Supabase’s Auth Site URL set to `http://localhost:4173`, then run the Worker in one terminal and the production preview in another:

```bash
npm run worker:dev
```

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Visit **http://localhost:4173**, not a different hostname or port. Configure allowed authentication URLs following [Supabase’s redirect guidance](https://supabase.com/docs/guides/auth/redirect-urls). Open `http://localhost:8787/health` to check configuration and `protocol: 6`; flags report configuration shape (including rejecting a public key used as the server secret), not proven connectivity. Then sign in, wait for sync, request a real draft with **Ask AI**, review/save one task, and reload. Check a second signed-in device before relying on sync. If using resource context, sync the saved resource before requesting its assignment.

Existing users can choose **Sign in** on the welcome screen without creating guest data. Signup uses an email address and password, with Supabase Confirm Email disabled. The app exposes no password-reset email action; existing recovery links remain supported for compatibility. Account authorization uses authenticated user IDs, not email verification.

The assistant validates structured output, disallows generated resource URLs, bounds output tokens, times out provider calls, and cannot mutate coins or progress. Daily budgets default to 10 requests per user and 100 globally. One AI request per user and four globally may run simultaneously, with expiring database leases. These application limits may still exceed a provider's current free allowance; reduce them to fit the account. Failed provider attempts still consume a reserved daily request. There are no automatic provider retries or paid overage enrollment.

Refresh now retains the current tab, Learn/Progress view and course lesson through a validated URL fragment. Authentication callback fragments are left intact; sign-out resets navigation. The keyboard skip link moves focus without changing the route.

In a topic-first course, open **Adjust course**, choose a module, enter feedback and select **Preview update** after allowing AI to use it. Review the before/after titles and objectives, then **Apply update**, **Edit feedback**, or **Discard update**. Only lessons without saved material, an attached video or a practice task can change. Existing sources, pace, formats, saved lessons, reflections and rewards are preserved. Updated objectives guide later lesson writing; this revises the outline rather than rewriting saved teaching material. Each module proposal uses one AI request, with repeat-result reuse while the server cache is warm. Feedback and its review draft stay in owner-scoped session storage for up to 24 hours and are cleared on sign-out or invalidation; feedback is sent only when explicitly approved, and private reflections are excluded. Course changes in another tab/device invalidate stale proposals. Publish the frontend and API together for the new `/learning/revise` route and `course.revise` sync command; no database migration is required.

To stretch free AI usage, start with a seven-day outline (one AI request); a 90-day outline needs six. Written lessons use two requests only when requested: source research, then writing. Completed outline modules and reviewed drafts survive refresh in the same browser tab for up to 24 hours; up to six unsaved lesson drafts are retained for review. They remain separate from saved/synced courses and are cleared on sign-out. Saving/deleting a course or changing sources prunes applicable lesson drafts. Save reviewed lessons for offline use.

The server reuses validated outlines, lesson drafts and successful research for 30 minutes, scoped to the account, model and relevant inputs. Retrying a failed writing step can reuse its research; reopening a returned draft can avoid both calls. Duplicate in-flight requests share work. These bounded caches and provider cooldowns are **best-effort within a warm server instance**, so a cold start can require another request. Limits and ownership checks remain enforced; no credentials, provider quotas or billing settings were changed. Errors distinguish the app's daily cap from Gemini's rate/daily/zero-quota responses. Check the project's actual [Gemini limits in AI Studio](https://ai.google.dev/gemini-api/docs/rate-limits): limits vary by model/project, and short-term limits can be reached before a daily allowance is spent.

Recent video searches are kept separately for six hours in the same browser tab (16 pages maximum), without automatic refetching on refresh or return. Discovery also has a one-hour account-scoped warm-server cache. These caches do not use Gemini, cache video streams, bypass authentication or replace fresh source validation before AI generation. Closing the tab, signing out, expiration or unavailable storage can remove cached results.

The fallback is explicitly labeled **Offline template**. A configured but unavailable provider does not silently pretend a template was generated by AI.

## YouTube and TikTok

Known video links do not require a Data API key. Video playback always requires connectivity and may be unavailable if a provider blocks embedding, removes a video, or restricts it regionally.

For optional YouTube discovery: create/select a Google Cloud project, enable **YouTube Data API v3**, create an API key, restrict it to that API, then add `YOUTUBE_API_KEY` to Worker secrets. Follow the [official API setup](https://developers.google.com/youtube/v3/getting-started). Public discovery here uses an API key, not learner OAuth. After restarting/deploying the Worker, sign in and test a search in Learn. Browser-referrer restrictions do not suit this server-side Worker; choose restrictions appropriate to your backend deployment. Discovery returns at most five verified video links per request, with application caps of five searches per user and 80 globally per day. Results are cached in the Worker for at most one day. Quota failures leave manual link saving available.

TikTok currently uses official video embeds; no TikTok developer account is needed for pasted links. Its [Display API](https://developers.tiktok.com/docs/en/display-api-overview) is for approved creator profile/video access and is not a personal watch-history integration. Full `tiktok.com/@creator/video/…` links are accepted; open short links on TikTok first. There is no TikTok login, creator Display API integration, personalized feed, or general watch-history access.

## Companion and saved-data updates

Five one-time milestones now improve the world: the first eligible habit, habit completions on three distinct days (no consecutive streak required), first independent practice, three distinct independent practice completions, and first completed goal. Each has its own story moment and scene change. These unlocks add no coin awards or spending requirements. Existing XP and Growth Coin amounts remain unchanged.

State schema, IndexedDB, and sync protocol 9 migrate versions 1–8 automatically. Only milestones supported by saved reward evidence are reconstructed; balances, inventory, names, notes, transcripts and historical records are retained. Backup v2 accepts supported earlier state schemas and v1 backup envelopes; unknown future schemas fail without clearing data.

Deploy the protocol-9 Worker first, then publish the rebuilt frontend. Old frontends receive an update-required response; new frontends reject old Worker responses before acknowledging pending changes. Export before rollout and retain the matching frontend/Worker pair for rollback; do not downgrade storage. Earlier activity totals remain available with unknown screen categories; migration never guesses what you were doing.

## Account sync and privacy

- IndexedDB transactions serialize local mutations across tabs. Stable command IDs and reward occurrence keys prevent duplicate issuance.
- Pending account changes are uploaded in bounded batches. The backend validates commands using the same domain rules and commits them through a PostgreSQL compare-and-swap operation.
- Authenticated clients may read only their own cloud document. Direct writes, budget changes, and privileged RPCs are denied to ordinary users.
- Account purchases require an online server confirmation. Guest wallets remain local. Pending earnings can change after server reconciliation.
- Notes use revision checks. Conflicting drafts remain in the outbox and appear in Settings for copying/merging or explicit discard.
- Guest import brings over goals, habits, exercises, and resource links without migrating unverified XP, coins, or completion history. Guest notes remain in the guest workspace/export.
- Signing out of this device clears that account's local cache and pending queue after warning about unsynced changes. Global session revocation is also available; existing access tokens may last until expiry.
- Account deletion removes the auth account and associated progress. Offline devices can retain local copies until reconnection; clear those devices as well.
- Backups contain private data and should be stored securely. Restore is guest-only. Browser data clearing can erase unsynced progress.

The pilot uses one bounded JSON document per account, rather than separate relational tables for every feature. This makes transactional command validation and sync reviewable, but is **not** a high-volume event analytics design. Limits include 100 habits, 100 goals, 1,000 practice tasks, 500 resources, 2,000 focus sessions, 10,000 reward/activity occurrence keys, 20,000 command IDs, and a 2 MB cloud document. Export before reaching limits. Partition long histories into relational event/summary tables and implement retention before a large rollout.

## Screen time and imports

A PWA cannot enumerate other apps or automatically collect device-wide mobile screen time. After one opt-in, this app automatically estimates full minutes while visible, focused, and interacted with within the past two minutes. Each minute is grouped by the most observed screen: daily planning, learning/practice, reviewing progress, preferences, or assistant planning. A screen is context, not proof of what task you completed. There is no AI surveillance or automatic completion.

Progress provides Today / 7 days / 30 days, observed-screen and imported-application breakdowns, daily tables, and saved session/resource histories in the profile timezone. Counts use stable minute identities across tabs/devices; the first accepted context owns a shared minute. Backgrounding, inactivity, and sleep gaps reset partial observation. Partial minutes can be lost on reload or pause. Existing interval-based focus records still exclude their saved pauses. Older sessions lack interval detail and are explicitly grouped by completion date; they are not reconstructed as continuous activity.

With activity tracking enabled, official YouTube/TikTok player events support conservative visible-playback estimates inside this app. Pauses, hidden pages, long callback gaps, and detected seek jumps are excluded. Multiple player intervals are combined without double-counting overlapping wall time. Unsupported speed changes or blocked/missing events can undercount; no measurement is shown as unknown rather than zero. Closing/crashing a page can lose the last unsaved fragment (up to about 30 seconds). These estimates are not video completion or attention evidence and never award XP or coins. Provider playback/event availability still needs live verification on target devices.

Focus, visible activity, and playback can overlap and are never added into one total. The playback history is bounded to 5,000 intervals; export and clear recorded activity in Settings when needed. Clearing activity removes visible minutes, screen breakdowns, playback, and imports, but preserves focus sessions and rewards.

Settings accepts a maximum 2 MB JSON file containing 1–2,000 intervals from the last year:

```json
[
  {
    "id": "laptop-editor-20261013-0900",
    "device": "My laptop",
    "app": "Code editor",
    "start": 1791882000000,
    "end": 1791885600000,
    "category": "focus",
    "source": "imported"
  }
]
```

Categories are `focus`, `learning`, or `other`. Times are UTC milliseconds, and each interval must be positive and no longer than 24 hours. Stable IDs make repeat imports idempotent. The review dialog identifies whether approved summaries remain local or synchronize to an account.

ActivityWatch single-bucket exports, bucket maps, and `buckets` wrappers are supported. Window events use `currentwindow`. When `afkstatus` buckets have the same explicit hostname, only intersections with `not-afk` periods are kept; idle periods and unmeasured gaps are excluded, and explicit idle events override conflicting active events. Missing hostnames are never guessed. Without matching AFK data, window intervals can include idle time. Malformed matching AFK data rejects the import. At most 10,000 source events and 2,000 resulting intervals are accepted. The format follows ActivityWatch's [event model](https://docs.activitywatch.net/en/latest/buckets-and-events.html).

CSV uses the header `id,device,app,start,end,category`, with an optional `source` column whose value must be `imported`. Start/end may be UTC milliseconds or ISO timestamps with an explicit timezone. Quoted commas, escaped quotes, and quoted newlines are supported. The JSON size/date bounds also apply to CSV. Example:

```csv
id,device,app,start,end,category
laptop-editor-20261022,Laptop,Editor,2026-10-22T09:00:00Z,2026-10-22T09:30:00Z,learning
```

The review dialog lets you exclude apps and choose focus/learning/other categories. It shows newly added time after combining overlaps with saved imports. These choices apply only to this import, not future automatic filtering. Already saved IDs remain unchanged. To replace an earlier unfiltered import, export first and clear recorded activity before importing filtered data. Repeated IDs with conflicting content within a file are rejected. No imported time earns rewards. Progress keeps per-device totals separate from overlap-adjusted time across devices.

There is no automatic desktop connector yet. Never expose ActivityWatch's local server to the internet.

## Desktop collection setup

1. Download ActivityWatch for your desktop OS from its [official download page](https://activitywatch.net/downloads/). Install, start it, and enable autostart using the [platform instructions](https://docs.activitywatch.net/en/latest/getting-started.html). Keep it running in the background.
2. Open `http://localhost:5600` and confirm that the Activity view shows applications you actually used. Collection works without manually starting a task. On Linux, check your desktop session: the standard window watcher supports X11; Wayland needs a compatible watcher/distribution. Check the [official watcher compatibility list](https://docs.activitywatch.net/en/latest/watchers.html) before installing an alternative.
3. In ActivityWatch’s **Raw Data** screen, export the needed window-event bucket as JSON, or use a bucket-map export containing matching window and AFK buckets. The app accepts single-bucket exports, bucket maps, and the `buckets` wrapper. Use at most 2 MB and 2,000 intervals from the past year. [Export instructions](https://docs.activitywatch.net/en/latest/features/exporting-data.html).
4. In Growth OS go to **Settings → Optional desktop activity import → Choose activity JSON or CSV**. Review the device and interval count, then import. Progress shows application names and device totals with an imported-source label. Reimporting the same intervals does not double-count them.
5. Pause collection in ActivityWatch when needed. Clear Growth OS measurements with **Clear recorded activity**; this does not delete the original ActivityWatch database. Export a Growth OS backup to retain your summaries.

ActivityWatch itself can retain window titles and other details. Growth OS discards window titles and URLs before saving imported app names and intervals. Include matching AFK buckets to filter idle periods; window-only exports can include idle time. Unrelated bucket types are ignored. Keep ActivityWatch’s server on your own machine; do not expose port 5600 publicly or change its CORS policy to connect this website. Automatic secure transfer needs a separate connector that is not implemented here. Other mobile apps remain unavailable to the PWA.

## Validation

```bash
npm run build
npm run check:worker
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
```

Tests cover automatic observation, pause/exclusions, concurrent minute deduplication, ActivityWatch format/privacy validation, v1/v2/v3 storage migration, deterministic rewards, story migration/replay, atomic assignment saving, wallet transactions, timezone/DST boundaries, playback seek/visibility rules, notes conflicts, backup validation, account isolation, selected AI context, protocol compatibility, and PostgreSQL RLS/CAS/budgets using PGlite. Playback and password-recovery browser fixtures are simulated solely in tests; they do not establish live provider connectivity or real email delivery. Account-sync regressions also check token/owner mismatch, late responses after logout, and owner-scoped outbox acknowledgment. Browser tests run against the production preview in desktop Chromium and a Pixel 7 viewport. Android viewport emulation does not substitute for a real device test.

Tests do not call paid AI or video APIs. Live provider credentials, deployed database/auth configuration, real Android installation, Firefox/Edge, and actual provider playback need separate verification before calling the release production-ready.

## Vercel setup

The build includes `404.html` for [Vercel's custom missing-page handling](https://vercel.com/docs/routing/custom-404-pages). Keep unmatched routes as HTTP 404; do not add a catch-all rewrite to the app. The cached PWA shell also displays the missing-page screen for unknown paths, while `/` and root authentication callbacks open the app. Render/import failures offer Reload and Home without clearing local progress. After publishing, verify an unknown URL returns the custom page with HTTP 404 and `/api/health` still returns JSON; the local preview does not reproduce Vercel's HTTP status handling.

Lazy pages use native JS imports without speculative module preloads to avoid [WebKit's cached failed-preload issue](https://bugs.webkit.org/show_bug.cgi?id=270357). Initial HTML preloads and PWA precaching remain enabled; a first uncached tab visit may take an extra request round trip. Keep the offline failure/reconnect/reload browser test when changing this build option.

The frontend and the shared authenticated backend can now deploy together on Vercel. `api/[...path].ts` adapts single-segment API requests to the same backend used by the Cloudflare Worker. Explicit entries in `api/learning/` and `api/youtube/` expose nested discovery, plan, question and search routes through that same adapter; the standalone dynamic route does not catch nested paths. Authentication, owner checks, SQL budgets and validation are unchanged. A separate Worker deployment is optional with this setup. `vercel.json` applies the security headers (Vercel does not use `public/_headers`) and checks required configuration before building. The API uses `api/tsconfig.json` with NodeNext compilation and explicit `.js` imports throughout its shared dependency graph; browser bundler resolution alone cannot validate these Node imports.

On 19 December, the deployed health endpoint returned HTTP 200 with protocol 7, confirming the startup correction reached production. An unauthenticated POST to `/api/learning/discover` still returned Vercel's plain-text `NOT_FOUND`. The explicit nested entries fix that missing routing in source and need redeployment. After publishing, an unauthenticated POST with JSON to each nested route should return JSON HTTP 401, then a signed-in discovery request should reach the provider. No live provider search was performed during the routing check.

The later deployment inspected on 18 December returned plain-text HTTP 500 `FUNCTION_INVOCATION_FAILED` even for `/api/health`. Building the function locally with Vercel's Node builder reproduced `ERR_MODULE_NOT_FOUND` for `worker/index`. Corrected imports let that generated package return health HTTP 200. The correction still needs deployment and live verification. A separate read-only check confirmed that the current Supabase project permits email/password signup with auto-confirm enabled; no signup or email was sent during that check. A signup HTTP 422 needs its response error code to identify the cause.

The public deployment inspected on 18 December 2026 had no Supabase configuration in its browser bundle, which hid the old welcome-screen login button. The updated UI always offers **Sign in** and **Create account** before onboarding, and **Sign in** in the guest header. If Auth is unconfigured, it explains that accounts are unavailable. Guest use remains optional and local.

1. In Vercel → **i-growth-os → Settings → Environment Variables**, import the locally prepared `.env.vercel.local` for **Production**. This ignored file contains server credentials: keep it private, never commit it or paste it into chat. It includes only the allowlisted settings below, not the Google OAuth client secret.
2. In Supabase → **Authentication → URL Configuration**, set Site URL to `https://i-growth-os.vercel.app` and add `https://i-growth-os.vercel.app/` and `https://i-growth-os.vercel.app/?recovery=1` as allowed redirects. Keep any local development redirects you still use.
3. Deploy the updated source. Environment changes only take effect on a new deployment. `npm run check:api` checks types, emits the API with its Node configuration and loads each deployment entry in plain Node to exercise health, auth rejection, origin rejection, nested-route validation and successful sync with simulated storage. The Vercel build runs this check after the frontend build. It makes no live account or email requests.
4. Open `/api/health` on the deployed site: it should return JSON with protocol 9 and configured flags, not the app HTML. Then verify immediate signup, sign-in, sync, a YouTube search and reviewed AI generation on your phone. Health flags alone do not verify the services.

| Setting | Value/source |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Public values from `.env.local` |
| `VITE_API_URL` | `/api` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server values from `worker/.dev.vars` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server values from `worker/.dev.vars`; current local model is `gemini-3.1-flash-lite` |
| `YOUTUBE_API_KEY` | Server-only YouTube key |
| `ALLOWED_ORIGIN` | `https://i-growth-os.vercel.app` |
| `AI_USER_DAILY_LIMIT`, `AI_GLOBAL_DAILY_LIMIT` | `10`, `100` |
| `VITE_GOOGLE_DRIVE_CLIENT_ID` | Optional public OAuth Web client ID |

Only the public values have a `VITE_` prefix. The private environment file was not uploaded by this agent. Google Drive also requires `https://i-growth-os.vercel.app` in its authorized JavaScript origins and your account in the OAuth test audience while the OAuth app is in testing. Supabase signup without confirmation and Drive consent still require live verification. See [Vercel environment setup](https://vercel.com/docs/environment-variables/managing-environment-variables) and [Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js).

## Deployment preparation

For Cloudflare hosting, frontend and API have separate Wrangler configurations. For the existing Vercel site, use [Vercel setup](#vercel-setup) above. Nothing is deployed automatically.

- Apply the base SQL migration once to your active Supabase project; verify its RLS policies and service-only RPCs.
- Deploy the protocol-9 API first. Rebuild the frontend with the published public Supabase URL/key and HTTPS API URL, then deploy the root `wrangler.jsonc` when ready.
- Set Supabase Auth Site URL to the published frontend origin and allow that origin plus its `/?recovery=1` redirect. Turn Confirm Email off and test signup without sending an email.
- Public users get separate Supabase workspaces. AI/search global limits are shared across accounts; adjust them to actual provider quotas before inviting others.
- Configure the API's `ALLOWED_ORIGIN` to the exact frontend origin.
- Store API secrets using `wrangler secret put NAME --config worker/wrangler.jsonc`, not in committed configuration.
- Package the API without publishing using `npx wrangler deploy --config worker/wrangler.jsonc --dry-run`.
- Use `npm run worker:deploy` only when deployment is intended.
- Set the frontend's `VITE_API_URL` to the deployed HTTPS Worker and rebuild.
- Before hosting, replace the template wildcard `connect-src` entries in `public/_headers` with the exact Supabase and API origins. Add any custom API origin deliberately.
- Keep provider billing/overages disabled unless an explicit budget is set. Configure quota alerts, tested database backups, and restoration outside the free-tier assumptions.

For a hosted Worker, add these values through prompted secret entry (never paste them into a chat, public frontend file, or command history):

```bash
npx wrangler secret put SUPABASE_URL --config worker/wrangler.jsonc
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config worker/wrangler.jsonc
npx wrangler secret put GEMINI_API_KEY --config worker/wrangler.jsonc
npx wrangler secret put GEMINI_MODEL --config worker/wrangler.jsonc
npx wrangler secret put YOUTUBE_API_KEY --config worker/wrangler.jsonc
```

The last key is optional. Use the [Cloudflare secret setup guide](https://developers.cloudflare.com/workers/configuration/secrets/) for account login and secret management. Set `ALLOWED_ORIGIN` in `worker/wrangler.jsonc` to the exact public frontend origin, without a trailing slash. Update Supabase’s Site URL, rebuild with the public `VITE_*` values, and use matching frontend/API releases. No secret should have a `VITE_` prefix.

Verify actual sign-in/out, a genuine AI draft, a real YouTube search, two-device sync, offline restart, account isolation, export/restore, and account deletion on your deployment. Test installation and readable layouts on a real phone. Health flags and passing local tests do not establish production readiness.

The original source snapshot from before this refactor is at `/tmp/i-growth-os-before-implementation.tar.gz` in the current environment. This temporary archive is not a durable backup.

See [AGENTS.md](AGENTS.md) for coding rules and [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the roadmap and current verification gaps.
# i_growth_os
