import { useSettings, type PluginSurfaceProps, type SettingsState } from "@getpaseo/plugin/client";
import { Loading, SettingsAction, SettingsCard, SettingsInput, SettingsRow, SettingsSection } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text } from "react-native";
import { diffSettings, parseAppearance } from "../shared/settings";
import { useMeasuredFont } from "./DiffFont";

type Ready = Extract<SettingsState<typeof diffSettings.schema>, { status: "ready" }>;

export function DiffSettings({ theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(diffSettings);
  if (settings.status === "loading") return <Loading />;
  return (
    <SettingsSection title="Diff">
      {settings.status === "ready" ? (
        <Fields key={settings.revision} settings={settings} theme={theme} layout={layout} />
      ) : (
        <SettingsCard>
          <SettingsRow label="Font settings" error={settings.error} />
          {settings.status === "invalid" ? (
            <SettingsAction label="Restore default font and size" actionLabel="Reset" disabled={settings.saving} onPress={() => void settings.reset()} error={settings.saveError} />
          ) : (
            <SettingsAction label="Reload font settings" actionLabel="Retry" onPress={() => void settings.reload()} />
          )}
        </SettingsCard>
      )}
    </SettingsSection>
  );
}

function Fields({ settings, theme, layout }: Pick<PluginSurfaceProps, "theme" | "layout"> & { settings: Ready }) {
  const { fontFamily, fontSize } = settings.values;
  const [font, setFont] = useState(fontFamily ?? "");
  const [size, setSize] = useState(fontSize?.toString() ?? "");
  const draft = parseAppearance(font, size);
  const errors = draft.error?.flatten().fieldErrors;
  const measured = useMeasuredFont(layout.platform, draft.success ? draft.data : settings.values);
  const changed = draft.success && (draft.data.fontFamily !== fontFamily || draft.data.fontSize !== fontSize);
  return (
    <SettingsCard>
      <SettingsInput
        label="Code Font"
        hint="Name of an installed monospace font. Leave blank for the platform default."
        initialValue={fontFamily ?? ""}
        onChangeText={setFont}
        placeholder="Default"
        disabled={settings.saving}
        error={errors?.fontFamily && "Enter one font family name (up to 128 characters)."}
      />
      <SettingsInput
        label="Font Size"
        hint="Size in pixels, from 6 to 100. Leave blank for the default."
        initialValue={fontSize?.toString() ?? ""}
        onChangeText={setSize}
        placeholder="Default (16)"
        disabled={settings.saving}
        error={errors?.fontSize && "Enter a number from 6 to 100."}
      />
      <SettingsRow label="Preview" error={measured.pending ? null : measured.error}>
        {measured.probe}
        {draft.success && measured.font && !measured.error && <Text style={[measured.font.code, { color: theme.colors.foreground }]}>{'12  const width = "中文";'}</Text>}
      </SettingsRow>
      <SettingsAction
        label="Apply to diff text and line numbers"
        actionLabel="Save"
        disabled={!changed || measured.pending || !!measured.error || settings.saving}
        error={settings.saveError}
        onPress={() => {
          if (draft.success) void settings.save(draft.data, settings.revision);
        }}
      />
    </SettingsCard>
  );
}
