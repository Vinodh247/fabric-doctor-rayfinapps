# Fabric Doctor

**Architecture health check for Microsoft Fabric.**

Fabric Doctor is a Microsoft Fabric App built with Rayfin. It assesses 18 practices in how your Fabric estate is built and run, either from tenant evidence collected by Microsoft's [Fabric Architecture Review (FAR)](https://github.com/microsoft/fabric-architecture-review) or from your own answers. It then:

- scores six disciplines (Platform Architecture, Data Engineering, Security, Governance, DevOps and Observability) out of 100
- rates the estate from **Critical** to **Excellent**, with critical findings capping the rating
- turns every gap into a recommendation linked to the official Microsoft Learn documentation
- plans the fixes as a 30/60/90-day roadmap with an impact × effort matrix
- simulates what-if changes and shows the fewest fixes needed to reach the next rating band
- adapts to your estate: questions that don't apply can be marked not applicable
- reduces bias in self-reported answers: ratings are hidden and options are in mixed order while you answer, and **Not sure** is left out of the score and listed as something to verify. On a foundational question it also keeps the rating at Needs Attention or lower
- records what each assessment covers (organisation, tenant, workspaces, capacity, environment)
- saves each assessment to your account so you can track progress over time

Fabric Doctor itself never connects to, scans or changes your Fabric tenant. Tenant evidence comes from a FAR review that you run read-only and import as files.

## Assess with tenant evidence (FAR import)

Self-reported answers can be optimistic or out of date. Importing a FAR review bases the answers FAR can see on what is actually in your tenant:

- **Answered from FAR evidence:** the answer is pre-filled, for example production on a Trial capacity scores 0.
- **Narrowed by FAR evidence:** answers the evidence rules out are locked until you choose **Override FAR evidence**. Overrides are shown on the report.
- **Not assessed:** anything FAR could not read, such as items on a paused capacity, is reported as a gap, never as a pass.
- **Self-reported:** questions FAR cannot see, such as Delta table maintenance and testing, are answered as usual, with related FAR findings shown for context.

The in-app guide (**How to use it?** on the home screen) covers the same steps, plus how to interpret results, a glossary, guardrails and limitations.

### FAR explained

