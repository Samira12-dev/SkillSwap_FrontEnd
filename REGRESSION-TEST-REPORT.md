# SkillSwap Regression and Integration Test Report

**Campaign date:** 2026-11-14 to 2026-11-15  
**Scope:** `SkillSwap_FrontEnd` and sibling `SkillSwap_Backend`  
**Result:** Partial verification only; the application is **not fully tested**. Automated service/security tests and public-route checks ran, but authenticated, persistent multi-user journeys could not be exercised safely without designated QA accounts and isolated data.

## Latest QA isolation inspection (2026-11-25)

**Status:** Inspection and planning only. No tests or application processes were run in this inspection. The results and environment observations below this section are historical, not newly verified results or current authorization. Previous conditional approval is historical and does not authorize current execution; explicit approval is required before database creation, migrations, account creation, or application startup.

**Database risks:** The default datasource targets `skillswap_db` and permits automatic database creation. Flyway is enabled at startup and V4 deletes duplicate `skill_details` and `reviews` rows. The default also enables Flyway baselining; Hibernate validates the schema. Never use the existing database, its persistent Compose volume, or an unidentified server for QA.

**Proposed isolation:** Docker is unavailable; a separate MySQL instance and SMTP capture sink must be provisioned and verified before QA setup. After explicit approval, use the separate MySQL instance and a new, empty `skillswap_qa_db`, with QA-only, schema-scoped credentials and `createDatabaseIfNotExist=false`. Independently verify the server identity, effective datasource and Flyway targets, schema emptiness, and privileges before startup; disable QA baselining. Keep migration privileges separate from runtime privileges where practical. Do not copy real user data.

Use a QA-only backend port, frontend origin, JWT secret, upload directory, and local SMTP capture sink. Explicitly point `VITE_PROXY_TARGET` and `VITE_WS_URL` to the QA backend: both otherwise default to port 8080. Align `FRONTEND_URL` and `WS_ALLOWED_ORIGINS` with the QA frontend, and prevent inherited configuration or `.env` settings from overriding isolation. Keep secrets and verification links out of logs and reports.

**Accounts and email:** After separate approval, register synthetic USER A and USER B and verify them through captured email. Register and verify a synthetic admin identity, then use a reviewed QA-only bootstrap to grant ADMIN; public registration assigns USER. The existing `MailSmokeTest` is already opt-in via `MAIL_SMOKE_TEST_ENABLED=true`; enabling it loads the full Spring context and can run Flyway. Use only the isolated database and mail sink, without bypassing real verification.

**Proposed implementation, pending separate approval:**

1. Provision and verify the separate MySQL instance and SMTP capture sink; after explicit approval, create the empty QA schema and scoped identities.
2. Verify effective configuration, then run migrations only against that empty QA schema and start the isolated backend and frontend, each only after explicit approval.
3. Create and verify disposable accounts and bootstrap the QA admin only after the isolated targets are confirmed.
4. Exercise authentication, profiles and uploads, skills, swaps, WebSocket chat, sessions and reviews, notifications, reports, moderation, and USER/ADMIN permissions using isolated browser contexts; record redacted evidence.

**Actions taken:** Only this report was modified. No database or user data, account, migration, application configuration, environment variable, or source code was created or changed. No MySQL connection, application startup, test, or migration was performed. Playwright was not implemented.

## 1. Project inspected

- **Frontend:** React 19, React Router 7, Vite, Axios. Frontend API requests use `/api` unless `VITE_API_URL` is configured. The frontend package has lint/build scripts but no test script or frontend test files were found.
- **Backend:** Java 21, Spring Boot 3.4.1, Spring MVC, Spring Security, JPA/Hibernate, MySQL, Flyway, JWT, SMTP, and STOMP/WebSocket.
- **Database model:** `User`, `Skill`, `SkillDetails`, `SwapRequest`, `Session`, `Conversation`, `Message`, `Notification`, `Review`, `Report`, `UserBan`, and `AdminAction`.
- **Security:** Stateless JWT authentication; logout requires authentication. Registration, login, verification, and resend-verification are public. `/api/admin/**` requires ADMIN; controllers also apply role checks. Dashboard ownership is checked against the authenticated principal. The frontend has `ProtectedRoute` and USER/ADMIN `RoleGuard`.
- **Relevant API surface (from controller mappings):**
  - Auth: `POST /api/auth/register`, `/login`, `/logout`, `/verify-email`, `/resend-verification`
  - Users: `/api/users`; admin users/moderation: `/api/admin/users`
  - Dashboard: `/api/dashboard/user/{userId}`, `/api/dashboard/admin`
  - Skills/details/discovery: `/api/skills`
  - Swaps: `/api/swaprequests`
  - Conversations/messages: `/api/conversations`, `/api/messages`, plus WebSocket/STOMP
  - Sessions: `/api/sessions`
  - Reviews: `/api/reviews`
  - Notifications: `/api/notifications`
  - Reports: `/api/reports`

