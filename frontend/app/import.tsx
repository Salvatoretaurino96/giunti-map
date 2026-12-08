import { useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, API_URL, CABINET_TYPES, getToken, OPERATORS, STATUSES, TYPE_COLOR } from "@/src/api";
import { useAuth } from "@/src/auth";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, Icon, SectionTitle, StateView, tap } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { uploadForm } from "@/src/utils/upload";

type Mapping = Record<string, number | null>;
type Job = { id: string; filename: string; columns: string[]; total_rows: number; sample: string[][]; suggested_mapping: Mapping };
type Summary = {
  total_rows: number;
  valid: number;
  error_count: number;
  errors: { row: number; group: string; errors: string[] }[];
  errors_truncated: boolean;
  new: number;
  updates: number;
  duplicates_in_file: number;
  types: Record<string, number>;
  groups: { name: string; rows: number; valid: number; errors: number }[];
  preview: ({ row: number } & Record<string, string | number>)[];
  imported_groups: string[];
};
type Status = { status: string; progress: number; result: { inserted: number; updated: number; errors: number; skipped_other_groups?: number } | null; imported_groups?: string[]; error?: string };

const FIELD_LABELS: [string, string, boolean][] = [
  ["code", "Codice", true],
  ["type", "Tipo punto", false],
  ["operator", "Operatore", false],
  ["lat", "Latitudine", true],
  ["lng", "Longitudine", true],
  ["coords", "Coordinate unite (lat, lng)", false],
  ["region", "Regione / blocco", false],
  ["city", "Comune", false],
  ["address", "Indirizzo", false],
  ["ring", "Anello", false],
  ["status", "Stato", false],
  ["fiber_count", "N° fibre", false],
  ["tubes", "N° tubetti", false],
  ["notes", "Note", false],
];

const n = (x: number) => x.toLocaleString("it-IT");

