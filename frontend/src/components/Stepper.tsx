import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { Icon, tap } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

// Large numeric stepper used by the fiber tools (glove-friendly).
export default function Stepper({ label, value, onChange, min, max, testID }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; testID: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const set = (n: number) => onChange(Math.max(min, Math.min(max, n)));
  return (
    <View style={s.wrap}>
      <Text style={s.label}>
        {label} ({min} – {max})
      </Text>
      <View style={s.row}>
        <Pressable testID={`${testID}-minus`} style={s.btn} onPress={() => (tap(), set(value - 1))}>
          <Icon name="minus" size={26} />
        </Pressable>
        <TextInput
          testID={testID}
          value={String(value)}
          onChangeText={(t) => {
            const n = parseInt(t.replace(/\D/g, ""), 10);
            onChange(isNaN(n) ? min : Math.min(max, n));
          }}
          onBlur={() => set(value)}
          keyboardType="number-pad"
          style={s.input}
          selectionColor={colors.brandPrimary}
        />
        <Pressable testID={`${testID}-plus`} style={s.btn} onPress={() => (tap(), set(value + 1))}>
          <Icon name="plus" size={26} />
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: spacing.xs },
  label: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 0.8 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, alignSelf: "stretch" },
  btn: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minWidth: 0, width: "100%", height: 56, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, textAlign: "center", fontFamily: fonts.display, fontSize: 34, color: c.onSurface },
}));
