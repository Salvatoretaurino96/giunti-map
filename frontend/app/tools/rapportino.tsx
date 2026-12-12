import { useQuery } from "@tanstack/react-query";
import * as Print from "expo-print";
import { useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import React, { useEffect, useMemo, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Cabinet, formatDate } from "@/src/api";
import { useAuth } from "@/src/auth";
import AuthImage from "@/src/components/AuthImage";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, Chip, ChipRow, Field, Icon, SectionTitle } from "@/src/components/ui";
import { COLOR_CODE_OPTIONS, ColorCodeKey } from "@/src/fiber";
import { useCabinet, useCabinets, useInterventions, useRibattiture } from "@/src/queries";
import { reportHtml, reportSummary, reportTitle, SavedScheme } from "@/src/report";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

// expo-print on web ignores `html` and prints the app screen: print the report from a hidden iframe instead.
function printHtmlWeb(html: string) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 15000); // never leave the button busy if the frame does not load
    const doc = (globalThis as any).document;
    const frame = doc.createElement("iframe");
    frame.setAttribute("style", "position:fixed;right:0;bottom:0;width:0;height:0;border:0;");
    frame.onload = () => {
      const w = frame.contentWindow;
      const imgs = Array.from(w.document.images) as any[];
      Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => ((i.onload = r), (i.onerror = r)))))).then(() => {
        w.focus();
        w.print();
        setTimeout(() => frame.remove(), 60000);
        resolve();
      });
    };
    frame.srcdoc = html;
    doc.body.appendChild(frame);
  });
}

const defaultCode = (c?: Cabinet): ColorCodeKey => (c?.operator === "Open Fiber" ? "openfiber" : "fibercop");

