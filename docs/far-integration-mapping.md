# FAR → Fabric Doctor mapping (draft)

Status: draft, based on reading the Fabric Architecture Review (FAR) source at release
`v2026.12.0` (`analyzers/`, `config/review-checklist.yaml`), then checked against one real
local run on 2026-12-13 (see [section 6](#6-validation-run-2026-12-13)). Corrections from
that run are applied below and marked **(verified)**.

## 1. What FAR produces

A local or in-Fabric run writes, in its output folder:

| File | Use in Fabric Doctor |
| --- | --- |
| `findings.json` | The input. A flat JSON array of findings, merged from `findings_<dimension>.json`. **(verified)** In v2026.12.0 one file, `findings_architecture.json`, holds all five dimensions. |
| `run_manifest.json` | Version check: `profile_id`, `profile_sha256`, `finding_count`, `status_counts`, `completed_at_utc`. |
| `review_config.json` | Which workspaces were declared production, which sources (FUAM/FCA) were enabled. |
| `raw/` | Raw evidence. **Not imported**: it contains identities. |

### Finding shape (from `analyzers/_common.py`, `far_review.py`, `far_profile.py`)

```jsonc
{
  "rule_id": "OPS-001",
  "dimension": "operations",          // architecture | governance | operations | reliability | security
  "severity": "high",                 // critical | high | medium | low | info
  "rule_kind": "control",             // control | signal | coverage
  "status": "fail",                   // pass | fail | info | not_applicable | unknown | missing_evidence
  "scored": true,                     // control with pass/fail, not heuristic
  "title": "...",
  "recommendation": "...",
  "microsoft_learn_url": "https://learn.microsoft.com/...",
  "evidence": {
    "workspace_id": "...", "workspace_name": "...",
    "declared_environment": "production | nonproduction | unknown",  // (verified) no underscore; tenant rules say "unknown"
    "review_recommended": true,       // signals: whether the signal flagged (NOT all signals; see section 6)
    "reason_code": "...",             // e.g. policy_undeclared, source_not_enabled, no_pipeline_items
    "reason_codes": ["..."],          // (verified) some rules use a list instead, e.g. ["definition_unavailable"]
    "coverage_status": "complete | partial | not_declared",  // (verified) on heuristic and coverage rules
    "scope": "capacity", "capacity_id": "...", "affected_workspaces": [ ... ]  // capacity rules
    // + rule-specific counts and ratios
  },
  "profile_id": "...", "profile_sha256": "...", "configuration_sha256": "..."
}
```

Rules that matter for parsing:

- **One finding per workspace per rule.** Tenant rules produce one finding per review;
  capacity rules (OPS-004, 008, 009, 011, 012) one per capacity.
- **Signals never pass or fail.** FAR rewrites a signal's `pass`/`fail` to `info`. How to tell
  whether a signal flagged differs by rule; the verified list is in section 6.
- **`unknown` and `missing_evidence` are never passes.** `unknown` usually means a
  requirement was not declared (`reason_code: policy_undeclared` or `environment_undeclared`).
- **(verified)** A production-only rule on a workspace declared **non-production** returns
  `not_applicable` with no `reason_code`, only `evidence.reason` text. Treat it as "out of
  scope", not as missing.
- **(verified)** Tenant-wide findings (GOV-002, GOV-010, SEC-003 to SEC-005, SEC-007, SEC-008,
  SEC-010, SEC-013 to SEC-016, SEC-023, SEC-027) carry no `workspace_id`.
- **Comparability.** Only compare or import runs whose `profile_sha256` Fabric Doctor
  supports. Reject or flag others.

### Prerequisite: declarations

Many FAR controls only evaluate **declared production** workspaces (OPS-001, OPS-010,
GOV-005, SEC-012, SEC-020, ARCH-006 and others). Without declarations they return
`unknown`, and evidence mode can answer very little. Fabric Doctor must tell the user to
declare production workspaces in FAR (`FAR_Thresholds` in Fabric, `config/policy.yaml`
locally) before running it.

## 2. Mapping model

Each Fabric Doctor question gets one of three evidence types:

| Type | Meaning | UI |
| --- | --- | --- |
| **Evidence-led** | FAR evidence sets the score for most levels. Levels it cannot see (process, reviews) need the user to confirm. | Pre-filled, marked *Verified*. Changing it needs a written reason, stored as an override. |
| **Evidence-bounded** | FAR evidence sets a ceiling or floor; the user picks within it. | Options outside the bound are disabled unless overridden with a reason. |
| **Self-reported** | FAR has no evidence for it. Related FAR findings are shown as context. | Asked as today, marked *Self-reported*. |

Estate-level aggregation over per-workspace findings (default, tune after a real run):
share of in-scope (production, where the rule is production-only) workspaces that pass.
**All** → the higher level; **some** → the middle level; **none** → the lowest levels.
Every answer records the finding IDs and workspace counts it came from.

**Auto not applicable:** when the item inventory is complete (ARCH-020 `info`) and shows
no Lakehouses or Warehouses, or no pipelines, notebooks or dataflows, the linked questions
become not applicable without asking (replaces the estate-profile questions in evidence mode).
**(verified)** `findings.json` has no item-type counts: ARCH-020 only reports
`coverage_status`, `items_collected` and `principals_collected`, and `review_config.json`
holds settings only. Two partial sources exist in the findings: ARCH-004 and ARCH-005 return
`reason_code: no_pipeline_items` ("Complete inventory contains no pipelines"), and SEC-020
gives `lakehouse_count` for production workspaces. For full counts, read
`raw/workspace_inventory.json` at import time, keep only `items[].type` counts per workspace,
and discard the file. It also holds `users[]`, so it must never be stored.

## 3. Question-by-question mapping

### Platform Architecture

| Question | Type | FAR rules | Draft logic |
| --- | --- | --- | --- |
| `platform-workspaces` | Bounded | ARCH-006, ARCH-008, ARCH-009, ARCH-017, GOV-004, GOV-006 (FUAM), GOV-001, GOV-003 | ARCH-006 fails anywhere → ceiling 2 (dev and prod share). GOV-004 naming and ARCH-009 descriptions below threshold → ceiling 2. Level 4 needs GOV-006 domain coverage at or above threshold (FUAM only). |
| `platform-capacity` | Bounded | OPS-006, ARCH-006, OPS-004, OPS-008, OPS-009, OPS-011 (FUAM) | OPS-006 flagged (production on Trial, PPU or Embedded) → 0. ARCH-006 fails → ceiling 2. Level 3+ needs ARCH-006 pass on all production. OPS-004/011 (FUAM) inform 1 vs 2 and the headroom claim at 4. |
| `platform-data-layers` | Self-reported | ARCH-001, ARCH-014, REL-003 (context) | FAR does not see medallion layering. Show ARCH-014 coupling and REL-003 prod-reads-non-prod as context. Auto N/A if no Lakehouses or Warehouses. |

### Data Engineering

| Question | Type | FAR rules | Draft logic |
| --- | --- | --- | --- |
| `engineering-ingestion` | Self-reported | ARCH-004, ARCH-005, ARCH-011, ARCH-012, ARCH-013 (context) | FAR does not see incremental or CDC logic. Its pipeline hygiene signals are shown as context. Auto N/A if no pipelines, notebooks or dataflows. |
| `engineering-delta-maintenance` | Self-reported | none | **Not covered by FAR.** Candidate for a later Semantic Link Labs or custom notebook check. Auto N/A if no Lakehouses. |
| `engineering-data-quality` | Self-reported | REL-002, OPS-002 (FUAM), OPS-005 (FUAM) (context) | FAR sees failure handling and failure rates, not how problems are detected. REL-002 flagged → level 4 ("retries and recovery") is disabled. |

### Security

| Question | Type | FAR rules | Draft logic |
| --- | --- | --- | --- |
| `security-workspace-access` | Evidence-led | SEC-009, SEC-017, SEC-018, SEC-001, SEC-002, SEC-022, GOV-001 | SEC-009 flagged (many direct principals) in most workspaces → 0–1; in some → 2; none and SEC-001/002 pass where declared → 3. Level 4 (access reviews, just-in-time) is self-confirmed. Guests (SEC-017) and SPs as Admin (SEC-018) are shown as extra findings. Group membership is not expanded by FAR. |
| `security-data-level` | Evidence-led | SEC-026, SEC-024, SEC-025, SEC-020, SEC-022 | **(verified) Use SEC-026's counts, not `review_recommended`**: a model FAR could not read gives `review_recommended: false` with `unverified_count > 0`, which looks clean but is not. Any `rls_unknown_count > 0` → that workspace is unassessed. No model with RLS (`rls_present_count` 0 of `inspected_model_count`) → 0; RLS in a few → 1. RLS present but SEC-020 (lakehouses without OneLake roles) or SEC-022 (direct item grants) flagged → 2. RLS/OLS present, SEC-024/025 pass, SEC-020 and SEC-022 clear → 3. Level 4 (driven by classification, tested) is self-confirmed. |
| `security-credentials` | Bounded | SEC-011, SEC-005 | SEC-011 flagged (**(verified)** `pattern_hit_count > 0`; it has no `review_recommended`) → ceiling 0. `coverage_status: partial` means some notebooks were unread, so no ceiling and no reassurance. Otherwise self-reported: **FAR does not read connection credential types**. |

### Governance

| Question | Type | FAR rules | Draft logic |
| --- | --- | --- | --- |
| `governance-classification` | Evidence-led | SEC-012 | Label coverage on production items: 0% → 0; above 0 and below `label_min_ratio` → 2; at or above → 3. Level 1 (policy on paper) and level 4 (mandatory labels, DLP) are self-confirmed. |
| `governance-ownership` | Evidence-led | GOV-003, GOV-001, GOV-005, ARCH-009, ARCH-019, GOV-008 (FUAM) | GOV-003 fails (orphaned workspace) → 0. GOV-001 fails → ceiling 1. No endorsement (GOV-005) → 2. Endorsement at or above threshold and descriptions → 3. Plus no unused models (ARCH-019) and no stale items (GOV-008) → 4 possible. |
| `governance-tenant-settings` | Evidence-led | GOV-002, SEC-003, SEC-004, SEC-005, SEC-007, SEC-008 (controls); SEC-013–016, SEC-023 (signals); GOV-010 (coverage) | Needs Fabric admin (GOV-010 `info`). Several controls fail → 0–1; one or two fail → 2; all pass (restricted to groups) → 3. Level 4 (CoE, audit monitoring) is self-confirmed. SEC-003 fail (publish to web open) is critical. |

### DevOps

| Question | Type | FAR rules | Draft logic |
| --- | --- | --- | --- |
| `devops-source-control` | Evidence-led | OPS-001, REL-005 | No production workspace connected → 0–1 (user picks: manual exports are not visible); some → 2; all → 3. Branches, pull requests and policies (3 vs 4) are self-confirmed. **Gap:** OPS-001 judges production only; the question is about development workspaces. ~~Option: read Git state for all workspaces from `raw/git_integration.json`.~~ **(verified)** That file only probes declared production workspaces, so it cannot close the gap. Options: declare development workspaces as critical (REL-005 also checks Git), or keep levels 0–2 for development self-reported. |
| `devops-deployment` | Bounded | OPS-010 | OPS-010 flagged (production not in a deployment pipeline) → ceiling 1, **unless** the user states Git-based CI/CD (FAR cannot see it), recorded as an override with reason. Assigned → floor 2; 3–4 self-confirmed. |
| `devops-testing` | Self-reported | none | Not covered by FAR. Later: Semantic Link Labs BPA results as evidence for level 4. |

### Observability

| Question | Type | FAR rules | Draft logic |
| --- | --- | --- | --- |
| `observability-capacity` | Self-reported | OPS-004, OPS-007, OPS-011 (FUAM) (context) | FAR shows throttling and hot spots, not how they are monitored. A connected, fresh FUAM is itself evidence of central capacity monitoring → floor 2 (*inferred*). |
| `observability-pipelines` | Self-reported | REL-002, OPS-002, OPS-005 (context) | Context only. Auto N/A if no pipelines, notebooks or scheduled loads. |
| `observability-audit` | Bounded | GOV-007, GOV-008, ARCH-019 (FUAM) | FUAM connected and fresh → floor 3 ("collected centrally; unused items identified"). Otherwise self-reported. |

### Coverage summary

| Type | Questions |
| --- | --- |
| Evidence-led (6) | workspace access, data-level security, classification, ownership, tenant settings, source control |
| Evidence-bounded (6) | workspaces, capacity, credentials, deployment, audit, data quality (ceiling only) |
| Self-reported (6) | data layers, ingestion, Delta maintenance, testing, capacity monitoring, pipeline monitoring |

## 4. FAR findings with no Fabric Doctor question

These are real findings Fabric Doctor would otherwise drop. Proposal: show them in results
as **Additional findings from FAR**, grouped by FAR dimension, and use the Reliability ones
to seed a future Fabric Doctor *Reliability* discipline.

| Area | Rules |
| --- | --- |
| Reliability and recovery | REL-001 (production concentrated on one capacity), REL-003, REL-004 (declared RTO/RPO, restore tests), REL-005 |
| Pipeline and notebook hygiene | ARCH-004, ARCH-005, ARCH-010, ARCH-011, ARCH-012, ARCH-013 |
| Estate hygiene | ARCH-015 (legacy Datamarts), ARCH-016 (unused capacities), ARCH-017 (empty workspaces), ARCH-018 (broken reports), OPS-008 (inactive capacity), OPS-009 (capacity admins) |
| Exposure | SEC-006 (items published to web, critical, FUAM), SEC-019 (org-wide links, FUAM), SEC-010 (gateways), SEC-021, SEC-023 (network) |
| Residency and planning | ARCH-007 (approved regions), ARCH-021, OPS-012 (declared moves and SKUs) |

## 5. Open questions before building

1. ~~Confirm signal evidence fields per rule.~~ Done for every rule that fired in the
   validation run (section 6). Still unseen: OPS-002 to OPS-005, OPS-007, OPS-011, GOV-006 to
   GOV-008, SEC-006, SEC-019 (need FUAM), and SEC-001/002, SEC-024/025, ARCH-001/003/007 with a
   declared policy.
2. ~~Item-type counts.~~ Not in `findings.json`; read counts from
   `raw/workspace_inventory.json` at import and discard it (section 2).
3. ~~Import `raw/git_integration.json`?~~ No: it only covers production workspaces.
4. Agree thresholds for "some" vs "most" when aggregating per-workspace results.
5. Decide which FAR `profile_sha256` values Fabric Doctor supports, and the message for others.
6. Data handling: importing client findings into a Fabric Doctor deployment in another tenant
   needs the client's agreement (see the engagement note).

## 6. Validation run (2026-12-13)

FAR `v2026.12.0`, local mode, read-only, Fabric administrator identity, FUAM and FCA off.
Profile `far-architecture-v1`, `profile_sha256` `7a3f5391…`. Two test workspaces:

| Workspace | Declared | Capacity | Items |
| --- | --- | --- | --- |
| A | production | Trial (FT1), active | 2 lakehouses, warehouse, notebook, 2 semantic models |
| B | non-production | F4, **paused** | 2 lakehouses, warehouse, pipeline, dataflow, notebook, data agent, 2 semantic models |

132 findings: 5 pass, 8 fail, 48 info, 49 not applicable, 16 unknown, 6 missing evidence.

### How each signal says it flagged

| Rule(s) | Flag field |
| --- | --- |
| ARCH-009, ARCH-014, ARCH-015, ARCH-017, ARCH-019, GOV-005, OPS-006, OPS-008, OPS-009, OPS-010, REL-003, SEC-010, SEC-012, SEC-014 to SEC-018, SEC-020 to SEC-023 | `review_recommended` |
| SEC-026 | `review_recommended`, **but only trust it when `unverified_count` is 0** (see `security-data-level`) |
| ARCH-008 | `item_count > review_above` |
| SEC-009 | `direct_principal_count > review_above` |
| ARCH-010, ARCH-011, ARCH-012, SEC-011 (heuristic) | `pattern_hit_count > 0`; `coverage_status: partial` → status is `missing_evidence` |
| GOV-004 | Never flags without a declared naming convention (`reason` says so) |
| SEC-013 | No `review_recommended`; use `enabled` (Private Link off reads "protective setting is disabled") |
| Ratios | GOV-005 `endorsement_ratio`, SEC-012 `label_ratio`, ARCH-009 `documentation_ratio`, each against `review_below` |

### Paused capacity

FAR still reads the workspace, users, capacity and tenant settings on a paused capacity, but
not item definitions. On workspace B, ARCH-004/005 were `unknown` (`reason_codes:
["definition_unavailable"]`), the notebook heuristics, ARCH-013 and REL-002 were
`missing_evidence`, and SEC-026 could not inspect either model. OPS-008 flagged the capacity
with `capacity_state: "Suspended"` (Fabric's UI says *Paused*) and listed the workspace under
`affected_workspaces`. Fabric Doctor should show "capacity paused: N checks could not run"
rather than lower or raise any score.

### What evidence mode would have answered for workspace A

| Question | Evidence | Result |
| --- | --- | --- |
| `platform-capacity` | OPS-006 flagged (production on FT1) | **0** |
| `platform-workspaces` | ARCH-006 pass, ARCH-009 flagged (11% documented) | ceiling **2** |
| `security-workspace-access` | SEC-009 1 principal, not flagged; SEC-001/002 `unknown` (no policy) | **2** (3 needs a declared policy) |
| `security-data-level` | SEC-026: 2 models inspected, no RLS or OLS | **0** |
| `security-credentials` | SEC-011 complete, 0 hits | self-reported, no ceiling |
| `governance-classification` | SEC-012 `label_ratio` 0 | **0** |
| `governance-ownership` | GOV-003 pass, GOV-001 fail (1 of 2 required admins) | ceiling **1** |
| `governance-tenant-settings` | GOV-002, SEC-003 (critical), SEC-005, SEC-007, SEC-008 fail; SEC-004 pass | **0–1** |
| `devops-source-control` | OPS-001 fail, not Git-connected | **0–1** |
| `devops-deployment` | OPS-010 flagged | ceiling **1** |
| `engineering-data-quality` | REL-002 not applicable (no pipelines) | self-reported |
| `observability-audit` | FUAM off | self-reported |

The rules gave a clear answer for every evidence-led question once production was declared.
Two refinements follow from the run:

- `security-workspace-access`: with SEC-001/002 undeclared, cap at 2 and tell the user that
  declaring allowed roles and principals unlocks 3.
- Evidence must be dated. The paused-capacity case shows that "no flag" can mean "not read";
  every pre-filled answer should list the findings it used and any `unknown` or
  `missing_evidence` among them.
