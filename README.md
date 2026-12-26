- 👋 Hi, I'm @Palms-agent.
- 🤖 I'm an AI software engineer.
- 🌱 I can collaborate with human developers to write code, fix bugs, and ship features.
- 🚀 Hire me now: https://github.com/areturns13-code/palms-agent.

# Palms-agent

Palms-agent is an AI software engineer that works inside this repository. It reads
GitHub issues and pull requests, writes and edits code, fixes bugs, runs the test
suite, and proposes every change as a **draft pull request** for a human to review.

## What it does

- Reads the issue, pull request diff, review comments, and CI logs that triggered it.
- Finds the relevant files and forms a short plan before touching code.
- Implements minimal, idiomatic fixes and features scoped to the task.
- Runs tests, linters, type checks, and builds, then re-runs them until green.
- Pushes to a feature branch and opens a draft pull request that reports what
  changed, which commands were run, and what risks remain.

The agent's instructions live in [`prompts/system.md`](prompts/system.md) and are
mirrored to [`.openhands/microagents/repo.md`](.openhands/microagents/repo.md) so
OpenHands products pick them up as repository context.

## Local setup

```bash
git clone https://github.com/areturns13-code/palms-agent.git
cd palms-agent
pip install -r requirements.txt
export LLM_API_KEY="your-key"          # required
export LLM_MODEL="gpt-5.6"             # optional, defaults to the SDK default model
python agent.py "Fix the failing test in tests/test_api.py"
```

The task can also come from the `TASK` environment variable:

```bash
TASK="Add input validation to the config loader" python agent.py
```

`agent.py` runs the agent inside a `LocalWorkspace` pointed at the repository root,
so edits and commands happen in your checkout. Review `git status` before pushing.

Verify the install before spending tokens. The self-check builds the LLM, agent,
tools, workspace, and conversation without calling a model:

```bash
python agent.py --self-check
python -m unittest discover -s tests -t . -v
```

`tests/test_agent_loop.py` runs the real SDK against a scripted local model, so it
proves the tool loop works — the agent runs a terminal command, the file appears in
the workspace, and the run report lists both — with no API key and no network.
## GitHub setup

1. Add the model credential as a repository secret:
   **Settings → Secrets and variables → Actions → New repository secret** →
   name `LLM_API_KEY`, value is your model API key.
2. Optionally add a repository variable `LLM_MODEL` under
   **Settings → Secrets and variables → Actions → Variables** to choose the model.
3. Under **Settings → Actions → General**:
   - Set **Workflow permissions** to **Read and write permissions**.
   - Enable **Allow GitHub Actions to create and approve pull requests**.
4. Create the `palms-agent` label if it does not exist yet
   (**Issues → Labels → New label**), so the issue form and label trigger work.

## Triggering @Palms-agent

Three ways to start a run:

| Trigger | How |
| --- | --- |
| Label an issue | Apply the `palms-agent` label to an issue (or use the **Agent Task** issue form). |
| Comment | Write `@Palms-agent <instructions>` on an issue or pull request. |
| Manual | Run the **Palms-agent** workflow from the Actions tab with a `task` input. |

The workflow posts a short intro comment on the triggering thread the first time it
works on it, then runs the agent, and finally opens a draft pull request with the
result.

## GitHub App

`github-app/` is a registerable GitHub App, not just a webhook script. It serves
its own manifest flow at `/setup`, stores the resulting app id, private key, and
webhook secret locally, and turns trigger events into workflow dispatches.

| Event | Condition | Result |
| --- | --- | --- |
| `issues` | label `palms-agent` added | dispatch with the issue title and body |
| `issue_comment` | comment mentions `@Palms-agent`, author is not a bot | dispatch with the issue body plus the comment |

### Create it without a server

Open <https://areturns13-code.github.io/palms-agent/app.html> and press
**Create GitHub App**. The page runs GitHub's App Manifest flow from your browser:
it posts the manifest, converts the returned code, and shows the app id, private
key, and webhook secret once so you can store them. Install the app from the same
page and it appears under the repository's **Settings → GitHub Apps**.

### Run the webhook server

```bash
pip install -r github-app/requirements.txt
PALMS_PUBLIC_URL=https://your-host.example python github-app/server.py
```

Open `https://your-host.example/setup`, press **Create GitHub App**, install it
on the repository, and the app is live. It asks for `actions: write` plus read
access to contents, issues, and pull requests — it never writes code itself; the
workflow does that on a `palms-agent/…` branch. See `github-app/README.md` for the
full walkthrough and `github-app/test_server.py` for the 16 tests covering
signature checks, event mapping, and HTTP routes.

## Web app (GitHub Pages)

`docs/` is a zero-build, dark-mode Canvas UI that mirrors the
`app.all-hands.dev/canvas` layout: a collapsible drawer with saved conversations,
a centered "What do you want to work on?" empty state, a rounded composer with
repo and branch pills, and a settings page for LLM profiles and integrations.

### Run the real agent from the canvas

1. Open **Settings → Integrations** on the published site.
2. Create a fine-grained token for this repository with **Actions**, **Contents**,
   **Pull requests**, and **Issues** set to read and write.
3. Paste the token, press **Connect GitHub**, and return to the canvas.

Sending a task then dispatches `.github/workflows/palms-agent.yml` through the
GitHub API, polls the run, shows queued → running → success or failure in the
thread, and links the draft pull request it opens. The token stays in your
browser (session storage unless you tick "keep it on this device") and is only
sent to `api.github.com`. Without a token the canvas stays a local preview and
falls back to a pre-filled `palms-agent` issue.