Request/response DTOs are under backend `dto/request` and `dto/response`; relevant classes include `RegisterRequestDTO`, `LoginRequestDTO`, `UpdateProfileRequestDTO`, `SkillDetailsRequestDto`, `SwapRequestRequestDto`, `SessionRequestDto`, `ReviewRequestDto`, `ReportRequestDto`, and `DashboardResponseDto`.

## 2. Historical execution summary and evidence

The following results describe the earlier campaign and were not rerun during the latest QA isolation inspection.

| Test type | Result | Evidence |
|---|---|---|
| Full backend automated suite (latest run) | **119 run: 118 passed, 1 skipped, 0 failed, 0 errors** | `.\mvnw.cmd test` completed with BUILD SUCCESS after making the external SMTP smoke test explicitly opt-in. The skipped test did not load the Spring context or send email. |
| Prior full backend suite | **119 run, 0 assertion failures, 1 error** | Reproduced before the opt-in change: `MailSmokeTest` could not load the application context because required SMTP configuration was absent. The failure occurred before any email was sent. |
| Frontend tests | **Not available** | No frontend test files or `test` script were found in `package.json`. |
| Frontend lint | **Passed with warnings** | `npm run lint` exit code 0. Existing warnings include hook dependencies, fast-refresh exports, and unused variables. |
| Frontend production build | **Passed with warning** | `npm run build` exit code 0. Vite reports a minified chunk larger than 500 kB. |
| Browser checks (local Vite app) | **Passed for public/anonymous routing only** | Landing and registration pages rendered. Direct `/dashboard`, `/admin`, and `/profile` navigation resolved to `/login`; reloading after the Dashboard redirect stayed at `/login`. Browser back after those anonymous route attempts did not restore the attempted protected route. This does **not** simulate an authenticated logout. |
| Safe live HTTP checks | **4 passed** | `POST /api/auth/register` with `{}` returned **400**; unauthenticated `GET /api/dashboard/user/1` returned **403**; unauthenticated `GET /api/admin/users` returned **403**; unauthenticated `POST /api/auth/logout` returned **403**. These verify validation/security gates, not successful authenticated operations. |
| Database persistence | **Not run** | MySQL was listening locally, but no isolated QA schema/account was identified. No database rows were queried or changed. |

### SMTP test blocker

**Root cause:** `MailSmokeTest` is annotated with `@SpringBootTest`, so Spring creates the full application context before the test method's assertions. The application requires `MAIL_USERNAME` for `spring.mail.username` and resolves `app.email.from` from `MAIL_FROM` or `MAIL_USERNAME`; without these settings, context creation fails before the test can check `MAIL_TEST_RECIPIENT`. No SMTP connection or email send took place.

**Change and verification:** `MailSmokeTest` now runs only when `MAIL_SMOKE_TEST_ENABLED=true` is explicitly set in the process environment. The full `.\mvnw.cmd test` command then completed successfully: **119 tests, 118 passed, 1 skipped, 0 failures, 0 errors**. `target/surefire-reports/TEST-com.example.skillswap.mail.MailSmokeTest.xml` confirms `skipped="1"`. No credentials were added, printed, or used. To run the SMTP test intentionally, use a dedicated QA SMTP sink and recipient, provide mail configuration through the local environment, set `MAIL_SMOKE_TEST_ENABLED=true`, and run `.\mvnw.cmd -Dtest=MailSmokeTest test`. Never enable it against a real recipient or production SMTP unintentionally.

## 2A. QA environment readiness and database safety

**Status: NOT READY; no setup performed.** No database connection, SQL statement, schema creation, account creation, or live QA request was made in this phase.

Read-only evidence:

