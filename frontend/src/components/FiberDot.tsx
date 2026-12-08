import React from "react";
import { Text, View } from "react-native";

import { colorFor, hasStripe } from "@/src/fiber";
import { fonts, useTheme } from "@/src/theme";

// A tube (square) or fiber (circle) drawn in its TIA-598 color.
export default function FiberDot({ n, kind = "fiber", size = 22, showNum = true }: { n: number; kind?: "tube" | "fiber"; size?: number; showNum?: boolean }) {
  const { colors } = useTheme();
  const c = colorFor(n);
  const light = ["Bianco", "Giallo", "Arancio", "Turchese", "Rosa", "Grigio"].includes(c.name);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: kind === "fiber" ? size / 2 : 4,
        backgroundColor: c.hex,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {hasStripe(n) ? <View style={{ position: "absolute", width: 3, height: size, backgroundColor: "#000000", transform: [{ rotate: "45deg" }] }} /> : null}
      {showNum ? <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.42, color: light ? "#000000" : "#FFFFFF" }}>{n}</Text> : null}
    </View>
  );
}
