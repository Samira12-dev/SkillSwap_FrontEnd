# SkillSwap Docker QA Architecture Report

**Inspection date:** 2026-11-25  
**Scope:** Sibling `SkillSwap_FrontEnd` and `SkillSwap_Backend` projects.  
**Status:** Inspection and planning only. Docker Desktop Engine is running and accessible. For this report update, no containers were started, stopped, removed, or built; no databases or volumes were created; no migrations or application processes were started; and no MySQL connection was made. Existing volumes and networks were not changed. The identified anonymous volume below is explicitly reserved and must not be inspected, deleted, renamed, or reused.

## Verified Findings

- Docker Engine version **29.4.3** and Docker Compose **v5.1.3** are available through Docker context **`desktop-linux`**; Docker Desktop Engine is running and accessible.
- `docker ps` reports no running containers. There are **seven stopped containers**, belonging to the **PartTimeConnect**, **Bookshelf**, and **Healthcare** projects. They are existing resources and must not be started, stopped, removed, renamed, or reused for QA.
- The anonymous Docker volume **`b39e30e41e67aa529b0ae0bcab02b6f8affe12e0af7c9a7f1d581f22b1a784f8`** is mounted by **`ptc-mysql-test`** at **`/var/lib/mysql`**. Preserve it exactly; do not inspect, delete, rename, or reuse it. All existing Docker volumes and networks are out of scope and must remain untouched. No broader volume or network inventory is required for this report.
- A listener check found ports **3306** and **8080** occupied. No listener was reported on **3310, 5173, 5174, 8025, 8026, or 8081** at inspection time. This is a snapshot, not a reservation.
- The backend Compose file has services `mysql`, `app`, and `frontend`, fixed container names, one named MySQL volume, and one bridge network. Its MySQL database is hard-coded as `skillswap_db`.
- The backend `.env` exists. Only variable names were inspected; no values are included in this report. The backend `.env.example` describes development settings, including a JDBC URL targeting `skillswap_db`. There is no root frontend `.env` file or environment template in the inspected root directory.
- Neither project has a root `.dockerignore`. The frontend Dockerfile copies its entire context into the image; both build contexts can send local files, including environment files, to the Docker daemon. Git ignore rules do not exclude files from Docker contexts.
- The existing backend Dockerfile copies a previously built `target/*.jar` and does not build it. The frontend Dockerfile runs `npm install` and starts Vite, not a production web server. The lockfile includes packages requiring Node 20.19 or later; the `node:20` tag is not pinned to a specific patch or digest.
- The Compose frontend build path `../skillswap_frontend` resolves on this Windows filesystem; the actual sibling directory is `SkillSwap_FrontEnd`. A case-sensitive host may not resolve the existing path.
- The backend datasource defaults to `skillswap_db` with `createDatabaseIfNotExist=true`; Flyway runs on startup with baselining enabled. Migration V4 deletes duplicate `skill_details` and `reviews` rows before adding constraints. Hibernate validates the schema.
- The frontend API and upload proxy defaults to `http://localhost:8080`; inside the frontend container that means the frontend container itself. WebSocket chat separately defaults in the browser to `ws://localhost:8080/ws`. The current Compose file does not override either value.

## Current Architecture




```mermaid
flowchart LR
    Browser[Browser] -->|HTTP :5173| Frontend[Frontend container: Vite]
    Browser -->|WebSocket default :8080| Backend[Backend container: Spring Boot]
    Frontend -.->|API and uploads: localhost:8080 by default; wrong container| Frontend
    Backend -->|DB_URL supplied by environment; target not independently verified| DB[(Compose MySQL: skillswap_db)]
    DB --> Volume[Compose skillswap-db-data volume]
    Host[Host] -->|127.0.0.1:3310| DB
    Host -->|:8080| Backend
    Net[Compose skillswap-network] --- Frontend
    Net --- Backend
    Net --- DB
```

The diagram shows configuration, not verified running containers or a verified database connection. Compose reads interpolation values from its environment and local `.env`; `DB_URL` is passed to the backend rather than constructed from the MySQL service. The example uses the Compose hostname `mysql`, but the actual effective target was not checked. `depends_on` waits for MySQL health before the backend and starts the frontend after the backend container starts; it does not prove that the backend application is ready. Ports 8080 and 5173 are published on all host interfaces by default; MySQL is published on loopback. Backend uploads have no Compose volume and therefore do not persist across container replacement. SMTP defaults to an external Gmail host unless explicitly overridden.

## Proposed Isolated QA Architecture

```mermaid
flowchart LR
    Browser[QA browser] -->|127.0.0.1:5174| Frontend[QA Vite container]
    Frontend -->|API and uploads: http://app:8080| Backend[QA backend: Spring Boot]
    Browser -->|WebSocket: 127.0.0.1:8081/ws| Backend
    Host[Host] -->|127.0.0.1:8081| Backend
    Host -->|127.0.0.1:8026| MailUI[Mailpit web UI]
    Backend -->|SMTP: mailpit:1025| MailUI
    Backend -->|mysql:3306, runtime DML identity| DB[(QA MySQL: skillswap_qa_db)]
    DB -->|healthy gate| Migrate[Opt-in Flyway migration job]
    Migrate -->|mysql:3306, migration identity| DB
    Migrate -.->|successful completion required before app start; no automatic app dependency| Backend
    DB --> DBVol[Project-scoped QA database volume]
    Backend --> Uploads[Project-scoped QA uploads volume]
    AppNet[Project-scoped QA app network] --- Frontend
    AppNet --- Backend
    AppNet --- MailUI
    DataNet[Internal QA data network, dedicated subnet] --- Backend
    DataNet --- DB
    DataNet --- Migrate
```

**Recommendation, not deployed:** Use standalone project `skillswapqa`, no `container_name`, external resources, or existing networks/volumes. Create new project-scoped QA database/uploads volumes only after explicit approval. Preserve every existing Docker resource, especially the protected anonymous volume identified above. Do not publish MySQL. Bind frontend `5174:5173`, backend `8081:8080`, and Mailpit UI `8026:8025` to `127.0.0.1` only. Put MySQL, app, and one-shot migrator on a dedicated internal `qa-data` network with an explicit IPv4 subnet; only app and migrator need DB connectivity. Keep frontend and Mailpit off this database network. The backend can attach to both its app-facing and data networks; frontend-to-API uses the backend proxy. Mailpit SMTP stays internal on a separate QA app network at port 1025.

For network isolation, create two new QA-only internal networks. The data network attaches only MySQL, the app, and the opt-in migrator; the app network attaches frontend, app, and Mailpit. Publish only frontend, backend, and Mailpit UI ports on loopback; MySQL remains unpublished. This limits ordinary SQL connectivity to the QA app and migrator and denies normal container egress. It is not a boundary against host/Docker administrators. The host browser opens `http://localhost:5174`; frontend API/upload requests proxy to `http://app:8080`; browser WebSocket connects to `ws://localhost:8081/ws`; Mailpit UI is at `http://localhost:8026`.

