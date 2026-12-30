import type { FarScopeReport } from '@rayfin-app/shared';

/** Plain-text steps for whoever runs FAR: what went wrong, what to fix and the commands to run again. */
export function farRerunText(problem: string, scope?: FarScopeReport): string {
  const causes = scope?.listingError ? [scope.listingError] : (scope?.issues.map((issue) => issue.message) ?? []);
  return [
    'FAR needs to be run again',
    '',
    problem,
    ...(causes.length > 0
      ? causes.map((cause) => `- ${cause}`)
      : [
          '- The exact cause is in raw/workspace_inventory.json from the same run.',
          '- FAR skips workspaces on Pro (shared) or Premium Per User capacity, and deleted or inactive ones. A wrong ID in WORKSPACE_IDS has the same effect.',
        ]),
    '',
    '1. Fix the problem above first. Running FAR again without a change gives the same result.',
    '   If you choose another workspace, put its ID in WORKSPACE_IDS in .env.far, and in config/policy.yaml if it is production.',
    '',
    '2. In the far folder, collect again:',
    '   Windows (PowerShell):',
    '     .\\.venv\\Scripts\\Activate.ps1',
    '     .\\scripts\\powershell\\01_collect.ps1',
    '   macOS or Linux:',
    '     source .venv/bin/activate',
    '     bash scripts/bash/01_collect.sh',
    '',
    '3. Find "Workspace inventory: N workspace(s) in review scope" in the output. If N is 0, stop and check step 1.',
    '',
    '4. Analyze:',
    '   Windows (PowerShell):  .\\scripts\\powershell\\02_analyze.ps1',
    '   macOS or Linux:        bash scripts/bash/02_analyze.sh',
    '',
    '5. In Fabric Doctor, import the new findings.json and raw/workspace_inventory.json from the output folder.',
    '',
    'If FAR runs in Fabric instead, set WORKSPACE_IDS on the Fabric Arch Review Pipeline, run it again, and download both files from Files/far/<run-id>/.',
  ].join('\n');
}
