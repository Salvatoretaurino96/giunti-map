import React from "react";
import { Text, View } from "react-native";

import ColorSwatch from "@/src/components/ColorSwatch";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

// Big result panel: one or more labelled values plus the fiber color.
export default function ResultPanel({ title, color, lines, testID }: { title: string; color?: { name: string; hex: string; stripe?: number }; lines: [string, string][]; testID?: string }) {
  const s = useStyles();
  return (
    <View style={s.panel} testID={testID}>
      <Text style={s.title}>{title}</Text>
      {color ? (
        <View style={s.colorRow}>
          <ColorSwatch name={color.name} hex={color.hex} stripe={color.stripe} size={56} />
          <Text style={s.colorName} testID={testID ? `${testID}-color` : undefined}>
            {color.name.toUpperCase()}
            {color.stripe === 1 ? " TACCHETTATA" : color.stripe === 2 ? " DOPPIO TACC." : ""}
          </Text>
        </View>
      ) : null}
      <View style={s.grid}>
        {lines.map(([l, v]) => (
          <View key={l} style={s.cell}>
            <Text style={s.lbl}>{l}</Text>
            <Text style={s.val}>{v}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  panel: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.brandSecondary, padding: spacing.lg, gap: spacing.md },
  title: { fontFamily: fonts.semibold, fontSize: 11, color: c.onSurfaceTertiary, letterSpacing: 1 },
  colorRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  colorName: { flex: 1, fontFamily: fonts.display, fontSize: 36, color: c.onSurface, letterSpacing: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  cell: { flexBasis: "30%", flexGrow: 1, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, padding: spacing.sm },
  lbl: { fontFamily: fonts.medium, fontSize: 10, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 0.8 },
  val: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
}));