- The backend `.env` is configured for the existing `skillswap_db` schema, not a QA schema. The backend process has no QA-specific environment configuration.
- Only ports **3306** (MySQL), **8080** (backend), and **5173** (frontend) were listening. No separate QA DB/API/UI ports or the usual Mailpit ports **1025/8025** were listening.
- Docker is unavailable in this environment.
- The repository's Compose file fixes the database name to `skillswap_db`, maps MySQL to host port 3310, and attaches a persistent `skillswap-db-data` volume. Do not use that stack/volume as the QA database.
- The active backend's DB identity cannot be inferred safely from its listener. Do not connect to it or use its configuration for QA.

### Migration safety review

The Flyway directory contains V1 through V11. They create/alter the application schema. There are no `DROP TABLE`, `DROP DATABASE`, or `TRUNCATE` statements in the migration directory. **V4 is data-mutating:** it uses two `DELETE ... JOIN` statements to remove duplicate `skill_details` and `reviews` rows before adding unique constraints. On a newly created empty QA schema those deletes should match no rows; on any existing/nonempty schema they can delete records. Flyway is enabled at application startup, `baseline-on-migrate=true`, and Hibernate uses `ddl-auto=validate`. Therefore:

1. A prior conditional approval was recorded for a **new, empty** QA schema, but it is historical and is not authorization for the current phase. Explicit approval is required before database creation, migrations, account creation, or application startup.
2. The application URL must name only that new schema and set `createDatabaseIfNotExist=false`. The property default and `.env.example` currently use `createDatabaseIfNotExist=true`; do not rely on that default for QA.
3. Use a QA-only MySQL user restricted to this schema. Grant only the schema-level permissions Flyway requires for CREATE/ALTER/INDEX/REFERENCES and the V4 DELETE statements; do not grant global privileges or database-creation privileges to the runtime user.
4. Point Flyway at this empty QA schema before starting the QA backend. Never point Flyway at `skillswap_db`, an unidentified listener, production, or a copy containing real user data. Do not set a baseline on a nonempty schema to bypass migrations.

Database configuration consumed by the application (environment-variable **names only**):

