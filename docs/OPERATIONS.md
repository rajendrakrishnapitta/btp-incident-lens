# Operator guide · BTP Incident Lens 0.2

## Trust boundaries

Use this branch in a sandbox. The examples use fictional aliases and dates. Keep real data, keys, approvals and exported reports outside the checkout. Provision a restricted directory and use separate user accounts and OS permissions for operators, approvers and the executor. The repository is public. Use the supplied sanitized examples as schemas and never distribute real service bindings.

| Command | External access | Output |
|---|---|---|
| `node src/ops.mjs demo` | None | Frozen case, selected references, local explanation |
| `node src/ops.mjs inventory INVENTORY [CHAIN.pem]` | None | Readiness checked against current UTC time |
| `node src/ops.mjs listen` | Loopback only | Durable normalized event records |
| `node src/ops.mjs case INCIDENT INVENTORY` | None | Local case brief and source list |
| Same command with `--ai` | OAuth and AI Core orchestration only | Cited model explanation or clearly marked local fallback |
| `node src/ops.mjs propose TICKET` | CF reads | Signed proposal |
| `node src/ops.mjs decide REQUEST APPROVE` or `REJECT` | None | Signed decision |
| `node src/ops.mjs apply DECISION` | CF reads | Dry run, no changes |
| Same command with `--execute` | One guarded CF start request and readback | Local audit record and result |

Exit codes are 0 for success or demo completion, 1 for review, 2 for alert and 3 for unknown or blocked. Case results containing matches always need review. An alert takes precedence over incomplete data. Read individual fields, including fallback warnings. Workflow exit 0 means the specific step succeeded. Read the actual decision and state.

## 1–2 · Inspect an incident and inventory

The existing [analyzer and monitor](../README.md) remain available. For preflight use [inventory.json](../examples/inventory.json) as the schema. Supply the settings for one subaccount. The snapshots are operator-provided data, not automatic discovery. Record inventory provenance separately and verify freshness before relying on it.

- **Certificates** — Use UTC ISO timestamps including seconds and a trailing Z. A bundle of public X.509 PEM certificates can supplement JSON metadata. The checker classifies expired, not-yet-valid and at most seven days remaining as ALERT. Up to 30 days is REVIEW. It does not contact endpoints or validate trust chains, revocation or hostname matching.
- **Destinations** — Include redacted HTTP objects for baseline and candidate. Results name changed fields, omitting their values. Check differences against the intended environment design.
- **Entitlements** — Obtain the service-plan assignments and measured usage from the same BTP subaccount and time. Normalize them into the sample structure. Set complete only for a complete assignment list. The required additional quantity is incremental demand in the same whole units as the limit and usage. A known absent or disabled plan and insufficient units are alerts. A missing plan in an incomplete export is unknown. Duplicate or ambiguous quantities are unknown. Matching the last free unit warrants review. Only use unlimited when explicitly confirmed by the provider.

```sh
node src/ops.mjs inventory examples/inventory.json
node src/ops.mjs case examples/incident.json examples/inventory.json
```

Use `demo` for repeatable results at the fixture timestamp. The case command evaluates certificate validity and content approval as of run time. The incident timestamp is used only for event correlation.

## 3 · Receive mapped SAP Cloud ALM events

