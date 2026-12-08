import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, API_URL, Cabinet, CABINET_TYPES, CabinetType, formatDate, getToken, Operator, OPERATORS, Proposal, TYPE_COLOR } from "@/src/api";
import PermissionSheet from "@/src/components/PermissionSheet";
import ProposalStatus from "@/src/components/ProposalStatus";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, Field, Icon, SectionTitle } from "@/src/components/ui";
import { usePermissionFlow } from "@/src/hooks/usePermissionFlow";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { uploadForm } from "@/src/utils/upload";

type Pic = { uri: string; name: string; mimeType: string };
const EMPTY = { code: "", type: "PFS" as CabinetType, operator: "Non indicato" as Operator, address: "", city: "", ring: "", lat: "", lng: "", notes: "" };

export default function ProponiPosizione() {
  const { cabinetId } = useLocalSearchParams<{ cabinetId?: string }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState(EMPTY);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [pics, setPics] = useState<Pic[]>([]);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const loc = usePermissionFlow(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);
  const cam = usePermissionFlow(ImagePicker.getCameraPermissionsAsync, ImagePicker.requestCameraPermissionsAsync);
  const set = (k: keyof typeof EMPTY) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const { data: cab } = useQuery({ queryKey: ["cabinet", cabinetId], queryFn: () => api<Cabinet>(`/cabinets/${cabinetId}`), enabled: !!cabinetId });
  const mine = useQuery({ queryKey: ["proposals", "mine"], queryFn: () => api<Proposal[]>("/proposals?mine=true") });

  useEffect(() => {
    if (cab)
      setF({ code: cab.code, type: cab.type, operator: cab.operator, address: cab.address, city: cab.city, ring: cab.ring, lat: String(cab.lat), lng: String(cab.lng), notes: "" });
  }, [cab]);

  const locate = async () => {
    setLocating(true);
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { latitude: lat, longitude: lng, accuracy: acc } = pos.coords;
      setF((x) => ({ ...x, lat: lat.toFixed(6), lng: lng.toFixed(6) }));
      setAccuracy(acc ?? null);
      try {
        const a = (await api<{ address: string }>(`/geocode/reverse?lat=${lat}&lng=${lng}`)).address;
        if (a) setF((x) => ({ ...x, address: a, city: x.city || (a.match(/\d{5}\s+([^,(]+)/)?.[1] ?? "").trim() }));
      } catch {}
    } catch {
      toast("Posizione GPS non disponibile: attiva la localizzazione", "error");
    } finally {
      setLocating(false);
    }
  };

  const addPics = (r: ImagePicker.ImagePickerResult) => {
    if (r.canceled) return;
    const add = r.assets.map((a, i) => ({ uri: a.uri, name: a.fileName ?? `foto-${Date.now()}-${i}.jpg`, mimeType: a.mimeType ?? "image/jpeg" }));
    setPics((p) => [...p, ...add].slice(0, 6));
  };
  const shoot = () => (Platform.OS === "web" ? pick() : cam.run(async () => addPics(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 }))));
  const pick = async () => addPics(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, allowsMultipleSelection: true, selectionLimit: 6 }));

  const submit = async () => {
    const lat = parseFloat(f.lat.replace(",", "."));
    const lng = parseFloat(f.lng.replace(",", "."));
    if (!f.code.trim()) return toast("Inserisci il codice del punto", "error");
    if (!f.address.trim()) return toast("Inserisci l'indirizzo", "error");
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return toast("Rileva la posizione GPS o inserisci coordinate valide", "error");
    setSending(true);
    try {
      const p = await api<Proposal>("/proposals", {
        method: "POST",
        body: { kind: cabinetId ? "edit" : "new", cabinet_id: cabinetId || null, code: f.code.trim(), type: f.type, operator: f.operator, address: f.address.trim(), city: f.city.trim(), ring: f.ring.trim(), lat, lng, accuracy_m: accuracy, notes: f.notes.trim() },
      });
      let failed = 0;
      for (const pic of pics) {
        const res = await uploadForm(`${API_URL}/proposals/${p.id}/photos`, { headers: { Authorization: `Bearer ${getToken()}` }, files: { file: pic } }).catch(() => null);
        if (!res?.ok) failed++;
      }
      toast(failed ? `Proposta inviata, ma ${failed} foto non caricate` : "Proposta inviata: un amministratore la convaliderà", failed ? "error" : "success");
      setF(cabinetId && cab ? { ...f, notes: "" } : EMPTY);
      setPics([]);
      setAccuracy(null);
      qc.invalidateQueries({ queryKey: ["proposals"] });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Invio non riuscito", "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={s.root}>
      <ScreenHeader title={cabinetId ? "CORREGGI POSIZIONE" : "PROPONI POSIZIONE"} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={s.info}>
          <Icon name="shield-check" color={colors.brandPrimary} />
          <Text style={s.infoTxt}>
            {cabinetId ? `Correzione di ${cab?.code ?? "…"}. ` : ""}{"La proposta resta da convalidare: entra nella mappa ufficiale solo dopo l'approvazione di un amministratore."}
          </Text>
        </View>

        <Button title={locating ? "Rilevo la posizione..." : "Usa la mia posizione GPS"} icon="crosshairs-gps" loading={locating} testID="propose-gps-button" onPress={() => loc.run(locate)} />
        <View style={s.row}>
          <Field label="Latitudine" testID="propose-lat-input" value={f.lat} onChangeText={set("lat")} keyboardType="numbers-and-punctuation" placeholder="40.851800" style={{ flex: 1 }} />
          <Field label="Longitudine" testID="propose-lng-input" value={f.lng} onChangeText={set("lng")} keyboardType="numbers-and-punctuation" placeholder="14.268100" style={{ flex: 1 }} />
        </View>
        {accuracy ? <Text style={s.small}>Precisione GPS ±{Math.round(accuracy)} m</Text> : null}

        <Field label="Codice punto" testID="propose-code-input" value={f.code} onChangeText={set("code")} autoCapitalize="characters" placeholder="NA_01/16E13" />
        <Text style={s.lbl}>TIPO</Text>
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow options={CABINET_TYPES.map((t) => ({ key: t, label: t }))} value={f.type} onChange={(v) => setF((x) => ({ ...x, type: v }))} testIDPrefix="propose-type" colorsMap={TYPE_COLOR} />
        </View>
        <Text style={s.lbl}>OPERATORE</Text>
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow options={OPERATORS.map((o) => ({ key: o, label: o }))} value={f.operator} onChange={(v) => setF((x) => ({ ...x, operator: v }))} testIDPrefix="propose-operator" />
        </View>
        <Field label="Indirizzo" testID="propose-address-input" value={f.address} onChangeText={set("address")} placeholder="Via, civico, CAP, Comune" />
        <View style={s.row}>
          <Field label="Comune" testID="propose-city-input" value={f.city} onChangeText={set("city")} style={{ flex: 1 }} />
          <Field label="Anello" testID="propose-ring-input" value={f.ring} onChangeText={set("ring")} style={{ flex: 1 }} />
        </View>
        <Field label="Note" testID="propose-notes-input" value={f.notes} onChangeText={set("notes")} multiline maxLength={1000} placeholder="Es. armadio spostato sul lato opposto della strada" />

        <Text style={s.lbl}>FOTO ({pics.length}/6)</Text>
        <View style={s.pics}>
          {pics.map((p, i) => (
            <View key={p.uri} style={s.pic}>
              <Image source={{ uri: p.uri }} style={s.picImg} contentFit="cover" />
              <Pressable style={s.picDel} hitSlop={8} onPress={() => setPics((x) => x.filter((_, j) => j !== i))} testID={`propose-photo-remove-${i}`}>
                <Icon name="close" size={16} color={colors.onBrandPrimary} />
              </Pressable>
            </View>
          ))}
        </View>
        <View style={s.row}>
          <Button title="Scatta" icon="camera" variant="secondary" style={{ flex: 1 }} disabled={pics.length >= 6} testID="propose-camera-button" onPress={shoot} />
          <Button title="Galleria" icon="image-multiple" variant="secondary" style={{ flex: 1 }} disabled={pics.length >= 6} testID="propose-gallery-button" onPress={pick} />
        </View>

        <Button title="Invia proposta" icon="send" loading={sending} testID="propose-submit-button" onPress={submit} />

        <SectionTitle>LE MIE PROPOSTE</SectionTitle>
        {(mine.data ?? []).length === 0 ? <Text style={s.small}>Nessuna proposta inviata</Text> : null}
        {(mine.data ?? []).map((p) => (
          <View key={p.id} style={s.card} testID={`my-proposal-${p.code}`}>
            <View style={s.cardHead}>
              <Text style={s.code}>
                {p.type} {p.code}
              </Text>
              <ProposalStatus status={p.status} />
            </View>
            <Text style={s.small}>
              {p.kind === "new" ? "Nuovo punto" : "Correzione"} · {formatDate(p.created_at)} · {p.photos.length} foto
            </Text>
            {p.review_note ? <Text style={s.note}>Nota amministratore: {p.review_note}</Text> : null}
          </View>
        ))}
      </KeyboardAwareScrollView>
      <PermissionSheet visible={loc.sheet.visible} blocked={loc.sheet.blocked} icon="crosshairs-gps" title="POSIZIONE" message="Serve per registrare le coordinate esatte del punto che proponi." onContinue={loc.onContinue} onClose={loc.onClose} />
      <PermissionSheet visible={cam.sheet.visible} blocked={cam.sheet.blocked} icon="camera" title="FOTOCAMERA" message="Fotografa il punto così l'amministratore può verificarlo." onContinue={cam.onContinue} onClose={cam.onClose} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  info: { flexDirection: "row", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, alignItems: "center" },
  infoTxt: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceSecondary, lineHeight: 19 },
  row: { flexDirection: "row", gap: spacing.sm },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 1 },
  small: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  pics: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pic: { width: 96, height: 96, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceTertiary },
  picImg: { width: "100%", height: "100%" },
  picDel: { position: "absolute", top: 4, right: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: 4 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  code: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
  note: { fontFamily: fonts.regular, fontSize: 13, color: c.warning },
}));
