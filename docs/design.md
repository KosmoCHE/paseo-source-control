# Design

The panel is VS Code's Source Control view, release 1.142.0, inside Paseo: the same sections, the same behaviour, the same defaults and the same words. Someone who knows VS Code should find nothing to relearn. Where the panel cannot or does not follow VS Code, the difference is listed below with its reason.

## Where behaviour comes from

Behaviour is read from VS Code's source, never recalled. The parts that matter:

| Part | Source |
| --- | --- |
| The Changes, Graph and Repositories views | `src/vs/workbench/contrib/scm` |
| Git: status, commands, their dialogs and defaults | `extensions/git` (its `package.json` holds the settings and their defaults) |
| The diff editor and its algorithm | `src/vs/editor/browser/widget/diffEditor`, `src/vs/editor/common/diff` |
| Colours of the default themes | `extensions/theme-defaults/themes`, `src/vs/platform/theme/common/colors` |

A sparse checkout of the release tag keeps these at hand, in the ignored `tmp/` folder:

```bash
git clone --depth 1 --branch 1.142.0 --filter=blob:none --sparse https://github.com/microsoft/vscode tmp/vscode
git -C tmp/vscode sparse-checkout set --no-cone /src/vs/workbench/contrib/scm/ /extensions/git/
```

Code that copies a behaviour names what it copies: the setting (`git.statusLimit`), the dialog's words, the colour's name. Where VS Code's own code can be reused, it is: the diff runs VS Code's algorithm from the `vscode-diff` package, checked to give the same results as 1.142's on real file versions; the icons are codicons.

Settings take VS Code's defaults. The workspace folder's `.vscode/settings.json` is honoured for the settings that decide which repositories are listed; VS Code's user-level settings are never read, so the panel behaves the same for everyone.

## Colours

The host's theme comes first: surfaces, text, borders and accents are Paseo's. Where the theme has no colour for something, VS Code's is used: the graph's lanes and its upstream and base branches, the diff's lines and changed words, and the row under the pointer, in the colours of VS Code's default themes, Dark 2026 and Light 2026.

## Fonts

Text is Paseo's, in its font and smoothed as Paseo smooths it. Code in the diff is drawn as VS Code draws it by default: its lines 1.5 times the size of the font, and smoothed as the system smooths text, fuller than Paseo smooths its own. The diff measures its font on the device, including native text scaling, before wrapping the text. Only the diff text and gutter take the plugin's Code Font and Font Size settings; the rest of the panel uses the host's interface font.

## What the host allows

- **A panel, and nothing outside it.** The plugin API offers no popover or overlay, only a modal that covers the window. Dialogs are that modal; hints, menus and cards are drawn inside the panel, over its own content.
- **No editor.** There is no gutter to mark changes in, no merge editor, no editor to write a commit message in. The diff is a workspace tab the plugin draws itself.
- **No status bar and no badge.** The repository list carries the branch and its sync state that VS Code puts in the status bar.
- **Phones.** In the compact layout rows are taller, and the repository list takes at most a quarter of the panel.
- **Agents run in the same app.** Restarting Paseo, or disabling and enabling the plugin, interrupts them.

## Where the panel differs from VS Code

| Difference | Why |
| --- | --- |
| Changed files show as a tree of folders by default | Chosen for this panel; VS Code defaults to a list |
| The selected repository is fetched every three minutes by default | The panel keeps remote commits up to date without a manual fetch; VS Code's `git.autofetch` is off by default |
| No action switches or creates branches | Branches are the agents' to manage |
| The Repositories section always shows | With no status bar, it is the only place the branch and its sync state show |
| Long lines wrap in the diff | The diff tab is often narrow. If the gutter and one tab stop cannot fit at the chosen font size, the code area can also scroll horizontally so no glyph is cut off |
| The graph's reference picker searches by part of a name and shows up to 100 matches, without tip hashes; up to 100 references can be selected individually | The picker queries Git on the daemon. Narrowing the search reaches other names without transferring every ref and revision to the client. **All** has no selection limit |
| The graph can start on **All** instead of **Auto** | A host preference can show all branches without having to select **All** in each new repository; a saved repository filter always takes precedence |
| The graph remembers reference choices per repository in the panel tab | Paseo provides tab state rather than VS Code's workspace storage |
| A commit's card shows above the graph, not beside its row | A plugin can draw nothing outside its panel; above the graph the card leaves every commit in view |
| While a card shows, another commit's takes its place once the pointer has rested on it for 150 milliseconds, not at once | On its way up to the card the pointer crosses other commits |
| The diff has its own font and size settings, defaulting to the platform's monospace font at 16 pixels | The host does not expose its font preferences to this plugin, and the plugin never reads VS Code's user settings |
| The switch that folds unchanged lines in the diff is kept by the diff tab | VS Code keeps it as a setting, `diffEditor.hideUnchangedRegions.enabled`, and the panel never writes VS Code's settings |
| A folded region does not say which function or class it hides | VS Code takes those from the language's outline; a plugin has none |
| A region opened by hand folds again once a change above it or in it moves it | VS Code carries what is open through each edit; the panel knows a region by where it is |
| Phones have no overview ruler | A phone's diff is narrow, and a finger scrolls it |
| Beside the overview ruler the diff has no scrollbar of its own: the ruler's slider is its scrollbar | Lines are wrapped before they are drawn, and a scrollbar would take a width that is not known until it is drawn |
| Off the web, each row of a wrapped line is selected on its own, and a tab is drawn and copied as spaces | React Native draws the rows of a line as boxes in one text, and gives a tab the width the line was wrapped with, on the web only |
| Off the web, the side of a change with less to show is filled out flat, without VS Code's diagonal stripes | React Native has no repeating background to draw them with |
| Commit waits for a message to be written | VS Code opens an editor for an empty message; the panel has none |
| Amending a commit already pushed asks first | A pushed commit can then only be pushed by force |
| Dialogs offer no "Always", "Never" or "Don't Show Again" | Those choices write the user's VS Code settings |

## Never take the host down

The panel runs inside Paseo's window: running out of memory there closes every agent's view. So work is bounded however large a repository is. git status is read for 10000 files at most, as VS Code's `git.statusLimit` reads it, and a repository past that is not read again on a timer; lists draw only the rows in view; long lists of paths are passed to git in parts. A failure is shown where it happened, never hidden: one repository git cannot read is listed with its error beside the others.

## Nothing lost by accident

Every action that destroys work asks first, in VS Code's words. Untracked files that are discarded go to the Trash where the system has one, and the panel asks before deleting them for good where it does not.

## Words

The panel's text is English, and VS Code's own wherever VS Code has words for the same thing. Every button says what it does when the pointer rests on it.
