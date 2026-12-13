/**
 * Extracts branch_id from a Channel row's `variables` field.
 * Supports both JSON object shape (`{ branch_id: "..." }`)
 * and legacy key/value array shape (`[{ key: "branch_id", value: "..." }]`).
 */
export function extractChannelBranchId(channel: any): string {
  const vars = channel?.variables;
  if (!vars) return "";

  if (Array.isArray(vars)) {
    const found = vars.find(
      (v: any) =>
        v &&
        typeof v.key === "string" &&
        v.key.trim().toLowerCase() === "branch_id"
    );
    return found?.value ? String(found.value).trim() : "";
  }

  if (typeof vars === "object") {
    const val = vars.branch_id ?? vars.branchId ?? "";
    return String(val).trim();
  }

  return "";
}
