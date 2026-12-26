# BTP Incident Lens · Phase 7

Practice nine SAP incident investigations on one laptop. Docker runs the dashboard, the mock SAP services, PostgreSQL history and Ollama with Qwen 2.5 1.5B. No SAP tenant, API key, cloud model, local Node installation or GPU is needed.

## Start the lab

1. Install and start [Docker Desktop](https://docs.docker.com/get-started/get-docker/) on Windows or macOS, or use Docker Engine with Compose v2 on Linux. Use Linux containers. For a comfortable first run, budget 6 GB RAM for Docker and 15 GB of free disk. These are estimates. Allow more memory if using Keycloak.
2. Extract the whole ZIP to a writable folder. Open Terminal or PowerShell in the folder containing `compose.yaml`. On Windows, right-click in the extracted folder and choose **Open in Terminal**.
3. With internet access for the initial downloads, run the following command.

```sh
docker compose up -d --build
```

4. Open [the dashboard](http://localhost:8080). Wait for the upper right indicator to show **Ollama · qwen2.5:1.5b**. You can run the rule checks while it downloads. The model is about 1 GB, in addition to the Docker images. The model installer exiting with code 0 is expected.
5. Select **Sales order denied** and click **Ask local AI**. The first result can take a few minutes on a CPU. Open a citation to compare the generated text with the original evidence. An AI draft can contain errors. Only the label **Local AI** indicates a model response.

## Three checks to try

| Choose | What to check |
|---|---|
| Sales order denied | Two signals, three readiness issues and one related event. A Cloud Connector denial and CSRF failure can represent different requests. |
| Orders app stopped | Choose **Request start**, **Approve**, then **Start simulated app**. Check for **Running**. Select **Run again** and try **Reject** instead. |
| Unclassified response | No rule matches. No AI request is sent. The brief calls for more evidence. |

**History** reopens saved cases, including the original evidence and any accepted AI draft. Select **Run again** for a fresh drill. The case clock is fixed for reproducibility. History uses your actual run time.

## Verify and stop

Run this test after the model is ready. It creates sample history entries, exercises all scenarios and checks a real local model response. Use the default setup without Keycloak.

```sh
docker compose exec -T dashboard node lab/smoke.mjs --ai
```

Expect **Lab smoke checks passed**. Use `--all-ai` in place of `--ai` for all eight recognized incidents, or omit the flag for a quicker rules-only check.

```sh
docker compose down
```

The command stops the lab and preserves history and model volumes. To restart with cached images, use `docker compose up -d --no-build --pull never`. Keep the same folder and project name. Never enter company credentials. This is a single-user local simulation. Keep the ports on loopback.

## Troubleshooting

| Symptom | Next step |
|---|---|
| Docker command missing or engine unavailable | Start Docker Desktop and run `docker version` and `docker compose version`. Confirm the server is running. |
| Address in use | Free local port 8080, or 8081 for optional sign-in. The app checks the exact browser origin. |
| Dashboard still loading | Run `docker compose ps -a` and `docker compose logs --tail 40 dashboard database simulator`. Check that Docker can read the extracted project. |
| Model pending | Check `docker compose logs --tail 30 model ollama`. With internet available, retry `docker compose run --rm model`. Refresh the page. |
| Rule-based fallback after a request | Check Docker memory and `docker compose logs --tail 30 ollama`. Select **Ask local AI** again. Unusable answers are discarded. |
| Old app start remains pending or unverified | A simulator restart clears mock runtime state. Run a new drill. |
| Work device restricts containers or downloads | Use an approved personal or development machine. No proxy or security-policy changes are part of the setup. |

For optional Keycloak sign-in, data boundaries and implementation details see [the local lab guide](docs/LOCAL-LAB.md). The two standalone HTML files belong to earlier phases. Use the dashboard URL for Phase 7.
