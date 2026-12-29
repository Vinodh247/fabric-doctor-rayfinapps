/**
 * Plain-language explanations for the reason codes FAR attaches to checks it could not complete.
 * Codes were taken from the analyzers in FAR v2026.12.0. Unrecognised codes are shown as they are.
 */

export interface FarReason {
  /** What happened, as a phrase that can follow "Workspace: ". */
  what: string;
  /** What to do about it, as a full sentence. */
  fix: string;
}

const ROLE_FIX = 'Check that you have the Member role or higher on the workspace, then rerun FAR.';
const ADMIN_FIX = 'Run FAR as a Fabric Administrator.';
const COLLECT_FIX = "Check the collect step's output for the error, then rerun FAR.";
const CAPACITY_FIX = 'Check that you are an administrator of the capacity, or run FAR as a Fabric Administrator.';
const POLICY_FIX = "Complete the setting in FAR's config/policy.yaml.";
const FUAM_FIX = 'Check the connected FUAM or FCA source and its last refresh.';
const MANUAL_FIX = 'Check this one by hand.';

const REASONS: Record<string, FarReason> = {
  // Item contents
  item_inventory_incomplete: { what: 'the list of items could not be read in full', fix: ROLE_FIX },
  item_access_unavailable: { what: 'item permissions could not be read', fix: ADMIN_FIX },
  definition_unavailable: { what: 'one or more pipeline definitions could not be read', fix: ROLE_FIX },
  pipeline_definitions_incomplete: { what: 'one or more pipeline definitions could not be read', fix: ROLE_FIX },
  pipeline_inventory_incomplete: { what: 'the list of pipelines could not be read in full', fix: ROLE_FIX },
  notebook_parameter_contract_unavailable: { what: 'the parameters of a notebook called by a pipeline could not be read', fix: ROLE_FIX },
  activity_scope_unresolved: { what: 'the activities in a pipeline could not be fully resolved', fix: MANUAL_FIX },
  dynamic_or_partial_dependency_scope: { what: 'a pipeline has dependencies that could not be fully resolved', fix: MANUAL_FIX },
  dynamic_parameter_contract: { what: 'a pipeline chooses its notebook, workspace or parameters at run time', fix: MANUAL_FIX },
  model_inventory_incomplete: { what: 'the list of semantic models could not be read in full', fix: ROLE_FIX },
  model_security_unavailable: { what: 'the security roles of one or more semantic models could not be read', fix: ROLE_FIX },
  storage_bindings_unavailable: { what: 'semantic model storage modes could not be read', fix: ROLE_FIX },
  storage_mode_unsupported: { what: 'a semantic model uses a storage mode FAR does not recognise', fix: MANUAL_FIX },
  onelake_roles_unavailable: { what: 'OneLake data access roles could not be read', fix: ROLE_FIX },
  // Workspace
  git_connection_unavailable: { what: 'the Git connection could not be read', fix: 'You need the Admin role on the workspace. Then rerun FAR.' },
  deployment_pipelines_unavailable: { what: 'deployment pipelines could not be read', fix: ADMIN_FIX },
  pipelines_partly_visible: { what: 'only some deployment pipelines were visible to your account', fix: ADMIN_FIX },
  workspace_network_unavailable: { what: 'workspace network settings could not be read', fix: 'You need the Admin role on the workspace. Then rerun FAR.' },
  workspace_principals_unavailable: { what: 'the list of people with access could not be read', fix: ADMIN_FIX },
  principal_inventory_incomplete: { what: 'the list of people with access could not be read in full', fix: ADMIN_FIX },
  principal_identity_unresolved: { what: 'someone with access could not be identified', fix: 'Check workspace access for deleted or unknown accounts.' },
  principal_role_unresolved: { what: 'the role of someone with access could not be determined', fix: 'Check workspace access by hand.' },
  administrator_identity_unresolved: { what: 'an administrator could not be identified', fix: 'Check workspace access for deleted or unknown accounts.' },
  administrator_group_membership_unverified: {
    what: 'administrators are assigned through a group, and FAR does not read group members',
    fix: 'Check that the group has at least two members.',
  },
  workspace_state_unavailable: { what: 'the workspace state could not be read', fix: ADMIN_FIX },
  workspace_state_unsupported: { what: 'the workspace is in a state FAR does not recognise', fix: 'Check the workspace in the Fabric admin portal.' },
  workspace_type_unavailable: { what: 'the workspace type could not be read', fix: ADMIN_FIX },
  workspace_type_unsupported: { what: 'FAR does not support this workspace type for the check', fix: MANUAL_FIX },
  scanner_unavailable: { what: 'the tenant metadata scan was not available', fix: ADMIN_FIX },
  advisory_inventory_unavailable: { what: 'the metadata for this check could not be read', fix: COLLECT_FIX },
  naming_metadata_unavailable: { what: 'item names could not be read', fix: COLLECT_FIX },
  // Capacity
  hosting_identity_unavailable: { what: 'the capacity the workspace runs on could not be read', fix: CAPACITY_FIX },
  hosting_identity_unresolved: { what: 'the capacity the workspace runs on could not be identified', fix: CAPACITY_FIX },
  capacity_inventory_unavailable: { what: 'the list of capacities could not be read', fix: CAPACITY_FIX },
  capacity_not_in_inventory: { what: 'the capacity was not in the list your account can see', fix: CAPACITY_FIX },
  capacity_sku_unavailable: { what: 'the capacity size (SKU) could not be read', fix: CAPACITY_FIX },
  capacity_state_unavailable: { what: 'the capacity state could not be read', fix: CAPACITY_FIX },
  capacity_admins_unavailable: { what: 'the capacity administrators could not be read', fix: CAPACITY_FIX },
  capacity_region_unavailable: { what: 'the capacity region could not be read', fix: CAPACITY_FIX },
  proposed_capacity_not_found: { what: 'the capacity proposed for a move was not found', fix: 'Check the capacity ID in planning.proposed_workspace_moves.' },
  // Tenant
  tenant_settings_unavailable: { what: 'tenant settings could not be read', fix: ADMIN_FIX },
  setting_not_returned: { what: 'Fabric did not return a tenant setting this check needs', fix: 'Check the setting in the Fabric admin portal.' },
  setting_state_unavailable: { what: 'the state of a tenant setting could not be read', fix: 'Check the setting in the Fabric admin portal.' },
  gateway_version_metadata_unavailable: { what: 'gateway versions could not be read', fix: 'Check gateway versions in Manage connections and gateways.' },
  // Declarations
  policy_incomplete: { what: 'a requirement is only partly declared in FAR', fix: POLICY_FIX },
  declared_models_not_found: { what: 'semantic models declared in FAR were not found in the review', fix: 'Check the model IDs in config/policy.yaml.' },
  restore_test_date_in_future: { what: 'the declared restore test date is in the future', fix: 'Correct recovery.last_restore_test_dates in config/policy.yaml.' },
  recovery_dependencies_unavailable: { what: 'the dependencies needed for recovery could not be read', fix: COLLECT_FIX },
  profile_not_comparable: { what: 'the review settings cannot be compared', fix: COLLECT_FIX },
  // Connected FUAM or FCA
  enrichment_unavailable: { what: 'no data was collected from the connected FUAM or FCA', fix: FUAM_FIX },
  family_unavailable: { what: 'the connected FUAM or FCA does not have the data this check needs', fix: FUAM_FIX },
  query_failed: { what: 'a query to the connected FUAM or FCA failed', fix: FUAM_FIX },
  source_data_stale: { what: 'the data in the connected FUAM or FCA is too old', fix: 'Refresh it, then rerun FAR.' },
  activity_history_shorter_than_window: { what: 'there is not enough activity history yet', fix: 'Rerun FAR when FUAM holds a longer history.' },
  load_history_too_short: { what: 'there are not enough days of capacity load history yet', fix: 'Rerun FAR when FCA holds a longer history.' },
  workspaces_not_in_source: { what: 'the reviewed workspaces are not in the connected FUAM or FCA', fix: FUAM_FIX },
  capacity_not_in_source: { what: 'the capacity is not in the data FAR collected', fix: CAPACITY_FIX },
  capacity_resource_bridge_missing: { what: 'the Azure resource ID of the capacity is not declared', fix: 'Set scope.capacity_arm_resource_ids in config/policy.yaml.' },
};

