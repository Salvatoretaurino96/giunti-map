import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Cabinet } from "@/src/api";
import FiberDot from "@/src/components/FiberDot";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, Field, tap } from "@/src/components/ui";
import { absFiber, colorFor } from "@/src/fiber";
import { fonts, makeStyles, radius, spacing } from "@/src/theme";

function Picker({ label, max, value, onChange, kind, testID }: { label: string; max: number; value: number; onChange: (n: number) => void; kind: "tube" | "fiber"; testID: string }) {
  const s = useStyles();
  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={s.label}>
        {label}: {value} · {colorFor(value).name}
        {value > 12 ? " + righina" : ""}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pickRow}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <Pressable
            key={n}
            testID={`${testID}-${n}`}
            onPress={() => {
              tap();
              onChange(n);
            }}
            style={[s.pick, value === n && s.pickSel]}
          >
            <FiberDot n={n} kind={kind} size={30} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default function SpliceForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [inT, setInT] = useState(1);
  const [inF, setInF] = useState(1);
  const [outT, setOutT] = useState(1);
  const [outF, setOutF] = useState(1);
  const [loss, setLoss] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);

  const save = async (andNext: boolean) => {
    const l = loss.trim() ? parseFloat(loss.replace(",", ".")) : null;
    if (l !== null && (isNaN(l) || l < 0 || l > 5)) return toast("Perdita non valida (0-5 dB)", "error");
    setBusy(true);
    try {
      const c = await api<Cabinet>(`/cabinets/${id}/splices`, {
        method: "POST",
        body: { in_tube: inT, in_fiber: inF, out_tube: outT, out_fiber: outF, loss_db: l, note: note.trim() },
      });
      qc.setQueryData(["cabinet", id], c);
      qc.invalidateQueries({ queryKey: ["cabinets"] });
      setCount((x) => x + 1);
      if (andNext) {
        const nextIn = inF === 12 ? 1 : inF + 1;
        const nextOut = outF === 12 ? 1 : outF + 1;
        if (inF === 12) setInT((t) => Math.min(24, t + 1));
        if (outF === 12) setOutT((t) => Math.min(24, t + 1));
        setInF(nextIn);
        setOutF(nextOut);
        setLoss("");
        setNote("");
        toast("Giunzione salvata, prossima fibra", "success");
      } else {
        toast("Giunzione salvata", "success");
        if (router.canGoBack()) router.back();
        else router.replace(`/cabinet/${id}`);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="NUOVA GIUNZIONE" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={s.preview} testID="splice-preview">
          <View style={s.side}>
            <Text style={s.sideLbl}>INGRESSO</Text>
            <View style={s.dots}>
              <FiberDot n={inT} kind="tube" size={36} />
              <FiberDot n={inF} size={36} />
            </View>
            <Text style={s.abs}>F{absFiber(inT, inF)}</Text>
          </View>
          <View style={s.link} />
          <View style={s.side}>
            <Text style={s.sideLbl}>USCITA</Text>
            <View style={s.dots}>
              <FiberDot n={outT} kind="tube" size={36} />
              <FiberDot n={outF} size={36} />
            </View>
            <Text style={s.abs}>F{absFiber(outT, outF)}</Text>
          </View>
        </View>
        {count ? <Text style={s.count}>{count} giunzioni salvate in questa sessione</Text> : null}

        <Text style={s.group}>INGRESSO</Text>
        <Picker label="Tubetto" max={24} value={inT} onChange={setInT} kind="tube" testID="splice-in-tube" />
        <Picker label="Fibra" max={12} value={inF} onChange={setInF} kind="fiber" testID="splice-in-fiber" />
        <Text style={s.group}>USCITA</Text>
        <Picker label="Tubetto" max={24} value={outT} onChange={setOutT} kind="tube" testID="splice-out-tube" />
        <Picker label="Fibra" max={12} value={outF} onChange={setOutF} kind="fiber" testID="splice-out-fiber" />

        <Field label="Perdita misurata (dB, opz.)" testID="splice-loss-input" value={loss} onChangeText={setLoss} keyboardType="decimal-pad" placeholder="0.05" />
        <Field label="Nota (opz.)" testID="splice-note-input" value={note} onChangeText={setNote} placeholder="es. cliente scala B" />
        <Button title="Salva e prossima fibra" icon="skip-next" loading={busy} testID="splice-save-next-button" onPress={() => save(true)} />
        <Button title="Salva e chiudi" variant="secondary" icon="check" disabled={busy} testID="splice-save-button" onPress={() => save(false)} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  preview: { flexDirection: "row", alignItems: "center", backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg },
  side: { flex: 1, alignItems: "center", gap: spacing.sm },
  sideLbl: { fontFamily: fonts.semibold, fontSize: 11, color: c.muted, letterSpacing: 1 },
  dots: { flexDirection: "row", gap: spacing.sm },
  abs: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  link: { width: 40, height: 3, backgroundColor: c.brandPrimary, borderRadius: 2 },
  count: { fontFamily: fonts.medium, fontSize: 13, color: c.success, textAlign: "center" },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.brandPrimary, letterSpacing: 1 },
  label: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 0.8 },
  pickRow: { gap: spacing.xs, paddingVertical: spacing.xs },
  pick: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
  pickSel: { borderColor: c.brandPrimary, backgroundColor: c.brandTertiary },
}));
