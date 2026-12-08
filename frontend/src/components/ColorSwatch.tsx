import React from "react";
import { Text, View } from "react-native";

import { LIGHT_COLORS } from "@/src/fiber";
import { fonts, radius, useTheme } from "@/src/theme";

// Physical cable color swatch. stripe: 0 liscia, 1 tacchettata (one black mark), 2 doppio tacchettata.
export default function ColorSwatch({ name, hex, stripe = 0, label, size = 32, round = true }: { name: string; hex: string; stripe?: number; label?: string | number; size?: number; round?: boolean }) {
  const { colors } = useTheme();
  const light = LIGHT_COLORS.includes(name);
  const markColor = name === "Nero" ? "#FFFFFF" : "#000000";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : radius.sm,
        backgroundColor: hex,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {stripe >= 1 ? <View style={{ position: "absolute", left: size * 0.28, width: 3, height: size, backgroundColor: markColor }} /> : null}
      {stripe >= 2 ? <View style={{ position: "absolute", right: size * 0.28, width: 3, height: size, backgroundColor: markColor }} /> : null}
      {label !== undefined ? <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.36, color: light ? "#000000" : "#FFFFFF" }}>{label}</Text> : null}
    </View>
  );
}