- `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
- `JWT_SECRET`, `JWT_EXPIRATION`
- `SERVER_PORT`
- `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SMTP_AUTH`, `MAIL_STARTTLS`, `MAIL_FROM`
- `FRONTEND_URL`, `WS_ALLOWED_ORIGINS`, `UPLOAD_DIR`, `SHOW_SQL`, `SPRINGDOC_ENABLED`

Required QA JDBC URL shape (use the actual authorized QA host/port locally; do not send credentials here):

```text
jdbc:mysql://<QA_MYSQL_HOST>:<QA_MYSQL_PORT>/skillswap_qa_db?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC&createDatabaseIfNotExist=false
```

For the local QA app/UI separation, reserve backend port **8081** and frontend port **5174**, use a distinct QA upload directory, set the frontend origin consistently in `FRONTEND_URL` and `WS_ALLOWED_ORIGINS`, and set the Vite process variable `VITE_PROXY_TARGET` to the QA backend. The Vite proxy defaults to port 8080; do not leave that default for QA. `VITE_API_URL` is an alternative API base override consumed by the Axios client. QA credentials and secrets must be injected through a local secret store/process environment, never committed or placed in this report.

## 2B. QA account strategy

No accounts were created. Create them only after the new schema, SMTP capture sink, and QA-only app target have been independently confirmed.

| Account | Procedure and constraints |
|---|---|
| User A | Register through `POST /api/auth/register` or the UI using synthetic data and a unique disposable `.test` email routed to the QA mail sink; verify via the captured message and normal `/api/auth/verify-email` flow; then log in normally. |
| User B | Repeat with an independent synthetic identity and mailbox alias. Keep both users exclusively in the isolated QA schema. |
| Admin | Public registration assigns `USER`; it cannot create an ADMIN. Use a QA-only pre-provisioned admin or a reviewed fixture in the new QA schema, then authenticate normally. Never modify/promote a real account or ship a production credential. |

`RegisterRequestDTO` requires nonblank first name, last name, email, password (minimum 8 characters), and city. Email format is validated; phone is optional and limited to 30 characters; bio is optional and limited to 1000 characters. Passwords must be generated/stored locally and never included in evidence. The backend stores verification-token hashes, and the token must remain in the QA inbox/browser flow and out of logs/report.

The backend's public auth endpoints are register/login/verify-email/resend-verification; logout is authenticated. `AuthService` always assigns new registrations the USER role. This is the source of truth for provisioning, not a UI assumption.

## 2C. Disposable test-data plan

Use one generated run identifier in profile labels/skill names where the UI permits; use generated database IDs, not hard-coded IDs. No fixtures have been inserted.

| Data | Reproducible QA-only fixture and sequence |
|---|---|
| Skill catalog and user skills | Admin creates/uses catalog entries through the admin-only skill catalog API. Use synthetic catalog skills such as `QA Python <run>` and `QA Spanish <run>`. User A adds Python as `OFFER/ADVANCED` and Spanish as `WANTED/BEGINNER`; User B adds Spanish as `OFFER/INTERMEDIATE` and Python as `WANTED/BEGINNER`. Exercise all supported levels `BEGINNER`, `INTERMEDIATE`, `ADVANCED` across additional assignments. Supported types are `OFFER` and `WANTED`. |
| Swap and conversation | A sends a request to B using A's owned offered-skill ID and B's owned wanted-skill ID; the request DTO requires receiver ID, offered skill ID, wanted skill ID, and a nonblank message. B accepts. The service creates a conversation on acceptance and sends request/accept notifications. Capture returned IDs only as synthetic QA evidence. |
| Messages | A and B each send nonblank messages (maximum 2000 characters) to that conversation, then read history and unread/read status through participant accounts. Also test nonparticipants using a separate negative authorization request; never use real accounts. |
| Sessions and reviews | Propose valid future sessions in supported `ONLINE` and `PRESENTIEL` modes with positive duration and the accepted conversation ID. Test accept/cancel/completion through the participant APIs. A review requires a rating 1-5, reviewee, and session; test it only after the scheduled session has ended and the completion workflow has reached completed status. Do not alter DB timestamps to force eligibility. |
| Notifications | Use actual swap/session/report events to produce notifications, compare the user's unread count, and mark as read. Avoid synthetic direct notification creation unless specifically testing that endpoint. |
| Reports and moderation | A submits a synthetic `SPAM` report about B; Admin reads and updates its status. Perform suspend/ban/unban tests last, one operation at a time; verify access/token behavior and restore B with the supported unban flow before continuing. Preserve the QA records for evidence; no delete/cleanup operation is part of this plan. |

Relevant contracts inspected include `SkillDetailsRequestDto`, `SwapRequestRequestDto`, `MessageRequestDto`, `SessionRequestDto`, `ReviewRequestDto`, and `ReportRequestDto`; enums include skill levels/types, session mode, and report reason. Request bodies must be constructed from these DTOs and controller mappings during the approved test run. The plan does not assume additional product behavior.

## 2D. Test automation options and smallest practical setup

- **Frontend:** the repository has no Playwright/Cypress/Vitest/Jest test dependency, test script, or frontend test files. The integrated browser/Playwright tool is available for this session and can manually exercise the isolated QA UI. For repeatable CI E2E, the smallest practical addition is Playwright Test as a dev dependency plus one config/spec for auth/route guards and one for the A/B swap-to-chat-to-session journey. No package was installed in this preparation phase.
- **Backend:** existing Maven tests use `spring-boot-starter-test` and `spring-security-test`; `@WebMvcTest` tests and Mockito service tests dominate. No Testcontainers, H2, or `@DataJpaTest` setup was found. The empty `SkillSwapApplicationTests` class is not a DB-backed feature test. Start with a small `@SpringBootTest(webEnvironment=RANDOM_PORT)` integration suite against only the approved QA MySQL schema, with assertions on status/ownership and a separate read-only verification step.
- **Database verification:** after explicit environment confirmation, use read-only `SELECT` queries limited to the QA schema and compare counts/relationships to API responses. No database client/query was used in this preparation phase.
- **WebSocket/STOMP:** `@stomp/stompjs` is already a frontend dependency and backend tests cover interceptor/controller authorization in isolation. They do not prove a live handshake/message round trip. Add one Playwright/browser STOMP journey using A/B QA accounts and the QA `/ws` endpoint; keep tokens in memory and redact them from traces.

## 2E. SMTP smoke test

`MailSmokeTest` is separately selectable with `.\mvnw.cmd -Dtest=MailSmokeTest test` and is guarded by `MAIL_SMOKE_TEST_ENABLED`. Ordinary `.\mvnw.cmd test` leaves it skipped. Enabling it requires `MAIL_SMOKE_TEST_ENABLED` plus the application's mail configuration (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SMTP_AUTH`, `MAIL_STARTTLS`, `MAIL_FROM`, `MAIL_TEST_RECIPIENT`) and a QA-only `DB_URL`/DB user/JWT secret because `@SpringBootTest` loads the full application context and Flyway. Point SMTP only at a capture sink (e.g. Mailpit) and set the recipient to a synthetic `.test` alias captured there. Never run with real SMTP/recipient settings. The test was not enabled or sent during this preparation.

