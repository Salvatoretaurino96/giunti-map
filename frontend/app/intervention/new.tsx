import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, InterventionKind, KINDS, TYPE_COLOR } from "@/src/api";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, Field, Icon, tap } from "@/src/components/ui";
import { useCabinet, useCabinets } from "@/src/queries";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function NewIntervention() {
  const params = useLocalSearchParams<{ cabinetId?: string; loss?: string; wl?: string; kind?: InterventionKind }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [cabId, setCabId] = useState(params.cabinetId ?? "");
  const [search, setSearch] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data: cabinets } = useCabinets({ q: dq || undefined, limit: 8 });
  const { data: selectedCab } = useCabinet(cabId || null);
  const [kind, setKind] = useState<InterventionKind>(params.kind ?? "giunzione");
  const [desc, setDesc] = useState("");
  const [fibers, setFibers] = useState("");
  const [loss, setLoss] = useState(params.loss ?? "");
  const [wl, setWl] = useState(params.wl ?? "1310");
  const [busy, setBusy] = useState(false);

  const selected = cabId ? selectedCab : undefined;
  const filtered = cabinets ?? [];

  const save = async () => {
    if (!cabId) return toast("Seleziona l'armadio", "error");
    const l = loss.trim() ? parseFloat(loss.replace(",", ".")) : null;
    if (l !== null && (isNaN(l) || l < 0)) return toast("Perdita non valida", "error");
    setBusy(true);
    try {
      await api("/interventions", {
        method: "POST",
        body: { cabinet_id: cabId, kind, description: desc.trim(), fibers_spliced: parseInt(fibers, 10) || 0, measured_loss_db: l, wavelength_nm: l !== null ? parseInt(wl, 10) : null },
      });
      qc.invalidateQueries({ queryKey: ["interventions"] });
      toast("Intervento registrato", "success");
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/registro");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="NUOVO INTERVENTO" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <Text style={s.label}>Armadio</Text>
        {selected ? (
          <Pressable style={s.selCab} testID="intervention-selected-cabinet" onPress={() => setCabId("")}>
            <View style={[s.dot, { backgroundColor: TYPE_COLOR[selected.type] }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.code}>{selected.code}</Text>
              <Text style={s.addr}>{selected.address}</Text>
            </View>
            <Icon name="swap-horizontal" color={colors.muted} />
          </Pressable>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <TextInput
              testID="intervention-cabinet-search"
              value={search}
              onChangeText={setSearch}
              placeholder="Cerca codice o indirizzo"
              placeholderTextColor={colors.muted}
              style={s.input}
              selectionColor={colors.brandPrimary}
            />
            {filtered.map((c) => (
              <Pressable
                key={c.id}
                testID={`intervention-cabinet-option-${c.code}`}
                style={s.opt}
                onPress={() => {
                  tap();
                  setCabId(c.id);
                }}
              >
                <View style={[s.dot, { backgroundColor: TYPE_COLOR[c.type] }]} />
                <Text style={s.optCode}>{c.code}</Text>
                <Text style={s.addr} numberOfLines={1}>
                  {c.address}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <View>
          <Text style={s.label}>Tipo intervento</Text>
          <View style={{ marginHorizontal: -spacing.lg }}>
            <ChipRow options={KINDS} value={kind} onChange={setKind} testIDPrefix="intervention-kind" />
          </View>
        </View>
        <Field label="Descrizione" testID="intervention-description-input" value={desc} onChangeText={setDesc} multiline placeholder="Cosa hai fatto, problemi riscontrati..." />
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <Field style={{ flex: 1 }} label="Fibre giuntate" testID="intervention-fibers-input" value={fibers} onChangeText={setFibers} keyboardType="number-pad" placeholder="0" />
          <Field style={{ flex: 1 }} label="Perdita (dB)" testID="intervention-loss-input" value={loss} onChangeText={setLoss} keyboardType="decimal-pad" placeholder="0.00" />
        </View>
        <View>
          <Text style={s.label}>Lunghezza d&apos;onda</Text>
          <View style={{ marginHorizontal: -spacing.lg }}>
            <ChipRow
              options={[
                { key: "1310", label: "1310 nm" },
                { key: "1490", label: "1490 nm" },
                { key: "1550", label: "1550 nm" },
              ]}
              value={wl}
              onChange={setWl}
              testIDPrefix="intervention-wl"
            />
          </View>
        </View>
        <Button title="Registra intervento" icon="content-save" loading={busy} testID="intervention-save-button" onPress={save} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  label: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 1, marginBottom: -spacing.sm },
  selCab: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.brandPrimary, padding: spacing.md },
  dot: { width: 12, height: 12, borderRadius: 6 },
  code: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, letterSpacing: 1 },
  addr: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  input: { minHeight: 50, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, color: c.onSurface, fontFamily: fonts.regular, fontSize: 16 },
  opt: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  optCode: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, letterSpacing: 1 },
}));