**MySQL account Host matching:** Do not use the literal service names `app`/`migrate` as MySQL account hosts: MySQL matches the client's source host/IP, which on a user-defined Compose bridge is the connecting container address, not the DNS destination name. Do not use `%`; MySQL 8.0.35 deprecates wildcard matching. Reserve a dedicated data-network subnet, approved as `172.16.250.0/24` after 2026-12-07 read-only inspection (no overlap with inspected host routes or existing Docker networks; outside Docker built-in default pools), and set both service accounts' Host to the matching MySQL 8 netmask form `'172.16.250.0/255.255.255.0'`. This accepts TCP clients from that isolated subnet; network membership plus no published DB port restricts it to the three attached QA services, while table/schema grants restrict each account further. The subnet must be explicit in Compose and re-verified for route/subnet overlap immediately before creation. If overlap appears, stop; do not broaden account Host to `%`.

### Runtime Database Privilege Matrix

Read-only review covered all backend entities, repositories, services, controllers, configuration, and tests. The services use repository methods; no direct `EntityManager`, `JdbcTemplate`, native SQL, scheduled database job, or event-listener database path was found. `RateLimitService` stores attempts in an in-memory `ConcurrentHashMap`. The matrix below is for the inspected application workflows, not for unused inherited `JpaRepository` methods. `NOT REQUIRED` means no call path requiring that operation was found in the inspected source; it is not permission to grant it.

Evidence references use the exact source roots `src/main/java/com/example/skillswap/service/`, `.../repository/`, `.../entity/`, and `.../config/`; each class/method name below maps to the correspondingly named `.java` file. Entity `@Table` annotations establish the physical table names, and repository methods/custom JPQL establish read paths.

| Table | SELECT evidence | INSERT evidence | UPDATE evidence | DELETE evidence |
|---|---|---|---|---|
| `users` | Required: `repository/UserRepo.java` `findByEmail`, `findByPhone`, `findByEmailVerificationTokenHash`, `findById`, `findAll`, `searchUsers`, `existsByEmail`, `existsByPhone`; called by `service/AuthService.java` `register/login/logoutAll`, `service/CustomUserDetailsService.java` `loadUserByUsername`, `service/EmailVerificationService.java` `verifyEmail/resendVerificationEmail`, `service/UserService.java` `getUserById/updateProfile/uploadProfilePhoto/deleteUser`, `service/AdminUserService.java` `searchUsers/getUserDetails/suspendUser/banUser/unbanUser`, `service/AccountStatusService.java` `reactivate`, `service/ReviewService.java` `createReview`, `service/SkillService.java` `addSkillToUser`, `service/SwapRequestService.java` `createSwapRequest`, `config/WebSocketAuthInterceptor.java` authentication. | Required: `repository/UserRepo.java` inherited `save`; direct new-row insertion in `service/AuthService.java` `register` (`new User`, `userRepo.save`). | Required: `UserRepo.save` after token-version mutation in `AuthService.logoutAll`; token fields in `EmailVerificationService.issueVerificationToken/verifyEmail`; profile/photo in `UserService.updateProfile/uploadProfilePhoto`; rating in `ReviewService.createReview`; status in `AccountStatusService.reactivate` and `AdminUserService.suspendUser/banUser/unbanUser`. | Required: direct `UserRepo.delete(user)` in `UserService.deleteUser`, after its moderation/reference checks and explicit child cleanup. |
| `skills` | Required: `repository/SkillRepo.java` `existsByName/findById/findAll`; `service/SkillService.java` `createSkill/updateSkill/findAll/findSkillById`; `service/SwapRequestService.java` `createSwapRequest`; `service/SkillService.deleteSkill` checks details and swaps. | Required: inherited `SkillRepo.save` in `SkillService.createSkill`. | Required: inherited `SkillRepo.save` after mapper mutation in `SkillService.updateSkill`. | Required: inherited `SkillRepo.deleteById` in `SkillService.deleteSkill`, only after reference checks. |
| `skill_details` | Required: `repository/SkillDetailsRepo.java` `findByUserId/findByUserIdAndSkillId/existsByUserIdAndSkillId/existsByUserIdAndSkillIdAndType/existsBySkillId`; called by `SkillService` read/write workflows and `SwapRequestService.createSwapRequest`. | Required: inherited `save` in `SkillService.addSkillToUser` (`new SkillDetails`). | Required: inherited `save` after mutation in `SkillService.updateSkillDetails`. | Required: direct `delete` in `SkillService.removeSkillFromUser`; inherited `deleteAll` in `UserService.deleteUser`. |
| `swap_requests` | Required: `repository/SwapRequestRepo.java` `findById/findBySenderId/findByReceiverId/count/findByReceiverIdAndSwapStatus/existsBySkillOfferedId/existsBySkillWantedId`; called by `SwapRequestService` workflow methods, `ConversationService.createCoersation/getMyConversations/getConversationBetweenUsers`, `SessionService.getSessionsBySwap`, `DashboardService.getUserDashboard/getAdminDashboard`, `SkillService.deleteSkill`, and `UserService.deleteUser`. | Required: inherited `save` in `SwapRequestService.createSwapRequest` (`new SwapRequest`). | Required: inherited `save` after status/completion mutation in `SwapRequestService.acceptSwapRequest/rejectSwapRequest/cancelSwapRequest/completeSwapRequest`. | Required: inherited `deleteAll` by sender and receiver in `UserService.deleteUser`; direct swap-request removal cascades to its conversation (see next row). |
| `conversations` | Required: `repository/ConversationRepo.java` `findById/findAll/findBySwapRequestId/findBySwapRequestSenderId/findBySwapRequestReceiverId`; called by `ConversationService`, `MessageService`, `SessionService`, and `WebSocketAuthInterceptor` via conversation service. | Required: inherited `save` in `ConversationService.createCoersation` (`new Conversation`). | **NOT REQUIRED:** no service mutates/saves an existing conversation. | Required by JPA cascade: `UserService.deleteUser` calls `SwapRequestRepo.deleteAll`; `entity/SwapRequest.java` maps `conversation` with `cascade = CascadeType.ALL, orphanRemoval = true`, which removes the conversation when its parent swap request is deleted. This is not a direct `ConversationRepo.delete` call. |
| `messages` | Required: `repository/MessageRepo.java` `findById/findByConversationId`; called by `MessageService.getMessageById/getMessagesByConversation/markAsRead`, `DashboardService.countUnreadMessages`, and cascaded conversation access. | Required: inherited `save` in `MessageService.createMessage` (`new Message`). | Required: inherited `save` after `setRead(true)` in `MessageService.markAsRead`. | Required direct delete: `MessageRepo.delete(message)` in `MessageService.deleteMessage`; also required by JPA cascade when a conversation is removed (`entity/Conversation.java` messages mapping uses `cascade = ALL, orphanRemoval = true`). |
| `sessions` | Required: `repository/SessionRepo.java` `findById/findAll/findByConversationSwapRequestId/findByConversationSwapRequestSenderIdOrConversationSwapRequestReceiverId`; called by `SessionService` reads and `ReviewService.createReview`, `DashboardService` workflows. | Required: inherited `save` in `SessionService.createSession` (`new Session`). | Required: inherited `save` after changes in `SessionService.updateSession/acceptSession/cancelSession/requestCompletion/confirmCompletion/disputeCompletion`. | Required by JPA cascade: `UserService.deleteUser` deletes parent swap requests; `SwapRequest.conversation` cascade removes conversation, and `entity/Conversation.java` sessions mapping has `cascade = ALL, orphanRemoval = true`. No direct session delete service method was found. |
| `reviews` | Required: `repository/ReviewRepo.java` `findById/findByRevieweeId/findByReviewerId/existsByReviewerIdAndSessionId/findByReviewerIdAndSessionId`; called by `ReviewService` read/calculation workflows and `UserService.deleteUser`. | Required: inherited `save` in `ReviewService.createReview` (`new Review`). | **NOT REQUIRED:** no service updates an existing review. | Required: inherited `deleteAll` in `UserService.deleteUser` for reviews by reviewer and reviewee. |
| `notifications` | Required: `repository/NotificationRepo.java` `findById/findAll/findByUserId/countByUserIdAndIsReadFalse`; called by `NotificationService` and `DashboardService`. | Required: inherited `save` in `NotificationService.createNotification` (`new Notification`), reached by auth/chat/swap/session/review/report/moderation workflows. | Required: inherited `save` after `setRead(true)` in `NotificationService.markAsRead`. | Required: inherited `deleteAll` in `UserService.deleteUser` for a user's notifications. |
| `reports` | Required: `repository/ReportRepo.java` `findById/findByReporterId/findByReportedUserId/searchReports/existsByReporterId/existsByReportedUserId/existsByReporterIdAndReportedUserIdAndReasonAndStatusIn`; called by `ReportService` and `UserService.deleteUser` checks. | Required: inherited `save` in `ReportService.createReport` (`new Report`). | Required: inherited `save` in `ReportService.updateStatus` after status/admin-note/handler changes. | **NOT REQUIRED:** no report delete path found; moderation history is deliberately retained. |
| `user_bans` | Required: `repository/UserBanRepo.java` `findById/findByUserIdOrderByCreatedAtDesc/findByUserIdAndActiveTrue/findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc/existsByUserId`; called by `AdminUserService`, `AccountStatusService`, and `UserService.deleteUser`. | Required: inherited `save` for new ban in `AdminUserService.suspendUser/banUser`. | Required: inherited `save` after deactivation/lift fields change in `AdminUserService.deactivateActiveBans` and `AccountStatusService.isBlocked`. | **NOT REQUIRED:** no ban delete method/call found; audit history is retained. |
| `admin_actions` | Required: `repository/AdminActionRepo.java` `existsByTargetUserId`; paged finder methods are present but no controller/service read workflow was found. | Required: inherited `save` in `AdminAuditService.log` (`new AdminAction`), called by report status and user moderation workflows. | **NOT REQUIRED:** no update workflow found. | **NOT REQUIRED:** no delete workflow found; `UserService.deleteUser` refuses deletion if an action targets the user. |
| `flyway_schema_history` | **EXCLUDED** | **EXCLUDED** | **EXCLUDED** | **EXCLUDED** | No application entity/repository/service/controller access. Only the separate migration job may access it. |

