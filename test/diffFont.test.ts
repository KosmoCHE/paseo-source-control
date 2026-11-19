import assert from "node:assert/strict";
import { test } from "node:test";
import { reflowOffset } from "../client/fontScroll.ts";
import { diffSettings, parseAppearance } from "../shared/settings.ts";

test("diff font overrides keep Default distinct from an explicit size of 16", () => {
  assert.deepEqual(diffSettings.schema.parse({}), { fontFamily: null, fontSize: null });
  assert.deepEqual(parseAppearance("  Menlo  ", " ").data, { fontFamily: "Menlo", fontSize: null });
  assert.deepEqual(parseAppearance(" ", "16").data, { fontFamily: null, fontSize: 16 });
  for (const size of ["6", "15.5", "100"]) assert.equal(parseAppearance("Courier New", size).success, true);
});

test("invalid font drafts never become saved settings", () => {
  for (const invalid of ["5.9", "101", "12pt", "Infinity", "0x10"]) assert.equal(parseAppearance("", invalid).success, false);
  for (const invalid of ["Menlo, monospace", "a\nb", '"Menlo"']) assert.equal(parseAppearance(invalid, "").success, false);
});

test("font changes anchor the viewport to the same part of the same line", () => {
  const before = Float64Array.of(0, 24, 72, 96), after = Float64Array.of(0, 36, 180, 216);
  assert.equal(reflowOffset(before, after, 24), 36);
  assert.equal(reflowOffset(before, after, 48), 108);
  assert.equal(reflowOffset(before, after, 72), 180);
  assert.equal(reflowOffset(after, before, 108), 48);
  assert.equal(reflowOffset(before, after, -10), 0);
  assert.equal(reflowOffset(Float64Array.of(0), Float64Array.of(0), 0), 0);
});
