import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import { Linking, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, formatDate, Proposal, TYPE_COLOR } from "@/src/api";
import AuthImage from "@/src/components/AuthImage";
import FiberMap from "@/src/components/FiberMap";
import { FiberMapHandle, MapMarker } from "@/src/components/map-html";
import ProposalStatus from "@/src/components/ProposalStatus";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, Field, Loading, SectionTitle, StateView } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return Math.round(6371000 * 2 * Math.asin(Math.sqrt(h)));
}

export default function ProposalReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const mapRef = useRef<FiberMapHandle>(null);
  const flown = useRef(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "approve" | "reject">("");
  const { data: p, isLoading, isError } = useQuery({ queryKey: ["proposal", id], queryFn: () => api<Proposal>(`/proposals/${id}`) });

  const markers = useMemo<MapMarker[]>(() => {
    if (!p) return [];
    const m: MapMarker[] = [{ id: "new", lat: p.lat, lng: p.lng, color: colors.brandPrimary, short: "NUOVA" }];
    if (p.original) m.push({ id: "old", lat: p.original.lat, lng: p.original.lng, color: TYPE_COLOR[p.type] ?? colors.info, short: "ATTUALE" });
    return m;
  }, [p, colors]);

  if (isLoading) return <Loading />;
  if (isError || !p) return <StateView icon="alert" title="Proposta non trovata" />;

  const decide = async (action: "approve" | "reject") => {
    setBusy(action);
    try {
      const r = await api<Proposal & { cabinet_id?: string }>(`/admin/proposals/${p.id}/${action}`, { method: "POST", body: { note: note.trim() } });
      qc.setQueryData(["proposal", id], r);
      qc.invalidateQueries({ queryKey: ["proposals"] });
      qc.invalidateQueries({ queryKey: ["admin-counts"] });
      qc.invalidateQueries({ queryKey: ["cabinets"] });
      if (r.cabinet_id) qc.invalidateQueries({ queryKey: ["cabinet", r.cabinet_id] });
      toast(action === "approve" ? "Proposta approvata: punto aggiornato sulla mappa" : "Proposta rifiutata", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy("");
    }
  };

  const moved = p.original ? meters(p.original, p) : null;
  const rows: [string, string, string | undefined][] = [
    ["Codice", p.code, p.original?.code],
    ["Tipo", p.type, p.original?.type],
    ["Operatore", p.operator, p.original?.operator],
    ["Indirizzo", p.address, p.original?.address],
    ["Comune", p.city, p.original?.city],
    ["Anello", p.ring, p.original?.ring],
    ["Coordinate", `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`, p.original ? `${p.original.lat.toFixed(6)}, ${p.original.lng.toFixed(6)}` : undefined],
  ];

  return (
    <View style={s.root}>
      <ScreenHeader title={`${p.type} ${p.code}`} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={s.head}>
          <ProposalStatus status={p.status} />
          <Text style={s.sub}>
            {p.kind === "new" ? "Nuovo punto" : "Correzione"} · {p.created_by_name} · {formatDate(p.created_at)}
          </Text>
        </View>
        <View style={s.map} testID="proposal-map">
          <FiberMap
            ref={mapRef}
            markers={markers}
            clusters={[]}
            onSelect={() => {}}
            onBounds={() => {
              if (flown.current) return;
              flown.current = true;
              mapRef.current?.send({ cmd: "fly", lat: p.lat, lng: p.lng, z: 17 });
            }}
          />
        </View>
        <Text style={s.legend}>
          Rosso = posizione proposta{p.original ? " · Altro colore = posizione attuale" : ""}
          {moved !== null ? ` · Spostamento ${moved} m` : ""}
          {p.accuracy_m ? ` · Precisione GPS ±${Math.round(p.accuracy_m)} m` : ""}
        </Text>
        <Button title="Apri in Google Maps" icon="google-maps" variant="secondary" testID="proposal-open-maps" onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`)} />

        <SectionTitle>DATI</SectionTitle>
        <View style={s.table}>
          {rows.map(([l, v, old]) => (
            <View key={l} style={s.tr}>
              <Text style={s.tl}>{l}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.tv}>{v || "–"}</Text>
                {old !== undefined && old !== v ? <Text style={s.old}>Prima: {old || "–"}</Text> : null}
              </View>
            </View>
          ))}
        </View>
        {p.notes ? (
          <>
            <SectionTitle>NOTE</SectionTitle>
            <Text style={s.notes}>{p.notes}</Text>
          </>
        ) : null}

        <SectionTitle>FOTO ({p.photos.length})</SectionTitle>
        {p.photos.length ? (
          p.photos.map((ph, i) => <AuthImage key={ph} path={ph} style={s.photo} contentFit="contain" testID={`proposal-photo-${i}`} />)
        ) : (
          <Text style={s.sub}>Nessuna foto allegata</Text>
        )}

        {p.status === "pending" ? (
          <>
            <Field label="Nota per il collega (facoltativa)" testID="proposal-review-note" value={note} onChangeText={setNote} placeholder="Es. posizione verificata" multiline maxLength={300} />
            <View style={s.actions}>
              <Button title="Rifiuta" variant="ghost" style={{ flex: 1 }} loading={busy === "reject"} disabled={!!busy} testID="proposal-reject-button" onPress={() => decide("reject")} />
              <Button title="Approva" icon="check" style={{ flex: 1 }} loading={busy === "approve"} disabled={!!busy} testID="proposal-approve-button" onPress={() => decide("approve")} />
            </View>
          </>
        ) : (
          <View style={s.reviewed} testID="proposal-reviewed">
            <Text style={s.tv}>
              {p.status === "approved" ? "Approvata" : "Rifiutata"} da {p.reviewed_by_name} · {formatDate(p.reviewed_at)}
            </Text>
            {p.review_note ? <Text style={s.sub}>{p.review_note}</Text> : null}
            {p.status === "approved" && p.cabinet_id ? (
              <Button title="Apri scheda punto" icon="chevron-right" variant="secondary" testID="proposal-open-cabinet" onPress={() => router.push(`/cabinet/${p.cabinet_id}`)} />
            ) : null}
          </View>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  head: { gap: spacing.xs },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  map: { height: 280, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: c.border },
  legend: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceSecondary },
  table: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: spacing.sm },
  tr: { flexDirection: "row", gap: spacing.md },
  tl: { width: 96, fontFamily: fonts.medium, fontSize: 13, color: c.onSurfaceTertiary },
  tv: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
  old: { fontFamily: fonts.regular, fontSize: 12, color: c.warning },
  notes: { fontFamily: fonts.regular, fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  actions: { flexDirection: "row", gap: spacing.sm },
  reviewed: { gap: spacing.sm, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: c.border },
}));
