import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ChipRow, Icon, tap } from "@/src/components/ui";
import { SPLITTERS, WAVELENGTHS } from "@/src/fiber";
import { usesNativeTabs } from "@/src/navigation";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

function num(v: string) {
  const n = parseFloat(v.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

function NumField({ label, unit, value, onChange, testID, step = 1 }: { label: string; unit: string; value: string; onChange: (v: string) => void; testID: string; step?: number }) {
  const s = useStyles();
  const { colors } = useTheme();
  const invalid = value !== "" && (isNaN(num(value)) || num(value) < 0);
  const bump = (d: number) => {
    tap();
    const n = isNaN(num(value)) ? 0 : num(value);
    onChange(String(Math.max(0, +(n + d).toFixed(2))));
  };
  return (
    <View style={[s.numField, invalid && { borderColor: colors.error }]}>
      <View style={{ flex: 1 }}>
        <Text style={s.numLabel}>{label}</Text>
        <View style={s.numRow}>
          <TextInput testID={testID} value={value} onChangeText={onChange} keyboardType="decimal-pad" style={s.numInput} selectionColor={colors.brandPrimary} placeholderTextColor={colors.muted} placeholder="0" />
          <Text style={s.unit}>{unit}</Text>
        </View>
      </View>
      <Pressable testID={`${testID}-minus`} style={s.step} onPress={() => bump(-step)}>
        <Icon name="minus" />
      </Pressable>
      <Pressable testID={`${testID}-plus`} style={s.step} onPress={() => bump(step)}>
        <Icon name="plus" />
      </Pressable>
    </View>
  );
}

export default function CalculatorScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [wl, setWl] = useState("1310");
  const [km, setKm] = useState("2.5");
  const [splices, setSplices] = useState("4");
  const [conn, setConn] = useState("2");
  const [splitter, setSplitter] = useState("1:16");
  const [spliceLoss, setSpliceLoss] = useState("0.1");
  const [connLoss, setConnLoss] = useState("0.3");
  const [tx, setTx] = useState("3");
  const [sens, setSens] = useState("-28");

  const r = useMemo(() => {
    const coeff = WAVELENGTHS.find((w) => String(w.nm) === wl)?.coeff ?? 0.35;
    const vals = [km, splices, conn, spliceLoss, connLoss].map(num);
    if (vals.some((v) => isNaN(v) || v < 0)) return null;
    const [d, sp, cn, spl, cnl] = vals;
    const fiber = d * coeff;
    const splLoss = sp * spl;
    const connL = cn * cnl;
    const split = SPLITTERS.find((x) => x.label === splitter)?.loss ?? 0;
    const total = fiber + splLoss + connL + split;
    const txv = num(tx);
    const sensv = num(sens);
    const rx = isNaN(txv) ? NaN : txv - total;
    const margin = isNaN(rx) || isNaN(sensv) ? NaN : rx - sensv;
    return { coeff, fiber, splLoss, connL, split, total, rx, margin };
  }, [wl, km, splices, conn, splitter, spliceLoss, connLoss, tx, sens]);

  const ok = r && !isNaN(r.margin) && r.margin >= 3;
  const warn = r && !isNaN(r.margin) && r.margin >= 0 && r.margin < 3;
  const statusColor = !r ? colors.muted : ok ? colors.success : warn ? colors.warning : colors.brandPrimary;
  const statusText = !r ? "VALORI NON VALIDI" : isNaN(r.margin) ? "—" : ok ? "LINK OK" : warn ? "MARGINE BASSO" : "FUORI BUDGET";

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={s.title}>BUDGET OTTICO</Text>
      </View>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: bottomChrome + spacing.xl }} keyboardShouldPersistTaps="handled">
        <View style={s.result} testID="calc-result-panel">
          <Text style={s.resultLabel}>ATTENUAZIONE TOTALE</Text>
          <Text style={s.resultValue} testID="calc-total-loss">
            {r ? r.total.toFixed(2) : "--"}
            <Text style={s.unitBig}> dB</Text>
          </Text>
          <View style={s.resultRow}>
            <View>
              <Text style={s.resultLabel}>POTENZA RX</Text>
              <Text style={s.resultSmall} testID="calc-rx-power">
                {r && !isNaN(r.rx) ? r.rx.toFixed(2) : "--"}
                <Text style={s.unit}> dBm</Text>
              </Text>
            </View>
            <View>
              <Text style={s.resultLabel}>MARGINE</Text>
              <Text style={[s.resultSmall, { color: statusColor }]} testID="calc-margin">
                {r && !isNaN(r.margin) ? r.margin.toFixed(2) : "--"}
                <Text style={s.unit}> dB</Text>
              </Text>
            </View>
            <View style={[s.status, { borderColor: statusColor }]}>
              <Text style={[s.statusText, { color: statusColor }]} testID="calc-status">
                {statusText}
              </Text>
            </View>
          </View>
        </View>

        <Text style={s.group}>LUNGHEZZA D&apos;ONDA</Text>
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow options={WAVELENGTHS.map((w) => ({ key: String(w.nm), label: `${w.nm} nm · ${w.coeff} dB/km` }))} value={wl} onChange={setWl} testIDPrefix="calc-wl" />
        </View>

        <NumField label="Distanza" unit="km" value={km} onChange={setKm} testID="calc-distance-input" step={0.5} />
        <NumField label="Giunzioni" unit="n°" value={splices} onChange={setSplices} testID="calc-splices-input" />
        <NumField label="Connettori" unit="n°" value={conn} onChange={setConn} testID="calc-connectors-input" />

        <Text style={s.group}>SPLITTER</Text>
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow options={SPLITTERS.map((x) => ({ key: x.label, label: x.loss ? `${x.label} · ${x.loss} dB` : x.label }))} value={splitter} onChange={setSplitter} testIDPrefix="calc-splitter" />
        </View>

        <Text style={s.group}>PARAMETRI</Text>
        <View style={s.grid}>
          <View style={{ flex: 1 }}>
            <NumField label="Perdita giunz." unit="dB" value={spliceLoss} onChange={setSpliceLoss} testID="calc-splice-loss-input" step={0.05} />
          </View>
          <View style={{ flex: 1 }}>
            <NumField label="Perdita conn." unit="dB" value={connLoss} onChange={setConnLoss} testID="calc-conn-loss-input" step={0.05} />
          </View>
        </View>
        <View style={s.grid}>
          <View style={{ flex: 1 }}>
            <NumField label="Potenza TX" unit="dBm" value={tx} onChange={setTx} testID="calc-tx-input" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={s.numField}>
              <View style={{ flex: 1 }}>
                <Text style={s.numLabel}>Sensibilità RX</Text>
                <View style={s.numRow}>
                  <TextInput testID="calc-sens-input" value={sens} onChangeText={setSens} keyboardType="numbers-and-punctuation" style={s.numInput} selectionColor={colors.brandPrimary} />
                  <Text style={s.unit}>dBm</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {r ? (
          <View style={s.breakdown} testID="calc-breakdown">
            {[
              ["Fibra", r.fiber],
              ["Giunzioni", r.splLoss],
              ["Connettori", r.connL],
              ["Splitter", r.split],
            ].map(([l, v]) => (
              <View key={l as string} style={s.bRow}>
                <Text style={s.bLabel}>{l}</Text>
                <View style={s.barTrack}>
                  <View style={[s.bar, { width: `${r.total ? Math.min(100, ((v as number) / r.total) * 100) : 0}%` }]} />
                </View>
                <Text style={s.bVal}>{(v as number).toFixed(2)} dB</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Button
          title="Salva nel registro"
          icon="content-save"
          testID="calc-save-button"
          disabled={!r}
          onPress={() => r && router.push({ pathname: "/intervention/new", params: { loss: r.total.toFixed(2), wl, kind: "collaudo" } })}
        />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: c.divider, paddingBottom: spacing.sm },
  title: { fontFamily: fonts.display, fontSize: 36, color: c.onSurface, letterSpacing: 1.5 },
  result: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.brandSecondary, padding: spacing.lg, gap: spacing.sm },
  resultLabel: { fontFamily: fonts.semibold, fontSize: 11, color: c.onSurfaceTertiary, letterSpacing: 1 },
  resultValue: { fontFamily: fonts.display, fontSize: 64, color: c.brandPrimary, lineHeight: 66 },
  resultRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  resultSmall: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface },
  status: { borderWidth: 1.5, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  statusText: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8 },
  group: { fontFamily: fonts.semibold, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 1, marginTop: spacing.sm },
  numField: { flexDirection: "row", alignItems: "center", backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingLeft: spacing.md, minHeight: 64, gap: spacing.xs, paddingRight: spacing.xs },
  numLabel: { fontFamily: fonts.medium, fontSize: 11, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 0.8, marginTop: spacing.sm },
  numRow: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  numInput: { flex: 1, fontFamily: fonts.display, fontSize: 28, color: c.onSurface, paddingVertical: 2, minWidth: 40 },
  unitBig: { fontFamily: fonts.semibold, fontSize: 22, color: c.onSurfaceTertiary },
  unit: { fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  step: { width: 44, height: 48, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  grid: { gap: spacing.md },
  breakdown: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md, borderWidth: 1, borderColor: c.border },
  bRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  bLabel: { width: 84, fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceSecondary },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  bar: { height: 8, backgroundColor: c.brandPrimary },
  bVal: { width: 70, textAlign: "right", fontFamily: fonts.semibold, fontSize: 13, color: c.onSurface },
}));
