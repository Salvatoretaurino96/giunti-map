import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ColorSwatch from "@/src/components/ColorSwatch";
import ScreenHeader from "@/src/components/ScreenHeader";
import Stepper from "@/src/components/Stepper";
import { ChipRow } from "@/src/components/ui";
import { CABLE_CAPACITIES, COLOR_CODE_OPTIONS, ColorCodeKey, fiberInfo, stripeLabel, tubeSizeFor } from "@/src/fiber";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

export default function ColorTables() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState<ColorCodeKey>("fibercop");
  const [mode, setMode] = useState<"cavo" | "tubetto">("cavo");
  const [cable, setCable] = useState("48");
  const [size, setSize] = useState<"12" | "24">("12");
  const [fiber, setFiber] = useState(1);
  const [list, setList] = useState<"lisce" | "tacc" | "tutte">("lisce");
  const cap = parseInt(cable, 10);
  const n = mode === "cavo" ? tubeSizeFor(cap) : parseInt(size, 10);
  const maxFiber = mode === "cavo" ? cap : 864;
  useEffect(() => {
    if (fiber > maxFiber) setFiber(maxFiber);
  }, [fiber, maxFiber]);
  const info = fiberInfo(code, Math.min(fiber, maxFiber), n);
  const tubes = mode === "cavo" ? Math.ceil(cap / n) : 0;
  const range = list === "lisce" ? [1, 12] : list === "tacc" ? [13, 24] : [1, 24];

  return (
    <View style={s.root}>
      <ScreenHeader title="CODICI COLORE" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={{ marginHorizontal: -spacing.lg, gap: spacing.xs }}>
          <ChipRow options={COLOR_CODE_OPTIONS} value={code} onChange={setCode} testIDPrefix="colori-code" />
          <ChipRow
            options={[
              { key: "cavo", label: "Per tipo di cavo" },
              { key: "tubetto", label: "Per tubetto" },
            ]}
            value={mode}
            onChange={setMode}
            testIDPrefix="colori-mode"
          />
          {mode === "cavo" ? (
            <ChipRow
              options={CABLE_CAPACITIES.map((c) => ({ key: String(c), label: `${c} fo · ${Math.ceil(c / tubeSizeFor(c))}×${tubeSizeFor(c)}` }))}
              value={cable}
              onChange={setCable}
              testIDPrefix="colori-cable"
            />
          ) : (
            <ChipRow
              options={[
                { key: "12", label: "Tubetto 12 fibre" },
                { key: "24", label: "Tubetto 24 fibre" },
              ]}
              value={size}
              onChange={setSize}
              testIDPrefix="colori-size"
            />
          )}
        </View>
        <Stepper label="Numero fibra" value={fiber} onChange={setFiber} min={1} max={maxFiber} testID="colori-fiber" />

        <View style={s.result} testID="colori-result">
          <Text style={s.resTitle}>
            {mode === "cavo" ? `CAVO ${cap} FO · ${tubes} TUBETTI DA ${n}` : `TUBETTO DA ${n} FIBRE`} · FIBRA {Math.min(fiber, maxFiber)}
          </Text>
          <View style={s.resRow}>
            <ColorSwatch name={info.tubeColor.name} hex={info.tubeColor.hex} stripe={info.tubeStripe} size={52} round={false} label={info.tube} />
            <View style={{ flex: 1 }}>
              <Text style={s.resLbl}>TUBETTO {info.tube}</Text>
              <Text style={s.resVal} testID="colori-result-tube-color">
                {info.tubeColor.name.toUpperCase()}
                {stripeLabel(info.tubeStripe).toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={s.resRow}>
            <ColorSwatch name={info.color.name} hex={info.color.hex} stripe={info.stripe} size={52} label={info.inTube} />
            <View style={{ flex: 1 }}>
              <Text style={s.resLbl}>FIBRA {info.inTube} NEL TUBETTO</Text>
              <Text style={s.resVal} testID="colori-result-color">
                {info.color.name.toUpperCase()}
                {stripeLabel(info.stripe).toUpperCase()}
              </Text>
            </View>
          </View>
        </View>

        {mode === "cavo" ? (
          <>
            <Text style={s.group}>STRUTTURA DEL CAVO</Text>
            <View style={s.table} testID="colori-cable-structure">
              {Array.from({ length: tubes }, (_, t) => {
                const ti = fiberInfo(code, t * n + 1, n);
                const from = t * n + 1;
                const to = Math.min(cap, (t + 1) * n);
                const on = info.tube === t + 1;
                return (
                  <Pressable key={t} style={[s.tr, on && s.trOn]} onPress={() => setFiber(from)} testID={`colori-tube-${t + 1}`}>
                    <Text style={s.num}>T{t + 1}</Text>
                    <ColorSwatch name={ti.tubeColor.name} hex={ti.tubeColor.hex} stripe={ti.tubeStripe} size={26} round={false} />
                    <Text style={[s.name, { flex: 1 }]}>
                      {ti.tubeColor.name}
                      {stripeLabel(ti.tubeStripe)}
                    </Text>
                    <Text style={s.range}>
                      fibre {from}–{to}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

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
        <Text style={s.note}>Tabelle di supporto: verifica sempre con le specifiche del gestore. Codici FiberCop (ST 908), Open Fiber (ST 1701), Enel e BUL Infratel da schemi di giunzione reali; i tubetti seguono la stessa sequenza.</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1, marginBottom: -spacing.sm },
  table: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  tr: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  result: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.brandSecondary, padding: spacing.lg, gap: spacing.md },
  resTitle: { fontFamily: fonts.semibold, fontSize: 11, color: c.onSurfaceTertiary, letterSpacing: 1 },
  resRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  resLbl: { fontFamily: fonts.medium, fontSize: 11, color: c.onSurfaceTertiary, letterSpacing: 0.8 },
  resVal: { fontFamily: fonts.display, fontSize: 32, color: c.onSurface, letterSpacing: 1 },
  trOn: { backgroundColor: c.brandTertiary },
  range: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary },
  num: { width: 36, fontFamily: fonts.display, fontSize: 22, color: c.brandPrimary },
  name: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" },
}));