/**
 * Codes of our own, for findings where FAR marks the evidence as partial without a reason code.
 */
export const NOTEBOOKS_UNREAD = 'notebooks_unread';
export const MODELS_UNREAD = 'models_unread';
REASONS[NOTEBOOKS_UNREAD] = { what: 'one or more notebooks could not be read', fix: ROLE_FIX };
REASONS[MODELS_UNREAD] = { what: 'one or more semantic model definitions could not be read', fix: ROLE_FIX };

/** Item contents cannot be read while a capacity is paused, so on a paused capacity that is the cause to fix first. */
const ITEM_CONTENT_CODES = new Set([
  NOTEBOOKS_UNREAD,
  MODELS_UNREAD,
  'definition_unavailable',
  'pipeline_definitions_incomplete',
  'notebook_parameter_contract_unavailable',
  'model_security_unavailable',
  'storage_bindings_unavailable',
  'onelake_roles_unavailable',
]);

/** Explains a FAR reason code. An empty code means FAR gave no reason. */
export function explainFarReason(code: string, capacityPaused = false): FarReason {
  const known = Object.hasOwn(REASONS, code) ? REASONS[code] : undefined;
  if (!known) {
    return {
      what: code ? `FAR could not complete the check (reason code: ${code})` : 'FAR could not complete the check and gave no reason',
      fix: COLLECT_FIX,
    };
  }
  return capacityPaused && ITEM_CONTENT_CODES.has(code)
    ? { what: known.what, fix: 'Its capacity is paused. Resume it, then rerun FAR.' }
    : known;
}
