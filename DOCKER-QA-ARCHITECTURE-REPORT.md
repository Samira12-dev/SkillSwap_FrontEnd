# SkillSwap Docker QA Architecture Report

**Inspection date:** 2026-11-25  
**Scope:** Sibling `SkillSwap_FrontEnd` and `SkillSwap_Backend` projects.  
**Status:** Inspection and planning only. No containers, images, databases, volumes, accounts, migrations, or application processes were created or started. No MySQL connection was made.

## Verified Findings

- Docker CLI **29.4.3** and Docker Compose **v5.1.3** are installed. `docker version` could not connect to the configured Docker Desktop Linux Engine named pipe. Docker Desktop may be installed, but the Engine is not currently reachable; its running state was not independently established.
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
    Backend -->|mysql:3306, QA credentials| DB[(QA MySQL: skillswap_qa_db)]
    DB --> DBVol[Project-scoped QA database volume]
    Backend --> Uploads[Project-scoped QA uploads volume]
    Net[Project-scoped QA network] --- Frontend
    Net --- Backend
    Net --- DB
    Net --- MailUI
```

**Recommendation, not deployed:** Use a standalone Compose file with project name `skillswapqa`, no `container_name`, no external networks or volumes, and project-scoped database and uploads volumes. Use a dedicated MySQL container, initialized with the new empty `skillswap_qa_db`; do not publish its port to the host. Bind frontend `5174:5173`, backend `8081:8080`, and Mailpit UI `8026:8025` to `127.0.0.1`. Mailpit SMTP stays internal on port 1025. Use a dedicated internal QA network and restrict outbound access; verify the actual network policy on the selected Docker Engine, since a network name alone is not a security boundary.

Set the backend's datasource and Flyway URLs explicitly to `jdbc:mysql://mysql:3306/skillswap_qa_db?createDatabaseIfNotExist=false&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC`. Use only QA-scoped database identities, a new QA-only JWT secret, and a distinct uploads volume mounted at a writable path such as `/app/uploads`. Set `SPRING_FLYWAY_BASELINE_ON_MIGRATE=false`. Give the migrator only required schema privileges and use a separate least-privilege runtime identity where practical; the standard MySQL image's initial `MYSQL_USER` receives broad privileges on its configured database. Verify grants explicitly rather than assuming least privilege. Never give either identity access to `skillswap_db`.

Configure the frontend container with `VITE_PROXY_TARGET=http://app:8080`, an empty `VITE_API_URL` so Axios uses `/api`, and `VITE_WS_URL=ws://localhost:8081/ws` for the host browser. Set `FRONTEND_URL` and `WS_ALLOWED_ORIGINS` to `http://localhost:5174`. Configure the backend for `MAIL_HOST=mailpit`, port `1025`, SMTP authentication and STARTTLS disabled, and a synthetic `.test` sender. Supply any required mail username as a non-secret synthetic value. The capture sink must not forward messages externally. Keep normal email verification enabled.

## Risks And Controls

| Risk | Control |
|---|---|
| Existing `skillswap_db` or volume touched | Do not use the development Compose file, its fixed container names, or its named volume. Use a dedicated project, MySQL container, volume, network, and credentials; verify identities and grants before migrations. |
| Wrong Engine or reused resources | Verify Docker context and server; use only the explicit QA Compose file and project name. Do not use external volumes, global names, or `container_name`. Inspect project-scoped resource identities before startup. |
| Port collision or unintended exposure | Check listeners immediately before startup; use loopback-only QA mappings. Choose different ports and update URLs if occupied. |
| Build path or build-context leakage | Use `../SkillSwap_FrontEnd` with the actual directory case. Add `.dockerignore` files excluding `.env*`, `.git`, local uploads, frontend `node_modules`, and build output not needed by each build. Do not send secrets to the daemon or copy them into images. |
| Inherited configuration overrides QA | Use a separate ignored `.env.qa.local` and explicit `--env-file`; shell variables take precedence, so check for conflicting `QA_` and `COMPOSE_` variables and stop if present. Explicitly set datasource, Flyway, mail, origins, and frontend URLs in the QA Compose file. Do not print rendered configuration or secrets. |
| Flyway writes to the wrong schema | Fix both datasource and Flyway URLs to the QA service and schema, disable baselining and automatic database creation, verify the empty schema and grants first, and start the backend only after separate migration and startup approval. Backend startup runs Flyway. |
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