All evidence refers to exact files under `src/main/java/com/example/skillswap/`; `repository/<Repo>.java` lists the named Spring Data query, while `service/<Service>.java` lists the named workflow that calls it. DELETE classifications distinguish direct repository calls from JPA cascade/orphan-removal effects. `NOT REQUIRED` applies only to intended inspected workflows; do not infer grants from inherited generic `JpaRepository` methods. No scheduled tasks, application event listeners, direct JDBC, or direct `EntityManager` calls were found. The post-migration grant script must implement only the Required operations; the three `NOT REQUIRED` columns and Flyway history stay excluded.

### Flyway Version, CLI, And Privileges

**Resolved backend version:** The backend uses Spring Boot parent **3.4.1** and unversioned `flyway-core` / `flyway-mysql` dependencies. The locally cached Spring Boot dependency BOM sets `flyway.version` to **10.20.1**; local Maven source artifacts for both Flyway modules are also version **10.20.1**.

**Flyway v10 licensing/support correction:** The earlier Premium blocker was incorrect. In the exact Flyway 10.20.1 source, `ensureDatabaseNotOlderThanOtherwiseRecommendUpgradeToFlywayEdition("8.0", Tier.PREMIUM, configuration)` calls a helper that only logs “outside of Redgate community support” when the current DB version is **less than 8.0** and the configuration is not licensed for the given tier. It neither throws nor blocks migration. MySQL 8.0 itself does not trigger the helper's recommendation. This is a Redgate support/version-boundary message, not a Community feature entitlement check. `MySQLDatabase.ensureSupported` separately hard-fails only below MySQL 5.1 and emits an upgrade recommendation for servers newer than Flyway 8.1. The source and release docs distinguish support status from product functionality.

Flyway v10 modularized database support: `flyway-mysql` is a separate module. The exact 10.20.1 Community CLI POM includes `org.flywaydb:flyway-mysql:10.20.1`, and the source is available under the open-source module. The normal Community `migrate` verb and SQL migrations are Community functionality; advanced Teams/Enterprise features and formal Redgate support are separate. No license is required merely to run ordinary Community `migrate` against MySQL 8.0. Official current Redgate MySQL docs list MySQL 8.0 as verified; version 10.20.1's helper says older-than-8.0 versions fall outside community support, not that 8.0 needs Premium. Do not equate paid edition features, Redgate support tier, or database compatibility.

**Candidate CLI image and edition:** The official Redgate Docker Hub page says `redgate/flyway` images serve Community, Teams, and Enterprise editions. The separately published `flyway/flyway` repository is the open-source Flyway CLI image; `redgate/flyway` is Redgate's certified multi-edition image and supports Pipelines integration. Ordinary migrations can use Community functionality; this task has no basis to require a paid license. The verified publisher lists `redgate/flyway:10.20.1` as manifest digest `sha256:d69bb02fd49ad7d66a88265417a679acd8191b9de1c25f2c957901ff9134a710`, OS/architecture `linux/amd64`. Proposed immutable reference: `redgate/flyway:10.20.1@sha256:d69bb02fd49ad7d66a88265417a679acd8191b9de1c25f2c957901ff9134a710`. A digest cryptographically identifies the registry manifest and architecture, but does not by itself reveal its files. The image was not pulled, so the runtime binary and bytes have not been inspected; exact content correspondence to the release source remains a verification item, not evidence of a license blocker. Do not use this amd64 digest on another architecture.