The [Fabric Architecture Review (FAR)](https://github.com/microsoft/fabric-architecture-review) is an open-source solution accelerator published by Microsoft. It inspects how a Fabric estate is built and configured, checks it against **75 rules**, and explains each finding with a next action.

- **It reads metadata only:** workspaces, items, roles, settings and structure. It does not read business data, notebook code, DAX or M expressions, parameter values or secrets.
- **It is not an official Microsoft product** and comes with no support. Check its results before acting on them.
- **Fabric Doctor does not run FAR for you.** You run it (step 1), then import its output (step 2).

**What it checks**

| Dimension | Examples |
| --- | --- |
| Architecture | Workspace boundaries, capacity hosting, storage modes, pipeline and notebook contracts, dependencies |
| Governance | Administrator continuity, naming, documentation, endorsement, sensitivity labels |
| Operations | Source control, deployment pipelines, capacity state and SKU fit |
| Reliability | Production concentration, pipeline failure paths, dependencies on non-production, recovery readiness |
| Security | Sharing, direct access, tenant settings, network controls, OneLake roles, semantic-model RLS and OLS |

Rules come in three kinds: **controls** pass or fail and make up FAR's score, **signals** point to something worth a look, and **coverage** rules say whether evidence was available. See FAR's [rule catalogue](https://github.com/microsoft/fabric-architecture-review/blob/main/docs/checklist-reference.md).

**How a review runs**

1. **Configure:** choose the workspaces in scope and declare which are production. FAR never guesses this from names.
2. **Collect:** FAR reads metadata from the Fabric and Power BI APIs and saves it in the `raw/` folder.
3. **Analyze:** each rule is checked per workspace, per capacity or once for the tenant. The result is `findings.json`, the file Fabric Doctor imports.
4. **Report (optional for Fabric Doctor):** FAR renders its own `report.md`. In Fabric mode it also builds a Power BI report.

**What a run produces**

Everything goes into one output folder: `OUTPUT_DIR` in local mode, or `Files/far/<run-id>/` in the FAR Lakehouse in Fabric mode.

| File | What it holds | In Fabric Doctor |
| --- | --- | --- |
| `findings.json` | Every rule result, one row per rule and workspace, capacity or tenant | **Import (required)** |
| `raw/workspace_inventory.json` | The workspaces, their items and who has access | **Import (recommended)** |
| `report.md` | FAR's own readable report | Read alongside, or share with the review team |
| `raw/` (other files) | The collected metadata behind each finding | Not needed |
| `review_config.json`, `run_manifest.json` | The settings and FAR version used for the run | Not needed |

**What each result means**

| Status | Meaning |
| --- | --- |
| `pass` | The control was checked and met. |
| `fail` | The control was checked and not met. The finding names the workspace and a recommendation. |
| `info` | A signal: something worth a look. It never passes, fails or changes the score. |
| `not_applicable` | The rule does not apply, for example a production-only rule on a development workspace. |
| `unknown` | A requirement was not declared, so FAR could not judge it. Declare it and rerun. |
| `missing_evidence` | FAR could not read what it needed, for example without permission or on a paused capacity. |

`unknown` and `missing_evidence` are never passes. A review full of them usually means production was not declared or the account lacked a role. Fix that and rerun before drawing conclusions.

**Reading FAR's own report**

You do not need FAR's report to use Fabric Doctor, but it is worth a look. FAR suggests this order: the architectural score and number of assessed controls; `fail` results; `unknown` and `missing_evidence` gaps; signals; then rerun the same scope after making changes and compare.

> **FAR's score and Fabric Doctor's score measure different things.** FAR's architectural score is the share of assessed controls that pass, for example 5 of 13 is 38.5%. Fabric Doctor's health score is a weighted 0 to 100 across 18 practices, some answered from FAR and some by you. Expect them to differ, and quote each by its own name.

**Before your first run**

1. **Get permission** from whoever owns the tenant. FAR reads its configuration.
2. **Choose local or Fabric mode** (compared below). If unsure, start with local mode.
3. **Check your roles:** Fabric Administrator for full coverage, otherwise workspace Admin or Member on the workspaces to review.
4. **Pick one or two workspaces** for the first run and copy their IDs, plus the tenant ID. See [Find your tenant ID and workspace IDs](#find-your-tenant-id-and-workspace-ids).
5. **Check their capacity** in each workspace's settings, under the license or workspace type. FAR reviews workspaces on Fabric, Premium or Trial capacity. It skips Pro (shared) and Premium Per User workspaces, deleted or inactive ones, and the built-in admin and Capacity Metrics workspaces.
6. **Decide which are production.** You declare this in FAR's configuration.
7. **Resume paused capacities** you want fully assessed. FAR cannot read items on a paused capacity.

The whole journey: **Prepare → Run FAR → Find the output folder → Import into Fabric Doctor → Check pre-filled answers → Read the report.**

### 1. Run FAR on the tenant

FAR can run in two ways. Both read metadata only and produce the same files, so the import is identical.
Fabric Doctor supports FAR release `v2026.12.0` (profile `far-architecture-v1`).

| | Option A: Local mode | Option B: Fabric mode |
| --- | --- | --- |
| Where it runs | Your computer (Python) | Notebooks and a pipeline in a Fabric workspace |
| Signs in as | You, through the Azure CLI | The notebook's identity, or a service principal |
| Creates in the tenant | **Nothing** | **A Lakehouse, notebooks, a pipeline and Variable Libraries**, plus a Power BI report if enabled |
| Which tenant | Any tenant you are a member or guest of | Only the tenant hosting the FAR workspace, so deploy it inside the tenant being reviewed |
| Capacity | None to run FAR, but the workspaces it reviews must be on Fabric, Premium or Trial capacity | An active Fabric capacity in that tenant |
| Review history | Folders on your disk | Kept in FAR's Lakehouse, with a change view between runs |
| Files to import | `findings.json`, `raw/workspace_inventory.json` in your output folder | The same two files in Lakehouse `Files/far/<run-id>/` |
| Best for | One-off reviews, consultants visiting a client, first try | Repeat or scheduled reviews owned by the client, no local installs |

Either way, the identity that runs the review needs these roles in the tenant:

| Role | Gives |
| --- | --- |
| **Fabric Administrator** | Full coverage, including tenant settings and the tenant-wide inventory |
| Workspace **Admin** | Git integration status for that workspace |
| Workspace **Member** or higher | Semantic model, pipeline and notebook definitions. **Viewer** is not enough. |

Missing roles do not fail the run. The affected checks are reported as not assessed.

Before running, resume any paused capacities you want fully assessed: FAR can list their workspaces but cannot read the items in them.

#### Find your tenant ID and workspace IDs

Start in the [Fabric portal](https://app.fabric.microsoft.com), signed in to the tenant you are reviewing.

| ID | Where to find it |
| --- | --- |
| Tenant ID | Select **?** (Help & Support) at the top right, then **About**. In **Tenant URL**, it is the part after `ctid=`. |
| Tenant ID, from a domain | Open `https://login.microsoftonline.com/<domain>/v2.0/.well-known/openid-configuration` in a browser. It is the GUID in `issuer`. |
| Workspace ID | Open the workspace. In the browser's address bar, it is the GUID between `/groups/` and the next `/`. `/groups/me/` is My workspace; open a shared workspace instead. |

Or use the Azure CLI after `az login`. The commands are the same on every operating system:

```bash
# Tenant ID of the account you are signed in with
az account show --query tenantId -o tsv

# Names, IDs and capacity IDs of the workspaces you can access
az rest --method get --resource "https://api.fabric.microsoft.com" --url "https://api.fabric.microsoft.com/v1/workspaces" --query "value[].{name:displayName,workspaceId:id,capacityId:capacityId}" -o table
```

#### Option A: Local mode

You need Python 3.11 or later, Git and the Azure CLI. If any are missing:

| OS | Install |
| --- | --- |
| Windows | `winget install Python.Python.3.12 Git.Git Microsoft.AzureCLI`, then open a new PowerShell window |
| macOS | `brew install python git azure-cli` |
| Linux | Use your distribution's packages for Python and Git, and Microsoft's [Azure CLI install guide](https://learn.microsoft.com/cli/azure/install-azure-cli-linux) |

Install FAR outside this repository, so tenant metadata never ends up in a commit:

macOS or Linux:

```bash
git clone --branch v2026.12.0 https://github.com/microsoft/fabric-architecture-review.git far
cd far
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env.far
```

Windows (PowerShell):

```powershell
git clone --branch v2026.12.0 https://github.com/microsoft/fabric-architecture-review.git far
cd far
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env.far
```

If PowerShell refuses to run `Activate.ps1` because scripts are disabled, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` in the same window first.

Edit `.env.far`:

| Setting | Value |
| --- | --- |
| `TENANT_ID` | The tenant you are reviewing ([where to find the IDs](#find-your-tenant-id-and-workspace-ids)) |
| `WORKSPACE_IDS` | Comma-separated workspace IDs. Start with one or two. Empty means every workspace you can see. Keep a single `WORKSPACE_IDS` line in the file. |
| `CLIENT_NAME`, `ENGAGEMENT_NAME`, `REVIEWER_NAME` | Labels for FAR's own report |
| `OUTPUT_DIR` | A folder per engagement, for example `output/far/contoso` |

**Declare production workspaces** in `config/policy.yaml`, under `scope.production_workspace_ids` and `scope.nonproduction_workspace_ids`.
FAR never infers production from names, and without this declaration it skips its production checks (source control, deployment pipelines, sensitivity labels, endorsement, OneLake roles), so Fabric Doctor can pre-fill much less.
`production_capacity_ids` declares every reviewed workspace on that capacity instead. It has no effect on a workspace that is on another capacity, and a workspace listed by ID always takes priority.

Sign in and run the collection and analysis:

macOS or Linux:

```bash
az login --tenant <tenant-id>
bash scripts/bash/01_collect.sh && bash scripts/bash/02_analyze.sh
```

Windows (PowerShell), one script at a time, stopping if the first reports a failure:

```powershell
az login --tenant <tenant-id>
.\scripts\powershell\01_collect.ps1
.\scripts\powershell\02_analyze.ps1
```

**Check before you import.** In the output of the collect script, find `Workspace inventory: N workspace(s) in review scope`. N should match the number of workspaces you listed. If it is 0, stop: the scripts still finish without an error, but the review is empty and Fabric Doctor will refuse it. See [FAR reviewed 0 workspaces](#far-reviewed-0-workspaces).

Optionally, render FAR's own readable report (same command on every operating system; replace `output/far/contoso` with your `OUTPUT_DIR`):

```bash
python -m reports.render_report --findings output/far/contoso/findings.json --out output/far/contoso/report.md --raw-dir output/far/contoso/raw
```

See FAR's [local review guide](https://github.com/microsoft/fabric-architecture-review/blob/main/docs/local-review.md) for more detail.

#### Option B: Fabric mode

FAR is installed as items in a workspace inside the reviewed tenant and runs there as a pipeline. Get the tenant owner's agreement first: it creates items and uses their capacity. You need **Contributor or higher** on a dedicated workspace on an active capacity. Full detail is in FAR's [Fabric deployment guide](https://github.com/microsoft/fabric-architecture-review/blob/main/fabric/DEPLOYMENT.md).

1. Download `fabric/setup.ipynb` from the FAR release and choose **Import > Notebook** in the workspace. Set `RELEASE_TAG` to `v2026.12.0` and `DEPLOY_ONTOLOGY` to `"false"` for a first run, then **Run all**. Setup creates the items; it does not run a review.
2. **Declare production workspaces** in the `FAR_Thresholds` Variable Library: `scope__production_workspace_ids` and `scope__nonproduction_workspace_ids`.
3. Open **Fabric Arch Review Pipeline**, select **Run**, and set `WORKSPACE_IDS` to one or two workspace IDs. Blank reviews every workspace the identity can see. Each workspace must be on a Fabric, Premium or Trial capacity, and cannot be the one FAR is installed in. Wait for Collect, Analyze, Report and Gold to finish, and check that the Collect output does not say `0 workspace(s) in review scope`. FAR's own results are then in the **Fabric Arch Review - Governance** Power BI report and in `report.md` in the run folder.
4. In FAR's Lakehouse, open `Files/far/<run-id>/` and download `findings.json` and `raw/workspace_inventory.json`.

Limit FAR's workspace to the review team: its Lakehouse and report hold metadata about every workspace in scope.

### 2. Import the review

1. Open Fabric Doctor and choose **Import FAR review** on the home page.
2. Add `findings.json` from the output folder (required) and `raw/workspace_inventory.json` (optional, recommended). The inventory shows whether security groups are used, which questions do not apply (for example no pipelines), and exactly why FAR skipped a workspace. Both files must come from the same run.
   To jump to the output folder in the file picker, paste its path into the address bar on Windows, or press Cmd+Shift+G on macOS.
3. Check the summary: review date, workspaces, which are declared production, capacities, and any warnings about paused capacities or workspaces FAR did not cover.
4. Choose **Continue**. Workspaces, capacities and environment are filled in from FAR. Type the organisation, and the tenant if you want it on the report.
5. Go through the six steps. Check each pre-filled answer, expand **FAR findings** to see the rules and workspaces behind it, override only where you know something FAR cannot see, and answer the remaining questions.
6. Choose **See results**. The report states that it is based on a FAR review, its date, and how many answers were answered, narrowed or overridden. Each finding carries its evidence note.

### FAR reviewed 0 workspaces

Fabric Doctor refuses a review with no workspaces, because it holds no evidence. FAR found none of the workspaces you listed, or found them and skipped them.

**Import `raw/workspace_inventory.json` as well** and Fabric Doctor names each workspace, the reason and the fix. Fabric Doctor cannot rerun FAR itself, but **Copy steps for rerunning FAR** copies the cause, the fix and the commands to send to whoever runs it. To check without the app, run this in the `far` folder with your `OUTPUT_DIR` and workspace ID:

macOS or Linux:

```bash
python -c "import json; d = json.load(open('output/far/contoso/raw/workspace_inventory.json', encoding='utf-8')); print([w for w in d['excludedWorkspaces'] if w['id'].lower() == '<workspace-id>'.lower()])"
```

Windows (PowerShell):

```powershell
(Get-Content output\far\contoso\raw\workspace_inventory.json -Raw | ConvertFrom-Json).excludedWorkspaces | Where-Object id -eq '<workspace-id>'
```

| Result | Meaning |
| --- | --- |
| `isOnDedicatedCapacity` is false | The workspace is on Pro (shared) capacity |
| `capacitySku` is `PP3`, or `isOnPremiumPerUserCapacity` is true | The workspace is on Premium Per User |
| `state` is not Active | The workspace is deleted or inactive |
| Nothing is returned | Check the workspace ID and that you signed in to the right tenant |

Move the workspace to a Fabric or Premium capacity, or choose another one, then run collect and analyze again.

### What is kept

- Both files are read in the browser and are **not uploaded or stored**.
- From the inventory, only counts are kept: items per type, and users, groups and apps with access. Names, emails and IDs of people are discarded.
- The saved assessment holds the scores, answers, the scope you confirmed, the FAR review date and a one-line evidence note per question.
- Before importing a client's review, make sure the client agrees to that summary being stored in your Fabric Doctor deployment.

### Limits

- About half the questions stay self-reported even with evidence.
- Without FUAM (Fabric Unified Admin Monitoring), FAR has no usage, failure-rate or capacity history. Monitoring questions stay self-reported.
- Group membership is not expanded, and notebook scans for credentials or hard-coded values are pattern matches.
- A review is a snapshot. Rerun FAR after changes and compare assessments with the same scope.
- How FAR findings map to answers is Fabric Doctor's judgement. The mapping and its validation against a real run are documented in [docs/far-integration-mapping.md](docs/far-integration-mapping.md).

FAR is an open-source Microsoft solution accelerator that its authors describe as not an official Microsoft product. Fabric Doctor is not affiliated with Microsoft. Results are guidance, not an audit or a compliance certification.

## Deploy your own copy

Run Fabric Doctor in your own organisation by deploying it to a Fabric workspace you control.
Your copy runs entirely inside your tenant. Users sign in with their own Microsoft Entra accounts, and saved assessments are stored in a SQL database in your workspace.
Nothing is sent to the original author.

### What you need

| Requirement | Details |
| --- | --- |
| Microsoft Fabric capacity | A paid F SKU or a Fabric trial capacity. The app and its database run on this capacity and consume capacity units when used. The app is hosted in the capacity's region. |
| A Fabric workspace | Assigned to that capacity. You need the **Contributor** or **Admin** role on it. |
| Fabric Apps tenant setting | A Fabric administrator must enable **Fabric Apps (preview)** under **Tenant settings** in the [Fabric admin portal](https://app.fabric.microsoft.com/admin-portal), for your whole organisation or for a security group that includes you. Changes can take a few minutes to apply. |
| Node.js 20 or later | With npm. |
| GitHub CLI and Git | The Rayfin tooling requires the GitHub CLI. |
| OS credential storage | The Rayfin CLI keeps its sign-in tokens in the operating system keychain. In dev containers, Codespaces or Linux without a keychain, see the note in step 3. |

The commands below work unchanged in PowerShell or Command Prompt on Windows, and in a macOS or Linux terminal.

### 1. Get the code

```bash
git clone https://github.com/Vinodh247/fabric-doctor-rayfinapps.git
cd fabric-doctor-rayfinapps
npm ci
```

### 2. Clean up the sign-in redirect list

`rayfin/rayfin.yml` lists the web addresses that Microsoft sign-in may return to.
The cloned file still contains the original author's hosting address. Remove it so your backend only trusts addresses you own:

```yaml
services:
  auth:
    allowedRedirectUris:
      - http://localhost:5173   # local development; keep or remove
      # Delete any *.webapp.fabricapps.net address you did not deploy yourself.
```

You do not need to add your own hosting address. `rayfin up` adds it automatically after the first deployment.

Optionally, check the project builds and its tests pass:

```bash
npm run typecheck
npm test
```

### 3. Sign in to Fabric

```bash
npx rayfin login
```

A browser window opens for Microsoft sign-in. Check which account is active with `npx rayfin login status`, or switch accounts with `npx rayfin login --select`.

> In environments without an OS keychain, run `npx rayfin login --encryption-fallback-enabled`. This stores tokens in plain text, so use it for development machines only.

### 4. Preview the deployment

Find your workspace ID in the Fabric portal. It is the GUID after `/groups/` in the workspace's address.
Then preview what will be created. Nothing is changed:

```bash
npx rayfin up -n --workspace-id <your-workspace-id>
```

Check that the workspace name in the output is the one you expect.

### 5. Deploy

```bash
npx rayfin up --workspace-id <your-workspace-id>
```

The deployment creates a **Fabric data app** item named `fabric-doctor` in your workspace, creates its SQL database and tables, and uploads the website.
To use a different item name, add `--item-name <name>`.
When it finishes, the CLI prints:

- the **hosting URL** where your copy is live, for example `https://<random-name>-<region>.webapp.fabricapps.net`
- a **Fabric portal link** to the item

The hosting address is generated by Fabric and cannot currently be renamed. Users can also open the app from the item in your Fabric workspace.

The workspace and item details are recorded in `rayfin/.deployments.json` and `rayfin/.env`. These files are git-ignored, so keep your clone if you plan to update later.

### 6. Give people access

The site is protected: everyone must sign in with a Microsoft Entra account in your tenant, and they need permission on the app.

- **Workspace members** can use the app automatically.
- **Anyone else:** share the Fabric data app item with them in the Fabric portal. They need the **Run and interact** permission (Read and execute).

Each person can only see, open and delete their own assessments in the app. This is enforced on the server.
People with access to the workspace's SQL database can query all saved assessments directly, including users' email addresses, the organisations and workspaces assessed, and FAR evidence notes, so limit workspace access to the app's administrators.

### Updating to a newer version

From the same clone that you deployed from:

```bash
git pull
npm ci
npx rayfin up
```

Later deployments reuse the workspace and item recorded in `rayfin/.deployments.json`. Saved assessments are kept, and any data model changes are applied automatically.
Run `npm run check:links` from time to time to confirm the Microsoft Learn links in the recommendations still resolve.

### Costs, pausing and removal

- **Costs:** the app uses your Fabric capacity whenever someone loads it or saves an assessment. See [Plan your capacity size](https://learn.microsoft.com/fabric/enterprise/plan-capacity).
- **Pausing:** if you pause the capacity, the app and its data are unavailable until you resume it. Nothing is lost.
- **Removal:** delete the Fabric data app item from your workspace, then check that its `fabric-doctor` SQL database item is gone too and delete it if not. Deleting the database permanently removes all saved assessments.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| You can't create a Fabric data app, or the deployment is refused | The **Fabric Apps (preview)** tenant setting is enabled for you, and you are a Contributor or Admin on the workspace. |
| The deployment or the app fails with capacity errors | The workspace has a capacity assigned and the capacity is running, not paused. |
| Users see "Authentication required" or cannot open the app | They are signed in with an account in your tenant and have **Run and interact** permission on the item. |
| Sign-in returns an error about the redirect address | Your hosting address appears under `allowedRedirectUris` in `rayfin/rayfin.yml`. Run `npx rayfin up` again to add it. |
| An assessment shows "Not saved" | The capacity is running. Then choose **Retry** on the results screen. |

For more detail, see the Rayfin deployment guide in `node_modules/@microsoft/rayfin-guide/assets/docs/app-backend/deploy.md` after running `npm ci`.

## Developer reference: Rayfin template

> **⚠️ This repository is under active development.** Features and instructions may change.

This is the workspace template the Rayfin Copilot plugin uses to build Fabric Apps.
The base is small on purpose: dynamic authentication, theming, an error boundary, and a welcome page that works inside or outside the Fabric portal after sign-in.
Capabilities such as Power BI analytics and trusted server-side functions are added on demand with `npm run pack:add -- <pack>`.

### Workspace layout

The application is an npm workspace with one control root and three base packages:

```text
.
├── package.json                 # Root commands, workspace members, and applied packs
├── rayfin/
│   └── rayfin.yml               # Rayfin services and package paths
├── packages/
│   ├── frontend/                # React, Vite, UI, and static output
│   ├── data/                    # Entity registration and data schema exports
│   └── shared/                  # Isomorphic contracts shared across runtimes
└── scripts/                     # Capability-pack tooling and template checks
```

The packages have stable internal names: `@rayfin-app/frontend`, `@rayfin-app/data`, and `@rayfin-app/shared`.
Scaffolding personalizes only the root package name; it does not rename member packages, local dependency keys, or import specifiers.
The root coordinates the workspace but is not another application package.

The base does not include `packages/functions`.
That package is created only when the functions capability is applied.

### Root and package commands

Run the normal workflow from the workspace root:

| Command                      | What it does                                                          |
| ---------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                | Starts Rayfin local services and the frontend development server.     |
| `npm run dev:frontend`       | Starts only the frontend development server.                          |
| `npm run build`              | Builds shared contracts, data definitions, and the frontend in order. |
| `npm run build:fabric`       | Builds the workspace with the frontend's Fabric packaging behavior.   |
| `npm run typecheck`          | Type-checks the referenced workspace projects.                        |
| `npm run lint`               | Lints the frontend package.                                           |
| `npm test`                   | Runs the frontend test suite.                                         |
| `npm run preview`            | Previews the built frontend.                                          |
| `npm run pack:add -- <pack>` | Applies a capability pack and installs its dependencies.              |
| `npm run rayfin:up`          | Provisions or updates the app's Fabric resources.                     |
| `npm run test:template`      | Runs template and capability-pack contract tests.                     |

Root commands are the supported day-to-day interface and are also used by plugin validation.
For focused work, npm workspace commands remain available:

```sh
npm run -w @rayfin-app/frontend test
npm run -w @rayfin-app/data build
npm run -w @rayfin-app/shared build
```

Rayfin service commands run from each configured service path, so service build commands are package-local:

- Data uses `packages/data` and runs `npm run build` there.
- Static hosting uses `packages/frontend`, runs `npm run build:fabric` there, and packages `packages/frontend/dist`.
- Functions remains disabled until its pack configures `packages/functions`.

### The starting view

`packages/frontend/src/App.tsx` starts on an illustrated blueprint of the pieces a Fabric App can grow into.
The blueprint and live source activity ship in every scaffold.
The optional Finley mascot is off by default.
Default scaffolds contain no companion code, styles, or tests.
Replace `<EmptyStatePreview />` in `App.tsx` with your own view when you start building.
The welcome page is app content and requires an authenticated session.
The app defaults to light regardless of the operating-system theme, while explicit host appearance and user theme choices remain supported.

Hosted assets are protected by default and standalone sign-in is enabled in `rayfin/rayfin.yml`.
The dynamic auth service lets the SDK establish the current embedded identity before restoring a standalone session or falling back to Rayfin CLI sign-in during local development.
When automatic authentication is unavailable, the gate offers Microsoft sign-in from a user gesture instead of rejecting an outside-portal browser.
Configuration or authentication failures never expose the welcome or other app content.
Features use `await getRayfinClient()` for authorized service operations; keep the root authentication boundary intact.

During `npm run dev:frontend` the blueprint reflects the source you add and edit
across the workspace: screens and styling in `packages/frontend`, shared logic in
`packages/shared`, owned records in `packages/data`, and connections in `rayfin/`.
Authored frontend service modules contribute to **Calculations**; the stock authentication service stays excluded.
It reports observed edits only, never build progress or a claim that the app is
finished. A production build ships no dev endpoint, so the page falls back to an
illustrative walkthrough. The development-only feed is provided by
`@microsoft/rayfin-local-dev` and never reaches the production bundle.

#### Replacing the welcome

Replace the `EmptyStatePreview` import and render in `packages/frontend/src/App.tsx` with your app.
If removing the welcome files, first remove `sourceActivity: true` from the `rayfinLocalDev` options in `packages/frontend/vite.config.ts`.
Update `App.spec.tsx` and `Root.spec.tsx` for the new view, removing their `Welcome.activity` mocks and welcome-specific assertions while preserving auth-gate coverage.
Then remove `EmptyStatePreview.tsx`, `Welcome*`, and `FabricAppMark.tsx`.
If the optional companion was included, remove `Finley.tsx`, `Finley.css`, and `Finley.spec.tsx` too.
Run typecheck, build, and tests after cleanup so no dangling imports remain.

### Capability packs

Apply a capability before customizing the app:

```sh
npm run pack:add -- analytics
npm run pack:add -- functions
```

Packs install dependencies with one root npm workspace install.
They do not create nested lockfiles or a separate nested installation.

The functions pack creates `packages/functions` as `@rayfin-app/functions`, enables the service at that path, and wires its generated schema into the frontend client.
It composes the functions build into the root build, Fabric build, and type-check commands.
Reapplying the pack preserves authored files.

If an install fails, the runner rolls back pack-owned file changes and reports any concurrent edits it cannot safely restore.
It preserves the install error and leaves the pack retryable.
Installed dependencies and installer-written lockfiles are not rolled back.
Follow the [failure recovery guidance](scripts/pack-manifest.md#failure-recovery) before continuing.

Template tests validate the pack structure and wiring.
With app dependencies installed, they also check the starter and analytics seed against the generated frontend lint rules.
They do not validate deployed secrets, app-identity permissions, downstream endpoints, or the maximum duration supported by the hosted functions path.

### Distribution and repository validation

The CLI and VS Code display this workspace as **✨ Use default template**, using the existing `blankapp` template ID.
Its canonical `universal-app` name remains hidden to avoid a duplicate listing, but it stays selectable explicitly for plugin automation.

Inside the Project Rayfin repository, the parent `samples/universal-app/` directory is a contributor-only Rush validation harness.
The harness generates an ephemeral `target/`, replaces published Rayfin ranges only in that target with repository-local package links, installs it, and runs the root validation commands.
The outer harness, local links, generated target, and target install output are not part of a generated app.
The committed inner template keeps published Rayfin ranges and uses `*` for local workspace members, so it remains distributable without repository-relative dependencies.

### Prerequisites

Install a [supported Node.js release](https://nodejs.org/en/download): Node.js 20, 22, or 24.
Docker Desktop or Docker Engine is required only when using the Docker development provider.
Rayfin handles Fabric sign-in when needed.
Protected sites sign in automatically when hosted, while public sites show a Microsoft sign-in screen.
Local development auto-signs in for both site types (`autoLogin: true` is set in `vite.config.ts`) using the Rayfin CLI session.
Run `npx rayfin login` before starting the app if you need to sign in or switch accounts.
GitHub Copilot CLI is not required to scaffold or run this app.

### Instructions for building a new web app

1. **Open the generated app**: Open a terminal in the project created by the Rayfin CLI, VS Code, or the Rayfin Copilot plugin.
2. **Install dependencies if needed**: Run `npm install` from the workspace root.
3. **Build the app**: Use your preferred editor or coding agent.
   If you use GitHub Copilot CLI, run `copilot`, then describe what you want to build.
   If the app should read an existing Power BI semantic model, include its name or dataset ID.
   If it should own its own records, or you want a mock-up, say so instead.
4. **Deploy it**: Ask Copilot to deploy, or run `npm run rayfin:up`, then open the Fabric URL it returns.
   Both the direct static-hosting URL and the Fabric portal URL support authenticated use.
   App content remains protected until sign-in succeeds.

### Seeing your changes

The recommended loop runs both Rayfin services and the frontend:

```sh
npm run dev
```

To run only Vite while working on frontend code:

```sh
npm run dev:frontend
```

To update the deployed app:

```sh
npm run rayfin:up
```

Open the direct hosting URL to use the app standalone, or the [Fabric portal](https://app.fabric.microsoft.com) to see it inside the Fabric shell.

<details>
<summary><strong>💡 Tips</strong></summary>

- Use **Shift + Tab** in Copilot to switch to **Plan mode**, where Copilot will present a plan and ask for confirmation before writing any code.

</details>

<details>
<summary><strong>📝 Example prompts</strong></summary>

- `Create a sales performance dashboard using the "Contoso Sales" semantic model. Include revenue KPIs, a monthly trend line chart, top 10 stores by profit, and a regional breakdown bar chart.`
- `Build an executive summary app for the "HR Analytics" model with headcount by department, attrition rate trends over the past 3 years, and a data grid of open positions sorted by days-to-fill.`
- `I want a customer insights app using dataset ID 4053a155-34a9-4b74-9bc2-e162f1b27fc7. Show customer lifetime value distribution, churn risk segmentation, and a filterable table of top accounts.`
- `Create a supply chain monitoring dashboard from the "Logistics Ops" model. I need inventory levels by warehouse, on-time delivery rate KPIs, and a heatmap of shipping delays by region and month.`
- `Build a financial reporting app using the "GL Financials" semantic model with a P&L summary, expense breakdown by cost center, and quarter-over-quarter variance charts. Add a date range filter across all visuals.`
- `Build an app where my team can log onboarding tasks and tick them off, where each person only sees their own.`
- `Build me a mock-up dashboard of support ticket volume — I don't have a data source yet, use sample data.`
- `Build a workflow that submits approved requests to our third-party fulfillment API without exposing its API key.`
- `Build an app that asks our published Fabric data agent a question and shows the answer.`

</details>

### Need help?

If you have any questions or run into any problems, please [file a Project Rayfin issue](https://github.com/microsoft/project-rayfin/issues/new/choose).