## 2F. Preparation outcome

**Ready:** a safe plan, application configuration names, migration risk assessment, test dataset, and automation recommendations are documented. Prior conditional approval is historical; the current phase authorizes only this report modification.  
**Not ready:** the running services are not a QA stack; current evidence confirms the backend `.env` schema is `skillswap_db`, only original ports are active, Docker is unavailable, and no SMTP sink is active. The database server identity itself was not probed, so the approval condition is unmet.  
**Not performed:** no DB connection or SQL, migration run, schema/database creation, test-account creation, SMTP send, app code change, or E2E test.

Before proceeding, obtain explicit approval for database creation, migrations, account creation, and application startup. Provision and verify a separate QA MySQL instance and SMTP capture sink before QA setup, without sharing secrets. Do not reuse the existing DB listener based on port alone.

## 3. Phase-by-phase results

Statuses below distinguish automated unit/security evidence from live user journeys. A unit-test PASS does not imply the equivalent browser/API/database journey passed.

### Phase 1 — Authentication regression

| Scenario | Expected | Actual / evidence | Status |
|---|---|---|---|
| Register a new account and persist it | Account created and verification initiated | Registration validation and service behavior are covered by `AuthEndpointSecurityTest`, `AuthRequestValidationTest`, `AuthServiceTest`, and `EmailVerificationServiceTest`; no new user was created in the live database. | **BLOCKED** (E2E); unit coverage passed |
| Verify through email, then log in | Verified account can authenticate | Verification/token behavior and active USER/ADMIN login paths passed in service tests. Real inbox delivery and browser login were not run. | **BLOCKED** (E2E); unit coverage passed |
| Reject an unverified login / invalid credentials | Authentication denied with safe response | `AuthServiceTest` verifies unverified and invalid-credential rejection; `GlobalExceptionHandlerTest` checks safe auth error responses. No live credential attempt was made. | **PASS** (unit); **BLOCKED** (live flow) |
| Logout, clear state, then access Dashboard | Logout succeeds; later access goes to Login | Anonymous `POST /api/auth/logout` returned expected **403**; service token invalidation passed. Browser verified anonymous protected-route redirection, not an actual logout with an authenticated user. | **BLOCKED** (authenticated logout/back journey) |
| Unauthenticated access to protected routes | Redirect to Login; API access denied | Browser `/dashboard`, `/admin`, `/profile` resolved to `/login`; protected API probes returned **403**. | **PASS** (anonymous guard) |
| Refresh while authenticated; back after logout | Session remains valid on refresh; stale access is not restored after logout | No authenticated browser session/QA token was available. Anonymous refresh/back checks are not equivalent. | **BLOCKED** |
| Expired, malformed, tampered, or revoked token | Rejected and not treated as authenticated | `JwtUtilsTest`, `JwtFilterTest`, and `WebSocketAuthInterceptorTest` cover invalid, expired, tampered, and revoked tokens. Frontend expired-token redirects were not browser-tested. | **PASS** (backend tests); **BLOCKED** (authenticated browser) |

**Relevant files:** frontend `src/context/AuthContext.jsx`, `src/components/auth/ProtectedRoute.jsx`, `src/components/auth/RoleGuard.jsx`, `src/services/authService.js`, `src/services/api.js`, `src/pages/auth/Login.jsx`; backend `AuthController.java`, `SecurityConfig.java`, `JwtFilter.java`, `AuthService.java`, and tests named above.