**MySQL driver requirement:** Official Redgate MySQL driver docs state Connector/J does **not** ship with Flyway CLI; MariaDB JDBC does ship and may be the fallback when the MySQL driver is absent. The exact Flyway 10.20.1 command-line POM includes `flyway-mysql:10.20.1` but not `com.mysql:mysql-connector-j`; the assembly includes the Flyway MySQL module and MariaDB driver, not Connector/J. The backend Spring Boot 3.4.1 BOM resolves `com.mysql:mysql-connector-j` to **9.1.0**. Oracle's official Connector/J 9.1.0 release notes say that release works with MySQL Server 8.0 and later. This is the exact candidate driver and trusted artifact coordinate, but it is not included in the proposed CLI image.

Mount the separately approved, checksum-verified `mysql-connector-j-9.1.0.jar` read-only at `/flyway/drivers` in the migration container, set `jarDirs=/flyway/drivers`, and use the exact URL `jdbc:mysql://mysql:3306/skillswap_qa_db?...` with `driver=com.mysql.cj.jdbc.Driver`. Add `disableMariaDbDriver=true` to the Flyway URL so the MySQL configuration cannot silently fall back to MariaDB if the MySQL driver is absent. Do not download the JAR during this audit; the local backend Maven cache and Oracle release notes are evidence for the candidate version. The JAR file's checksum must be obtained from a trusted source and verified during the approved file-preparation phase.

**10.20.1 normal migrate operations, source verified:** `JdbcTableSchemaHistory.create(false)` checks for and creates the history table before `DbMigrate.migrate`; `MySQLDatabase.getRawCreateScript` emits `CREATE TABLE` plus the success index; history reads use `SELECT`, and migration outcomes are recorded by `INSERT`. MySQL locking uses `GET_LOCK`/`RELEASE_LOCK`; the fallback/history table lock executes `SELECT * FROM <history> FOR UPDATE`. MySQL 8.0 requires `SELECT` and at least one of `DELETE`, `LOCK TABLES`, or `UPDATE` for that locking read. Grant `UPDATE` on the history table only, not history `DELETE`; verify this behavior against the approved CLI run before using credentials. Do not grant `LOCK TABLES` or broader history DML. Named locks require no database table DML.

**History DDL comparison:** The manual bootstrap SQL matches Flyway 10.20.1 `MySQLDatabase.getRawCreateScript` in all specified fields: `installed_rank INT NOT NULL`; `version VARCHAR(50)` nullable; `description VARCHAR(200) NOT NULL`; `type VARCHAR(20) NOT NULL`; `script VARCHAR(1000) NOT NULL`; `checksum INT` nullable; `installed_by VARCHAR(100) NOT NULL`; `installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`; `execution_time INT NOT NULL`; `success BOOL NOT NULL`; primary key `flyway_schema_history_pk(installed_rank)`; InnoDB; and `flyway_schema_history_s_idx(success)`. The implementation emits no charset/collation clause, so the table inherits the QA schema/server defaults; bootstrap must set and record those defaults consistently for reproducibility. Flyway checks whether the table exists, then selects the expected columns; it does not issue an ALTER to normalize a preexisting table. Source-equivalence means the empty manually created table is structurally what that implementation expects, but the actual image bytes remain uninspected. Keep the explicit image/source verification gate below.

**V1-V3 then V4-V11:** The SQL files are ordinary sequential versioned migrations. Flyway supports a first migrate run with target V3 followed by a later run after V4 grants are applied; MySQL DDL may implicitly commit, so keep the two runs explicit with stop-on-error and no automatic restart. `clean`, `repair`, and schema deletion remain out of scope.

### Full Flyway Migration Matrix

Privilege flags describe the migration SQL itself. The shared `qa_migrator` DDL grant is `CREATE`, `ALTER`, `INDEX`, and `REFERENCES` on `skillswap_qa_db.*`; DML is granted only on the named history or V4 tables below. No migration contains application `INSERT` or `UPDATE` statements.

| Version / exact file | Tables affected and relevant statements | CREATE | ALTER | SELECT | INSERT | UPDATE | DELETE | Constraints / indexes | Risk and evidence |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| V1 `V1__init.sql` | `CREATE TABLE users`, `skills`, `skill_details`, `swap_requests`, `conversations`, `messages`, `sessions`, `reviews`, `notifications` | Yes | No | No | No | No | No | PKs; unique `users.uk_users_email` and `conversations.uk_conversation_swap_request`; FKs `fk_skill_details_user`, `fk_skill_details_skill`, `fk_swap_sender`, `fk_swap_receiver`, `fk_swap_skill_offered`, `fk_swap_skill_wanted`, `fk_conversation_swap_request`, `fk_message_conversation`, `fk_message_sender`, `fk_session_conversation`, `fk_review_reviewer`, `fk_review_reviewee`, `fk_review_session`, `fk_notification_user` | Initial schema creation; `CREATE` and referenced-table `REFERENCES` required. |
| V2 `V2__add_is_read_to_messages.sql` | `ALTER TABLE messages ADD COLUMN is_read BOOLEAN NOT NULL DEFAULT FALSE` | No | Yes | No | No | No | No | Adds read-state column | MySQL DDL implicit commit; no row DML. |
| V3 `V3__add_meetingUrl.sql` | `ALTER TABLE sessions ADD COLUMN meeting_url VARCHAR(500)` | No | Yes | No | No | No | No | Adds meeting URL column | MySQL DDL implicit commit; no row DML. |
| V4 `V4__add_unique_constraints.sql` | `DELETE t1 FROM skill_details t1 INNER JOIN skill_details t2 ...`; same pattern on `reviews`; then two `ALTER TABLE ... ADD CONSTRAINT` statements | No | Yes | Yes | No | No | Yes | Unique `uk_skill_details_user_skill_type(user_id, skill_id, type)`; `uk_reviews_reviewer_session(reviewer_id, session_id)` | Destructively removes later duplicate rows before adding keys. `qa_migrator` needs `SELECT, DELETE` on each target table; table-level grants cover both aliases. Exact predicates follow the matrix. |
| V5 `V5__moderation_reports_and_account_status.sql` | `ALTER TABLE users ADD COLUMN phone, email_verified, phone_verified, account_status`; add `uk_users_phone`; create `reports`, `user_bans`, `admin_actions` | Yes | Yes | No | No | No | No | Unique `uk_users_phone`; FKs `fk_report_reporter`, `fk_report_reported_user`, `fk_report_handled_by`, `fk_user_ban_user`, `fk_user_ban_admin`, `fk_user_ban_lifted_by`, `fk_admin_action_admin`, `fk_admin_action_target`; indexes `idx_reports_status/reason/reporter/reported_user`, `idx_user_bans_user/active`, `idx_admin_actions_target/created` | DDL only; failure may leave partial DDL because MySQL implicitly commits. |
| V6 `V6__session_completion_workflow.sql` | Add `completion_requested_at`, `completion_requested_by`, `completion_disputed_at`, `completed_at` to `sessions`; add FK; `CREATE INDEX idx_sessions_status ON sessions(status)` and `idx_sessions_date ON sessions(date)` | No | Yes | No | No | No | No | FK `fk_session_completion_requested_by`; two named indexes | Requires `ALTER`, `REFERENCES`, and standalone `INDEX` privilege. |
| V7 `V7__expand_review_comment.sql` | `ALTER TABLE reviews MODIFY COLUMN comment VARCHAR(1000)` | No | Yes | No | No | No | No | Column widening | DDL implicit commit; no row DML. |
| V8 `V8__email_verification_tokens.sql` | Add `email_verification_token_hash`, `email_verification_expires_at` to `users`; add unique token-hash constraint | No | Yes | No | No | No | No | Unique `uk_users_email_verification_token_hash` | DDL implicit commit; no row DML. |
| V9 `V9__jwt_token_version.sql` | `ALTER TABLE users ADD COLUMN token_version BIGINT NOT NULL DEFAULT 0` | No | Yes | No | No | No | No | Adds token-version field | DDL implicit commit; no row DML. |
| V10 `V10__session_created_by.sql` | Add nullable `created_by` to `sessions`; FK to `users(id) ON DELETE SET NULL` | No | Yes | No | No | No | No | FK `fk_sessions_created_by` | DDL implicit commit; no row DML. |
| V11 `V11__swap_completion_workflow.sql` | Add `completion_requested_at`, `completion_requested_by` to `swap_requests`; FK from `completion_requested_by` to `users(id) ON DELETE SET NULL` | No | Yes | No | No | No | No | FK `fk_swap_requests_completion_requested_by` | DDL implicit commit; no row DML. |

