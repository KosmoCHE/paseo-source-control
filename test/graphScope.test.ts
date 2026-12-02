import assert from "node:assert/strict";
import { test } from "node:test";
import { repositoryScopes } from "../client/graphScope.ts";
import { graphSettings } from "../shared/settings.ts";

test("the graph defaults to Auto; specific branch names belong to the picker, not host settings", () => {
  assert.deepEqual(graphSettings.schema.parse({}), { defaultView: "current" });
  assert.deepEqual(graphSettings.schema.parse({ defaultView: "all" }), { defaultView: "all" });
  assert.equal(graphSettings.schema.safeParse({ defaultView: ["refs/heads/main"] }).success, false);
});

test("upgrading old tab-wide choices preserves the selected repository without pinning others", () => {
  for (const mode of ["current", "all"] as const) assert.deepEqual(repositoryScopes(null, mode, "first"), { first: mode });
  assert.deepEqual(repositoryScopes({}, "all", "first"), { first: "all" });
  assert.deepEqual(repositoryScopes({}, "current", "first"), {}); // previous picker's factory default
});

test("explicit repository choices always win, including explicit Auto", () => {
  const saved = { first: "current" as const, second: ["refs/heads/topic"] };
  assert.deepEqual(repositoryScopes(saved, "all", "first"), saved);
  assert.deepEqual(repositoryScopes(saved, null, "third"), saved);
});