### Phase 2 — Dashboard

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| USER dashboard, user data, request/session/message/notification counts, empty states, and persisted-record comparison | Dashboard data and counts match authenticated API/database records | Dashboard route and service/controller exist; unauthenticated dashboard API returned **403**. No USER account, seeded QA dataset, dashboard service test, or database comparison was available. | **BLOCKED** |
| Dashboard refresh/navigation and access after logout | Data refreshes for a valid session; logout prevents access | Only anonymous `/dashboard` redirect and page reload were exercised; actual authenticated refresh/logout was not. | **BLOCKED** |

**Relevant files:** frontend `src/pages/Dashboard.jsx`, `src/services/dashboardService.js`, `src/App.jsx`; backend `DashboardController.java`, `DashboardService.java`, `DashboardResponseDto.java`.

### Phase 3 — Profile

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| View own and another user's public profile | Own profile includes permitted private fields; public lookup hides private fields | `UserServiceTest` passed the self/public/admin projection tests. No browser/API profile reads were made with real users. | **PASS** (unit); **BLOCKED** (E2E) |
| Update names, bio, editable fields; refresh and verify DB persistence | Valid changes persist and reload correctly | No authenticated update was submitted; database was not inspected. | **BLOCKED** |
| Valid/invalid/oversized photo uploads | Valid image accepted; invalid formats/oversize rejected under configured limits | Backend multipart limits are configured (5 MB file, 6 MB request); upload validation was not exercised. | **BLOCKED** |
| Modify another user's private profile; empty/malformed input | Ownership and validation reject the operation | No authenticated ownership or update request was executed. | **BLOCKED** |

**Relevant files:** frontend `src/pages/Profile.jsx`, `src/pages/EditProfile.jsx`, `src/services/userService.js`; backend `UserController.java`, `UserService.java`, `UpdateProfileRequestDTO.java`, `application.properties`.

### Phase 4 — Skills

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| List skills; create OFFER/WANTED details; edit and delete own details | Valid CRUD persists and reloads | `SkillServiceTest` passed skill creation, user skill association, update, removal, and duplicate-skill service cases. No authenticated API or DB-backed CRUD was run. | **PASS** (unit CRUD); **BLOCKED** (E2E/persistence) |
| Supported levels/types, missing fields, invalid values, duplicate rules | Supported enum values accepted; invalid input rejected; duplicate behavior matches business rule | Enums, DTOs, and service implementation were inspected; not all enum/validation combinations were run through the live API. | **BLOCKED** (live validation matrix) |
| Edit/delete another user's skill details | Ownership enforced | No two-user API attempt was made. | **BLOCKED** |

**Relevant files:** frontend `src/pages/MySkills.jsx`, `src/pages/DiscoverSkills.jsx`, `src/components/skills/AddSkill.jsx`, `src/services/skillService.js`; backend `SkillController.java`, `SkillService.java`, `SkillDetailsRequestDto.java`, `SkillType.java`, `SkillLevel.java`.

### Phase 5 — Swap requests

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| Discover a partner, create request, receiver sees it, accept | Request and status persist for the correct parties | `SwapRequestServiceTest` passed creation, acceptance, and offered-skill ownership cases. No two-account flow was run. | **PASS** (unit); **BLOCKED** (E2E) |
| Reject/cancel, duplicate pending request, processed-state transitions | Only supported transitions succeed; invalid/duplicate changes are rejected | Reject/cancel endpoints exist; those transitions and duplicate behavior were not verified in live API tests. | **BLOCKED** |
| Unauthorized user modifies another user's request | Ownership rules reject access | Service ownership tests include an offered-skill ownership check, not a live cross-user state-change attempt. | **BLOCKED** (authorization E2E) |

**Relevant files:** frontend `src/pages/SwapRequests.jsx`, `src/services/swapRequestService.js`; backend `SwapRequestController.java`, `SwapRequestService.java`, `SwapRequestRequestDto.java`, `SwapStatus.java`.

### Phase 6 — Chat

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| Conversation creation after accepted swap; open/send/receive/persist/reload/unread count | Only eligible participants chat and messages persist | Conversation, message, WebSocket controller, and STOMP authorization unit tests passed (including participant, send/subscribe, invalid/revoked-token cases). No live WebSocket or persisted conversation was created. | **PASS** (unit/security); **BLOCKED** (E2E) |
| Unauthorized/nonparticipant access, empty/invalid messages | Access and payload validation reject unauthorized/invalid operations | WebSocket security tests cover unauthorized destinations/participants; actual REST/WebSocket attempts and message input edge cases were not executed. | **PASS** (covered authorization unit cases); **BLOCKED** (live API) |