No `DROP`, `TRUNCATE`, migration `INSERT`, or migration `UPDATE` statements were found in V1-V11. `CREATE`, `ALTER`, `INDEX`, and `REFERENCES` are needed for the DDL chain. V4's exact joined deletes require `SELECT, DELETE` on `skill_details` and `SELECT, DELETE` on `reviews`; no schema-wide application DML is needed for V4.

Exact V4 predicates from `V4__add_unique_constraints.sql`:

```sql
DELETE t1 FROM skill_details t1
INNER JOIN skill_details t2
WHERE t1.id > t2.id
    AND t1.user_id = t2.user_id
    AND t1.skill_id = t2.skill_id
    AND t1.type = t2.type;

DELETE t1 FROM reviews t1
INNER JOIN reviews t2
WHERE t1.id > t2.id
    AND t1.reviewer_id = t2.reviewer_id
    AND t1.session_id = t2.session_id;
```

### Staged SQL Provisioning Design

All statements below are design requirements, not executed SQL. The image's initialization administrator/root is used only for the fresh QA datadir and approved grant stages. Service accounts have no global grants, roles, `GRANT OPTION`, or privileges on any schema other than explicitly listed `skillswap_qa_db` objects. The SQL uses MySQL's IPv4 network/netmask Host form `172.16.250.0/255.255.255.0`; this must exactly match the reserved Compose `qa-data` subnet. Re-check for route/subnet overlap before creating any resources; do not silently substitute `%`.

| Stage | Executor and timing | Exact SQL effect / scope | Privileges and secret handling |
|---|---|---|---|
| 1. Initial bootstrap | MySQL initialization administrator, during first initialization of a fresh QA datadir only | Create `qa_migrator` and `qa_app`; create the exact Flyway 10.20.1 history table and success index from source; grant migration DDL and history-only DML | Initialization administrator needs account-creation and grant authority (`CREATE USER`, schema/table grant authority including `GRANT OPTION`); use image initialization root only here. `qa_migrator`: `CREATE, ALTER, INDEX, REFERENCES` on `skillswap_qa_db.*`; `SELECT, INSERT, UPDATE` only on `skillswap_qa_db.flyway_schema_history`. `qa_app`: no grants. Rendered account SQL contains generated passwords and is secret; template has placeholders only. No `MYSQL_USER` convenience account. |
| 2. Post-V3 migration transition | Controlled QA provisioning administrator, after V1-V3 succeed and before V4 | Grant `SELECT, DELETE` on existing `skill_details` and `reviews` only; no history grant change | Administrator needs grant authority. DML scope is limited to the two V4 tables. SQL contains no passwords. Then run V4-V11 with the one-shot migrator. |
| 3. Post-migration runtime grants | Controlled QA provisioning administrator, only after V4-V11 all succeed | Apply table-by-table `GRANT` statements for `qa_app` based on the runtime matrix; only existing application tables | Administrator needs grant authority. Only operations marked Required in the matrix. Explicitly no grant on `flyway_schema_history`, no schema-wide DML, and no DDL. SQL contains no passwords. |
| 4. Final migrator lock/revoke | Controlled QA provisioning administrator, after migration and grant verification but before app start | `REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'qa_migrator'@'172.16.250.0/255.255.255.0'; ALTER USER 'qa_migrator'@'172.16.250.0/255.255.255.0' ACCOUNT LOCK;` | Administrator needs authority to revoke grants and alter the account. Removes migration grants and prevents later login. SQL contains no passwords. Verify migration grants before locking and verify final locked account grants as the provisioning administrator. |

**Stage 1 SQL shape (placeholders only; not executable until host and secrets are safely substituted):**

```sql
CREATE USER 'qa_migrator'@'172.16.250.0/255.255.255.0' IDENTIFIED BY '<generated-migrator-secret>';
CREATE USER 'qa_app'@'172.16.250.0/255.255.255.0' IDENTIFIED BY '<generated-runtime-secret>';
GRANT CREATE, ALTER, INDEX, REFERENCES ON skillswap_qa_db.* TO 'qa_migrator'@'172.16.250.0/255.255.255.0';
CREATE TABLE skillswap_qa_db.flyway_schema_history (
    installed_rank INT NOT NULL,
    version VARCHAR(50),
    description VARCHAR(200) NOT NULL,
    type VARCHAR(20) NOT NULL,
    script VARCHAR(1000) NOT NULL,
    checksum INT,
    installed_by VARCHAR(100) NOT NULL,
    installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    execution_time INT NOT NULL,
    success BOOL NOT NULL,
    CONSTRAINT flyway_schema_history_pk PRIMARY KEY (installed_rank)
) ENGINE=InnoDB;
CREATE INDEX flyway_schema_history_s_idx
    ON skillswap_qa_db.flyway_schema_history (success);
GRANT SELECT, INSERT, UPDATE ON skillswap_qa_db.flyway_schema_history
    TO 'qa_migrator'@'172.16.250.0/255.255.255.0';
```

The initializer creates the QA schema before this script. `qa_app` receives no `GRANT` at initialization. The quoted placeholders are explanatory, not literal SQL values. The SQL bootstrap artifact is secret-bearing only after rendering; do not print it.

