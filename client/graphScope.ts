import type { Scope } from "../shared/git";

/** Retire the old tab-wide switch without turning it into an override for every repository.
 * Tabs with a picker already record explicit Auto in `scopes`; their tab-wide "current" was just the default.
 */
export function repositoryScopes(scopes: Record<string, Scope> | null, legacy: "current" | "all" | null, selected: string): Record<string, Scope> {
  if (legacy && (!scopes || legacy === "all")) return { [selected]: legacy, ...scopes };
  return scopes ?? {};
}
