// Opens a file in Paseo's own file tab, the one its file tree opens.
//
// Paseo 0.19.0 added the workspace layout API, which can open the built-in `paseo/file` panel on
// every client. That replaces the hidden Markdown link this panel used on the desktop and in a
// browser only.

import { useWorkspaceLayout } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { createContext, useContext } from "react";
import type { ReactNode } from "react";

const OpenContext = createContext<((path: string) => void) | null>(null);

/** Holds the opener. Put it around everything that opens files. */
export function FileOpener({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  const layout = useWorkspaceLayout(workspaceId);
  const toast = useToast();
  const open = (path: string) => {
    try {
      layout.open({ panelId: "paseo/file", params: { path } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Paseo did not open ${path}`);
    }
  };
  return <OpenContext.Provider value={open}>{children}</OpenContext.Provider>;
}

/** Opens a file, by its absolute path, in Paseo's file tab. Null where that cannot be done. */
export function useOpenFile() {
  return useContext(OpenContext);
}
