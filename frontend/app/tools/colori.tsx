import React, { useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ColorSwatch from "@/src/components/ColorSwatch";
import ResultPanel from "@/src/components/ResultPanel";
import ScreenHeader from "@/src/components/ScreenHeader";
import Stepper from "@/src/components/Stepper";
import { ChipRow } from "@/src/components/ui";
import { COLOR_CODE_OPTIONS, ColorCodeKey, fiberInfo, stripeLabel } from "@/src/fiber";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

export default function ColorTables() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState<ColorCodeKey>("fibercop");
  const [size, setSize] = useState<"12" | "24">("12");
  const [fiber, setFiber] = useState(1);
  const [list, setList] = useState<"lisce" | "tacc" | "tutte">("lisce");
  const n = parseInt(size, 10);
  const info = fiberInfo(code, fiber, n);
  const range = list === "lisce" ? [1, 12] : list === "tacc" ? [13, 24] : [1, 24];

  return (
    <View style={s.root}>
      <ScreenHeader title="CODICI COLORE" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={{ marginHorizontal: -spacing.lg, gap: spacing.xs }}>
          <ChipRow options={COLOR_CODE_OPTIONS} value={code} onChange={setCode} testIDPrefix="colori-code" />
          <ChipRow
            options={[
              { key: "12", label: "Tubetto 12 fibre" },
              { key: "24", label: "Tubetto 24 fibre" },
            ]}
            value={size}
            onChange={setSize}
            testIDPrefix="colori-size"
          />
        </View>
        <Stepper label="Cerca numero fibra" value={fiber} onChange={setFiber} min={1} max={864} testID="colori-fiber" />
        <ResultPanel
          title="RISULTATO FIBRA"
          testID="colori-result"
          color={{ ...info.color, stripe: info.stripe }}
          lines={[
            ["Tubetto", String(info.tube)],
            ["Colore tubetto", `${info.tubeColor.name}${stripeLabel(info.tubeStripe)}`],
            ["Fibra nel tub.", String(info.inTube)],
          ]}
        />

        <Text style={s.group}>ELENCO BASE</Text>
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow
            options={[
              { key: "lisce", label: "Fibre 1 – 12 (lisce)" },
              { key: "tacc", label: "Fibre 13 – 24 (tacchettate)" },
              { key: "tutte", label: "Fibre 1 – 24" },
            ]}
            value={list}
            onChange={setList}
            testIDPrefix="colori-list"
          />
        </View>
        <View style={s.table} testID="colori-table">
          {Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i).map((f) => {
            const fi = fiberInfo(code, f, 24);
            return (
              <View key={f} style={s.tr}>
                <Text style={s.num}>{f}</Text>
                <ColorSwatch name={fi.color.name} hex={fi.color.hex} stripe={fi.stripe} size={26} />
                <Text style={s.name}>
                  {fi.color.name}
                  {stripeLabel(fi.stripe)}
                </Text>
              </View>
            );
          })}
        </View>
        <Text style={s.note}>Tabelle di supporto: verifica sempre con le specifiche del gestore. Altri codici (Open Fiber, Enel, Infratel) possono essere aggiunti su richiesta.</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1, marginBottom: -spacing.sm },
  table: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  tr: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  num: { width: 28, fontFamily: fonts.display, fontSize: 22, color: c.brandPrimary },
  name: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" },
}));
