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
    Net[Project-scoped QA network] --- Frontend
    Net --- Backend
    Net --- DB
    Net --- MailUI
```

**Recommendation, not deployed:** Use a standalone Compose file with project name `skillswapqa`, no `container_name`, no external networks or volumes, and newly created project-scoped QA database and uploads volumes only after explicit approval. Never reference, mount, inspect, or reuse any existing Docker volume or network, especially the protected anonymous volume identified above. Use a dedicated MySQL container initialized with the new empty `skillswap_qa_db`; do not publish its port to the host. Bind frontend `5174:5173`, backend `8081:8080`, and Mailpit UI `8026:8025` to `127.0.0.1` only. Mailpit SMTP stays on the QA network at port 1025.

For network isolation, attach only the QA frontend, backend, database, and Mailpit services to a newly created project-scoped Docker network configured as internal, with no external network attachments. This prevents ordinary container egress through that network; verify the behavior on the selected Docker Engine and do not treat a Docker network as a boundary against the host or Docker administrators. Host browser access remains through the explicit loopback-published frontend and backend ports: open the UI at `http://localhost:5174`, route frontend API/upload requests to `http://app:8080` over the QA network, and configure browser WebSocket traffic for `ws://localhost:8081/ws`. MySQL remains unpublished, and Mailpit's web UI is available only at `http://localhost:8026`. Confirm the frontend proxy and backend allowed-origin settings match these exact addresses before authenticated testing.

### Migration Privilege Review

Read-only review of all eleven backend scripts under `src/main/resources/db/migration` (V1 through V11): V1 creates the core tables and foreign keys; V2-V3 alter existing tables; V4 deletes duplicate rows from `skill_details` and `reviews`, then adds unique constraints; V5 adds columns/constraints and creates moderation tables; V6-V11 add or alter columns, foreign keys, and indexes. The scripts contain no `DROP`, `TRUNCATE`, `INSERT`, or `UPDATE` statements. For MySQL 8.0, the script-level privileges are `CREATE`, `ALTER`, and `REFERENCES` on the QA schema, plus `SELECT` and `DELETE` for V4's duplicate-cleanup queries. `ALTER` covers the index/constraint changes performed with `ALTER TABLE`.

A strictly DDL-only migration account cannot run this chain: V4 performs `SELECT`/`DELETE`, and Flyway must create and use `flyway_schema_history`. The current report does not name a Flyway CLI version or image digest; the backend Maven Flyway version is managed by its Spring Boot parent and is not proof of the separate CLI version. Therefore, exact version-specific CLI behavior is not yet verified. Before implementation, pin an exact CLI version and image digest, then verify its normal `migrate` history-table and locking operations against MySQL 8.0. Do not infer this from an unversioned image tag. The least-privilege sequence below covers the reviewed migration SQL and ordinary history-table creation/read/recording; it excludes `clean`, `repair`, and other administrative commands. Add no history-table `UPDATE`/`DELETE` unless the selected CLI's documented normal migrate path demonstrates they are required.

Do not grant privileges on tables before they exist. At fresh initialization, `qa_migrator` receives schema-scoped `CREATE`, `ALTER`, `INDEX`, and `REFERENCES`, plus temporary schema-scoped `SELECT` and `INSERT` needed for Flyway to create, read, and record its initially absent history table. Be explicit: while those grants exist, the migrator technically can select from and insert into any table in this one QA schema. This is temporary migration-only authority, not a least-privilege table grant; it is never granted to `qa_app`, never used by the running application, and must be removed immediately after Flyway creates the history table. No schema-wide `UPDATE` or `DELETE` is granted. Run V1-V3 with Flyway's target set to V3; after the history table and application tables exist, revoke schema-scoped `SELECT`/`INSERT`, grant `SELECT`/`INSERT` only on `flyway_schema_history`, and grant `SELECT`/`DELETE` only on `skill_details` and `reviews` for V4. Then run the remaining migrations. Retain the schema-scoped DDL privileges only for that migration run, and revoke them or lock the one-shot migrator after successful completion. If the selected CLI requires additional ordinary-migrate privileges, document and scope them to the history table where possible before approval; never silently add general application DML or `GRANT OPTION`.

