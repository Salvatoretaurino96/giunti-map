import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ColorSwatch from "@/src/components/ColorSwatch";
import ResultPanel from "@/src/components/ResultPanel";
import ScreenHeader from "@/src/components/ScreenHeader";
import { Button, ChipRow, tap } from "@/src/components/ui";
import { COLOR_CODE_OPTIONS, COLOR_CODES, ColorCodeKey, fiberInfo } from "@/src/fiber";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

export default function PteCheck() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState<ColorCodeKey>("fibercop");
  const [size, setSize] = useState<"12" | "24">("12");
  const [free, setFree] = useState<Set<number>>(new Set());
  const n = parseInt(size, 10);
  const fibers = Array.from({ length: n }, (_, i) => i + 1);
  const priority = fibers.find((f) => free.has(f));
  const info = priority ? fiberInfo(code, priority, n) : null;

  const toggle = (f: number) => {
    tap();
    const ns = new Set(free);
    if (ns.has(f)) ns.delete(f);
    else ns.add(f);
    setFree(ns);
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="PTE · VERIFICA TUBETTO" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={{ marginHorizontal: -spacing.lg, gap: spacing.xs }}>
          <ChipRow options={COLOR_CODE_OPTIONS} value={code} onChange={setCode} testIDPrefix="pte-code" />
          <ChipRow
            options={[
              { key: "12", label: "12 fibre (solo lisce)" },
              { key: "24", label: "24 fibre (lisce + tacchettate)" },
            ]}
            value={size}
            onChange={(v) => {
              setSize(v);
              setFree(new Set());
            }}
            testIDPrefix="pte-size"
          />
        </View>
        <View style={s.rowBetween}>
          <Text style={s.lbl} testID="pte-selected-count">
            FIBRE DISPONIBILI NEL TUBETTO · {free.size} selezionate
          </Text>
        </View>
        <View style={s.grid}>
          {fibers.map((f) => {
            const fi = fiberInfo(code, f, n);
            const on = free.has(f);
            return (
              <Pressable key={f} testID={`pte-fiber-${f}`} onPress={() => toggle(f)} style={[s.cell, on && s.cellOn]}>
                <ColorSwatch name={fi.color.name} hex={fi.color.hex} stripe={fi.stripe} label={f} size={36} />
                <Text style={s.cellName} numberOfLines={1}>
                  {fi.color.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button title="Seleziona tutte" variant="secondary" style={{ flex: 1 }} testID="pte-select-all" onPress={() => setFree(new Set(fibers))} />
          <Button title="Deseleziona" variant="ghost" style={{ flex: 1 }} testID="pte-clear" onPress={() => setFree(new Set())} />
        </View>
        {info ? (
          <ResultPanel
            title="FIBRA DA UTILIZZARE (PRIORITÀ)"
            testID="pte-result"
            color={{ ...info.color, stripe: info.stripe }}
            lines={[
              ["Fibra", String(priority)],
              ["Codice", COLOR_CODES[code].label],
              ["Libere", String(free.size)],
            ]}
          />
        ) : (
          <Text style={s.hint} testID="pte-hint">
            Tocca le fibre libere nel tubetto: ti indico quale usare per prima seguendo l&apos;ordine del codice colori.
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  rowBetween: { flexDirection: "row", justifyContent: "space-between" },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 0.8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  cell: { width: "22.5%", alignItems: "center", gap: 4, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 2, borderColor: c.border },
  cellOn: { borderColor: c.brandPrimary, backgroundColor: c.brandTertiary },
  cellName: { fontFamily: fonts.medium, fontSize: 11, color: c.onSurfaceSecondary },
  hint: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, textAlign: "center" },
}));