Optional: a non-secret QA environment template and a reviewed QA-only bootstrap for separate database identities may be added after approval. No existing source code, development Compose file, database, or volume needs modification. The current frontend Dockerfile can be used after its context is protected; changing it to use pinned images and `npm ci` is an optional follow-up.

## Implementation Sequence

1. Obtain explicit approval for each relevant operation, including Docker configuration files, image builds, database/volume creation, migrations, application startup, and later account creation. Restore and verify the intended Docker Engine; do not assume the existing Engine context is safe.
2. Create and review the QA-only files and local secrets. Check `.dockerignore` coverage, exact path casing, project name, no external resources, non-root upload ownership, fixed QA datasource and Flyway URLs, mail capture settings, and localhost bindings. Do not use the existing development `.env` for interpolation.
3. Check environment-variable names for conflicts, validate the QA Compose model without printing it, check available host ports, and build only QA images. A successful Compose syntax check does not prove isolation.
4. After explicit database/volume creation approval, start **only** QA MySQL and Mailpit. Verify the QA container and volume identities. Interactively verify the MySQL server identity, current user, grants, schema name, and absence of tables in `skillswap_qa_db`; never query or select `skillswap_db`.
5. After explicit approval for migrations and application startup, start the QA backend and frontend. Backend startup executes Flyway; independently verify its effective QA configuration before this step. Confirm the QA UI, API, WebSocket origin, SMTP capture, and upload path are isolated before any authenticated testing.
6. Only after separate account-creation approval, create synthetic verified users and a QA-only administrator. Keep tokens, credentials, and mail contents out of logs and reports.

## Commands For Later Use Only

The following are **documentation only**, except that the Docker version and port availability checks were already performed in read-only form during this inspection. No implementation command was executed. These commands depend on the proposed files and values being reviewed and created after approval. Run from the backend directory in PowerShell; stop on any unexpected context, conflicting variable name, resource, port, or command failure. Do not use `down -v`, `prune`, development stack commands, or cleanup operations against existing resources.

```powershell
Set-Location 'C:\Users\evo\Desktop\Projects\SkillSwap_Backend'
docker context show
docker version
docker compose version
Get-ChildItem Env: | Where-Object { $_.Name -match '^(QA_|COMPOSE_)' } | Select-Object -ExpandProperty Name
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in @(5174, 8081, 8026) } | Select-Object LocalAddress, LocalPort
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml config --quiet
```

Review the non-secret QA model and verify its explicit datasource and Flyway settings without printing the rendered model, which contains secrets. The following build command requires build approval:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml build
```

The following command creates QA containers, volumes, and the QA database and requires explicit approval for those operations. Emptiness must still be independently verified:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml up -d mysql mailpit
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml ps
```

After confirming the QA container identity, an authorized operator can inspect only the QA schema interactively. The example assumes the reviewed Compose configuration creates a QA MySQL user named `qa_app`; enter its password directly at the prompt, never in the command or report. Verify that this identity has visibility of every QA table and view; otherwise use a separate QA-scoped inspection identity with sufficient visibility. MySQL may hide objects from a restricted user, so an empty result alone does not prove that the schema is empty:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml exec mysql mysql --user=qa_app --password --database=skillswap_qa_db
```

```sql
SELECT @@server_uuid, CURRENT_USER(), DATABASE();
SHOW GRANTS;
SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'skillswap_qa_db';
```

Confirm the schema is empty with sufficient object visibility and that the displayed identity and grants match the intended QA server. Exit the MySQL client, verify the effective QA datasource and Flyway targets, and obtain explicit migration and application-startup approval before running:

```powershell
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml up -d app frontend
docker compose --project-directory . --env-file .env.qa.local -p skillswapqa -f docker-compose.qa.yml ps
```

## Blockers And Assumptions

- Docker Engine is unreachable from the installed CLI; no Docker container or volume inventory could be verified. No assumption is made that an existing resource is safe.
- Candidate ports were checked once only. SMTP capture, isolated networking, QA schema emptiness, MySQL grants, and actual API/WebSocket behavior remain unverified.
- The future commands assume the specified standalone Compose services and `qa_app` user are implemented as described; they must be reviewed against the resulting configuration before use.
- The existing host MySQL installation and `skillswap_db` were not connected to or modified. Existing development containers, networks, and volumes were not started, inspected, or changed.