**Migration CLI driver configuration:** The QA `migrate` service must mount the separately staged, trusted `mysql-connector-j-9.1.0.jar` read-only at `/flyway/drivers`, set `jarDirs=/flyway/drivers`, explicitly set `driver=com.mysql.cj.jdbc.Driver`, and use a `jdbc:mysql:` URL containing `disableMariaDbDriver=true`. The exact Connector/J version is resolved from the backend's Spring Boot 3.4.1 BOM and Oracle release notes verify 9.1.0 works with MySQL Server 8.0 and later. The JAR is absent from both local and CLI dependencies in evidence reviewed; provide its checksum from Maven Central/Oracle during approved preparation and verify it locally. Do not mount any MariaDB Connector/J JAR. The migration service also mounts the Flyway SQL directory read-only and receives no `qa_app` credentials.

**Stage 2 SQL after V1-V3:**

```sql
GRANT SELECT, DELETE ON skillswap_qa_db.skill_details TO 'qa_migrator'@'172.16.250.0/255.255.255.0';
GRANT SELECT, DELETE ON skillswap_qa_db.reviews TO 'qa_migrator'@'172.16.250.0/255.255.255.0';
```

**Stage 3 post-migration runtime SQL:**

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.users TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.skills TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.skill_details TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.swap_requests TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, DELETE ON skillswap_qa_db.conversations TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.messages TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.sessions TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, DELETE ON skillswap_qa_db.reviews TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE, DELETE ON skillswap_qa_db.notifications TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE ON skillswap_qa_db.reports TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT, UPDATE ON skillswap_qa_db.user_bans TO 'qa_app'@'172.16.250.0/255.255.255.0';
GRANT SELECT, INSERT ON skillswap_qa_db.admin_actions TO 'qa_app'@'172.16.250.0/255.255.255.0';
```

Do not add `flyway_schema_history`, schema-wide DML, or permissions marked NOT REQUIRED in the runtime matrix. The script must fail closed if an expected application table is missing; do not replace missing-table grants with `ON skillswap_qa_db.*`.

The history-table definition must match the pinned Flyway 10.20.1 source. It is based on `MySQLDatabase.getRawCreateScript`: columns `installed_rank`, `version`, `description`, `type`, `script`, `checksum`, `installed_by`, `installed_on`, `execution_time`, `success`; primary key on `installed_rank`; InnoDB; and index `<history-table>_s_idx` on `success`. This version-coupled bootstrap DDL is a maintenance risk and must be checked against the exact CLI artifact before use. If artifact verification disagrees, stop and redesign; do not widen grants.

The exact V4 operations are `DELETE t1 FROM skill_details t1 INNER JOIN skill_details t2 ...` and `DELETE t1 FROM reviews t1 INNER JOIN reviews t2 ...`. Because both aliases refer to the same base table, table-level `SELECT, DELETE` on that table supplies the required read and delete rights; V4's `ALTER TABLE` statements are covered separately by schema-scoped `ALTER`.

### QA Configuration Isolation Requirements

| Setting / behavior | Existing source behavior | Required QA override and evidence |
|---|---|---|
| `spring.datasource.url` | `application.properties`: `DB_URL` or localhost `skillswap_db?createDatabaseIfNotExist=true` | Set `DB_URL=jdbc:mysql://mysql:3306/skillswap_qa_db?createDatabaseIfNotExist=false&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC`; explicitly set `createDatabaseIfNotExist=false`. This prevents Connector/J from creating a different database. |
| `spring.datasource.username` / `.password` | `DB_USERNAME` defaults to `root`; `DB_PASSWORD` has no safe default | Set `DB_USERNAME=qa_app` and inject only that QA user's password from a local secret; never pass root or migration credentials to `app`. |
| `spring.flyway.enabled` | `application.properties` explicitly sets `true` | Set `SPRING_FLYWAY_ENABLED=false` on the QA app. Verify effective configuration before app startup; the app receives no `FLYWAY_*` or `SPRING_FLYWAY_*` migration identity values. |
| `spring.flyway.baseline-on-migrate` | `application.properties` sets `true` | Set false for any Spring migration process; the app has Flyway disabled. Standalone CLI uses explicit baseline setting false. Never use baseline to adopt an unknown schema. |
| Hibernate DDL | `spring.jpa.hibernate.ddl-auto=validate` | Keep explicitly `validate`; do not set `update`, `create`, or `create-drop`. Hibernate validates mappings but does not create schema. |
| SMTP | Defaults to Gmail `smtp.gmail.com:587`, auth/STARTTLS enabled; `MAIL_USERNAME` placeholder is required | Set `MAIL_HOST=mailpit`, `MAIL_PORT=1025`, `MAIL_SMTP_AUTH=false`, `MAIL_STARTTLS=false`, synthetic `.test` `MAIL_USERNAME`/`MAIL_FROM`, and empty/non-secret password. Ensure the QA service has no external route and mail capture does not forward. |
| Upload directory | `UPLOAD_DIR` defaults to relative `uploads`; `FileStorageService` creates it at startup | Set `UPLOAD_DIR=/app/uploads`, mount only the new QA uploads volume, and verify non-root writability before app startup. |
| HTTP CORS | `SecurityConfig` allows exactly `app.frontend.url`, default localhost:5173, with credentials | Set `FRONTEND_URL=http://localhost:5174`; do not use wildcard origins. |
| WebSocket origin | `WebSocketConfig` reads `app.websocket.allowed-origins`, default localhost:5173 | Set `WS_ALLOWED_ORIGINS=http://localhost:5174`; browser URL is `ws://localhost:8081/ws`. |
| Frontend env timing | Dockerfile runs `npm run dev`; `vite.config.js` reads `process.env.VITE_PROXY_TARGET` when Vite loads. API and WebSocket code use `import.meta.env.VITE_API_URL` and `VITE_WS_URL`. | In this dev-server container, provide proxy and client Vite variables at container startup, before Vite starts; client values are exposed in served browser code. If switching to `vite build`, `import.meta.env` values are compiled at build time and are not changed by setting container runtime variables afterward. `VITE_PROXY_TARGET=http://app:8080`, `VITE_API_URL` empty, `VITE_WS_URL=ws://localhost:8081/ws`; no secrets in any `VITE_*`. |

These are required overrides, not implemented settings. No QA Compose or environment file exists in scope, so their effective resolution is **NOT VERIFIED** until a separately approved file-creation phase and safe allowlisted validation. The app's current defaults are unsafe for QA if inherited.

## Risks And Controls

