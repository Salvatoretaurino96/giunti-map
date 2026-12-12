import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, API_URL, Cabinet, getToken, statusLabel, TYPE_COLOR, TYPE_LABEL } from "@/src/api";
import { useAuth } from "@/src/auth";
import AuthImage from "@/src/components/AuthImage";
import FiberDot from "@/src/components/FiberDot";
import InterventionCard from "@/src/components/InterventionCard";
import PermissionSheet from "@/src/components/PermissionSheet";
import { useToast } from "@/src/components/toast";
import { Badge, Button, ChipRow, Icon, IconButton, Loading, SectionTitle, StateView, StatusBadge } from "@/src/components/ui";
import { TIA598 } from "@/src/fiber";
import { usePermissionFlow } from "@/src/hooks/usePermissionFlow";
import { useCabinet, useInterventions, useRibattiture } from "@/src/queries";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { uploadForm } from "@/src/utils/upload";

const HERO = "https://images.unsplash.com/photo-1760444748531-a0be94f835c0?crop=entropy&cs=srgb&fm=jpg&q=70&w=1200";
type Tab = "info" | "schemi" | "foto" | "storico";

export default function CabinetDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: cab, isLoading, isError } = useCabinet(id);
  const { data: hist } = useInterventions({ cabinet_id: id });
  const { data: ribs } = useRibattiture(cab?.code);
  const [tab, setTab] = useState<Tab>("info");
  const [uploading, setUploading] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [armSplice, setArmSplice] = useState<string | null>(null);

  const cam = usePermissionFlow(ImagePicker.getCameraPermissionsAsync, ImagePicker.requestCameraPermissionsAsync);

  const setCab = (c: Cabinet) => {
    qc.setQueryData(["cabinet", id], c);
    qc.invalidateQueries({ queryKey: ["cabinets"] });
  };

  const upload = async (asset: ImagePicker.ImagePickerAsset) => {
    setUploading(true);
    try {
      const res = await uploadForm(`${API_URL}/cabinets/${id}/photos`, {
        headers: { Authorization: `Bearer ${getToken()}` },
        files: { file: { uri: asset.uri, name: asset.fileName ?? "foto.jpg", mimeType: asset.mimeType ?? "image/jpeg" } },
      });
      if (!res.ok) {
        const t = await res.text();
        let msg = "Caricamento non riuscito";
        try {
          msg = JSON.parse(t).detail ?? msg;
        } catch {}
        throw new Error(msg);
      }
      setCab((await res.json()) as Cabinet);
      toast("Foto caricata", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setUploading(false);
    }
  };

  const pickGallery = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (!r.canceled && r.assets[0]) upload(r.assets[0]);
  };
  const takePhoto = async () => {
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 });
    if (!r.canceled && r.assets[0]) upload(r.assets[0]);
  };

  const removeSplice = async (sid: string) => {
    try {
      setCab(await api<Cabinet>(`/cabinets/${id}/splices/${sid}`, { method: "DELETE" }));
      toast("Giunzione rimossa", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    }
  };

  const deleteCab = async () => {
    try {
      await api(`/cabinets/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["cabinets"] });
      qc.invalidateQueries({ queryKey: ["interventions"] });
      toast("Armadio eliminato", "success");
      router.back();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    }
  };

  if (isLoading) return <View style={s.root}><Loading /></View>;
  if (isError || !cab)
    return (
      <View style={[s.root, { paddingTop: insets.top }]}>
        <StateView icon="alert-circle" title="Armadio non trovato" testID="cabinet-error" action={<Button title="Indietro" variant="secondary" onPress={() => router.back()} testID="cabinet-error-back" />} />
      </View>
    );

  const navigate = () => {
    const url = Platform.select({
      ios: `maps://?daddr=${cab.lat},${cab.lng}`,
      android: `google.navigation:q=${cab.lat},${cab.lng}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${cab.lat},${cab.lng}`,
    });
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${cab.lat},${cab.lng}`));
  };

  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} stickyHeaderIndices={[1]}>
        <View style={s.hero}>
          {cab.photos[0] ? <AuthImage path={cab.photos[0]} style={s.heroImg} testID="cabinet-hero-image" /> : <Image source={{ uri: HERO }} style={s.heroImg} contentFit="cover" />}
          <LinearGradient colors={["rgba(16,16,16,0.5)", "rgba(16,16,16,0)", colors.surface]} style={s.heroImg} />
          <View style={[s.heroTop, { paddingTop: insets.top + spacing.xs }]}>
            <IconButton icon="arrow-left" testID="cabinet-back-button" filled onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/armadi"))} />
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <IconButton icon="pencil" testID="cabinet-edit-button" filled onPress={() => router.push({ pathname: "/cabinet/form", params: { id: cab.id } })} />
              {cab.created_by === user?.id ? <IconButton icon="delete-outline" testID="cabinet-delete-button" filled onPress={() => setConfirmDel(true)} /> : null}
            </View>
          </View>
          <View style={s.heroBottom}>
            <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
              <Badge label={cab.type} color={TYPE_COLOR[cab.type]} textColor="#101010" />
              <Badge label={cab.operator.toUpperCase()} color={colors.surfaceTertiary} textColor={colors.onSurface} />
              <StatusBadge status={cab.status} />
              {cab.source ? <Badge label={`FONTE: ${cab.source.toUpperCase()}`} color={colors.surfaceInverse} textColor={colors.onSurfaceInverse} /> : null}
            </View>
            <Text style={s.code} testID="cabinet-code">
              {cab.code}
            </Text>
            <Text style={s.typeLbl}>{TYPE_LABEL[cab.type]}</Text>
          </View>
        </View>

        <View style={s.tabsWrap}>
          <ChipRow
            options={[
              { key: "info", label: "Info" },
              { key: "schemi", label: `Schemi (${cab.splices.length})` },
              { key: "foto", label: `Foto (${cab.photos.length})` },
              { key: "storico", label: `Storico (${hist?.length ?? 0})` },
            ]}
            value={tab}
            onChange={setTab}
            testIDPrefix="cabinet-tab"
          />
        </View>

        {confirmDel ? (
          <View style={s.confirm} testID="cabinet-delete-confirm">
            <Text style={s.confirmText}>Eliminare definitivamente {cab.code} e il suo storico?</Text>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button title="Annulla" variant="secondary" style={{ flex: 1 }} onPress={() => setConfirmDel(false)} testID="cabinet-delete-cancel" />
              <Button title="Elimina" style={{ flex: 1 }} onPress={deleteCab} testID="cabinet-delete-confirm-button" />
            </View>
          </View>
        ) : null}

        <Animated.View key={tab} entering={FadeIn.duration(200)} style={s.body}>
          {tab === "info" ? (
            <>
              <Pressable style={s.addrCard} onPress={navigate} testID="cabinet-navigate-button">
                <Icon name="map-marker" color={colors.brandPrimary} size={26} />
                <View style={{ flex: 1 }}>
                  <Text style={s.addr}>{cab.address}</Text>
                  <Text style={s.small}>
                    {[cab.city !== cab.address ? cab.city : "", cab.region, cab.ring ? `Anello ${cab.ring}` : ""].filter(Boolean).join(" · ")} · {cab.lat.toFixed(5)}, {cab.lng.toFixed(5)}
                  </Text>
                </View>
                <View style={s.navBtn}>
                  <Icon name="navigation-variant" color={colors.onBrandPrimary} />
                </View>
              </Pressable>
              <Button
                title="Proponi correzione posizione"
                icon="map-marker-radius"
                variant="secondary"
                testID="cabinet-propose-fix-button"
                onPress={() => router.push({ pathname: "/tools/proponi", params: { cabinetId: cab.id } })}
              />
              <View style={s.specGrid}>
                <Spec label="Fibre" value={`${cab.fiber_count}`} />
                <Spec label="Tubetti" value={`${cab.tubes}`} />
                <Spec label="Giunzioni" value={`${cab.splices.length}`} />
                <Spec label="Stato" value={statusLabel(cab.status)} small />
              </View>
              {ribs?.length ? (
                <>
                  <SectionTitle>RIBATTITURE OTTICI</SectionTitle>
                  {ribs.map((r) => (
                    <Pressable
                      key={r.id}
                      style={s.addrCard}
                      testID={`cabinet-ribattitura-${r.splitter}`}
                      onPress={() => router.push({ pathname: "/tools/ribattiture", params: { pfs: r.pfs_code, splitter: r.splitter } })}
                    >
                      <Icon name="folder-network" color={colors.brandPrimary} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.addr}>{r.splitter || "Splitter"}</Text>
                        <Text style={s.small}>{r.ottici.filter((o) => o.permuta).length} ottici compilati</Text>
                      </View>
                      <Icon name="chevron-right" color={colors.muted} />
                    </Pressable>
                  ))}
                </>
              ) : null}
              <SectionTitle>CAVI</SectionTitle>
              <Row icon="arrow-right-bold-circle" label="Cavo ingresso" value={cab.cable_in || "—"} />
              <Row icon="arrow-left-bold-circle" label="Cavo uscita" value={cab.cable_out || "—"} />
              <SectionTitle>ACCESSO E NOTE</SectionTitle>
              <Row icon="key-variant" label="Accesso" value={cab.access_notes || "—"} />
              <Row icon="note-text" label="Note" value={cab.notes || "—"} />
              <Text style={s.footer}>Inserito da {cab.created_by_name}</Text>
              <Button title="Registra intervento" icon="clipboard-plus" testID="cabinet-add-intervention-button" onPress={() => router.push({ pathname: "/intervention/new", params: { cabinetId: cab.id } })} />
            </>
          ) : null}

          {tab === "schemi" ? (
            <>
              <View style={s.legend} testID="tia598-legend">
                <Text style={s.legendTitle}>CODICE COLORI TIA-598</Text>
                <View style={s.legendGrid}>
                  {TIA598.map((c) => (
                    <View key={c.n} style={s.legendItem}>
                      <FiberDot n={c.n} size={24} />
                      <Text style={s.legendName}>{c.name}</Text>
                    </View>
                  ))}
                </View>
              </View>
              <View style={s.spliceHead}>
                <Text style={[s.colHead, { flex: 1 }]}>INGRESSO</Text>
                <View style={{ width: 24 }} />
                <Text style={[s.colHead, { flex: 1 }]}>USCITA</Text>
                <Text style={[s.colHead, { width: 56, textAlign: "right" }]}>dB</Text>
                <View style={{ width: 44 }} />
              </View>
              {cab.splices.length === 0 ? <StateView icon="connection" title="Nessuna giunzione registrata" subtitle="Aggiungi lo schema fibra per fibra." testID="splices-empty" /> : null}
              {cab.splices.map((sp) => (
                <View key={sp.id} style={s.spliceRow} testID={`splice-row-${sp.id}`}>
                  <View style={s.pair}>
                    <FiberDot n={sp.in_tube} kind="tube" />
                    <FiberDot n={sp.in_fiber} />
                  </View>
                  <View style={s.line}>
                    <View style={s.lineInner} />
                  </View>
                  <View style={s.pair}>
                    <FiberDot n={sp.out_tube} kind="tube" />
                    <FiberDot n={sp.out_fiber} />
                  </View>
                  <Text style={s.loss}>{sp.loss_db != null ? sp.loss_db.toFixed(2) : "—"}</Text>
                  <Pressable
                    hitSlop={6}
                    style={[s.rm, armSplice === sp.id && { backgroundColor: colors.brandPrimary }]}
                    onPress={() => (armSplice === sp.id ? (setArmSplice(null), removeSplice(sp.id)) : (setArmSplice(sp.id), setTimeout(() => setArmSplice(null), 3000)))}
                    testID={`splice-delete-${sp.id}`}
                  >
                    <Icon name={armSplice === sp.id ? "check" : "close"} size={18} color={armSplice === sp.id ? colors.onBrandPrimary : colors.muted} />
                  </Pressable>
                </View>
              ))}
              <Text style={s.small}>Quadrato = tubetto · Cerchio = fibra · Righina nera = tubetti 13-24</Text>
              <Button title="Aggiungi giunzione" icon="plus" testID="cabinet-add-splice-button" onPress={() => router.push({ pathname: "/cabinet/splice", params: { id: cab.id } })} />
            </>
          ) : null}

          {tab === "foto" ? (
            <>
              <Button title="Foto GPS con timbro" icon="camera-marker" testID="cabinet-gps-photo-button" onPress={() => router.push({ pathname: "/tools/foto-gps", params: { cabinetId: cab.id } })} />
              <Button title="Rapportino lavoro PDF" icon="file-document-outline" variant="secondary" testID="cabinet-report-button" onPress={() => router.push({ pathname: "/tools/rapportino", params: { cabinetId: cab.id } })} />
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <Button title="Scatta" icon="camera-plus" style={{ flex: 1 }} loading={uploading} testID="cabinet-take-photo-button" onPress={() => (Platform.OS === "web" ? pickGallery() : cam.run(takePhoto))} />
                <Button title="Galleria" icon="image-plus" variant="secondary" style={{ flex: 1 }} disabled={uploading} testID="cabinet-pick-photo-button" onPress={pickGallery} />
              </View>
              {uploading ? (
                <View style={s.upl}>
                  <ActivityIndicator color={colors.brandPrimary} />
                  <Text style={s.small}>Caricamento in corso...</Text>
                </View>
              ) : null}
              {cab.photos.length === 0 ? <StateView icon="camera-off" title="Nessuna foto" subtitle="Fotografa l'armadio, i cassetti e le giunzioni per la squadra." testID="photos-empty" /> : null}
              <View style={s.photoGrid}>
                {cab.photos.map((p, i) => (
                  <AuthImage key={p} path={p} style={s.photo} testID={`cabinet-photo-${i}`} />
                ))}
              </View>
            </>
          ) : null}

          {tab === "storico" ? (
            <>
              {(hist ?? []).length === 0 ? <StateView icon="history" title="Nessun intervento" testID="history-empty" /> : null}
              {(hist ?? []).map((h) => (
                <InterventionCard key={h.id} item={h} mine={h.user_id === user?.id} />
              ))}
              <Button title="Registra intervento" icon="clipboard-plus" testID="history-add-intervention-button" onPress={() => router.push({ pathname: "/intervention/new", params: { cabinetId: cab.id } })} />
            </>
          ) : null}
        </Animated.View>
      </ScrollView>
      <PermissionSheet
        visible={cam.sheet.visible}
        blocked={cam.sheet.blocked}
        icon="camera"
        title="FOTOCAMERA"
        message="Fotografa armadi e giunzioni per documentare il lavoro."
        onContinue={cam.onContinue}
        onClose={cam.onClose}
      />
    </View>
  );

  function Spec({ label, value, small }: { label: string; value: string; small?: boolean }) {
    return (
      <View style={s.spec}>
        <Text style={s.specLabel}>{label}</Text>
        <Text style={[s.specValue, small && { fontSize: 20 }]}>{value}</Text>
      </View>
    );
  }
  function Row({ icon, label, value }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; value: string }) {
    return (
      <View style={s.row}>
        <Icon name={icon} size={20} color={colors.muted} />
        <View style={{ flex: 1 }}>
          <Text style={s.specLabel}>{label}</Text>
          <Text style={s.rowValue}>{value}</Text>
        </View>
      </View>
    );
  }
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { height: 300 },
  heroImg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  heroTop: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: spacing.md },
  heroBottom: { position: "absolute", left: spacing.lg, right: spacing.lg, bottom: spacing.md, gap: spacing.xs },
  code: { fontFamily: fonts.display, fontSize: 52, color: c.onSurface, letterSpacing: 1.5, lineHeight: 54 },
  typeLbl: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurfaceTertiary },
  tabsWrap: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  body: { padding: spacing.lg, gap: spacing.md },
  addrCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  navBtn: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  addr: { fontFamily: fonts.semibold, fontSize: 16, color: c.onSurface },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  specGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  spec: { flexBasis: "47%", flexGrow: 1, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  specLabel: { fontFamily: fonts.medium, fontSize: 11, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 0.8 },
  specValue: { fontFamily: fonts.display, fontSize: 32, color: c.onSurface },
  row: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.divider },
  rowValue: { fontFamily: fonts.regular, fontSize: 15, color: c.onSurfaceSecondary, marginTop: 2 },
  footer: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginVertical: spacing.sm },
  legend: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: spacing.sm },
  legendTitle: { fontFamily: fonts.semibold, fontSize: 11, color: c.onSurfaceTertiary, letterSpacing: 1 },
  legendGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.sm },
  legendItem: { width: "33.33%", flexDirection: "row", alignItems: "center", gap: 6 },
  legendName: { fontFamily: fonts.regular, fontSize: 12, color: c.onSurfaceSecondary },
  spliceHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, gap: spacing.sm },
  colHead: { fontFamily: fonts.semibold, fontSize: 11, color: c.muted, letterSpacing: 1 },
  spliceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingLeft: spacing.md, minHeight: 52 },
  pair: { flex: 1, flexDirection: "row", gap: 6 },
  line: { width: 24, alignItems: "center" },
  lineInner: { width: 24, height: 2, backgroundColor: c.brandPrimary },
  loss: { width: 56, textAlign: "right", fontFamily: fonts.semibold, fontSize: 14, color: c.onSurface },
  rm: { width: 44, height: 50, borderTopRightRadius: radius.md, borderBottomRightRadius: radius.md, alignItems: "center", justifyContent: "center" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photo: { width: "48.5%", aspectRatio: 1, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  upl: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  confirm: { margin: spacing.lg, marginBottom: 0, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: c.brandTertiary, gap: spacing.md },
  confirmText: { fontFamily: fonts.medium, fontSize: 15, color: c.onBrandTertiary },
}));