### QA Database Provisioning And Flyway

Provision only a brand-new, project-scoped QA MySQL datadir and the `skillswap_qa_db` schema. On first initialization, the official MySQL image creates the schema from `MYSQL_DATABASE` and initializes its root account. Provide the root bootstrap password from a local secret file (`MYSQL_ROOT_PASSWORD_FILE`); do not set `MYSQL_USER`/`MYSQL_PASSWORD`, because that convenience account receives broad privileges on the configured database. The reviewed SQL init template runs as the image's initialization administrator and creates exactly two service accounts: `qa_migrator` and `qa_app`. Initially grant `qa_migrator` only `CREATE`, `ALTER`, `INDEX`, `REFERENCES`, and temporary `SELECT`, `INSERT` on `skillswap_qa_db.*` as described above. Create `qa_app` with no grants. Neither service account receives global privileges, roles, `GRANT OPTION`, or access to `skillswap_db` or any other database. The root bootstrap credential stays out of both service environments; retain it only in the protected local secret store for the separately approved post-migration grant operation, then remove it from the QA host when provisioning is complete.

Keep the non-secret account-init SQL template in the backend and render a local-only init SQL file with independently generated QA passwords and SQL-literal-safe substitution. Restrict access to the rendered file, never print it or include it in an image, and mount it read-only. The MySQL image executes init scripts only when initializing an empty datadir; do not rerun bootstrap against an existing volume. The table-scoped grants for V4 and `flyway_schema_history` are applied only after V1-V3 have created those tables. Runtime grants are a separate post-migration operation and are not part of the MySQL initialization script.

The proposed Compose `migrate` service uses a version-and-digest-pinned Flyway CLI image, mounts only `src/main/resources/db/migration` read-only, and receives only `qa_migrator` credentials. Put it behind an opt-in Compose profile, set `restart: "no"`, and make it depend on MySQL with `condition: service_healthy`. It has no published ports and no dependency on or invocation from the normal app service. Explicitly run the V1-V3 phase with target V3, apply the reviewed staged grant change, then run the remaining migrations. Require successful completion before separately applying runtime grants and starting the app. Do not make the app depend on the migration service in Compose, because that can cause an implicit migration run during app startup.

Keep the connection settings distinct:

- **Application Spring datasource:** `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` populate `spring.datasource.url`, `.username`, and `.password` from `application.properties`. For the QA app, point these only to `mysql:3306/skillswap_qa_db` and use the runtime identity.
- **Migration service Flyway datasource:** the standalone Flyway CLI uses `FLYWAY_URL`, `FLYWAY_USER`, and `FLYWAY_PASSWORD`, pointed at the same QA schema but using the migration identity. This job does not need the Spring application datasource or runtime credentials. If a Spring Boot-based migrator is ever chosen instead, set `spring.flyway.url`, `spring.flyway.user`, and `spring.flyway.password` explicitly; otherwise Spring Boot can fall back to the primary datasource credentials.
- **Runtime Flyway disablement:** existing `application.properties` sets `spring.flyway.enabled=true` by default. The QA app service must explicitly set `SPRING_FLYWAY_ENABLED=false` and must not receive `FLYWAY_*` or `SPRING_FLYWAY_*` migration credentials. This ensures application startup uses only its DML-limited datasource and does not run migrations implicitly.

After all migrations succeed, derive a reviewed runtime table/operation allowlist from the backend's JPA entities, repositories, service call paths, native queries, and the intended QA workflows. For each table, record the specific `SELECT`, `INSERT`, `UPDATE`, and/or `DELETE` operations actually used; validate the list with application owners and permission-focused QA tests. Generate a post-migration grant script from that checked-in, non-secret allowlist. Run it as the separately controlled QA provisioning administrator only after migration success. Grant `qa_app` table-level privileges only on those existing application tables and only for the listed operations. Never grant `skillswap_qa_db.*` DML to `qa_app`; explicitly omit `flyway_schema_history`, all DDL privileges, and all tables/operations absent from the approved list. Keep the two QA service accounts limited to `skillswap_qa_db`; neither may access `skillswap_db` or any other database. Use a new QA-only JWT secret, a distinct QA uploads volume mounted at a writable path such as `/app/uploads`, and keep `SPRING_FLYWAY_BASELINE_ON_MIGRATE=false` for the migration job.

