// The Source Control panel, laid out like VS Code's: the workspace's repositories, the selected
// repository's working tree, and its commit graph. Each of the three has a title bar that stays
// put and scrolls on its own under it, and the lines between them drag.

import type { PluginTab, PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { useRpc, useSettings, useTabState, useWorkspace } from "@getpaseo/plugin/client";
import { Loading } from "@getpaseo/plugin/client/ui";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import type { FlatList as NativeFlatList } from "react-native";
import { z } from "zod";
import { graphSettings } from "../shared/settings";
import { graphViewSchema, logRpc, repositoriesRpc, scopeSchema } from "../shared/git";
import type { Commit, Repository, Scope } from "../shared/git";
import { Changes } from "./Changes";
import * as codicon from "./codicons";
import { AutoFetch, key, useStatus } from "./git";
import { CommitItem, GraphActions } from "./Graph";
import type { Followed } from "./Graph";
import { repositoryScopes } from "./graphScope";
import { layout as lanes } from "./lanes";
import { FileOpener } from "./openFile";
import { withPending } from "./pending";
import type { Row } from "./pending";
import { Repositories } from "./Repositories";
import { Split, sizesSchema } from "./Split";
import { HostProvider, IconButton, Notice, PanelRoot, T, toggle, useHost } from "./ui";

const PAGE = 200; // commits read at first, and added by each "Load more"
const NONE: Commit[] = [];

const viewSchema = z.object({
  scope: graphViewSchema.nullable().default(null), // the legacy tab-wide filter
  scopes: z.record(z.string(), scopeSchema).nullable().default(null), // VS Code's history filter is per repository
  folded: z.array(z.string()), // the titles of the folded sections, and "group:<title>" for the folded groups of changes
  selected: z.string().nullable(), // a repository's root; null: the first one
  parent: z.boolean(), // the repository above the workspace's folder was asked for
  sizes: sizesSchema,
});
type ViewState = z.infer<typeof viewSchema>;
const VIEW: ViewState = { scope: null, scopes: {}, folded: [], selected: null, parent: false, sizes: { changes: null } };

export function Panel({ theme, layout, workspaceId, tab }: PluginWorkspacePanelProps) {
  const directory = useWorkspace(workspaceId, (workspace) => workspace.directory);
  const host = useMemo(() => ({ theme, layout }), [theme, layout]);
  return (
    <HostProvider value={host}>
      <PanelRoot>
        <FileOpener>{directory === null ? <Notice>This workspace is unavailable.</Notice> : <Workspace key={directory} directory={directory} workspaceId={workspaceId} tab={tab} />}</FileOpener>
      </PanelRoot>
    </HostProvider>
  );
}

/** Lists the repositories of the workspace's folder and shows the selected one. */
function Workspace({ directory, workspaceId, tab }: { directory: string; workspaceId: string; tab: PluginTab }) {
  const { c } = useHost();
  const defaults = useSettings(graphSettings);
  const [saved, setView] = useTabState(tab, viewSchema, VIEW);
  const [goToCurrent, setGoToCurrent] = useState(0);
  const read = useRpc(repositoriesRpc);
  const queries = useQueryClient();
  const found = useQuery({ queryKey: key("repositories", directory), queryFn: () => read({ cwd: directory }), refetchInterval: 10_000 });
  if (!found.data) return found.error ? <Notice failed>{found.error.message}</Notice> : <Loading />;

  const { parent } = found.data;
  const list: Repository[] = saved.parent && parent ? [...found.data.repositories, parent] : found.data.repositories;
  if (!list.length)
    return (
      <View>
        <Notice>No git repository in this folder.</Notice>
        {parent && (
          <Pressable accessibilityRole="button" onPress={() => setView({ ...saved, parent: true })} style={{ paddingHorizontal: 12 }}>
            <T color={c.accent}>{`Open ${parent.name}, the repository this folder is in`}</T>
          </Pressable>
        )}
      </View>
    );
  const selected = list.find((repository) => repository.root === saved.selected) ?? list[0];
  const cwd = selected.root;
  const view = { ...saved, scope: null, scopes: repositoryScopes(saved.scopes, saved.scope, saved.selected ?? cwd) };
  const scope = view.scopes[cwd] ?? (defaults.status === "ready" ? defaults.values.defaultView : null);
  const setScope = (next: Scope) => setView({ ...view, scopes: { ...view.scopes, [cwd]: next } });
  const fold = (title: string) => setView({ ...view, folded: toggle(view.folded, title) });
  const section = (title: string) => ({ title, folded: view.folded.includes(title), onFold: () => fold(title) });
  const folded = { repositories: view.folded.includes("Repositories"), changes: view.folded.includes("Changes"), graph: view.folded.includes("Graph") };
  return (
    <>
      {found.error && <Notice failed>{found.error.message}</Notice>}
      <AutoFetch cwd={cwd} />
      <Split
        sizes={view.sizes}
        onSizes={(sizes) => setView({ ...view, sizes })}
        repositories={{
          ...section("Repositories"),
          count: list.length,
          body: <Repositories list={list} selected={selected} folded={folded.repositories} onSelect={(root) => setView({ ...view, selected: root })} />,
        }}
        changes={{
          ...section("Changes"),
          // VS Code's Refresh: the only way to read a repository with too many changes again without a command.
          actions: <IconButton icon={codicon.refresh} label="Refresh" onPress={() => void queries.invalidateQueries({ queryKey: key() })} />,
          body: !folded.changes && <WorkingTree key={cwd} cwd={cwd} workspaceId={workspaceId} folded={view.folded} onFold={fold} />,
        }}
        graph={{
          ...section("Graph"),
          actions: scope && (
            <GraphActions
              cwd={cwd}
              scope={scope}
              onScope={setScope}
              repositories={list}
              selected={selected}
              onSelect={(root) => setView({ ...view, selected: root })}
              onGoToCurrent={() => setGoToCurrent((value) => value + 1)}
            />
          ),
          body:
            !folded.graph &&
            (scope ? (
              <History key={JSON.stringify([cwd, scope])} cwd={cwd} workspaceId={workspaceId} scope={scope} onScope={setScope} goToCurrent={goToCurrent} />
            ) : "error" in defaults ? (
              <Notice failed>{defaults.error}</Notice>
            ) : (
              <Loading />
            )),
        }}
      />
    </>
  );
}

/** The selected repository's working tree. It also speaks for the repository while it loads or fails. */
function WorkingTree({ cwd, workspaceId, folded, onFold }: { cwd: string; workspaceId: string; folded: string[]; onFold: (title: string) => void }) {
  const status = useStatus(cwd);
  if (!status.data) return status.error ? <Notice failed>{status.error.message}</Notice> : <Loading />;
  return (
    <>
      {status.error && <Notice failed>{status.error.message}</Notice>}
      <Changes cwd={cwd} workspaceId={workspaceId} status={status.data} folded={folded} onFold={onFold} />
    </>
  );
}

/** The selected repository's commit graph. It is not there while the graph is folded, and reads no history then. */
function History({ cwd, workspaceId, scope, onScope, goToCurrent }: { cwd: string; workspaceId: string; scope: Scope; onScope: (scope: Scope) => void; goToCurrent: number }) {
  const { c, row } = useHost();
  const [limit, setLimit] = useState(PAGE);
  const list = useRef<NativeFlatList<Row>>(null);
  const lastGoToCurrent = useRef(goToCurrent);
  const pendingGoToCurrent = useRef(false);
  const [open, setOpen] = useState<string | null>(null); // the commit whose details show
  const status = useStatus(cwd).data;
  const read = useRpc(logRpc);
  const history = useQuery({
    // The history is read again whenever HEAD or any ref has moved.
    queryKey: key("log", cwd, scope, limit, status?.head, status?.branch, status?.refs),
    queryFn: () => read({ cwd, scope, limit }),
    enabled: Boolean(status),
    placeholderData: keepPreviousData,
  });
  const resolved = history.data?.scope;
  useEffect(() => {
    // As in VS Code, forget refs deleted since the selection was saved; with none left return to Auto.
    if (!history.isPlaceholderData && Array.isArray(scope) && resolved && (!Array.isArray(resolved) || resolved.length !== scope.length)) onScope(resolved);
  }, [scope, resolved, history.isPlaceholderData, onScope]);
  const commits = history.data?.commits ?? NONE;
  const sync = history.data?.sync ?? null;
  const branch = status?.branch ?? status?.head?.slice(0, 7) ?? "";
  const upstream = status?.upstream ?? "";
  // As in VS Code, the changes to pull and to push get a row each, from where the branch and its upstream parted.
  const rows = useMemo(() => withPending(commits, sync, { branch, upstream }), [commits, sync, branch, upstream]);
  const rails = useMemo(() => lanes(rows), [rows]);
  const followed = useMemo<Followed>(() => ({ upstream: status?.upstream ?? null, base: status?.base ?? null, scope }), [status?.upstream, status?.base, scope]);
  const extra = useMemo(() => ({ open, followed }), [open, followed]); // what the rows show besides the commits
  useEffect(() => {
    if (goToCurrent === lastGoToCurrent.current) return;
    lastGoToCurrent.current = goToCurrent;
    pendingGoToCurrent.current = true;
  }, [goToCurrent]);
  useEffect(() => {
    if (!pendingGoToCurrent.current || !status?.head) return;
    const index = rows.findIndex((commit) => commit.hash === status.head);
    if (index < 0) return;
    pendingGoToCurrent.current = false;
    list.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  }); // runs after every render; it acts only while a request is pending
  if (!status) return null;
  return (
    <FlatList
      ref={list}
      style={{ flex: 1 }}
      data={rows}
      extraData={extra}
      keyExtractor={(commit) => commit.hash}
      onScrollToIndexFailed={(info) => list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true })}
      renderItem={({ item, index }) => (
        <CommitItem
          cwd={cwd}
          workspaceId={workspaceId}
          commit={item}
          rail={rails[index]}
          followed={followed}
          open={item.hash === open}
          onToggle={() => setOpen(item.hash === open ? null : item.hash)}
        />
      )}
      ListFooterComponent={
        history.error ? (
          <Notice failed>{history.error.message}</Notice>
        ) : !history.data ? (
          <Loading />
        ) : !commits.length ? (
          <Notice>No commits yet.</Notice>
        ) : history.data.more ? (
          <Pressable accessibilityRole="button" onPress={() => setLimit(limit + PAGE)} style={{ height: row + 8, alignItems: "center", justifyContent: "center" }}>
            <T color={c.accent}>{history.isPlaceholderData ? "Loading…" : "Load more"}</T>
          </Pressable>
        ) : null
      }
    />
  );
}
