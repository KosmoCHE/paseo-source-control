// Measure the same font for the settings sample and the diff. Until the new face has been measured,
// an open diff keeps drawing with its previous font and matching row heights.
import type { PluginHostProps } from "@getpaseo/plugin/client";
import { createContext, useContext, useMemo, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import type { DiffAppearance } from "../shared/settings";
import { codeFont } from "./ui";
import type { CharWidths } from "./wrap";

type Code = ReturnType<typeof codeFont>;
interface Font {
  code: Code;
  widths: CharWidths;
  row: number;
  indicator: number;
}
const Context = createContext<Font | null>(null);
export const DiffFontProvider = Context.Provider;
export function useDiffFont() {
  const font = useContext(Context);
  if (!font) throw new Error("Diff text needs a measured font");
  return font;
}

type Measurement = { font: Font; error: string | null };
export function useMeasuredFont(platform: PluginHostProps["layout"]["platform"], { fontFamily, fontSize }: DiffAppearance) {
  const { fontScale } = useWindowDimensions();
  const code = useMemo(() => codeFont(platform, { fontFamily, fontSize }), [platform, fontFamily, fontSize, fontScale]);
  const [measured, setMeasured] = useState<Measurement | null>(null);
  const pending = measured?.font.code !== code;
  const probe = pending && <Probe key={JSON.stringify([code.fontFamily, code.fontSize, fontScale])} code={code} custom={fontFamily !== null} done={setMeasured} />;
  return { probe, pending, font: measured?.font, error: measured?.error };
}

/** VS Code's fontMeasurements.ts: measure a repeated 'n' and a full-width 'ｍ'. i and W also check a custom face is monospace. */
function Probe({ code, custom, done }: { code: Code; custom: boolean; done: (result: Measurement) => void }) {
  const read = useRef(new Map<string, number>()).current;
  const row = useRef(0);
  const chars = custom ? ["n", "ｍ", "i", "W"] : ["n", "ｍ"];
  return (
    <View aria-hidden pointerEvents="none" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      {/* Size both axes explicitly: native Text inside a zero-height box would report a zero line height. */}
      <View style={{ width: 100000, height: 4000 }}>
        {chars.map((char) => (
          <Text
            key={char}
            numberOfLines={1}
            style={[code, { alignSelf: "flex-start" }]}
            onLayout={({
              nativeEvent: {
                layout: { width, height },
              },
            }) => {
              if (!width) return; // retained tab hidden by the host; wait until it is visible
              read.set(char, width / 256);
              row.current = Math.max(row.current, height);
              if (read.size !== chars.length) return;
              const widths = { half: read.get("n")!, full: read.get("ｍ")! };
              const proportional = custom && Math.abs(read.get("i")! - read.get("W")!) > 1 / 256;
              done({
                font: { code, widths, row: row.current, indicator: Math.max(16, Math.ceil(widths.half)) },
                error: !row.current ? "The code font could not be measured." : proportional ? "Choose a monospace font installed on this device in the Source Control settings." : null,
              });
            }}
          >
            {char.repeat(256)}
          </Text>
        ))}
      </View>
    </View>
  );
}