Configure the frontend container with `VITE_PROXY_TARGET=http://app:8080`, an empty `VITE_API_URL` so Axios uses `/api`, and `VITE_WS_URL=ws://localhost:8081/ws` for the host browser. These `VITE_*` values are client-visible build/runtime configuration and must never contain secrets. Set `FRONTEND_URL` and `WS_ALLOWED_ORIGINS` to `http://localhost:5174`. Configure the backend for `MAIL_HOST=mailpit`, port `1025`, SMTP authentication and STARTTLS disabled, and a synthetic `.test` sender. Supply any required mail username as a non-secret synthetic value. The capture sink must not forward messages externally. Keep normal email verification enabled.

## Risks And Controls

| Risk | Control |
|---|---|
| Existing `skillswap_db` or volume touched | Do not use the development Compose file, its fixed container names, or its named volume. Use a dedicated project, MySQL container, volume, network, and credentials; verify identities and grants before migrations. |
| Existing Docker resources affected | Preserve all existing containers, volumes, and networks. In particular, never inspect, delete, rename, mount, or reuse anonymous volume `b39e30e41e67aa529b0ae0bcab02b6f8affe12e0af7c9a7f1d581f22b1a784f8` or use the stopped `ptc-mysql-test` container. Use only newly created QA project-scoped resources after approval. |
| Wrong Engine or reused resources | Confirm context `desktop-linux` and Engine version `29.4.3`; use only the explicit QA Compose file and project name. Do not use external volumes/networks, global names, or `container_name`. Validate resource names against the proposed QA project without enumerating or inspecting existing volumes or networks. |
| Port collision or unintended exposure | Check listeners immediately before startup; use loopback-only QA mappings. Choose different ports and update URLs if occupied. |
| Build path or build-context leakage | Use `../SkillSwap_FrontEnd` with the actual directory case. Add `.dockerignore` files excluding `.env*`, `.git`, local uploads, frontend `node_modules`, and build output not needed by each build. Do not send secrets to the daemon or copy them into images. |
| Inherited configuration overrides QA | Use a separate ignored `.env.qa.local` and pass it with explicit `--env-file`. Environment variables in the invoking shell can override values from that file; check for every variable referenced by the QA Compose model and relevant `COMPOSE_*` controls, and stop if any unexpected inherited value is set. Use a clean, controlled invocation with explicit values. Validate with `docker compose ... config --quiet`; never print or log rendered configuration, `config --environment`, secrets, or normalized Compose output. If inspecting effective configuration is necessary, use a local validator that emits only allowlisted non-secret checks or pass/fail results. Keep secrets out of the frontend build context and all `VITE_*` variables. |
| Flyway writes to the wrong schema or runtime has DDL access | Pin the migration CLI URL and application `spring.datasource` URL to the QA hostname and schema; disable automatic database creation and migration baselining. The migration account needs `CREATE`, `ALTER`, and `REFERENCES`, V4's narrowly scoped `SELECT`/`DELETE`, and Flyway history-table bookkeeping rights, so it cannot literally be DDL-only. Keep it one-shot and separate from the runtime identity, which receives only needed application DML. Set `SPRING_FLYWAY_ENABLED=false` in the app and do not provide migration credentials there. |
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
| Backend | `.env.qa.local` (new, local only) | QA-only secrets and interpolation values; backend `.gitignore` already ignores `.env.*`. Never commit or include it in a Docker context. |
| Backend | `docker/mysql/init/01-qa-accounts.sql.template` (new, non-secret) | Reproducible account/schema-scoped grant definition for the two QA identities; contains placeholders, never real passwords. |
| Local QA secret directory | `01-qa-accounts.sql` (new, rendered/local only) | Rendered from the template with SQL-safe QA password literals; mount read-only into MySQL initialization. Keep outside version control and out of image build contexts. |
| Backend | `docker/mysql/grants/02-qa-app-dml.sql.template` (new, non-secret) | Table-level DML grants generated from the reviewed runtime table/operation allowlist; must omit `flyway_schema_history` and schema-wide grants. |
| Local QA secret directory | `02-qa-app-dml.sql` (new, rendered/local only) | Rendered post-migration grant script; apply only against the new QA schema using the controlled provisioning administrator, never during MySQL initialization. |

