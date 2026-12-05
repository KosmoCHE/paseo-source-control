// The workspace's repositories. One is selected, and the rest of the panel shows that one.

import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import type { Repository } from "../shared/git";
import * as codicon from "./codicons";
import { T, Tint, useHost, useRowHover } from "./ui";

interface Props {
  list: Repository[];
  selected: Repository;
  folded: boolean; // folded, only the selected repository shows
  onSelect: (root: string) => void;
}

/**
 * What sits beside a repository's name gives way before the name does, as in VS Code (scm.css: `.scm-provider > .actions`
 * is `flex: 1 10000 auto; min-width: 24px`), and each item in it shrinks to its icon (toolbar.css, `responsive-all`). The
 * first two items keep room for their icons, 20px and 4px apart each (toolbar.ts, `minItems: 2`).
 */
const ACTIONS = { flexGrow: 1, flexShrink: 10000, minWidth: 24, overflow: "hidden" } as const;
const ACTION = { flexShrink: 1, minWidth: 20 } as const;
const reserved = (items: number) => 24 * Math.min(items, 2);

interface Group {
  main: Repository;
  worktrees: Repository[];
}

/** Main repositories in list order, each followed by the worktrees that belong to it. */
function groupRepositories(list: Repository[]): Group[] {
  const roots = new Set(list.map((repository) => repository.root));
  const worktrees = new Map<string, Repository[]>();
  for (const repository of list) {
    if (!repository.worktreeOf || !roots.has(repository.worktreeOf)) continue;
    const children = worktrees.get(repository.worktreeOf) ?? [];
    children.push(repository);
    worktrees.set(repository.worktreeOf, children);
  }
  return list
    .filter((repository) => !repository.worktreeOf || !roots.has(repository.worktreeOf))
    .map((main) => ({ main, worktrees: worktrees.get(main.root) ?? [] }));
}

export function Repositories({ list, selected, folded, onSelect }: Props) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const groups = groupRepositories(list);
  const toggle = (root: string) => {
    const next = new Set(collapsed);
    if (next.has(root)) next.delete(root);
    else next.add(root);
    setCollapsed(next);
  };
  return (
    <ScrollView>
      {folded ? (
        <RepositoryRow repository={selected} selected={selected} onSelect={onSelect} />
      ) : (
        groups.map(({ main, worktrees }) => {
          // Keep the selected worktree visible when its parent is collapsed.
          const open = !collapsed.has(main.root) || selected.worktreeOf === main.root;
          return (
            <View key={main.root}>
              <RepositoryRow
                repository={main}
                selected={selected}
                onSelect={onSelect}
                hasWorktrees={worktrees.length > 0}
                collapsed={!open}
                onToggle={() => toggle(main.root)}
              />
              {open &&
                worktrees.map((worktree) => (
                  <RepositoryRow
                    key={worktree.root}
                    repository={worktree}
                    selected={selected}
                    onSelect={onSelect}
                    worktree
                  />
                ))}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

function RepositoryRow({
  repository,
  selected,
  onSelect,
  worktree = false,
  hasWorktrees = false,
  collapsed = false,
  onToggle,
}: {
  repository: Repository;
  selected: Repository;
  onSelect: (root: string) => void;
  worktree?: boolean;
  hasWorktrees?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const { c, row, small } = useHost();
  const hover = useRowHover();
  const chosen = repository === selected;
  const parent = worktree ? repository.root.split(/[\\/]/).at(-2) : null;
  return (
    <Pressable
      role="treeitem" // a row of a tree, as VS Code's repositories are
      accessibilityLabel={`Repository ${repository.name}${parent ? ` in ${parent}` : ""}`}
      aria-selected={chosen}
      onPress={() => onSelect(repository.root)}
      style={(state) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: row, paddingLeft: 27 + (worktree ? 16 : 0), paddingRight: 8 }, hover(state)]}
    >
      {chosen && <Tint color={c.accent} opacity={0.14} />}
      {hasWorktrees ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={collapsed ? "Show worktrees" : "Hide worktrees"}
          onPress={onToggle}
          hitSlop={4}
          style={{ width: 12, alignItems: "center", justifyContent: "center" }}
        >
          <Icon icon={collapsed ? codicon.chevronRight : codicon.chevronDown} size={small + 4} color={c.foregroundMuted} />
        </Pressable>
      ) : (
        <View style={{ width: 12 }} />
      )}
      {/* As in VS Code, the selected repository is ticked once there is more than one to choose from. */}
      <Icon icon={chosen && !worktree ? codicon.repoSelected : codicon.repo} size={small + 5} color={c.foregroundMuted} />
      <View style={{ flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: 4 }}>
        <T lines={1} weight={chosen ? "600" : undefined}>
          {repository.name}
        </T>
        {parent && (
          <T size={small} color={c.foregroundMuted} lines={1} style={{ flexShrink: 1, minWidth: 0 }}>
            {`…/${parent}`}
          </T>
        )}
      </View>
      {repository.failed !== null ? (
        // Selected, the repository says it in full where its changes would be.
        <T size={small} color={c.statusDanger} lines={1} style={[ACTIONS, { textAlign: "right" }]}>
          {repository.failed}
        </T>
      ) : (
        <View style={[ACTIONS, { minWidth: reserved(counted(repository) ? 2 : 1), flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 4 }]}>
          <View style={[ACTION, { flexDirection: "row", alignItems: "center", gap: 3 }]}>
            <Icon icon={branchIcon(repository)} size={small + 2} color={c.foregroundMuted} />
            <T size={small} color={c.foregroundMuted} lines={1} style={{ flexShrink: 1, minWidth: 0 }}>
              {branchLabel(repository)}
            </T>
          </View>
          {/* What a pull would bring and a push would send, as VS Code counts them beside the branch. */}
          {counted(repository) && (
            <T size={small} color={c.foregroundMuted} lines={1} style={ACTION}>
              {`${repository.behind}↓ ${repository.ahead}↑`}
            </T>
          )}
        </View>
      )}
    </Pressable>
  );
}

const counted = ({ ahead, behind }: Repository) => ahead > 0 || behind > 0;

/** The branch's name as VS Code shows it beside a repository: "*" for changed files, "+" for staged ones, "!" for a merge or rebase under way. */
function branchLabel({ branch, head, changed, staged, merging }: Repository) {
  return (branch ?? head?.slice(0, 8)) + (changed ? "*" : "") + (staged ? "+" : "") + (merging ? "!" : "");
}

/** VS Code's icon for the same: the most pressing of those, or the commit when no branch is checked out. */
function branchIcon({ branch, changed, staged, merging }: Repository) {
  if (branch === null) return codicon.gitCommit;
  if (merging) return codicon.gitBranchConflicts;
  if (staged) return codicon.gitBranchStagedChanges;
  if (changed) return codicon.gitBranchChanges;
  return codicon.gitBranch;
}
