import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { graphViewSchema } from "./git.ts";

export const graphSettings = defineSettings({
  id: "graph",
  scope: "host",
  version: 1,
  // VS Code's scmHistoryViewPane.ts uses Auto when the repository has no saved filter.
  schema: z.object({ defaultView: graphViewSchema.default("current") }),
});

// A single installed family, not a CSS font stack: native Text takes one name. Null means use the platform default.
const family = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^\p{Cc},"'\\]+$/u, "Enter a single font family name.");
// VS Code's editor.fontSize (EditorFontSize in editorOptions.ts) accepts 6 through 100 pixels.
const size = z.number().min(6, "Enter a size from 6 to 100.").max(100, "Enter a size from 6 to 100.");
export const diffSettings = defineSettings({
  id: "diff",
  scope: "host",
  version: 1,
  schema: z.object({ fontFamily: family.nullable().default(null), fontSize: size.nullable().default(null) }),
});
export type DiffAppearance = z.output<typeof diffSettings.schema>;

export function parseAppearance(font: string, pixels: string) {
  const value = pixels.trim();
  return diffSettings.schema.safeParse({ fontFamily: font.trim() || null, fontSize: !value ? null : /^\d*\.?\d+$/.test(value) ? Number(value) : NaN });
}
