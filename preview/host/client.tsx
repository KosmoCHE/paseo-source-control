// Stands in for @getpaseo/plugin/client in the browser preview.

import type { SettingsDefinition } from "@getpaseo/plugin";
import type { SettingsState } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { output, ZodType } from "zod";

interface Contract {
  name: string;
  output: ZodType;
}

/** RPCs go to serve.mjs, which runs the plugin's own handlers. */
export function useRpc(contract: Contract) {
  return async (input: unknown) => {
    const response = await fetch("/rpc/" + contract.name, { method: "POST", body: JSON.stringify(input) });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error);
    return contract.output.parse(answer);
  };
}

/** The preview has no workspace layout; opening a file only says what Paseo would open. */
export function useWorkspaceLayout() {
  return {
    open(target: { panelId: string; params?: Record<string, unknown> }) {
      const path = target.params?.path;
      if (typeof path === "string") console.log(`Paseo would open ${path}`);
    },
  };
}

/** The one workspace of the preview is the repository named in the address. */
export function useWorkspace<Selection>(_id: string, selector: (workspace: { directory: string }) => Selection) {
  const directory = new URLSearchParams(location.search).get("cwd");
  if (!directory) throw new Error("Add ?cwd=/path/to/a/repository to the address");
  return selector({ directory });
}

export function useTabState<State>(_tab: unknown, _schema: unknown, initial: State) {
  return useState(initial);
}

/** Paseo supplies useSettings at runtime. Here the page's query cache is the entire host: no disk, network or other clients. */
export function useSettings<Schema extends ZodType>(definition: SettingsDefinition<Schema>): SettingsState<Schema> {
  const cache = useQueryClient();
  const queryKey = ["preview-settings", definition.id];
  const defaults = () => ({ revision: "0", values: definition.schema.parse({}) });
  const { data } = useQuery({ queryKey, initialData: defaults, queryFn: defaults, enabled: false, gcTime: Infinity });
  const [saveError, setSaveError] = useState<string | null>(null);
  async function save(values: output<Schema>, revision: string) {
    const parsed = definition.schema.safeParse(values);
    if (!parsed.success || revision !== cache.getQueryData<typeof data>(queryKey)?.revision) {
      setSaveError(parsed.success ? "Settings changed since this draft was opened." : parsed.error.message);
      return false;
    }
    cache.setQueryData(queryKey, { revision: String(Number(revision) + 1), values: parsed.data });
    setSaveError(null);
    return true;
  }
  return { status: "ready", ...data, saving: false, saveError, save, reset: () => save(definition.schema.parse({}), data.revision), reload: async () => setSaveError(null) };
}