**Relevant files:** frontend `src/pages/Messages.jsx`, `src/services/conversationService.js`, `src/services/messageService.js`; backend `ConversationController.java`, `MessageController.java`, `ConversationService.java`, `MessageService.java`, `WebSocketAuthInterceptor.java`.

### Phase 7 — Sessions

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| Propose/accept/cancel/complete/confirm/dispute; participant permissions and state transitions | Allowed participant transitions succeed; invalid transitions fail | `SessionServiceTest` passed acceptance, ownership, premature completion rejection, cancellation/duplicate completion protections, confirmation, and dispute cases. No live session was created. | **PASS** (unit); **BLOCKED** (E2E) |
| Future date, positive duration, ONLINE/PRESENTIEL validation, completed-session display | Inputs and lifecycle follow request/business rules | DTO and enum were inspected; a complete live date/duration/type matrix and UI rendering were not tested. | **BLOCKED** |

**Relevant files:** frontend `src/pages/Sessions.jsx`, `src/components/sessions/SessionDetails.jsx`, `src/services/sessionService.js`; backend `SessionController.java`, `SessionService.java`, `SessionRequestDto.java`, `SessionStatus.java`.

### Phase 8 — Reviews

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| Review eligibility, completed session/date, participant and duplicate rules | Only eligible participants can submit once the session is complete and eligible | `ReviewServiceTest` passed completed-session creation and rejection for early, self, nonparticipant, and duplicate reviews. | **PASS** (unit) |
| Ratings, optional/required comments, persistence and displayed average | Rating limits and comment rules enforced; saved rating is reflected | Service tests passed invalid-rating, comment-length, and average-rating cases. No live review or DB/UI persistence check was run. | **PASS** (unit); **BLOCKED** (E2E/persistence) |

**Relevant files:** frontend `src/services/reviewService.js`, session/review UI; backend `ReviewController.java`, `ReviewService.java`, `ReviewRequestDto.java`.

### Phase 9 — Notifications

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| Event creation, display, mark-read, unread count, persistence | Correct user's notifications persist and unread count updates | `NotificationServiceTest` passed creation and mark-read. Unauthenticated dashboard/user API gates were checked; no live notification read/update/count was executed. | **PASS** (unit create/read); **BLOCKED** (E2E/count/persistence) |
| Prevent cross-user notification access | Other users' data is denied | Controller/service ownership was inspected, but no authenticated cross-user HTTP request was made. | **BLOCKED** |

**Relevant files:** frontend `src/pages/Notifications.jsx`, `src/services/notificationService.js`; backend `NotificationController.java`, `NotificationService.java`, `NotificationRequestDto.java`.

### Phase 10 — Admin and user reporting

| Scenario group | Expected | Actual / evidence | Status |
|---|---|---|---|
| Submit a report, admin views reports and updates status | Report is saved and admin-only workflows are protected | `ReportServiceTest` passed creation, duplicate-active-report rejection, self-report rejection, missing-user rejection, and admin report view. No live report was created. | **PASS** (unit); **BLOCKED** (E2E) |
| Suspend/ban/unban; blocked account loses access | Moderation changes account/token access appropriately | `AdminUserServiceTest` passed suspension/ban/unban and moderation constraints; `JwtFilterTest` rejected a banned user with an old token. | **PASS** (unit); **BLOCKED** (live moderation flow) |
| USER denied ADMIN endpoints | USER cannot access ADMIN operations; ADMIN can | `AdminRouteSecurityTest` passed both role cases; live anonymous admin access returned **403**. No authenticated USER/ADMIN HTTP sessions were available. | **PASS** (unit/anonymous gate); **BLOCKED** (role E2E) |
| Block/unblock feature | Test only if implemented | No distinct block/unblock endpoint was found. Implemented moderation is suspension/ban/unban; do not treat it as a separate user block feature. | **NOT IMPLEMENTED** (distinct block endpoint) |

**Relevant files:** frontend `src/components/Admin pages/AdminUsers.jsx`, `src/components/Admin pages/AdminReports.jsx`, `src/services/adminUserService.js`, `src/services/reportService.js`; backend `AdminUserController.java`, `ReportController.java`, `AdminUserService.java`, `ReportService.java`, `UserBan.java`.

