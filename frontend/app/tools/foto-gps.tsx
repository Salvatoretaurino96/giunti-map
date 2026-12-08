import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as MediaLibrary from "expo-media-library/legacy";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Linking, Platform, ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, API_URL, fileUrl, getToken } from "@/src/api";
import { useAuth } from "@/src/auth";
import AuthImage from "@/src/components/AuthImage";
import PermissionSheet from "@/src/components/PermissionSheet";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, Chip, Field, Icon } from "@/src/components/ui";
import { usePermissionFlow } from "@/src/hooks/usePermissionFlow";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { uploadForm } from "@/src/utils/upload";

type Near = { id: string; code: string; type: string; ring: string; distance_m: number };
type Shot = { asset: ImagePicker.ImagePickerAsset; lat: number; lng: number; takenAt: string };

const pad = (n: number) => String(n).padStart(2, "0");
const stampDate = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}   ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dist = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

export default function FotoGps() {
  const { cabinetId } = useLocalSearchParams<{ cabinetId?: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [shot, setShot] = useState<Shot | null>(null);
  const [near, setNear] = useState<Near[]>([]);
  const [selId, setSelId] = useState<string>("");
  const [address, setAddress] = useState("");
  const [phase, setPhase] = useState<"idle" | "locating" | "saving">("idle");
  const [result, setResult] = useState<{ path: string; cabinet_id: string | null; savedToGallery: boolean } | null>(null);

  const loc = usePermissionFlow(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);
  const cam = usePermissionFlow(ImagePicker.getCameraPermissionsAsync, ImagePicker.requestCameraPermissionsAsync);
  const gal = usePermissionFlow(
    () => MediaLibrary.getPermissionsAsync(true),
    () => MediaLibrary.requestPermissionsAsync(true),
  );

  const afterPhoto = useCallback(
    async (asset: ImagePicker.ImagePickerAsset, lat: number, lng: number) => {
      setShot({ asset, lat, lng, takenAt: stampDate(new Date()) });
      setResult(null);
      try {
        const list = await api<Near[]>(`/cabinets/nearest?lat=${lat}&lng=${lng}&type=PFS&limit=5`);
        let all = list;
        if (cabinetId && !list.find((x) => x.id === cabinetId)) {
          const c = await api<{ id: string; code: string; type: string; ring: string; lat: number; lng: number }>(`/cabinets/${cabinetId}`);
          all = [{ id: c.id, code: c.code, type: c.type, ring: c.ring, distance_m: Math.round(Math.hypot((c.lat - lat) * 111000, (c.lng - lng) * 84000)) }, ...list];
        }
        setNear(all);
        setSelId(cabinetId || all[0]?.id || "");
      } catch {
        setNear([]);
      }
      let addr = "";
      if (Platform.OS !== "web") {
        try {
          const g = (await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }))[0];
          if (g) addr = [[g.street, g.streetNumber].filter(Boolean).join(" "), [g.postalCode, g.city, g.region && g.subregion ? `(${g.subregion})` : ""].filter(Boolean).join(" ")].filter(Boolean).join(", ");
        } catch {}
      }
      if (!addr) {
        try {
          addr = (await api<{ address: string }>(`/geocode/reverse?lat=${lat}&lng=${lng}`)).address;
        } catch {}
      }
      setAddress(addr);
    },
    [cabinetId],
  );

  const take = useCallback(async () => {
    setPhase("locating");
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const r =
        Platform.OS === "web"
          ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 })
          : await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.85 });
      if (!r.canceled && r.assets[0]) await afterPhoto(r.assets[0], pos.coords.latitude, pos.coords.longitude);
    } catch {
      toast("Posizione GPS non disponibile: attiva la localizzazione", "error");
    } finally {
      setPhase("idle");
    }
  }, [afterPhoto, toast]);

  const start = () => loc.run(() => (Platform.OS === "web" ? take() : cam.run(take)));

  const saveToGallery = async (path: string) => {
    if (Platform.OS === "web") {
      Linking.openURL(`${fileUrl(path)}?token=${encodeURIComponent(getToken() ?? "")}`);
      return true;
    }
    const target = `${FileSystem.cacheDirectory}foto-gps-${Date.now()}.jpg`;
    const dl = await FileSystem.downloadAsync(fileUrl(path), target, { headers: { Authorization: `Bearer ${getToken()}` } });
    await MediaLibrary.saveToLibraryAsync(dl.uri);
    return true;
  };

  const save = async () => {
    if (!shot) return;
    setPhase("saving");
    try {
      const res = await uploadForm(`${API_URL}/photos/gps`, {
        headers: { Authorization: `Bearer ${getToken()}` },
        fields: { lat: String(shot.lat), lng: String(shot.lng), address: address.trim(), taken_at: shot.takenAt, cabinet_id: selId },
        files: { file: { uri: shot.asset.uri, name: shot.asset.fileName ?? "foto.jpg", mimeType: shot.asset.mimeType ?? "image/jpeg" } },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Salvataggio non riuscito");
      if (body.cabinet_id) {
        qc.invalidateQueries({ queryKey: ["cabinet", body.cabinet_id] });
        qc.invalidateQueries({ queryKey: ["cabinets"] });
      }
      setResult({ path: body.path, cabinet_id: body.cabinet_id, savedToGallery: false });
      if (Platform.OS === "web") return; // web: user downloads via the "Scarica foto" button (no gallery)
      gal.run(async () => {
        try {
          await saveToGallery(body.path);
          setResult((r) => (r ? { ...r, savedToGallery: true } : r));
          toast(Platform.OS === "web" ? "Foto aperta: salvala dal browser" : "Foto salvata in galleria", "success");
        } catch {
          toast("Salvataggio in galleria non riuscito", "error");
        }
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setPhase("idle");
    }
  };

  const sel = near.find((n) => n.id === selId);
  const line1 = sel ? `${sel.type} ${sel.code}${sel.ring ? ` - Anello ${sel.ring}` : ""}` : "Nessun punto associato";

  return (
    <View style={s.root}>
      <ScreenHeader title="FOTO GPS" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        {result ? (
          <>
            <AuthImage path={result.path} style={s.final} contentFit="contain" testID="foto-gps-result-image" />
            <View style={s.ok} testID="foto-gps-done">
              <Icon name="check-circle" color={colors.success} />
              <Text style={s.okTxt}>
                Foto timbrata salvata{result.cabinet_id ? " nella scheda del punto" : ""}
                {result.savedToGallery ? (Platform.OS === "web" ? " e aperta per il download" : " e in galleria") : ""}
              </Text>
            </View>
            {!result.savedToGallery ? (
              <Button
                title={Platform.OS === "web" ? "Scarica foto" : "Salva in galleria"}
                icon="download"
                variant="secondary"
                testID="foto-gps-gallery-button"
                onPress={() => {
                  const go = async () => {
                    try {
                      await saveToGallery(result.path);
                      setResult({ ...result, savedToGallery: true });
                      if (Platform.OS !== "web") toast("Foto salvata in galleria", "success");
                    } catch {
                      toast("Salvataggio in galleria non riuscito", "error");
                    }
                  };
                  if (Platform.OS === "web") go();
                  else gal.run(go);
                }}
              />
            ) : null}
            {result.cabinet_id ? <Button title="Apri scheda punto" icon="chevron-right" variant="secondary" testID="foto-gps-open-cabinet" onPress={() => router.push(`/cabinet/${result.cabinet_id}`)} /> : null}
            <Button title="Nuova foto GPS" icon="camera-plus" testID="foto-gps-new-button" onPress={() => (setShot(null), setResult(null))} />
          </>
        ) : shot ? (
          <>
            <View style={s.preview} testID="foto-gps-preview">
              <Image source={{ uri: shot.asset.uri }} style={s.previewImg} contentFit="cover" />
              <View style={s.stampRow} pointerEvents="none">
                <View style={s.stamp}>
                  {[line1, address || "Indirizzo non disponibile", `Lat ${shot.lat.toFixed(6)}   Lng ${shot.lng.toFixed(6)}`, shot.takenAt, `Tecnico: ${user?.name ?? ""}`].map((t, i) => (
                    <Text key={i} style={s.stampTxt} numberOfLines={1}>
                      {t}
                    </Text>
                  ))}
                </View>
                <View style={s.logoBox}>
                  <Image source={require("../../assets/images/cogepa-logo.png")} style={s.logo} contentFit="contain" />
                </View>
              </View>
            </View>
            <Text style={s.lbl}>PFS PIÙ VICINO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.lg, flexGrow: 0, height: 56 }} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center" }}>
              {near.map((n) => (
                <Chip key={n.id} label={`${n.code} · ${dist(n.distance_m)}`} selected={selId === n.id} onPress={() => setSelId(n.id)} testID={`foto-gps-near-${n.code}`} />
              ))}
              <Chip label="Nessuno" selected={!selId} onPress={() => setSelId("")} testID="foto-gps-near-none" />
            </ScrollView>
            {sel && sel.distance_m > 500 ? (
              <Text style={s.warn} testID="foto-gps-far-warning">
                Attenzione: {sel.code} è a {dist(sel.distance_m)} dalla posizione della foto
              </Text>
            ) : null}
            <Field label="Indirizzo" testID="foto-gps-address-input" value={address} onChangeText={setAddress} placeholder="Via, CAP, Comune (PR)" />
            <Button title="Applica timbro e salva" icon="stamper" loading={phase === "saving"} testID="foto-gps-save-button" onPress={save} />
            <Button title="Rifai foto" variant="ghost" disabled={phase === "saving"} testID="foto-gps-retake-button" onPress={start} />
          </>
        ) : (
          <View style={s.empty}>
            <Icon name="camera-marker" size={56} color={colors.brandPrimary} />
            <Text style={s.h}>FOTO CON TIMBRO GPS</Text>
            <Text style={s.p}>Sulla foto compaiono PFS più vicino e anello, indirizzo, coordinate, data e ora, il tuo nome e il logo COGEPA. La foto va in galleria e nella scheda del punto.</Text>
            <Button title={phase === "locating" ? "Rilevo la posizione..." : "Scatta foto GPS"} icon="camera" loading={phase === "locating"} testID="foto-gps-take-button" onPress={start} style={{ alignSelf: "stretch" }} />
            {phase === "locating" ? <ActivityIndicator color={colors.brandPrimary} /> : null}
          </View>
        )}
      </KeyboardAwareScrollView>
      <PermissionSheet visible={loc.sheet.visible} blocked={loc.sheet.blocked} icon="crosshairs-gps" title="POSIZIONE" message="Serve per scrivere coordinate, indirizzo e PFS più vicino sulla foto." onContinue={loc.onContinue} onClose={loc.onClose} />
      <PermissionSheet visible={cam.sheet.visible} blocked={cam.sheet.blocked} icon="camera" title="FOTOCAMERA" message="Fotografa armadi e giunzioni con il timbro GPS." onContinue={cam.onContinue} onClose={cam.onClose} />
      <PermissionSheet visible={gal.sheet.visible} blocked={gal.sheet.blocked} icon="image-multiple" title="GALLERIA" message="Salva la foto timbrata nella galleria del telefono." onContinue={gal.onContinue} onClose={gal.onClose} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  empty: { alignItems: "center", gap: spacing.md, paddingTop: spacing.xxl },
  h: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface, letterSpacing: 1 },
  p: { fontFamily: fonts.regular, fontSize: 14, color: c.onSurfaceTertiary, textAlign: "center", lineHeight: 20 },
  preview: { borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surfaceTertiary, aspectRatio: 3 / 4 },
  previewImg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  // stamp preview mirrors the server-side burn-in: dark box with white text + white logo box
  stampRow: { position: "absolute", left: 8, right: 8, bottom: 8, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  stamp: { flex: 1, backgroundColor: "rgba(16,16,16,0.69)", borderRadius: 8, padding: 8 },
  stampTxt: { fontFamily: fonts.medium, fontSize: 12, color: "#FFFFFF", lineHeight: 16 },
  logoBox: { width: 84, backgroundColor: "#FFFFFF", borderRadius: 8, padding: 6 },
  logo: { width: 72, height: 36 },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 0.8 },
  final: { width: "100%", aspectRatio: 3 / 4, borderRadius: radius.lg, backgroundColor: c.surfaceTertiary },
  warn: { fontFamily: fonts.semibold, fontSize: 13, color: c.warning },
  ok: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  okTxt: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.onSurface },
}));
