# Palms-agent GitHub App

A real GitHub App — not a webhook-only script. It registers itself through
GitHub's App Manifest flow, lives on your host, and turns label and mention
events into `workflow_dispatch` calls on `palms-agent.yml`.

## What it does

| Event | Condition | Result |
| --- | --- | --- |
| `issues` | a label named `palms-agent` is added to an issue | dispatches with the issue title and body |
| `issue_comment` | a comment mentions `@Palms-agent` and is not from a bot | dispatches with the issue body plus the comment |
| anything else | — | acknowledged and ignored |

Every request must carry a valid `X-Hub-Signature-256`. The server mints an
installation token from the app private key, then calls
`POST /repos/{owner}/{repo}/actions/workflows/palms-agent.yml/dispatches`.

## Register it

1. Start the server somewhere GitHub can reach over HTTPS (a tunnel is fine):

   ```bash
   pip install -r github-app/requirements.txt
   PALMS_PUBLIC_URL=https://your-host.example python github-app/server.py
   ```

2. Open `https://your-host.example/setup` and press **Create GitHub App**.
   The manifest in `app-manifest.json` is posted with your hook and redirect
   URLs filled in.
3. GitHub redirects to `/callback`. The server exchanges the manifest code,
   writes the app id, private key, and webhook secret to `.palms-app.json`
   (mode `0600`, git-ignored), and forwards you to the install page.
4. Install the app on `areturns13-code/palms-agent`.

Permissions requested: `actions: write` to dispatch runs, `contents: read`,
`issues: read`, `pull_requests: read`, `metadata: read`. The App never writes
code and never needs repository write access — the workflow does the work with
its own `GITHUB_TOKEN`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `PALMS_PUBLIC_URL` | public base URL used to build the hook and redirect URLs |
| `PORT` | listen port, default `8080` |
| `PALMS_APP_CONFIG` | path to the registration file, default `.palms-app.json` |
| `PALMS_WEBHOOK_SECRET` | overrides the stored webhook secret |

## Endpoints

- `GET /` — status page
- `GET /setup` — manifest registration form
- `POST /callback` — manifest code exchange
- `POST /webhook` — signed event receiver
- `GET /healthz` — `{"ok": true, "registered": <bool>}`

## Tests

```bash
cd github-app && python -m unittest test_server -v
```

The suite covers HMAC verification, event-to-task mapping (labels, mentions, bot
filtering, pull requests, unrelated events), and the HTTP routes including
unsigned and uninstalled rejection.
