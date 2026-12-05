// Finds a workspace folder's repositories the way VS Code's git extension does, reading the
// same settings from the folder's .vscode/settings.json:
//
// - the repository at the folder itself;
// - the repositories in its subfolders, `git.repositoryScanMaxDepth` levels down;
// - the repositories named in `git.scanRepositories`;
// - none of those in `git.ignoredRepositories`;
// - a repository whose root lies above the folder only under
//   `git.openRepositoryInParentFolders: "always"`. Otherwise it is offered, unless "never".
//
// `scan` is adapted from traverseWorkspaceFolder in VS Code 1.142.0's extensions/git/src/model.ts.
// Copyright (c) Microsoft Corporation. Licensed under the MIT License: https://github.com/microsoft/vscode/blob/1.142.0/LICENSE.txt

import { existsSync } from "node:fs";
import { readFile, readdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import stripJsonComments from "strip-json-comments";
import { z } from "zod";
import type { repositoriesRpc } from "../shared/git";
import { git, parseStatus, porcelain } from "./git.ts"; // with its extension, so that the tests can load this module without a bundler

// VS Code's own defaults.
const settingsSchema = z.object({
  "git.autoRepositoryDetection": z.union([z.boolean(), z.enum(["subFolders", "openEditors"])]).default(true),
  "git.repositoryScanMaxDepth": z.number().int().default(1), // -1: no limit
  "git.repositoryScanIgnoredFolders": z.array(z.string()).default(["node_modules"]),
  "git.scanRepositories": z.array(z.string()).default([]),
  "git.ignoredRepositories": z.array(z.string()).default([]),
  "git.openRepositoryInParentFolders": z.enum(["always", "never", "prompt"]).default("prompt"),
  "git.path": z.string().default("git"),
  "git.detectWorktrees": z.boolean().default(true),
  "git.detectSubmodules": z.boolean().default(true),
});

/** The folder's own settings file is JSON with comments, and need not exist. */
async function readSettings(folder: string) {
  const file = join(folder, ".vscode", "settings.json");
  if (!existsSync(file)) return settingsSchema.parse({});
  let settings: unknown;
  try {
    // A file holding nothing but comments is an empty one, as it is to VS Code.
    settings = JSON.parse(stripJsonComments(await readFile(file, "utf8"), { trailingCommas: true }).trim() || "{}");
  } catch (error) {
    throw new Error(`${file} cannot be read: ${(error as Error).message}`, { cause: error });
  }
  const checked = settingsSchema.safeParse(settings);
  if (!checked.success) throw new Error(`${file}: ${z.prettifyError(checked.error)}`);
  return checked.data;
}

/** The root of the repository a path lies in. */
function enclosing(path: string): string | null {
  for (let folder = path; ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (folder === dirname(folder)) return null;
  }
}

/** The repositories below a folder, `depth` levels down. */
async function scan(folder: string, depth: number, ignored: string[]): Promise<string[]> {
  const found: string[] = [];
  const queue = [{ path: folder, level: 0 }];
  for (const { path, level } of queue) {
    if (level > 0 && existsSync(join(path, ".git"))) found.push(path);
    if (depth !== -1 && level >= depth) continue;
    let entries;
    try {
      entries = await readdir(path, { withFileTypes: true });
    } catch (error) {
      console.warn(`Not scanned for repositories: ${path}: ${(error as Error).message}`); // one unreadable folder does not hide the rest
      continue;
    }
    const names = entries.filter((entry) => entry.isDirectory() && entry.name !== ".git" && !ignored.includes(entry.name)).map((entry) => entry.name);
    for (const name of names.sort()) queue.push({ path: join(path, name), level: level + 1 });
  }
  return found;
}

/** Initialized submodules below a repository, recursively. Uninitialized ones have no checkout to show. */
async function submoduleRoots(root: string): Promise<{ root: string; parent: string }[]> {
  if (!existsSync(join(root, ".gitmodules"))) return [];
  let out: string;
  try {
    out = await git(root, ["config", "--file", ".gitmodules", "--get-regexp", "^submodule\\..*\\.path$"]);
  } catch {
    return [];
  }
  const found: { root: string; parent: string }[] = [];
  for (const line of out.split("\n")) {
    const space = line.indexOf(" ");
    if (space === -1) continue;
    const path = line.slice(space + 1).trim();
    if (!path) continue;
    const absolute = join(root, path);
    if (!existsSync(join(absolute, ".git"))) continue;
    found.push({ root: absolute, parent: root }, ...(await submoduleRoots(absolute).catch(() => [])));
  }
  return found;
}

/** The worktrees git lists for a repository, and the main one they belong to. */
async function worktreeRoots(root: string): Promise<{ path: string; bare: boolean }[]> {
  const out = await git(root, ["worktree", "list", "--porcelain"]);
  const found: { path: string; bare: boolean }[] = [];
  let path: string | null = null;
  let bare = false;
  for (const line of out.split("\n")) {
    if (line.startsWith("worktree ")) {
      if (path !== null) found.push({ path, bare });
      path = line.slice("worktree ".length);
      bare = false;
    } else if (line === "bare") {
      bare = true;
    }
  }
  if (path !== null) found.push({ path, bare });
  return found;
}

export async function repositories({ cwd }: RpcInput<typeof repositoriesRpc>): Promise<RpcOutput<typeof repositoriesRpc>> {
  const folder = await realpath(cwd);
  const settings = await readSettings(folder);
  const detection = settings["git.autoRepositoryDetection"];

  const roots = new Set<string>(); // in the order they are listed
  const add = (root: string | null) => root !== null && roots.add(root);
  add(enclosing(folder));
  if (detection === true || detection === "subFolders") {
    for (const root of await scan(folder, settings["git.repositoryScanMaxDepth"], settings["git.repositoryScanIgnoredFolders"])) add(root);
    for (const path of settings["git.scanRepositories"]) add(enclosing(resolve(folder, path)));
  }
  for (const path of settings["git.ignoredRepositories"]) roots.delete(resolve(folder, path));

  const worktreeOf = new Map<string, string>();
const submoduleOf = new Map<string, string>();
  if (settings["git.detectWorktrees"]) {
    for (const root of [...roots]) {
      try {
        const worktrees = (await worktreeRoots(root)).filter((worktree) => !worktree.bare);
        const main = worktrees[0]?.path;
        if (!main) continue;
        for (const worktree of worktrees) {
          add(worktree.path);
          if (worktree.path !== main) worktreeOf.set(worktree.path, main);
        }
      } catch {
        // One repository git cannot read does not hide the others.
      }
    }
  }

  if (settings["git.detectSubmodules"]) {
    for (const root of [...roots]) {
      if (!existsSync(root)) continue;
      try {
        for (const submodule of await submoduleRoots(root)) {
          add(submodule.root);
          submoduleOf.set(submodule.root, submodule.parent);
        }
      } catch {
        // A repository with a broken .gitmodules still lists its other repositories.
      }
    }
  }

  for (const path of settings["git.ignoredRepositories"]) {
    const ignored = resolve(folder, path);
    for (const root of [...roots]) {
      if (root === ignored || root.startsWith(ignored + sep)) roots.delete(root);
    }
  }

  const describe = async (root: string) => {
    const name = basename(root);
    const worktree = worktreeOf.get(root) ?? null;
    const submodule = submoduleOf.get(root) ?? null;
    try {
      // An untracked file is a change, as it is to VS Code. Only whether there is one matters, so an
      // untracked folder is not looked into.
      const status = parseStatus((await porcelain(root, "normal")).out);
      // Where VS Code looks for a merge or a rebase under way.
      const left = (file: string) => existsSync(join(root, ".git", file));
      return {
        root,
        name,
        worktreeOf: worktree,
        submoduleOf: submodule,
        branch: status.branch,
        head: status.head,
        upstream: status.upstream,
        ahead: status.ahead,
        behind: status.behind,
        changed: status.changes.length > 0,
        staged: status.staged.length > 0,
        merging: left("MERGE_HEAD") || ((left("rebase-apply") || left("rebase-merge")) && left("REBASE_HEAD")),
        failed: null,
      };
    } catch (error) {
      // One repository git cannot read does not hide the others: it is listed with why.
      return { root, name, worktreeOf: worktree, submoduleOf: submodule, branch: null, head: null, upstream: null, ahead: 0, behind: 0, changed: false, staged: false, merging: false, failed: (error as Error).message };
    }
  };
  const inside = (root: string) => root === folder || root.startsWith(folder + sep);
  const parents = settings["git.openRepositoryInParentFolders"];
  const listed = [...roots].filter((root) => parents === "always" || inside(root));
  const offered = parents === "prompt" ? [...roots].find((root) => !inside(root)) : undefined;
  return {
    repositories: await Promise.all(listed.map(describe)),
    parent: offered === undefined ? null : await describe(offered),
  };
}