| Risk | Control |
|---|---|
| Existing `skillswap_db` or volume touched | Do not use the development Compose file, its fixed container names, or its named volume. Use a dedicated project, MySQL container, volume, network, and credentials; verify identities and grants before migrations. |
| Existing Docker resources affected | Preserve all existing containers, volumes, and networks. In particular, never inspect, delete, rename, mount, or reuse anonymous volume `b39e30e41e67aa529b0ae0bcab02b6f8affe12e0af7c9a7f1d581f22b1a784f8` or use the stopped `ptc-mysql-test` container. Use only newly created QA project-scoped resources after approval. |
| Wrong Engine or reused resources | Confirm context `desktop-linux` and Engine version `29.4.3`; use only the explicit QA Compose file and project name. Do not use external volumes/networks, global names, or `container_name`. Validate resource names against the proposed QA project without enumerating or inspecting existing volumes or networks. |
| Port collision or unintended exposure | Check listeners immediately before startup; use loopback-only QA mappings. Choose different ports and update URLs if occupied. |
| Build path or build-context leakage | Use `../SkillSwap_FrontEnd` with the actual directory case. Add `.dockerignore` files excluding `.env*`, `.git`, local uploads, frontend `node_modules`, and build output not needed by each build. Do not send secrets to the daemon or copy them into images. |
| Inherited configuration overrides QA | Use a separate ignored `.env.qa.local` and pass it with explicit `--env-file`. Environment variables in the invoking shell can override values from that file; check for every variable referenced by the QA Compose model and relevant `COMPOSE_*` controls, and stop if any unexpected inherited value is set. Use a clean, controlled invocation with explicit values. Validate with `docker compose ... config --quiet`; never print or log rendered configuration, `config --environment`, secrets, or normalized Compose output. If inspecting effective configuration is necessary, use a local validator that emits only allowlisted non-secret checks or pass/fail results. Keep secrets out of the frontend build context and all `VITE_*` variables. |
| Flyway writes to the wrong schema or runtime has DDL access | Pin CLI and application datasource to `skillswap_qa_db`; initialize the version-matched history table before table-level grants; grant only required schema DDL, history table `SELECT, INSERT, UPDATE`, and V4 target-table `SELECT, DELETE`. Set `SPRING_FLYWAY_ENABLED=false`; runtime gets only the reviewed table-level DML matrix and no history access. |
| Email reaches real recipients | Use Mailpit only, synthetic addresses, disabled SMTP authentication/TLS for the local sink, and restricted outbound networking. Never reuse development or production SMTP credentials. |
| Upload permissions or cross-environment files | Use a separate QA volume and a QA backend image that creates `/app/uploads` with ownership suitable for its non-root application user. Verify writability without mounting the development upload directory. |
| Secrets in images, logs, inspect output, or traces | Keep secrets in a local ignored file or secret store, out of images and reports. Compose environment values can still be visible to local Docker administrators through inspection; restrict host access. Avoid logging tokens and captured verification links. |
| Shared tags and unrepeatable dependencies | Use project-scoped image names and reviewed, pinned base image versions/digests. Image builds and dependency downloads can affect shared daemon caches; they do not prove complete daemon-level isolation. |

## Files Required After Approval

| Project | File | Purpose |
|---|---|---|
| Backend | `docker-compose.qa.yml` (new) | Standalone QA services, loopback ports, private network, volumes, and explicit settings. Do not extend the development Compose file. |
| Backend | `Dockerfile.qa` (new) | Build the backend in an isolated multi-stage image and prepare the writable non-root uploads directory; avoid changing the host's development `target` output. |
| Backend | `.dockerignore` (new) | Exclude local secrets, Git metadata, uploads, and unnecessary build output from the QA build context. |
| Frontend | `.dockerignore` (new) | Exclude local secrets, Git metadata, `node_modules`, and build output from the frontend context. |
| Backend | `.env.qa.local` or Docker secrets (new, local only) | QA interpolation values and references to distinct root, runtime, and migrator secrets; never commit or include in build contexts. Ordinary Community migration does not require a paid license. |
| Backend | `docker/mysql/init/01-qa-bootstrap.sql.template` (new, non-secret) | Fresh-datadir-only creation of `qa_migrator`, `qa_app`, Flyway 10.20.1 history table/index, migration DDL grants, and history-table-only DML grants. Password placeholders only. |
| Local QA secret directory | `01-qa-bootstrap.sql` (new, rendered/local only) | Rendered bootstrap with independently generated passwords; contains secrets, mounted read-only only during fresh QA initialization. |
| Backend | `docker/mysql/grants/02-qa-v4-migration.sql` (new, non-secret) | After V1-V3, grant `SELECT, DELETE` only on existing `skill_details` and `reviews` to `qa_migrator`. |
| Backend | `docker/mysql/grants/03-qa-app-dml.sql.template` (new, non-secret) | Post-migration table-level runtime grants generated from the reviewed matrix; omit `flyway_schema_history` and all unneeded operations. |
| Backend | `docker/mysql/grants/04-qa-lock-migrator.sql` (new, non-secret) | Revoke all migrator privileges and lock the account after migration and verification. |
| Local QA driver directory | `mysql-connector-j-9.1.0.jar` (new, local-only dependency) | Trusted Connector/J driver mounted read-only to `/flyway/drivers`; pin and verify its trusted artifact checksum. Do not commit it or include it in either app image. |
| Backend | Flyway CLI config for `jarDirs`, `driver`, and URL | Explicitly load Connector/J 9.1.0 and select `com.mysql.cj.jdbc.Driver`; `disableMariaDbDriver=true` prevents fallback. Keep credentials in secret injection, separate from this non-secret config. |

No existing source code, development Compose file, database, volume, or network needs modification. The four SQL artifacts above are proposed only; none was created. Account bootstrap is only for a new QA datadir and must never be run against another schema or existing volume. The current frontend Dockerfile can be used after its context is protected; changing it to use pinned images and `npm ci` is an optional follow-up.

## Implementation Sequence

1. Keep this report **NOT READY** until the immutable Flyway image's contents are verified against 10.20.1 source without violating the no-pull rule, the Connector/J checksum is verified, and the reserved data subnet is confirmed non-overlapping. No license entitlement is required for ordinary Community `migrate`.
2. After approval for QA file creation only, create the listed QA files. Verify history DDL against Flyway 10.20.1 source and the pinned image provenance; install only Connector/J 9.1.0 with `jarDirs`, explicit driver, and MariaDB fallback disabled. Ensure the account bootstrap grants no `qa_app` privileges; derive and review runtime grants from the source matrix. Do not use the development `.env`.
3. Before any build/start approval, validate the QA Compose model without printing rendered configuration, inspect only allowed QA environment-variable names for conflicts, verify loopback port availability, and confirm no external network/volume references. Never inspect existing volumes or networks.
4. Only after separate approval for database, container, volume, and network creation, initialize one fresh QA datadir with the recorded schema charset/collation and explicit `qa-data` subnet. The init SQL creates exactly two service users and the version-matched history table/index; `qa_migrator` gets schema DDL plus history-table `SELECT, INSERT, UPDATE`, and `qa_app` has no grants. On any error, stop; do not retry on an existing datadir or resource.
5. After MySQL health and identity verification, and separate migration approval, run Flyway through V3. Stop on failure. As the controlled QA provisioning administrator, grant `SELECT, DELETE` on existing `skill_details` and `reviews` only; verify grants; then explicitly run V4-V11. MySQL DDL may partially commit. On any failure, do not apply runtime grants or start the app; revoke/lock the migrator and preserve state for separately reviewed recovery. Never auto-run `repair`, `clean`, or destructive retries.
6. Only after all migrations succeed, apply the reviewed `qa_app` table-level DML grants. Verify `CURRENT_USER()`, `DATABASE()`, and full `SHOW GRANTS` separately as `qa_app` and `qa_migrator`, selecting only `skillswap_qa_db`. Confirm no history access for `qa_app`, then revoke all migrator grants and lock it. If identity or grants differ from the approved matrices, do not start the app.
7. After separate application-startup approval, start only the QA app with `qa_app` credentials, explicit `SPRING_FLYWAY_ENABLED=false`, QA datasource `createDatabaseIfNotExist=false`, and all other required overrides. Confirm the QA UI/API/WebSocket, SMTP capture, and uploads before authenticated testing.
8. Only after separate account-creation approval, create synthetic verified users and a QA-only administrator. Keep tokens, credentials, and mail contents out of logs and reports.