Use [SAP Cloud ALM External API Management](https://help.sap.com/docs/cloud-alm/applicationhelp/configure-integration-with-third-party-automation-engines) with an approved HTTPS destination and mapping. The adapter receives normalized event situations, not an unmodified tenant payload. It does not request closure of alerts or tickets.

1. Start the adapter on a persistent monitoring host. Provide LENS_INBOX pointing to a private directory, LENS_SERVICE set to a service alias, and LENS_WEBHOOK_TOKEN from your secret manager. Use 32–256 high-entropy alphanumeric, hyphen, underscore or dot characters. Do not place a token in a URL or terminal history.
2. Run `node src/ops.mjs listen`. The receiver listens on 127.0.0.1 port 8181. Use a local authenticated gateway to terminate TLS, validate the Cloud ALM sender, restrict delivery rate and size, and inject a per-service Authorization bearer token. Never expose the listener directly. Do not run this file-backed receiver as a stateless CF app.
3. In Webhook Management and the relevant event subscription, map create, update and close events to POST /v1/alm/events with application/json. Inspect your tenant's actual test payload and configure the gateway or Cloud ALM mapping for the six required fields below. Discard free text and customer identifiers. If your external resource type needs a special response structure, map the returned id in the gateway.
4. Test one new event, exact retry, update and closure. Reuse the original event situation identifier for all updates. For a case review, point LENS_INBOX to the same directory and supply an incident with service, observedAt, redacted excerpt and an empty events array. Inline events and inbox entries are combined.

| Field | Mapping contract |
|---|---|
| eventId | Stable pseudonymous situation identifier |
| service | Managed resource mapped to the same approved alias as the incident |
| area | One of CC, DS, ID, CI, CF, DB, TLS or WEB, selected by the configured event category |
| at | UTC time of this state transition, e.g. 2026-12-25T09:12:00Z |
| state | OPEN for creation or active updates, CLOSED on resolution |
| severity | ERROR or WARNING per the reviewed local mapping |

The [example incident](../examples/incident.json) contains ready-to-use event objects. Identifiers are 1–80 ASCII letters, digits, dots, hyphens or underscores and must begin with a letter or digit. The receiver rejects extra fields and payloads over 8 KiB. It returns 201 for a new event, 200 for an identical retry, 409 for conflicting updates at one timestamp and 4xx for invalid requests. Do not retry conflicts without inspecting the source timestamp.

Correlation keeps the latest state per service and situation as of observation, ignores future updates and selects open events in the corresponding rule area from the preceding 15 minutes inclusive. Older ongoing incidents can be missed. The join suggests a relationship only. Protect the directory and archive records according to retention policy. The processor refuses more than 10,000 events per run. Provide an independent delivery and freshness check.

## 4–5 · Evidence and explanations

The default library contains original troubleshooting summaries with SAP reference links. It does not download or redistribute SAP Notes. Use only material whose use and processing your organization authorizes. The [sample registry](../knowledge/registry.json) contains an illustrative internal procedure and a brief author-written summary of SAP guidance.

```sh
LENS_KNOWLEDGE=./knowledge node src/ops.mjs case examples/incident.json examples/inventory.json
```

For your own registry, store reviewed UTF-8 Markdown files in a restricted directory outside the checkout. For each file, set a unique id, exact service alias, kind (sap or runbook), matched rule tags, file name, UTC validity end, SHA-256 digest of the exact file bytes, approved flag and aiAllowed flag. SAP entries also need an HTTPS link to an allowlisted SAP site. Keep the registry read-only to incident submitters. The digest detects content changes. It does not authenticate the registry author. The service filter is relevance scoping, not user authorization. Separate directories and permissions are required for different access groups.

The retriever filters by approved service, expiry and rule tags, splits Markdown into passages of up to 900 characters and ranks by tag matches and inverse document frequency. The model receives up to five matching passages approved for AI use. The local report lists references without copying private passages. Treat model output as confidential because it can paraphrase approved content. Never feed it to a shell or a workflow executor.

### Optional SAP AI Core connection

Configure one administrator-approved AI Core binding named **lens-ai** in VCAP_SERVICES for the operator CLI. Inject it through an approved credential manager. The expected credential keys are url, clientid, clientsecret and serviceurls.AI_API_URL. The supported hosts are standard SAP authentication and AI Core HTTPS origins on hana.ondemand.com. Custom endpoints and certificate authentication need a separate adapter.

Set LENS_GROUP to the authorized resource group, LENS_DEPLOYMENT to the running orchestration deployment ID and LENS_MODEL to a supported model name. Review [orchestration deployment discovery](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/get-your-orchestration-deployment-url) and [the v2 API](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/minimal-call-663f1b7795bf4472a436e4b865321498). Confirm the deployment URL matches the adapter's /v2/inference/deployments/{id} pattern.

```sh
node src/ops.mjs case examples/incident.json examples/inventory.json --ai
```

Only this opt-in sends a model request and may incur usage charges. It uses client credentials and the orchestration v2 completion endpoint. Outbound content consists of catalog IDs and titles plus approved passages. Raw logs, destination objects, service aliases from the incident and Cloud ALM records are excluded. Review the actual reference content for sensitive information before enabling external processing. The client checks citation membership, not factual accuracy. Missing credentials, timeout, an unsupported format or invented citations yield a local brief with a warning. Without --ai, the brief is deterministic.

### Running a review task on BTP

Follow [the worker setup](../README.md) in a sandbox. The build also stages a summary-only task. Bind a separately provisioned service named **lens-review** with the shape of [review-binding.json](../examples/review-binding.json). It uses explicitly selected rule IDs in place of uploaded incident logs. Use an approved snapshot. Refresh or restage the binding as required by the environment.

```sh
cf run-task btp-incident-lens --command "node src/case-task.mjs" --name review-case
cf logs btp-incident-lens --recent
```

The task emits status, counts, timestamps and reference IDs only. It does not call AI Core, accept raw log excerpts or load an operator registry. Use the operator CLI for a narrated brief. The existing no-route worker continues to monitor Integration Suite separately. No approver keys or change executor belong in either deployment.

## 6 · Human-approved remediation

The supported action is **start a stopped Cloud Foundry app**. Starting an app can resume downstream processing and consume quota. Check the business impact, change window, maintenance plan and staged application version before approving. A 403 or an AI suggestion never starts an application. This workflow does not automatically restart, stop, scale, redeploy or replay a message.

Use a single controlled executor with one protected, persistent local ledger. The requester, reviewer and executor must be separate trusted roles. This CLI checks two distinct Ed25519 keys, not the employment identities behind them. Restrict direct CF access and separate key custody through your own IAM controls. Do not use the executor as a shared unrestricted shell. The ledger prevents duplicate execution only where the same directory and filesystem are used. Do not share private keys or change the ledger path between runs.

### Setup

- Use the official CF CLI v8 and confirm the target with `cf target`. Obtain the allowed application and space GUIDs independently. Use a read-only account for the proposal and dry run where possible. Reserve mutation privileges for the executor.
- Have the requester and reviewer obtain independent Ed25519 signing keys from an approved source. The signing CLI expects a protected unencrypted PKCS#8 PEM file on each signer's own host. For an isolated lab, each signer may create a separate temporary key using `umask 077`, `openssl genpkey -algorithm ED25519 -out signing.pem` and `openssl pkey -in signing.pem -pubout -out signing.pub` outside the checkout. Never use these lab keys for production.
- An administrator places the same trusted, read-only JSON policy at LENS_POLICY for each role. It must contain exactly four string fields. Use appGuid, spaceGuid, requesterKey and approverKey. The last two hold the corresponding full SPKI **public** PEM contents with JSON newline escapes. Never take the policy from the change request. Each signer separately sets LENS_SIGNING_KEY to their private key file. The executor needs only the trusted policy and the preconfigured LENS_LEDGER directory.
- Keep the workstation clock synchronized. Store all decision files outside the checkout under restrictive permissions. Shell redirection creates files before the command runs, so set the shell umask to 077 first.

### Review sequence

1. The requester records a change reference and reads the app and current staged droplet. The signed plan includes GUIDs, app update timestamp, droplet, action, ticket, unique ID and a 15-minute validity window.

```sh
node src/ops.mjs propose CHG-17 > request.json
```

2. The reviewer independently validates the target, state and approved change. Review the displayed plan, then enter the requested phrase on an interactive terminal. Use REJECT instead of APPROVE to refuse the request. Keep both files in the change record. Never issue two decisions for the same plan. A later rejection cannot revoke a previously issued offline signature.

```sh
node src/ops.mjs decide request.json APPROVE > decision.json
```

3. The executor checks both signatures, time window, scope, stopped state, current droplet and app timestamp. First perform a dry run. Only DRY_RUN means the signed plan passed the checks.

```sh
node src/ops.mjs apply decision.json
```

4. Only during an authorized change window may the executor enable the live path and type the confirmation with the exact app GUID. This is the only command that can change an app.

```sh
LENS_ENABLE_START=yes node src/ops.mjs apply decision.json --execute
```

The executor reserves a unique ledger file before the [CF start operation](https://v3-apidocs.cloudfoundry.org/version/3.209.0/#start-an-app) and reads back desired state. There is a race between the final read and CF accepting the request. Prevent concurrent deployment activity. START_REQUESTED confirms desired state only. Check `cf app APP_NAME`, the read-only snapshot and a permitted business smoke test before closing the ticket. An ambiguous result consumes the reservation. Inspect CF state and the ledger before creating a fresh proposal. Never retry a potentially successful start blindly. If the outcome is undesirable, follow a separately authorized rollback procedure.