export default function ImportScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [step, setStep] = useState<"pick" | "map" | "summary" | "run">("pick");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [defType, setDefType] = useState<string>("");
  const [defOp, setDefOp] = useState<string>("");
  const [defStatus, setDefStatus] = useState<string>("attivo");
  const [picker, setPicker] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [selGroups, setSelGroups] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Status | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (poll.current) clearInterval(poll.current);
  }, []);

  if (!user?.is_admin)
    return (
      <View style={s.root}>
        <ScreenHeader title="IMPORT MASSIVO" />
        <StateView icon="lock" title="Solo per amministratori" subtitle="Chiedi a un amministratore di caricare il file." testID="import-not-admin" />
      </View>
    );

  const defaults = { type: defType, operator: defOp, status: defStatus };

  const pickFile = async () => {
    const r = await DocumentPicker.getDocumentAsync({
      type: ["text/csv", "text/comma-separated-values", "text/plain", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "*/*"],
      copyToCacheDirectory: true,
    });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    setBusy(true);
    try {
      const res = await uploadForm(`${API_URL}/import/upload`, {
        headers: { Authorization: `Bearer ${getToken()}` },
        files: { file: { uri: a.uri, name: a.name, mimeType: a.mimeType ?? "text/csv" } },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Caricamento non riuscito");
      setJob(body as Job);
      setMapping((body as Job).suggested_mapping);
      setStep("map");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  const validate = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const sm = await api<Summary>(`/import/${job.id}/validate`, { method: "POST", body: { mapping, defaults } });
      setSummary(sm);
      const already = new Set(sm.imported_groups);
      setSelGroups(new Set(sm.groups.filter((g) => !already.has(g.name) && g.valid > 0).map((g) => g.name)));
      setStep("summary");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!job || !summary) return;
    const all = selGroups.size === summary.groups.length;
    setBusy(true);
    try {
      await api(`/import/${job.id}/commit`, { method: "POST", body: { mapping, defaults, groups: all ? null : Array.from(selGroups) } });
      setStatus({ status: "running", progress: 0, result: null });
      setStep("run");
      poll.current = setInterval(async () => {
        try {
          const st = await api<Status>(`/import/${job.id}`);
          setStatus(st);
          if (st.status === "done" || st.status === "failed") {
            if (poll.current) clearInterval(poll.current);
            qc.invalidateQueries({ queryKey: ["cabinets"] });
            if (st.imported_groups) setSummary((x) => (x ? { ...x, imported_groups: st.imported_groups! } : x));
          }
        } catch {}
      }, 1200);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  const selectedRows = summary ? summary.groups.filter((g) => selGroups.has(g.name)).reduce((a, g) => a + g.valid, 0) : 0;
  const colName = (i: number | null | undefined) => (i === null || i === undefined ? "— non presente —" : job?.columns[i] ?? "?");

  return (
    <View style={s.root}>
      <ScreenHeader title="IMPORT MASSIVO" />
      <View style={s.steps}>
        {["File", "Colonne", "Riepilogo", "Import"].map((l, i) => {
          const idx = ["pick", "map", "summary", "run"].indexOf(step);
          return (
            <View key={l} style={s.stepItem}>
              <View style={[s.stepDot, i <= idx && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]}>
                <Text style={s.stepNum}>{i + 1}</Text>
              </View>
              <Text style={[s.stepLbl, i === idx && { color: colors.onSurface }]}>{l}</Text>
            </View>
          );
        })}
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        {step === "pick" ? (
          <Animated.View entering={FadeIn} style={{ gap: spacing.md }}>
            <View style={s.card}>
              <Icon name="file-table" size={40} color={colors.brandPrimary} />
              <Text style={s.h}>CARICA CSV O EXCEL</Text>
              <Text style={s.p}>
                Armadi, PTE, PFS, ROE, PFP e muffole con le coordinate. Usa le tue colonne: nel passo successivo le abbini ai campi dell&apos;app. Le righe con un codice già presente aggiornano posizione, indirizzo e dati tecnici (foto e giunzioni restano).
              </Text>
              <Text style={s.small}>Formati: .csv (separatore ; o ,), .xlsx, .xls · fino a 80 MB. Per file molto grandi puoi importare una regione alla volta.</Text>
            </View>
            <Button title="Scegli file" icon="file-upload" loading={busy} testID="import-pick-file-button" onPress={pickFile} />
            <Button title="Scarica modello CSV" icon="download" variant="ghost" testID="import-template-button" onPress={() => Linking.openURL(`${API_URL}/import/template`)} />
            {busy ? <Text style={s.small}>Lettura del file in corso, per file grandi può richiedere qualche secondo...</Text> : null}
          </Animated.View>
        ) : null}

        {step === "map" && job ? (
          <Animated.View entering={FadeIn} style={{ gap: spacing.md }}>
            <View style={s.fileRow} testID="import-file-info">
              <Icon name="file-check" color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text style={s.fileName} numberOfLines={1}>
                  {job.filename}
                </Text>
                <Text style={s.small}>
                  {n(job.total_rows)} righe · {job.columns.length} colonne
                </Text>
              </View>
            </View>
            <SectionTitle>ABBINA LE COLONNE</SectionTitle>
            {FIELD_LABELS.map(([f, label, req]) => (
              <Pressable
                key={f}
                testID={`import-map-${f}`}
                onPress={() => {
                  tap();
                  setPicker(f);
                }}
                style={s.mapRow}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.mapLabel}>
                    {label}
                    {req ? <Text style={{ color: colors.brandPrimary }}> *</Text> : null}
                  </Text>
                  <Text style={[s.mapVal, mapping[f] == null && { color: colors.muted }]} numberOfLines={1}>
                    {colName(mapping[f])}
                  </Text>
                </View>
                <Icon name="chevron-down" color={colors.muted} />
              </Pressable>
            ))}
            <Text style={s.small}>* Serve il codice e la posizione: latitudine + longitudine oppure una colonna con le coordinate unite.</Text>

            <SectionTitle>VALORI PREDEFINITI</SectionTitle>
            <Text style={s.small}>Usati quando la colonna manca o il valore non è riconosciuto.</Text>
            <Text style={s.mapLabel}>Tipo</Text>
            <View style={s.bleed}>
              <ChipRow options={[{ key: "", label: "Nessuno" }, ...CABINET_TYPES.map((t) => ({ key: t, label: t }))]} value={defType} onChange={setDefType} testIDPrefix="import-default-type" colorsMap={TYPE_COLOR} />
            </View>
            <Text style={s.mapLabel}>Operatore</Text>
            <View style={s.bleed}>
              <ChipRow options={[{ key: "", label: "Nessuno" }, ...OPERATORS.map((o) => ({ key: o, label: o }))]} value={defOp} onChange={setDefOp} testIDPrefix="import-default-operator" />
            </View>
            <Text style={s.mapLabel}>Stato</Text>
            <View style={s.bleed}>
              <ChipRow options={STATUSES} value={defStatus as never} onChange={(v) => setDefStatus(v)} testIDPrefix="import-default-status" />
            </View>

            <SectionTitle>PRIME RIGHE DEL FILE</SectionTitle>
            <ScrollView horizontal showsHorizontalScrollIndicator style={s.table} testID="import-raw-preview">
              <View>
                <View style={s.tr}>
                  {job.columns.map((c, i) => (
                    <Text key={i} style={[s.td, s.th]} numberOfLines={1}>
                      {c}
                    </Text>
                  ))}
                </View>
                {job.sample.slice(0, 6).map((r, ri) => (
                  <View key={ri} style={s.tr}>
                    {r.map((c, ci) => (
                      <Text key={ci} style={s.td} numberOfLines={1}>
                        {c}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
            <Button title="Verifica file" icon="clipboard-check" loading={busy} testID="import-validate-button" onPress={validate} />
            <Button title="Cambia file" variant="ghost" testID="import-change-file-button" onPress={() => setStep("pick")} />
          </Animated.View>
        ) : null}

        {step === "summary" && summary ? (
          <Animated.View entering={FadeIn} style={{ gap: spacing.md }}>
            <View style={s.statGrid} testID="import-summary">
              <Stat label="Righe nel file" value={n(summary.total_rows)} />
              <Stat label="Valide" value={n(summary.valid)} color={colors.success} testID="import-summary-valid" />
              <Stat label="Nuovi punti" value={n(summary.new)} testID="import-summary-new" />
              <Stat label="Da aggiornare" value={n(summary.updates)} testID="import-summary-updates" />
              <Stat label="Con errori" value={n(summary.error_count)} color={summary.error_count ? colors.brandPrimary : undefined} testID="import-summary-errors" />
              <Stat label="Codici doppi nel file" value={n(summary.duplicates_in_file)} color={summary.duplicates_in_file ? colors.warning : undefined} />
            </View>
            <View style={s.typeRow}>
              {Object.entries(summary.types).map(([t, c]) => (
                <View key={t} style={s.typeChip}>
                  <View style={[s.dot, { backgroundColor: TYPE_COLOR[t as keyof typeof TYPE_COLOR] }]} />
                  <Text style={s.typeTxt}>
                    {t} {n(c)}
                  </Text>
                </View>
              ))}
            </View>

            <View style={s.rowBetween}>
              <SectionTitle>BLOCCHI DA IMPORTARE</SectionTitle>
              <Pressable
                testID="import-toggle-all-groups"
                onPress={() => setSelGroups(selGroups.size === summary.groups.length ? new Set() : new Set(summary.groups.map((g) => g.name)))}
              >
                <Text style={s.link}>{selGroups.size === summary.groups.length ? "Nessuno" : "Tutti"}</Text>
              </Pressable>
            </View>
            <Text style={s.small}>Raggruppati per regione (o comune). Importa tutto insieme o un blocco alla volta.</Text>
            {summary.groups.slice(0, 200).map((g) => {
              const on = selGroups.has(g.name);
              const done = summary.imported_groups.includes(g.name) || summary.imported_groups.includes("__all__");
              return (
                <Pressable
                  key={g.name}
                  testID={`import-group-${g.name}`}
                  style={[s.group, on && { borderColor: colors.brandPrimary }]}
                  onPress={() => {
                    tap();
                    const ns = new Set(selGroups);
                    if (on) ns.delete(g.name);
                    else ns.add(g.name);
                    setSelGroups(ns);
                  }}
                >
                  <Icon name={on ? "checkbox-marked" : "checkbox-blank-outline"} color={on ? colors.brandPrimary : colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.groupName}>{g.name}</Text>
                    <Text style={s.small}>
                      {n(g.valid)} valide{g.errors ? ` · ${n(g.errors)} con errori` : ""}
                    </Text>
                  </View>
                  {done ? <Text style={s.done}>IMPORTATO</Text> : null}
                </Pressable>
              );
            })}

            {summary.errors.length ? (
              <>
                <SectionTitle>ERRORI ({n(summary.error_count)})</SectionTitle>
                <Text style={s.small}>Le righe con errori vengono saltate. Correggile nel file e reimportalo.</Text>
                <View style={s.errBox} testID="import-errors-list">
                  {summary.errors.slice(0, 50).map((e) => (
                    <Text key={e.row} style={s.errLine}>
                      <Text style={{ fontFamily: fonts.bold }}>Riga {e.row}</Text> · {e.errors.join(", ")}
                    </Text>
                  ))}
                  {summary.error_count > 50 ? <Text style={s.small}>… e altri {n(summary.error_count - 50)} errori</Text> : null}
                </View>
              </>
            ) : null}

            <SectionTitle>ANTEPRIMA</SectionTitle>
            <ScrollView horizontal style={s.table} testID="import-normalized-preview">
              <View>
                <View style={s.tr}>
                  {["Riga", "Codice", "Tipo", "Operatore", "Regione", "Comune", "Lat", "Lng", "Anello"].map((h) => (
                    <Text key={h} style={[s.td, s.th]}>
                      {h}
                    </Text>
                  ))}
                </View>
                {summary.preview.slice(0, 10).map((r) => (
                  <View key={r.row} style={s.tr}>
                    {[r.row, r.code, r.type, r.operator, r.region, r.city, r.lat, r.lng, r.ring].map((v, i) => (
                      <Text key={i} style={s.td} numberOfLines={1}>
                        {String(v ?? "")}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>

            <Button title={`Importa ${n(selectedRows)} punti`} icon="database-import" disabled={!selectedRows} loading={busy} testID="import-confirm-button" onPress={commit} />
            <Button title="Modifica abbinamenti" variant="ghost" testID="import-back-to-mapping" onPress={() => setStep("map")} />
          </Animated.View>
        ) : null}

        {step === "run" && status ? (
          <Animated.View entering={FadeIn} style={{ gap: spacing.md }}>
            <View style={s.card} testID="import-progress-card">
              {status.status === "running" ? <ActivityIndicator color={colors.brandPrimary} size="large" /> : <Icon name={status.status === "done" ? "check-circle" : "alert-circle"} size={48} color={status.status === "done" ? colors.success : colors.brandPrimary} />}
              <Text style={s.h} testID="import-status-text">
                {status.status === "running" ? `IMPORT IN CORSO ${status.progress}%` : status.status === "done" ? "IMPORT COMPLETATO" : "IMPORT INTERROTTO"}
              </Text>
              <View style={s.barTrack}>
                <View style={[s.bar, { width: `${status.progress}%` }]} />
              </View>
              {status.result ? (
                <View style={s.statGrid}>
                  <Stat label="Nuovi" value={n(status.result.inserted)} color={colors.success} testID="import-result-inserted" />
                  <Stat label="Aggiornati" value={n(status.result.updated)} testID="import-result-updated" />
                  <Stat label="Saltati (errori)" value={n(status.result.errors)} />
                </View>
              ) : null}
              {status.error ? <Text style={s.errLine}>{status.error}</Text> : null}
            </View>
            {status.status !== "running" ? (
              <>
                <Button title="Importa un altro blocco" icon="layers-plus" variant="secondary" testID="import-next-block-button" onPress={validate} loading={busy} />
                <Button title="Vai alla mappa" icon="map" testID="import-go-map-button" onPress={() => router.replace("/(tabs)/mappa")} />
              </>
            ) : null}
          </Animated.View>
        ) : null}
      </ScrollView>

      <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <Pressable style={s.backdrop} onPress={() => setPicker(null)} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID="import-column-picker">
          <Text style={s.h}>{FIELD_LABELS.find((x) => x[0] === picker)?.[1].toUpperCase()}</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {[null, ...(job?.columns.map((_, i) => i) ?? [])].map((i) => {
              const on = picker ? mapping[picker] === i || (i === null && mapping[picker] == null) : false;
              return (
                <Pressable
                  key={String(i)}
                  testID={`import-column-option-${i === null ? "none" : i}`}
                  style={[s.opt, on && { backgroundColor: colors.brandTertiary }]}
                  onPress={() => {
                    tap();
                    if (picker) setMapping({ ...mapping, [picker]: i });
                    setPicker(null);
                  }}
                >
                  <Text style={s.optTxt}>{i === null ? "— non presente —" : job?.columns[i]}</Text>
                  {i !== null && job?.sample[0] ? (
                    <Text style={s.small} numberOfLines={1}>
                      es. {job.sample[0][i]}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );

  function Stat({ label, value, color, testID }: { label: string; value: string; color?: string; testID?: string }) {
    return (
      <View style={s.stat}>
        <Text style={[s.statVal, color ? { color } : null]} testID={testID}>
          {value}
        </Text>
        <Text style={s.small}>{label}</Text>
      </View>
    );
  }
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  steps: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  stepItem: { alignItems: "center", gap: 4, flex: 1 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  stepNum: { fontFamily: fonts.bold, fontSize: 12, color: c.onSurface },
  stepLbl: { fontFamily: fonts.medium, fontSize: 11, color: c.muted },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.sm, alignItems: "flex-start" },
  h: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface, letterSpacing: 1 },
  p: { fontFamily: fonts.regular, fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  fileRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: c.border },
  fileName: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
  mapRow: { flexDirection: "row", alignItems: "center", minHeight: 56, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md },
  mapLabel: { fontFamily: fonts.medium, fontSize: 11, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 0.8 },
  mapVal: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface, marginTop: 2 },
  bleed: { marginHorizontal: -spacing.lg, marginTop: -spacing.sm },
  table: { borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.surfaceSecondary },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: c.divider },
  td: { width: 110, paddingHorizontal: spacing.sm, paddingVertical: 6, fontFamily: fonts.regular, fontSize: 12, color: c.onSurfaceSecondary },
  th: { fontFamily: fonts.semibold, color: c.onSurface, backgroundColor: c.surfaceTertiary },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignSelf: "stretch" },
  stat: { flexBasis: "30%", flexGrow: 1, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  statVal: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface },
  typeRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  typeChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, height: 32, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary },
  typeTxt: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurface },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { fontFamily: fonts.semibold, color: c.brandPrimary, fontSize: 14, padding: spacing.sm },
  group: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md },
  groupName: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
  done: { fontFamily: fonts.bold, fontSize: 10, color: c.success, letterSpacing: 0.8 },
  errBox: { backgroundColor: c.brandTertiary, borderRadius: radius.md, padding: spacing.md, gap: 4 },
  errLine: { fontFamily: fonts.regular, fontSize: 13, color: c.onBrandTertiary },
  barTrack: { alignSelf: "stretch", height: 10, borderRadius: 5, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  bar: { height: 10, backgroundColor: c.brandPrimary },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  opt: { minHeight: 52, justifyContent: "center", paddingHorizontal: spacing.md, borderRadius: radius.md },
  optTxt: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
}));