No existing source code, development Compose file, database, volume, or network needs modification. The QA accounts are created only by the approved bootstrap against a new QA datadir; they are not created manually in the development database. The current frontend Dockerfile can be used after its context is protected; changing it to use pinned images and `npm ci` is an optional follow-up.

## Implementation Sequence

1. Obtain explicit approval for each relevant operation, including Docker configuration files, image builds, QA-only database/volume/network creation, migrations, application startup, and later account creation. The current Engine context is `desktop-linux` and accessible, but do not touch the seven stopped containers or any pre-existing volume or network. Preserve the identified anonymous volume exactly.
2. Create and review only the QA-specific files and local secrets after approval. Check `.dockerignore` coverage, exact path casing, project name, no external resources, non-root upload ownership, fixed QA URLs, bootstrap SQL and schema-only grants, separate migration/runtime credentials, migration privilege requirements, mail capture settings, internal-only service networking, and localhost bindings. Do not use the existing development `.env` for interpolation.
3. Check all Compose-referenced and `COMPOSE_*` environment names for unexpected inherited values, validate the QA Compose model with `config --quiet` without displaying resolved configuration, check available host ports, and build only QA images after build approval. A successful syntax check does not prove resource or network isolation.
4. After explicit approval, initialize a fresh QA datadir and `skillswap_qa_db`; the initialization script creates `qa_migrator` with the stated temporary bootstrap grants and `qa_app` with no privileges. If initialization fails, do not start migrations or the app and do not reuse any existing datadir, volume, or database.
5. After separate migration approval, wait for QA MySQL health, run the pinned Flyway job only through V3, and stop on any failure. On success, use the QA provisioning administrator to revoke `SELECT`/`INSERT` on `skillswap_qa_db.*`, grant those only on `flyway_schema_history`, and grant `SELECT`/`DELETE` only on `skill_details` and `reviews`; verify the grants before continuing. Then explicitly run Flyway V4 onward. If either migration phase fails, do not grant runtime access or start the application; revoke temporary schema-scoped DML immediately, lock/disable the migrator unless an approved recovery step requires it, preserve the QA state for reviewed recovery, and do not automatically rerun, repair, clean, or recreate it.
6. Only after every migration succeeds, apply the reviewed table-level `qa_app` DML script as the controlled QA provisioning administrator. Verify both accounts' identity, selected database, and grants over a QA-only connection; confirm `qa_app` has only approved application-table DML and no `flyway_schema_history` access, and confirm `qa_migrator` is disabled or has had its migration grants revoked. If a grant or verification fails, do not start the app; correct and re-verify the grants first.
7. After separate application-startup approval, start the app with only `qa_app` credentials and `SPRING_FLYWAY_ENABLED=false`. Confirm the QA UI, API, WebSocket origin, SMTP capture, and upload path. Do not begin authenticated testing until isolation is confirmed.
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
- The future commands assume an exact version-and-digest pin for the Flyway CLI, a separately reviewed account bootstrap, staged migration grants, a post-migration runtime table/operation allowlist and grant script, and an app service with Flyway disabled; these must be reviewed before any use.
- The migration scripts were read from the backend. A literal DDL-only migration account is incompatible with V4's duplicate cleanup and Flyway history writes. Temporary `SELECT`/`INSERT` are explicitly scoped to the fresh QA schema and one-shot migrator only until table-scoped history privileges can be applied; V4 `SELECT`/`DELETE` are table-scoped after V1-V3. No schema-wide runtime DML is granted.
- The existing host MySQL installation and `skillswap_db` were not connected to or modified. No database contents were accessed and no migration was run.