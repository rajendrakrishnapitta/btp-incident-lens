# Phase 7 · Local architecture and test boundaries

See [START-HERE.md](../START-HERE.md) for installation. This laptop build keeps the existing CLI, offline drill and Cloud Foundry worker separate. Only the lab Docker image installs the dependencies from `lab/package-lock.json`.

## What happens when you select a fault

1. The web dashboard accepts a known scenario ID. It has no fields for SAP endpoints, credentials, arbitrary log uploads or user prompts.
2. The server calls the private simulator. It returns a mock OData error or an integration message log, plus normalized Cloud ALM-style events. These are training payloads, not complete SAP API implementations. The scenario also selects a destination and quota snapshot from `examples/inventory.json`. Destination URLs use a fictional domain and are never fetched.
3. The same Incident Lens code used for phases 1–5 analyzes the response, evaluates the inventory, correlates events and ranks local documentation. Each scenario uses 25 December 2026 at 09:15 UTC so that certificates and event windows remain reproducible.
4. The dashboard saves the synthetic case to PostgreSQL. The app keeps the newest 200 drills and lists the most recent 30. The lab uses a shared local Unix socket to access PostgreSQL. Its container has no TCP listener. Treat anyone with access to the Docker host as trusted.
5. **Ask local AI** sends catalog signal details and short excerpts from AI-eligible passages to the fixed Ollama service. Operator-only runbooks, the incident excerpt and destination objects are excluded. The app checks the output format and verifies that the citations refer to selected documents. It cannot verify the truth of every model statement. A failed, busy or invalid response leaves the rule-based explanation available. A case with no findings skips inference.
6. A stopped-app drill creates an isolated mock instance in the simulator container. The server enforces request, decision and execution order and performs a fresh state check before the mock start. The decision is a single-user rehearsal. Phase 6's real signature and separation-of-duties checks remain in the separate CLI. Neither the AI nor the dashboard controls Docker or Cloud Foundry. Docker's management socket is never mounted. If the simulator restarts, old drills stay in history but their runtime instances expire.

## Optional sign-in exercise

The default mode is for a trusted laptop. It has no login. For a local Keycloak demonstration, stop the default lab, then launch both Compose files.

```sh
docker compose down
docker compose -f compose.yaml -f compose.sso.yaml up -d --build
docker compose -f compose.yaml -f compose.sso.yaml logs --tail 30 keycloak
```

Wait for the realm import and startup to finish. Use [localhost:8080](http://localhost:8080) in your browser, keeping the hostname exactly as shown. If port 8081 is still starting, revisit the dashboard URL. Sign in as `operator` with the intentionally public training password `demo-lens-only`. Never reuse this password elsewhere. No administrator login is needed. Sessions are short. Reload the dashboard to sign in again after expiry.

The optional configuration uses the authorization code flow with PKCE and checks the signed ID token against the realm issuer, client, expiration and nonce. It uses development-mode Keycloak, HTTP on loopback and one training account. Anyone with local access can use that account. Do not expose it on a network, use real identities, or rely on it for production authorization. The included smoke test targets the non-SSO lab.

To stop both services and their dependencies run the following command.

```sh
docker compose -f compose.yaml -f compose.sso.yaml down
```

## Network and storage

Only the dashboard on 127.0.0.1 port 8080 and optional Keycloak on 127.0.0.1 port 8081 publish ports. Ollama cloud features are disabled. Model download requires access to the Ollama registry. The model installer first checks the shared model store. The dashboard and Ollama have Docker network access, so this setup is not an enforced air gap. External reference links open only when clicked. No live SAP credentials, cloud inference configuration or mounted home directories are used.

The named volumes store model weights, PostgreSQL data and its socket. Normal shutdown preserves them. If you deliberately want to erase the lab history and the cached model, run `docker compose down -v` from the lab directory, using both files if SSO was enabled. This deletion is irreversible. A new start must download the model again.

## Verification

For the shared code and dependency-free test suite, run `node src/build.mjs` then `node --test` using Node.js 22 or 24 from the project root. To validate deployment configuration, use the following commands.

```sh
docker compose config --quiet
docker compose -f compose.yaml -f compose.sso.yaml config --quiet
```

After startup, the [smoke test](../lab/smoke.mjs) checks each simulated fault, event matching, history, rejection, skipped approval and duplicate execution. The optional AI flags also verify generated citations and saved results.

Useful references include [Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/), [Ollama in Docker](https://docs.ollama.com/docker), [structured outputs](https://docs.ollama.com/capabilities/structured-outputs), [Ollama cloud settings](https://docs.ollama.com/faq), [Qwen 2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) and [Keycloak container configuration](https://www.keycloak.org/server/containers).
