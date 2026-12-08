import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import React, { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, Share, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import ColorSwatch from "@/src/components/ColorSwatch";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, Chip, ChipRow, Field, Icon, IconButton, tap } from "@/src/components/ui";
import { CABLE_CAPACITIES, COLOR_CODE_OPTIONS, COLOR_CODES, ColorCodeKey, fiberInfo, tubeSizeFor } from "@/src/fiber";
import { buildRows, Cable, schemeHtml, schemeText } from "@/src/scheme";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Saved = { id: string; name: string; color_code: ColorCodeKey; cables_in: Cable[]; cables_out: Cable[]; created_by_name: string };

function NumBox({ label, value, onChange, testID }: { label: string; value: number | null | undefined; onChange: (n: number | null) => void; testID: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={s.lbl}>{label}</Text>
      <TextInput
        testID={testID}
        value={value ? String(value) : ""}
        onChangeText={(t) => {
          const n = parseInt(t.replace(/\D/g, ""), 10);
          onChange(isNaN(n) ? null : n);
        }}
        keyboardType="number-pad"
        style={s.num}
        selectionColor={colors.brandPrimary}
        placeholder="–"
        placeholderTextColor={colors.muted}
      />
    </View>
  );
}

export default function SchemaScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState<ColorCodeKey>("fibercop");
  const [cin, setCin] = useState<Cable[]>([{ name: "Cavo 1", capacity: 48 }]);
  const [cout, setCout] = useState<Cable[]>([{ name: "Cavo 2", capacity: 48, from_cable: 0, from_fiber: 1, to_fiber: 1, count: 12 }]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const { data: saved } = useQuery({ queryKey: ["schemes"], queryFn: () => api<Saved[]>("/schemes") });

  const { rows, used, conflicts } = useMemo(() => buildRows(code, cin, cout), [code, cin, cout]);
  const title = name.trim() || "Senza nome";

  const updIn = (i: number, p: Partial<Cable>) => setCin((a) => a.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const updOut = (i: number, p: Partial<Cable>) => setCout((a) => a.map((c, j) => (j === i ? { ...c, ...p } : c)));

  const reset = () => {
    setId(null);
    setName("");
    setCin([{ name: "Cavo 1", capacity: 48 }]);
    setCout([{ name: "Cavo 2", capacity: 48, from_cable: 0, from_fiber: 1, to_fiber: 1, count: 12 }]);
    setActive(0);
  };

  const load = (x: Saved) => {
    setId(x.id);
    setName(x.name);
    setCode(x.color_code in COLOR_CODES ? x.color_code : "fibercop");
    setCin(x.cables_in.length ? x.cables_in : [{ name: "Cavo 1", capacity: 48 }]);
    setCout(x.cables_out);
    setActive(0);
    toast(`Aperto ${x.name}`, "info");
  };

  const save = async () => {
    if (!name.trim()) return toast("Dai un nome allo schema (es. PD / PFS)", "error");
    setBusy(true);
    try {
      const body = { name: name.trim(), color_code: code, cables_in: cin, cables_out: cout };
      const r = id ? await api<Saved>(`/schemes/${id}`, { method: "PUT", body }) : await api<Saved>("/schemes", { method: "POST", body });
      setId(r.id);
      qc.invalidateQueries({ queryKey: ["schemes"] });
      toast("Schema salvato per la squadra", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  const pdf = async () => {
    const html = schemeHtml(title, code, cin, cout, rows);
    try {
      if (Platform.OS === "web") return await Print.printAsync({ html });
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: "Schema di giunzione", UTI: "com.adobe.pdf" });
      else toast("Condivisione non disponibile", "error");
    } catch {
      toast("PDF non generato", "error");
    }
  };

  const text = () => schemeText(title, code, cin, cout, rows);

  return (
    <View style={s.root}>
      <ScreenHeader title="SCHEMA DI GIUNZIONE" right={<IconButton icon="file-plus" testID="schema-new-button" onPress={reset} />} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        {saved?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.lg, flexGrow: 0 }} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
            {saved.map((x) => (
              <Chip key={x.id} label={x.name} selected={x.id === id} onPress={() => load(x)} testID={`schema-saved-${x.name}`} />
            ))}
          </ScrollView>
        ) : null}
        <Field label="PD / PFS" testID="schema-name-input" value={name} onChangeText={setName} autoCapitalize="characters" placeholder="es. PFS NA_05" />
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow options={COLOR_CODE_OPTIONS} value={code} onChange={setCode} testIDPrefix="schema-code" />
        </View>

        <Text style={s.group}>N− CAVI IN INGRESSO</Text>
        {cin.map((c, i) => (
          <View key={i} style={s.card}>
            <View style={s.rowBetween}>
              <TextInput testID={`schema-in-name-${i}`} value={c.name} onChangeText={(t) => updIn(i, { name: t })} style={s.cableName} placeholder="Nome cavo" placeholderTextColor={colors.muted} />
              {cin.length > 1 ? (
                <IconButton
                  icon="close"
                  testID={`schema-in-remove-${i}`}
                  onPress={() => {
                    setCin((a) => a.filter((_, j) => j !== i));
                    setCout((a) => a.map((o) => ((o.from_cable ?? 0) === i ? { ...o, from_cable: 0 } : (o.from_cable ?? 0) > i ? { ...o, from_cable: (o.from_cable ?? 0) - 1 } : o)));
                  }}
                />
              ) : null}
            </View>
            <View style={{ marginHorizontal: -spacing.md }}>
              <ChipRow options={CABLE_CAPACITIES.map((n) => ({ key: String(n), label: `${n} fo` }))} value={String(c.capacity)} onChange={(v) => updIn(i, { capacity: parseInt(v, 10) })} testIDPrefix={`schema-in-cap-${i}`} />
            </View>
            <Text style={s.small}>
              {Math.ceil(c.capacity / tubeSizeFor(c.capacity))} tubetti da {tubeSizeFor(c.capacity)} · libere {c.capacity - Array.from(used.keys()).filter((k) => k.startsWith(`${i}:`)).length}
            </Text>
          </View>
        ))}
        <Button title="Aggiungi cavo N−" icon="plus" variant="secondary" testID="schema-add-in" onPress={() => setCin((a) => [...a, { name: `Cavo ${a.length + cout.length + 1}`, capacity: 48 }])} />

        <Text style={s.group}>N+ CAVI IN USCITA</Text>
        <Text style={s.small}>Tocca un cavo N+, poi tocca una fibra nella mappa qui sotto per scegliere da dove parte.</Text>
        {cout.map((c, i) => (
          <Pressable key={i} onPress={() => setActive(i)} style={[s.card, active === i && { borderColor: colors.brandPrimary }]} testID={`schema-out-card-${i}`}>
            <View style={s.rowBetween}>
              <TextInput testID={`schema-out-name-${i}`} value={c.name} onChangeText={(t) => updOut(i, { name: t })} onFocus={() => setActive(i)} style={s.cableName} placeholder="Nome cavo" placeholderTextColor={colors.muted} />
              <IconButton icon="close" testID={`schema-out-remove-${i}`} onPress={() => (setCout((a) => a.filter((_, j) => j !== i)), setActive(0))} />
            </View>
            <View style={{ marginHorizontal: -spacing.md }}>
              <ChipRow options={CABLE_CAPACITIES.map((n) => ({ key: String(n), label: `${n} fo` }))} value={String(c.capacity)} onChange={(v) => updOut(i, { capacity: parseInt(v, 10) })} testIDPrefix={`schema-out-cap-${i}`} />
            </View>
            <Text style={s.lbl}>PARTE DAL CAVO N−</Text>
            <View style={{ marginHorizontal: -spacing.md }}>
              <ChipRow options={cin.map((x, j) => ({ key: String(j), label: x.name || `N− ${j + 1}` }))} value={String(c.from_cable ?? 0)} onChange={(v) => updOut(i, { from_cable: parseInt(v, 10) })} testIDPrefix={`schema-out-from-${i}`} />
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <NumBox label="Da fibra N−" value={c.from_fiber} onChange={(n) => updOut(i, { from_fiber: n })} testID={`schema-out-from-fiber-${i}`} />
              <NumBox label="Su fibra N+" value={c.to_fiber} onChange={(n) => updOut(i, { to_fiber: n })} testID={`schema-out-to-fiber-${i}`} />
              <NumBox label="N. fibre" value={c.count} onChange={(n) => updOut(i, { count: n })} testID={`schema-out-count-${i}`} />
            </View>
          </Pressable>
        ))}
        <Button
          title="Aggiungi cavo N+"
          icon="plus"
          variant="secondary"
          testID="schema-add-out"
          onPress={() => {
            setCout((a) => [...a, { name: `Cavo ${cin.length + a.length + 1}`, capacity: 24, from_cable: 0, from_fiber: null, to_fiber: 1, count: 12 }]);
            setActive(cout.length);
          }}
        />

        {cin.map((c, i) => {
          const ts = tubeSizeFor(c.capacity);
          const tubes = Math.ceil(c.capacity / ts);
          return (
            <View key={`map-${i}`} style={s.card} testID={`schema-fiber-map-${i}`}>
              <Text style={s.mapTitle}>
                N− {i + 1} · {c.name} · {c.capacity} fo
              </Text>
              {Array.from({ length: tubes }, (_, t) => {
                const ti = fiberInfo(code, t * ts + 1, ts);
                return (
                  <View key={t} style={s.tubeRow}>
                    <View style={s.tubeLbl}>
                      <ColorSwatch name={ti.tubeColor.name} hex={ti.tubeColor.hex} stripe={ti.tubeStripe} size={20} round={false} />
                      <Text style={s.tubeTxt}>T{t + 1}</Text>
                    </View>
                    <View style={s.fibers}>
                      {Array.from({ length: Math.min(ts, c.capacity - t * ts) }, (_, f) => {
                        const g = t * ts + f + 1;
                        const fi = fiberInfo(code, g, ts);
                        const isUsed = used.has(`${i}:${g}`);
                        return (
                          <Pressable
                            key={g}
                            testID={`schema-fiber-${i}-${g}`}
                            hitSlop={2}
                            onPress={() => {
                              tap();
                              if (!cout[active]) return toast("Aggiungi prima un cavo N+", "error");
                              updOut(active, { from_cable: i, from_fiber: g });
                            }}
                            style={[s.fiberCell, isUsed && { opacity: 0.35 }]}
                          >
                            <ColorSwatch name={fi.color.name} hex={fi.color.hex} stripe={fi.stripe} label={g} size={32} />
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })}

        <View style={s.summary} testID="schema-summary">
          <Text style={s.mapTitle}>
            SCHEMA · {rows.length} giunzioni · {cout.length} cavi N+
          </Text>
          {conflicts.length ? (
            <Text style={s.warn} testID="schema-conflicts">
              Attenzione: {conflicts.length} fibre N− usate più volte
            </Text>
          ) : null}
          <View style={[s.tr, s.th]}>
            {["TUB", "FO", "N−", "", "N+", "FO", "TUB"].map((h, k) => (
              <Text key={k} style={[s.td, k === 2 || k === 4 ? { flex: 2 } : null, s.thTxt]}>
                {h}
              </Text>
            ))}
          </View>
          {rows.slice(0, 300).map((r, k) => (
            <View key={k} style={s.tr}>
              <Text style={s.td}>{r.nTube}</Text>
              <Text style={s.td}>{r.nFiber}</Text>
              <View style={[s.tdc, { flex: 2 }]}>
                <ColorSwatch name={r.nColor} hex={r.nHex} stripe={r.nStripe} size={14} />
                <Text style={s.cn} numberOfLines={1}>
                  {r.nColor.toUpperCase()}
                </Text>
              </View>
              <Icon name="swap-horizontal" size={14} color={colors.brandPrimary} />
              <View style={[s.tdc, { flex: 2 }]}>
                <ColorSwatch name={r.pColor} hex={r.pHex} stripe={r.pStripe} size={14} />
                <Text style={s.cn} numberOfLines={1}>
                  {r.pColor.toUpperCase()}
                </Text>
              </View>
              <Text style={s.td}>{r.pFiber}</Text>
              <Text style={s.td}>{r.pTube}</Text>
            </View>
          ))}
        </View>
        <Button title="Salva schema" icon="content-save" loading={busy} testID="schema-save-button" onPress={save} />
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button title="PDF" icon="file-pdf-box" style={{ flex: 1 }} disabled={!rows.length} testID="schema-pdf-button" onPress={pdf} />
          <Button
            title="Copia"
            icon="content-copy"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={!rows.length}
            testID="schema-copy-button"
            onPress={async () => {
              await Clipboard.setStringAsync(text());
              toast("Schema copiato", "success");
            }}
          />
          <Button title="Invia" icon="share-variant" variant="secondary" style={{ flex: 1 }} disabled={!rows.length} testID="schema-share-button" onPress={() => Share.share({ message: text() })} />
        </View>
        <Text style={s.small}>Tubetti da 12 fibre fino ai cavi da 72, da 24 dai 96 in su; 288 e 432 con tubetti da 36 (13–24 tacchettate, 25–36 doppio tacchettate). Verifica sempre con le specifiche del gestore.</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.brandPrimary, letterSpacing: 1, marginTop: spacing.sm },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: spacing.sm },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cableName: { flex: 1, fontFamily: fonts.display, fontSize: 24, color: c.onSurface, letterSpacing: 1, paddingVertical: spacing.xs },
  lbl: { fontFamily: fonts.medium, fontSize: 10, color: c.onSurfaceTertiary, letterSpacing: 0.8, textTransform: "uppercase" },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  num: { height: 48, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, textAlign: "center", fontFamily: fonts.display, fontSize: 24, color: c.onSurface },
  mapTitle: { fontFamily: fonts.semibold, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 0.8 },
  tubeRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  tubeLbl: { width: 34, alignItems: "center", gap: 2, paddingTop: 4 },
  tubeTxt: { fontFamily: fonts.bold, fontSize: 10, color: c.onSurface },
  fibers: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 4 },
  fiberCell: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  summary: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.brandSecondary, padding: spacing.md, gap: 2 },
  warn: { fontFamily: fonts.semibold, fontSize: 13, color: c.warning },
  tr: { flexDirection: "row", alignItems: "center", minHeight: 30, borderBottomWidth: 1, borderBottomColor: c.divider, gap: 4 },
  th: { backgroundColor: c.surfaceTertiary },
  thTxt: { fontFamily: fonts.bold, color: c.onSurface },
  td: { flex: 1, textAlign: "center", fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceSecondary },
  tdc: { flexDirection: "row", alignItems: "center", gap: 4 },
  cn: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 11, color: c.onSurface },
}));
