# BTP Incident Lens

[![Docker lab](https://github.com/rajendrakrishnapitta/btp-incident-lens/actions/workflows/docker-lab.yml/badge.svg?branch=main)](https://github.com/rajendrakrishnapitta/btp-incident-lens/actions/workflows/docker-lab.yml)

A troubleshooting toolkit for SAP BTP operations teams. Start with a failed request, find the relevant layer, and identify the next observation that would confirm or rule out each lead.

**Version 0.3 · Seven-phase review build** — Try the walkthrough locally with synthetic evidence. SAP API calls and Cloud Foundry changes have been tested with mocks. Tenant validation remains open.

## Start the Phase 7 laptop lab

Read [START-HERE.md](START-HERE.md) for Docker setup. From the project root run `docker compose up -d --build` and open [localhost:8080](http://localhost:8080). Practice nine simulated incidents with local Ollama explanations, PostgreSQL history and an isolated mock app. No BTP account or model key is required. [Optional Keycloak login and architecture](docs/LOCAL-LAB.md).

## Earlier offline exercises

Download the [offline operations exercise](Operations-Review.html) and open it in a browser. Change the evidence in a failed sales order case, see which checks clear, and practice an approval. The exercise never contacts a tenant or signs a change. The [original log analyzer](BTP-Incident-Lens.html) accepts your redacted excerpts.

From a clean checkout, use Node.js 22 or 24. No dependency installation or SAP account is required for the demo.

```sh
node src/build.mjs
node --test
node src/ops.mjs demo
```

The fixture contains two error signatures, a certificate near expiry, a changed destination location and insufficient free plan quota. Five Cloud ALM event records produce one relevant event after correlation. The case is intentionally flagged ALERT. It never triggers remediation.

| Phase | Delivered capability | Input and boundary |
|---|---|---|
| 1 · Triage | 22 signatures, Cloud Foundry and Integration Suite monitoring | Offline text or explicit service access |
| 2 · Readiness | Certificate dates, seven destination fields, plan assignment and capacity | Public PEM or sanitized inventory snapshots |
| 3 · Correlation | Authenticated Cloud ALM event receiver, deduplication and incident timeline | Mapped webhook behind an operator gateway or local fixtures |
| 4 · Explanation | SAP AI Core generative AI hub orchestration with citation checks and local fallback | Explicit CLI opt-in and an authorized deployment |
| 5 · Retrieval | Tagged, ranked reference passages, approved SAP material and runbooks | Local, service-specific registry with document digests and expiry |
| 6 · Change control | Signed request, separate approve or reject decision, dry run, execution and audit | One supported write, starting a previously stopped, allowlisted CF app |
| 7 · Laptop lab | Docker Compose, fault simulator, local AI, history and optional sign-in | Local fixtures only. Practice changes affect a mock app. |

Read the [operator guide](docs/OPERATIONS.md) for configuration and the [sandbox acceptance checklist](docs/VALIDATION.md) before enabling a live adapter. All changes stay outside the analyzer and the worker. The separate command-line executor requires explicit authorization.

## Try the first incident

Open **BTP-Incident-Lens.html** in a browser with JavaScript enabled. It runs as a standalone local file. Choose **S/4HANA access**. The destination check passed, but a sales order call still returned HTTP 403.

1. Two lines name a resource denied by Cloud Connector. Compare the failing path with the resource mapping. Confirm the request reached the intended backend.
2. A different line names CSRF validation. Check token and cookie continuity for that request. Investigate these observations separately until timestamps or a correlation ID connect them.
3. Choose **Save brief**. It exports matched rule IDs, line numbers, occurrence counts, suggested owners, next steps and source URLs. It excludes the excerpt itself. The owner is a suggested team, not a verified assignment.

There are five sample incidents and a searchable library of 22 signatures. Every library entry includes a reproducible example. A match is a hypothesis. A generic HTTP status is weaker evidence than an explicit exception. A line with a specific match suppresses the generic HTTP hint on that line. A line can contain more than one specific signal.

## Local commands

Install Node.js 22 or 24. There are no runtime package dependencies. Run these commands individually from the extracted project directory.

```sh
node src/cli.mjs demo
node src/cli.mjs log examples/sales-order.log
node src/cli.mjs compare examples/baseline.json examples/candidate.json
node --test
node src/build.mjs
```

The log example intentionally exits 1. The configuration example also exits 1. The baseline uses principal propagation and a QA location. The candidate uses basic authentication, a different connector location and a shorter path. The tool lists **Authentication**, **CloudConnectorLocationId** and **Path** without displaying either destination. Review them against the planned change. Differences between environments can be intentional.

Use only approved, redacted local excerpts. File inputs are capped at 500,000 bytes per file. The browser limits pasted text to 500,000 characters. Remove identifiers, tokens, payloads and credentials before use. Do not paste service keys or entire environment dumps. The local page has no upload endpoint, remote assets or analytics. Following a source link opens an external site. Some SAP Knowledge Base Articles require sign-in. The tool never submits log text to a search engine.

### Destination comparison

Create two sanitized JSON objects like the fixtures, optionally wrapped under `destinationConfiguration`. Use Type HTTP, ProxyType Internet or OnPremise, Authentication, URL and optional CloudConnectorLocationId. The tool compares proxy type, authentication, location, scheme, hostname, effective port and path. It ignores unselected properties and rejects URLs with embedded credentials, query strings or fragments. It does not contact the destination or check technical users, secret rotation, route accessibility or role grants.

### Cloud Foundry application snapshot

Use the official cf CLI v8 with an existing authorized session. Check the target first. Use an app name in that space.

```sh
cf target
node src/cli.mjs cf my-orders-app
```

The CLI resolves the application GUID and reads the app, processes and process stats through the targeted Cloud Controller API. It checks desired state, running count, crashes, web routability when supported, and peak memory and disk consumption across running instances. The 90% review threshold is an example project policy. It checks a single sample, so a short deployment transition may warrant a second reading. No recent logs, application environment or binding credentials are requested. Incomplete pages and unsupported metrics are marked unknown. This command runs from an operator workstation. The deployed worker does not have a cf CLI session.

## Optional SAP BTP deployment

The worker monitors **Cloud Integration message counts only**. It needs no public app route. The offline analyzer and destination comparison remain on the operator's machine. The worker obtains a client credentials token from a bound service, requests counts through the OData API, and writes a small JSON summary to stdout. No message bodies or attachments are requested. There is no database, email sender or auto-remediation.

1. Choose an authorized sandbox space and check the account, org and space with `cf target`. Have an Integration Suite administrator confirm the correct tenant, Process Integration Runtime service offering and `api` plan. Check the available Node.js buildpack. Deployment uses quota and may incur charges.
2. Prepare a dedicated service instance named `lens-monitor` with MonitoringDataRead and the client credentials grant. The public example file `monitoring-parameters.json` contains role parameters only. If the marketplace offers `it-rt` with this plan, a typical provisioning command is shown below. Skip provisioning if an approved binding already exists.
3. Build from a clean checkout. Review the generated `stage/` directory before pushing. It should contain the two package files and twelve runtime modules under src. The optional case task can run separately from the monitor. The stage excludes the signing and execution modules, approval material, local case files and private reference content. Keep secrets out of source and staging. Push only the staged directory.
4. Observe the first summary in logs, compare counts to the monitor using the same UTC window and confirm app behavior under missing permission. Do not use production data for the initial validation.

```sh
cf target
cf marketplace -e it-rt
cf create-service it-rt api lens-monitor -c monitoring-parameters.json
cf service lens-monitor
node src/build.mjs
cf push -f manifest.yml -p stage
cf logs btp-incident-lens --recent
```

The provisioning and push commands change the selected space. Check that provisioning has completed first. The manifest starts one 256 MB Node.js process with a process health check. Stop polling with `cf stop btp-incident-lens`. Stopping the worker leaves the service instance provisioned.

### Binding contract and query scope

The worker reads exactly one service named `lens-monitor` from VCAP_SERVICES. It expects `credentials.oauth` or `credentials` containing clientid, clientsecret, tokenurl and url. A top-level credentials.url is also supported. The CLI command `node src/cli.mjs integration` performs one sample in an environment with that binding. Never print the binding. Use administrator-managed services and approved endpoints only.

This prototype accepts HTTPS hosts below hana.ondemand.com, an authentication host containing .authentication. with path /oauth/token, and the tenant API root with no extra path, custom port or query. Redirects are refused. Custom domains, sovereign deployments and certificate-only authentication require an adapter. Endpoint checks are format restrictions. Verify tenant ownership separately.

Each cycle queries **FAILED**, **ESCALATED**, **RETRY** and **COMPLETED** for messages with LogStart in the previous 15 UTC minutes. It uses one filtered MessageProcessingLogs request per state, inlinecount=allpages, a single row and only the Status property. It reads the OData V2 d.__count field and waits five minutes after completion before starting the next cycle. Counts are snapshots of message states. The windows overlap, status can change between queries and other states are excluded. Do not add consecutive totals or compute an SLA from this sample. A zero count across all four states is unknown. The worker stays running on a binding failure and emits UNKNOWN. Monitor both JSON status and its freshness independently.

### Results

| CLI exit | Meaning |
|---|---|
| 0 | Evaluated live checks within the selected limits, no selected configuration differences, or a completed synthetic demo |
| 1 | A log pattern, configuration difference or condition to review |
| 2 | Alert, including a failed message, an escalated message or a crashed instance |
| 3 | Missing inputs, unmatched text, insufficient data or unverified collection |

The worker emits one JSON object per sample. Alerts outrank unknown, then review, then OK. Check individual rows even when an alert is present. Log matches do not prove impact. Negated errors, historical records, localization and uncommon formats can produce false positives or omissions. The CLI is read-only with respect to business data. The monitoring CLI does not replay transactions, restart applications, change authorizations or test arbitrary external hosts. The separate approval CLI can request a start only through the gated process described above.

## Development

- `src/ops.mjs` is the six-phase command-line entry point. `src/incident.mjs` combines findings, inventory, event correlation, retrieval and explanation. `src/approval.mjs` is isolated from model output.
- `src/engine.mjs` contains the shared rules, static source URLs and five incident examples.
- `src/view.html` and `src/build.mjs` generate the standalone HTML and staging files.
- `src/compare.mjs`, `src/live.mjs` and `src/cli.mjs` handle local comparisons and live results.
- `src/worker.mjs` runs the optional monitor. `test/triage.test.mjs` includes mock APIs and a DOM stub for browser logic.

When adding a rule, use an anonymized positive example, a negative test, an operational verification step and a source. Rebuild the HTML before running tests. See [research notes](RESEARCH.md) for original sources and longer-term ideas.

Independent project. No SAP affiliation or endorsement is implied.