## Commands For Later Use Only

The following are **documentation only**. Engine/context and running-container status were reported as inspected; no implementation command was executed for this report update. These commands depend on proposed files and values being reviewed and created after approval. Run from the backend directory in PowerShell; stop on any unexpected context, inherited variable, resource, port, or command failure. Do not inspect existing volumes or networks. Do not use `down -v`, `prune`, development stack commands, or cleanup operations against existing resources.

```powershell
Set-Location 'C:\Users\evo\Desktop\Projects\SkillSwap_Backend'
docker context show
docker version
docker compose version
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in @(5174, 8081, 8026) } | Select-Object LocalAddress, LocalPort
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml config --quiet
```

Before Compose validation, compare the names of all variables referenced by the QA Compose file with the invoking shell's environment and stop if any unexpected inherited value can override the explicit QA file. Do not print environment values. `config --quiet` is a syntax/interpolation check, not evidence that the services, grants, or network policy are isolated; do not run `config` in a mode that prints the resolved model.

Review the non-secret QA model and verify its explicit datasource and Flyway settings without printing the rendered model, which contains secrets. The following build command requires build approval:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml build
```

The following command creates QA containers, volumes, and the QA database and requires explicit approval for those operations. The approved bootstrap must run only on the newly created QA MySQL datadir; no existing volume or database may be inspected or reused:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml up -d mysql mailpit
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml ps
```

Only after explicit approval for QA database creation and verification, connect solely to `skillswap_qa_db` as the account being checked. Enter the password directly at the prompt; never put it in a command or report. Run the following for `qa_migrator` after its grants are staged and for `qa_app` after post-migration grants. These checks must return the expected QA account and schema; inspect the full grants and compare them with the approved grant matrix. Do not connect to, query, or select `skillswap_db` or any existing database:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml exec mysql mysql --user=qa_app --password --database=skillswap_qa_db
```

Use the same command with `--user=qa_migrator` when verifying migration grants; verify each identity in a separate connection.

```sql
SELECT CURRENT_USER(), DATABASE();
SHOW GRANTS;
```

Run the same checks separately as `qa_migrator` and `qa_app`, always selecting only `skillswap_qa_db`. Do not start the application unless the QA account/schema identities and full grant sets match the approved staged design. The existing app-start command below is documentation only and is safe only after both migration completion and post-migration runtime grant verification, with `SPRING_FLYWAY_ENABLED=false` explicit:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml up -d app frontend
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml ps
```

## Blockers And Assumptions

- Docker Engine is accessible on `desktop-linux`; no containers are running and seven existing project containers are stopped. They are not QA resources and must remain untouched.
- The identified anonymous volume mounted by `ptc-mysql-test` is protected and must not be inspected, deleted, renamed, or reused. Existing volumes and networks remain out of scope and untouched.
- Candidate ports are only a point-in-time check from the earlier inspection. SMTP capture, effective QA network isolation, QA schema state, MySQL grants, and actual API/WebSocket behavior remain unverified.
- **Corrected finding:** MySQL 8.0 does not require Premium for normal Community `migrate`. The 10.20.1 helper only logs when server version is older than 8.0 and is outside Redgate community support. No Premium-license blocker is asserted.
- **BLOCKER:** The official CLI POM and assembly include `flyway-mysql:10.20.1`, but the proposed OCI image was not pulled or otherwise inspected, so its embedded CLI module/build cannot be tied byte-for-byte to those source files under the no-pull restriction. Registry tag/digest and linux/amd64 metadata are verified; image bytes are not independently inspected.
- **BLOCKER:** Connector/J is not included in the CLI POM/assembly and is not included with the backend evidence as a CLI-mounted driver. The candidate exact artifact is `com.mysql:mysql-connector-j:9.1.0`; Oracle release notes state MySQL Server 8.0+ compatibility, but the JAR checksum/file bytes must be verified before use. `jarDirs`, explicit `com.mysql.cj.jdbc.Driver`, and `disableMariaDbDriver=true` are required.
- **BLOCKER:** The history-table SQL is field-for-field matched to the exact 10.20.1 MySQL source, including nullability, widths, defaults, PK, success index, InnoDB, and inherited charset/collation. The actual image binary was not inspected; do not initialize until the pinned image provenance is confirmed to correspond to this source version.
- **Resolved (2026-12-07, read-only inspection):** The QA data subnet was replaced with approved `172.16.250.0/24` (MySQL host netmask `172.16.250.0/255.255.255.0`). Inspection found no overlap with existing Docker network subnets or specific host routes; it is outside Docker built-in default pools. The earlier `172.30.240.0/24` proposal was rejected because it falls inside the built-in `172.28.0.0/14`/`172.30.0.0/16` pool range. Re-verify routes/pools immediately before creating resources. Account Host forms remain MySQL IPv4 netmask, not `%` or service DNS names.
- **BLOCKER:** The QA override files do not exist. Effective Spring datasource, Flyway disablement, SMTP, upload, CORS/WebSocket origins, Vite environment, and network isolation therefore remain unvalidated.
- The runtime privilege matrix is source-derived from the inspected entities, repositories, services, controllers, and workflows. It still requires application-owner review and permission tests before its grant script is approved.
- V4's `SELECT`/`DELETE` grants are table-scoped; runtime `qa_app` receives only the table/operation matrix and never `flyway_schema_history`.
- The existing host MySQL installation and `skillswap_db` were not connected to or modified. No database contents were accessed and no migration was run.

## Final Readiness Decision

**NOT READY — ADDITIONAL AUDIT OR DESIGN WORK REQUIRED**

Phase 1 file creation is not approved by this audit. Resolve the pinned image-content provenance, Connector/J JAR checksum/file verification, QA subnet-overlap check, and final runtime-grant review before requesting approval again. No Docker or database operations were executed during this audit.