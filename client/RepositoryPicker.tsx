// VS Code's SCM Repository Picker (scmViewPane.ts), in Paseo's modal.

import { FlatList, Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { Repository } from "../shared/git";
import * as codicon from "./codicons";
import { Choice, HostProvider, Notice, PanelRoot, T, useHint, useHost, useRowHover } from "./ui";

const TITLE = "Repository Picker";
const SEARCH = "Select the repository to view, type to filter all repositories";

interface Props {
  repositories: Repository[];
  selected: Repository;
  onSelect: (root: string) => void;
}

export function RepositoryPicker({ repositories, selected, onSelect }: Props) {
  const { c, small } = useHost();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        {...useHint(`${TITLE}: ${selected.name}`)}
        accessibilityRole="button"
        accessibilityLabel={`${TITLE}: ${selected.name}`}
        aria-expanded={open}
        onPress={() => setOpen(true)}
        hitSlop={4}
        style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 4, maxWidth: "26%" }}
      >
        <Icon icon={selected.submoduleOf ? codicon.folder : codicon.repo} size={small + 3} color={c.foregroundMuted} />
        <T lines={1} size={small} color={c.foregroundMuted} style={{ flexShrink: 1 }}>
          {selected.name}
        </T>
      </Pressable>
      {open && <Picker repositories={repositories} selected={selected} onSelect={onSelect} close={() => setOpen(false)} />}
    </>
  );
}

function Picker({ repositories, selected, onSelect, close }: Props & { close: () => void }) {
  const { c, text, compact, host } = useHost();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = repositories.filter((repository) => {
    if (!query) return true;
    return repository.name.toLowerCase().includes(query) || repository.root.toLowerCase().includes(query);
  });
  return (
    <Modal title={TITLE} open onOpenChange={(open) => !open && close()}>
      <Modal.Content scrollable={false} contentContainerStyle={{ flex: 1, padding: 0, gap: 0 }}>
        <HostProvider value={host}>
          <PanelRoot>
            <View style={{ flex: 1, padding: 12, gap: 8 }}>
              <TextInput
                autoFocus={!compact}
                autoCapitalize="none"
                autoCorrect={false}
                value={search}
                onChangeText={setSearch}
                accessibilityLabel={SEARCH}
                placeholder={SEARCH}
                placeholderTextColor={c.foregroundMuted}
                returnKeyType="done"
                style={{ color: c.foreground, backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 4, padding: 8, fontSize: text }}
              />
              <FlatList
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
                data={matches}
                keyExtractor={(repository) => repository.root}
                renderItem={({ item }) => (
                  <Option
                    repository={item}
                    selected={item.root === selected.root}
                    onPress={() => {
                      onSelect(item.root);
                      close();
                    }}
                  />
                )}
                ListEmptyComponent={<Notice>No matching repositories.</Notice>}
              />
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <Choice label="Cancel" onPress={close} />
              </View>
            </View>
          </PanelRoot>
        </HostProvider>
      </Modal.Content>
    </Modal>
  );
}

/** The part of the path that tells this row from the others, as the quick pick line is too narrow for all of it. */
function location(repository: Repository): string {
  const parts = repository.root.replace(/[\\/]+$/, "").split(/[\\/]/);
  if (repository.worktreeOf) return parts.slice(-2).join("/");
  if (repository.submoduleOf) return parts.slice(-3).join("/");
  return repository.root;
}

function Option({ repository, selected, onPress }: { repository: Repository; selected: boolean; onPress: () => void }) {
  const { c, small } = useHost();
  const hover = useRowHover();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${repository.name} ${repository.root}`}
      onPress={onPress}
      style={(state) => [{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 4 }, hover(state)]}
    >
      <Icon icon={selected ? codicon.check : repository.submoduleOf ? codicon.folder : codicon.repo} size={small + 4} color={selected ? c.accent : c.foregroundMuted} />
      <T lines={1} weight={selected ? "600" : undefined} style={{ flexShrink: 0 }}>
        {repository.name}
      </T>
      <T lines={1} size={small} color={c.foregroundMuted} style={{ flex: 1, minWidth: 0 }}>
        {location(repository)}
      </T>
    </Pressable>
  );
}