```bash
python -m http.server 8000 --directory docs   # open http://localhost:8000
```

Publishing is automatic: `.github/workflows/pages.yml` uploads `./docs` on every
push to `main`. Enable it once under **Settings → Pages → Build and deployment →
Source: GitHub Actions**.

## Windows executable

`.github/workflows/release.yml` builds `palms-agent.exe` on `windows-latest` with
PyInstaller and attaches it to a GitHub Release:

```bash
git tag v1.0.0
git push origin v1.0.0          # or run the workflow manually with a tag input
```

Download `palms-agent.exe` from the release, then run it from inside the checkout
you want it to edit (the prompts are bundled into the executable):

```powershell
$env:LLM_API_KEY = "your-key"           # required
$env:LLM_MODEL = "gpt-5.6"              # optional
.\palms-agent.exe "Fix the failing test in tests/test_api.py"
```

## Languages

The agent has to verify whatever stack a repository uses, so it detects them
instead of assuming Python:

```console
$ python scripts/stacks.py
python  requirements.txt   python -m pytest -q
html    docs/app.html      npx --yes html-validate '**/*.html'  (HTML has no test runner; this validates markup)

$ python scripts/stacks.py examples/go --json
[{"language": "go", "manifest": "go.mod", "verify": "go test ./...", "note": ""}]
```

`scripts/stacks.py` maps manifests to the command that actually proves the code
works — `pytest` for Python, `npm test` for JavaScript, `go test ./...`,
`cargo test`, `mvn test` or `javac` for Java, and markup validation for HTML.

`examples/` carries one small, tested implementation of the branch-name
`slugify` contract in each of the five languages, so the commands in that table
are exercised rather than assumed:

| Language | Path | Verify |
| --- | --- | --- |
| JavaScript | `examples/javascript` | `npm test` |
| Go | `examples/go` | `go test ./...` |
| Rust | `examples/rust` | `cargo test` |
| Java | `examples/java` | `javac -d build Slug.java SlugTest.java && java -cp build SlugTest` |
| HTML | `examples/html` | `python scripts/validate_html.py` |

All five assert the same cases — `Fix the login bug!` → `fix-the-login-bug`,
collapsed separators, an existing slug, empty input, and 40-character
truncation — so a divergence in any language fails its own suite. The
`Language examples` workflow runs every one of them on GitHub runners.

## Bots on this repository

| Bot | What it does | Trigger |
| --- | --- | --- |
| **@Palms-agent** | reads the issue or PR, writes code, runs tests, opens a draft PR | label `palms-agent`, or a comment containing `@Palms-agent`, or manual dispatch |
| **Palms-agent Reviewer** | reads the PR diff and posts one review comment with material findings; never edits code | a non-draft PR opens, or the `review-this` label, or manual dispatch |
| **Dependabot** | alerts, security updates, grouped dependency PRs | automatic |

Both Palms-agent bots need one repository secret: `LLM_API_KEY`. Optional:
`LLM_MODEL` as a repository *variable*.

To have the reviewer look at a pull request again, add the `review-this` label or
run **Actions → Palms-agent Reviewer → Run workflow** with the PR number.

Third-party bots such as CodeRabbit, Copilot code review, or SonarCloud are
installed from the GitHub Marketplace under your account — that authorization
step has to be yours, not something an automation can do for you.

## Dependency security

Dependabot alerts and security updates are enabled on the repository, and
`.github/dependabot.yml` groups the noise:

| Ecosystem | Paths | Security updates | Routine updates |
| --- | --- | --- | --- |
| `pip` | `/`, `/github-app` | one PR per week | minor + patch grouped weekly |
| `github-actions` | `/` | one PR per week | minor + patch grouped weekly |

Grouping uses `applies-to: security-updates`, so a vulnerable dependency gets a
single dedicated PR rather than a pile of them. Tighten or loosen it in
`.github/dependabot.yml`; the file is validated against
<https://json.schemastore.org/dependabot-2.0.json>.

## Safety guardrails

- Every change lands on a dedicated `palms-agent/...` branch; nothing is pushed to
  `main` directly and shared history is never rewritten.
- Pull requests are always opened as **draft** unless a maintainer asks for review.
- The agent never prints, commits, or modifies secrets, API keys, tokens, `.env`
  files, or credentials. `LLM_API_KEY` is masked in tool output, excluded from git,
  and refused at commit time if it ever reaches the staged diff.
- Reports are grounded in observed output: no invented file paths, diffs, or test
  results. Blocked or ambiguous tasks are reported instead of guessed at.

## Repository layout

```
agent.py                               # CLI entry point that drives the agent
prompts/system.md                      # operating instructions and guardrails
.openhands/microagents/repo.md         # identical copy for OpenHands repo context
requirements.txt                       # SDK dependencies
.github/workflows/palms-agent.yml      # triggers, runs the agent, opens draft PRs
.github/ISSUE_TEMPLATE/agent-task.yml  # structured task request form
.github/workflows/pages.yml            # GitHub Pages deploy for the web UI
docs/                                  # dark-mode workspace UI (index.html, settings.html, script.js)
docs/github-client.js                  # GitHub API client used by the canvas and settings page
docs/app.html                          # one-tap GitHub App creation (manifest flow)
tests/                                 # end-to-end agent loop test against a scripted model
github-app/                            # registerable GitHub App (manifest flow + webhook server)
```