export default function Rapportino() {
  const params = useLocalSearchParams<{ cabinetId?: string; interventionId?: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const [cabId, setCabId] = useState(params.cabinetId ?? "");
  const [q, setQ] = useState("");
  const [client, setClient] = useState("");
  const [work, setWork] = useState("");
  const [code, setCode] = useState<ColorCodeKey>("fibercop");
  const [itId, setItId] = useState(params.interventionId ?? "");
  const [schemeId, setSchemeId] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "pdf" | "wa">("");

  const { data: cab } = useCabinet(cabId || null);
  const search = useCabinets({ q: q.trim(), limit: 8 });
  const { data: hist } = useInterventions({ cabinet_id: cabId || undefined });
  const { data: ribs } = useRibattiture(cab?.code);
  const { data: schemes } = useQuery({ queryKey: ["schemes"], queryFn: () => api<SavedScheme[]>("/schemes") });

  useEffect(() => {
    if (!cab) return;
    setCode(defaultCode(cab));
    const gps = cab.photos.filter((p) => p.includes("/gps-"));
    setSel((gps.length ? gps : cab.photos).slice(0, 12));
  }, [cab]);

  const it = (hist ?? []).find((x) => x.id === itId) ?? null;
  useEffect(() => {
    if (it && !work) setWork(it.description);
  }, [it]); // eslint-disable-line react-hooks/exhaustive-deps

  const scheme = (schemes ?? []).find((x) => x.id === schemeId) ?? null;
  const schemeList = useMemo(() => {
    const all = schemes ?? [];
    const linked = all.filter((x) => x.cabinet_id === cabId || (cab && x.name.toUpperCase().includes(cab.code.toUpperCase())));
    return [...linked, ...all.filter((x) => !linked.includes(x))].slice(0, 20);
  }, [schemes, cabId, cab]);

  const build = async () => {
    if (!cab) throw new Error("Scegli il punto");
    const [logo, photos] = await Promise.all([
      api<{ data_uri: string }>("/reports/logo"),
      sel.length ? api<{ path: string; data_uri: string }[]>("/reports/photos", { method: "POST", body: { paths: sel } }) : Promise.resolve([]),
    ]);
    return reportHtml({ cab, client: client.trim(), work: work.trim(), technician: user?.name ?? "", code, intervention: it, scheme, ribs: ribs ?? [], photos: photos.map((p) => p.data_uri), logo: logo.data_uri });
  };

  const run = async (mode: "pdf" | "wa") => {
    if (!cab) return toast("Scegli prima il punto", "error");
    setBusy(mode);
    try {
      if (Platform.OS === "web") {
        if (mode === "wa") {
          await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(reportSummary({ cab, client, work, technician: user?.name ?? "", code }))}`);
          toast("Dal browser WhatsApp riceve il riepilogo: il PDF si allega dall'app installata", "info");
        } else {
          await printHtmlWeb(await build());
        }
        return;
      }
      const { uri } = await Print.printToFileAsync({ html: await build() });
      if (!(await Sharing.isAvailableAsync())) return toast("Condivisione non disponibile", "error");
      await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: mode === "wa" ? "Invia su WhatsApp" : reportTitle(cab) });
    } catch (e) {
      toast(e instanceof Error ? e.message : "PDF non generato", "error");
    } finally {
      setBusy("");
    }
  };

  const toggle = (p: string) => setSel((x) => (x.includes(p) ? x.filter((y) => y !== p) : x.length >= 12 ? x : [...x, p]));

  return (
    <View style={s.root}>
      <ScreenHeader title="RAPPORTINO LAVORO" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        {cab ? (
          <View style={s.cabCard} testID="report-cabinet">
            <Icon name="map-marker" color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={s.cabCode}>
                {cab.type} {cab.code}
              </Text>
              <Text style={s.small}>{[cab.address, cab.city].filter(Boolean).join(", ")}</Text>
            </View>
            {!params.cabinetId ? <Button title="Cambia" variant="ghost" testID="report-change-cabinet" onPress={() => setCabId("")} /> : null}
          </View>
        ) : (
          <>
            <Field label="Cerca il punto (codice o indirizzo)" testID="report-search-input" value={q} onChangeText={setQ} autoCapitalize="characters" placeholder="NA_01/16E13" />
            {q.trim().length >= 2
              ? (search.data ?? []).map((c) => (
                  <Pressable key={c.id} style={s.cabCard} onPress={() => setCabId(c.id)} testID={`report-pick-${c.code}`}>
                    <Text style={s.cabCode}>
                      {c.type} {c.code}
                    </Text>
                    <Text style={[s.small, { flex: 1 }]} numberOfLines={1}>
                      {c.address}
                    </Text>
                  </Pressable>
                ))
              : null}
          </>
        )}

        {cab ? (
          <>
            <Field label="Committente" testID="report-client-input" value={client} onChangeText={setClient} placeholder="Es. FiberCop / Open Fiber / impresa" />
            {hist?.length ? (
              <>
                <Text style={s.lbl}>INTERVENTO</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.hs} contentContainerStyle={s.hsc}>
                  <Chip label="Nessuno" selected={!itId} onPress={() => setItId("")} testID="report-intervention-none" />
                  {hist.map((h) => (
                    <Chip key={h.id} label={`${h.kind} · ${formatDate(h.date)}`} selected={itId === h.id} onPress={() => setItId(h.id)} testID={`report-intervention-${h.id}`} />
                  ))}
                </ScrollView>
              </>
            ) : null}
            <Field label="Lavori eseguiti" testID="report-work-input" value={work} onChangeText={setWork} multiline maxLength={2000} placeholder="Descrivi giunzioni, misure e materiali" />
            <Text style={s.lbl}>RETE / CODICE COLORI</Text>
            <View style={{ marginHorizontal: -spacing.lg }}>
              <ChipRow options={COLOR_CODE_OPTIONS} value={code} onChange={setCode} testIDPrefix="report-code" />
            </View>
            <Text style={s.lbl}>SCHEMA DI GIUNZIONE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.hs} contentContainerStyle={s.hsc}>
              <Chip label={cab.splices.length ? `Giunzioni del punto (${cab.splices.length})` : "Nessuno"} selected={!schemeId} onPress={() => setSchemeId("")} testID="report-scheme-none" />
              {schemeList.map((x) => (
                <Chip key={x.id} label={x.name} selected={schemeId === x.id} onPress={() => setSchemeId(x.id)} testID={`report-scheme-${x.id}`} />
              ))}
            </ScrollView>
            <Text style={s.small}>Ribattiture ottiche incluse: {ribs?.length ? `${ribs.length} cartell${ribs.length === 1 ? "a" : "e"} di ${cab.code}` : "nessuna per questo punto"}</Text>

            <SectionTitle>FOTO ({sel.length}/12)</SectionTitle>
            {cab.photos.length ? (
              <View style={s.grid}>
                {cab.photos.map((p, i) => {
                  const on = sel.includes(p);
                  return (
                    <Pressable key={p} onPress={() => toggle(p)} style={[s.ph, on && { borderColor: colors.brandPrimary }]} testID={`report-photo-${i}`}>
                      <AuthImage path={p} style={s.phImg} />
                      <View style={[s.check, on && { backgroundColor: colors.brandPrimary }]}>{on ? <Icon name="check" size={16} color={colors.onBrandPrimary} /> : null}</View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={s.small}>Nessuna foto nella scheda: scattale con Foto GPS per includerle.</Text>
            )}

            <Button title="Crea PDF" icon="file-pdf-box" loading={busy === "pdf"} disabled={!!busy} testID="report-pdf-button" onPress={() => run("pdf")} />
            <Button title="Condividi su WhatsApp" icon="whatsapp" variant="secondary" loading={busy === "wa"} disabled={!!busy} testID="report-whatsapp-button" onPress={() => run("wa")} />
          </>
        ) : null}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  cabCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, minHeight: 56 },
  cabCode: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
  small: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 1 },
  hs: { marginHorizontal: -spacing.lg, flexGrow: 0, height: 56 },
  hsc: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  ph: { width: "31%", aspectRatio: 1, borderRadius: radius.md, overflow: "hidden", borderWidth: 2, borderColor: c.border },
  phImg: { width: "100%", height: "100%" },
  check: { position: "absolute", top: 4, right: 4, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
}));