## 4. Overall result

- **Backend automated cases:** 118 passed; 0 assertion failures; 1 external-config test errored in the unfiltered run.
- **Latest backend full-suite rerun:** 119 run, 118 passed, 1 skipped, 0 failed, 0 errors; BUILD SUCCESS after the SMTP smoke test became explicitly opt-in.
- **Live API probes:** 4 passed with the expected validation/security statuses.
- **Browser probes:** 7 passed for public page rendering and anonymous protected-route behavior.
- **Requested end-to-end acceptance scenarios:** 1 passed (unauthenticated protected-route redirection), 0 failed, 90 blocked pending authenticated QA setup, and 1 not implemented as a distinct feature (standalone block/unblock; moderation is implemented as ban/suspend/unban). Unit-test passes are reported separately and do not count as end-to-end passes.
- **Frontend automated test suite:** none exists in this repository.
- **Full feature E2E / database-backed scenarios:** blocked; no designated QA accounts, isolated test database, or verified test inbox were used. Unit tests are not counted as database persistence or full integration passes.
- **QA environment readiness (this preparation phase):** **NOT READY**. Local inspection confirms the configured backend schema is `skillswap_db`, only ports 3306/8080/5173 are listening, and Docker is unavailable. No QA DB, UI/API instance, SMTP capture sink, or account creation was attempted.
- **Database migration risk:** Flyway V4 deletes duplicate skill-detail and review rows before adding unique indexes. Migrations must run only against a newly created empty QA schema; this preparation did not run any migration or SQL.
- **QA test dataset:** defined as synthetic A/B/Admin accounts and a dependency-ordered feature flow. No fixture rows were inserted.
- **Application feature failures confirmed:** none from the exercised safe probes. Most authenticated flows were not executed, so this is not evidence that all features work.
- **Confirmed test-harness issue and fix:** the full run previously errored before the SMTP smoke test could assert its recipient because Spring required missing mail settings while loading the context. The test now skips unless `MAIL_SMOKE_TEST_ENABLED=true`; with it unset, the full suite passes and does not send email. The external SMTP delivery itself remains untested.
- **Security issues found:** no new exploitable issue confirmed by this campaign. Security confidence is limited to existing automated tests and anonymous gates; authenticated ownership/role behavior was not exhaustively exercised against the running server.
- **Files modified:** this campaign updated frontend `REGRESSION-TEST-REPORT.md`. The prior SMTP test-harness change remains in backend `src/test/java/com/example/skillswap/mail/MailSmokeTest.java`; no application business logic or user/database data was changed in this preparation phase.
- **Tests run after test-harness modification:** backend `.\mvnw.cmd test` — BUILD SUCCESS, 119 run, 118 passed, 1 skipped. Backend `.\mvnw.cmd -q -DskipTests package` — passed.

## 5. Remaining manual/integration work

The setup matrix above defines User A, User B, and Admin, but the accounts and data have **not** been created. Previous conditional approval is historical and does not authorize current execution. Explicit approval is required before database creation, migrations, account creation, or application startup. Docker is unavailable; provision and verify a separate MySQL instance and SMTP capture sink before QA setup. After approval, configure the isolated backend without sharing secrets, verify its DB host/schema before Flyway starts, and provision the QA Admin only in that isolated schema. Then:

1. Complete registration/verification/login/logout and authenticated browser refresh/back checks.
2. Verify dashboard counts against read-only QA database queries and corresponding API responses.
3. Exercise profile, photo upload boundary cases, skills CRUD, swap transitions, WebSocket chat, sessions, reviews, notifications, reports, and moderation across both users.
4. Verify persistence after refresh/relogin, ownership denials, and USER-versus-ADMIN authorization.
5. Run the SMTP smoke test only after approved mail test settings and a dedicated recipient are configured.
6. Add a frontend Playwright Test runner and automated route/auth regression tests. The backend mail smoke test is explicitly opt-in and should run only with a configured QA SMTP sink and QA database.

**Recommended next priority:** establish a reproducible isolated QA environment and test accounts, then automate the authentication/logout browser journey and core two-user swap-to-chat-to-session lifecycle before claiming full regression coverage.
