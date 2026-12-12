import { useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, Cabinet, CABINET_TYPES, CabinetInput, CabinetType, CabStatus, Operator, OPERATORS, STATUSES, TYPE_COLOR } from "@/src/api";
import PermissionSheet from "@/src/components/PermissionSheet";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, Field, Loading } from "@/src/components/ui";
import { usePermissionFlow } from "@/src/hooks/usePermissionFlow";
import { useCabinet } from "@/src/queries";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

export default function CabinetForm() {
  const { id, operator: opParam } = useLocalSearchParams<{ id?: string; operator?: Operator }>();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: existing, isLoading } = useCabinet(id);

  const [code, setCode] = useState("");
  const [type, setType] = useState<CabinetType>("ROE");
  const [operator, setOperator] = useState<Operator>(opParam ?? "Open Fiber");
  const [status, setStatus] = useState<CabStatus>("attivo");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [ring, setRing] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [fibers, setFibers] = useState("");
  const [tubes, setTubes] = useState("");
  const [cableIn, setCableIn] = useState("");
  const [cableOut, setCableOut] = useState("");
  const [access, setAccess] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!existing) return;
    setCode(existing.code);
    setType(existing.type);
    setOperator(existing.operator);
    setStatus(existing.status);
    setAddress(existing.address);
    setCity(existing.city);
    setRegion(existing.region ?? "");
    setRing(existing.ring ?? "");
    setLat(String(existing.lat));
    setLng(String(existing.lng));
    setFibers(String(existing.fiber_count));
    setTubes(String(existing.tubes));
    setCableIn(existing.cable_in);
    setCableOut(existing.cable_out);
    setAccess(existing.access_notes);
    setNotes(existing.notes);
  }, [existing]);

  const perm = usePermissionFlow(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);
  const useMyPosition = async () => {
    setLocating(true);
    try {
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLat(p.coords.latitude.toFixed(6));
      setLng(p.coords.longitude.toFixed(6));
      try {
        const g = await Location.reverseGeocodeAsync({ latitude: p.coords.latitude, longitude: p.coords.longitude });
        if (g[0]) {
          if (!address) setAddress([g[0].street, g[0].streetNumber].filter(Boolean).join(" "));
          if (!city) setCity(g[0].city ?? "");
        }
      } catch {}
    } catch {
      toast("Posizione non disponibile", "error");
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    const e: Record<string, string> = {};
    const la = parseFloat(lat.replace(",", "."));
    const ln = parseFloat(lng.replace(",", "."));
    if (!code.trim()) e.code = "Codice obbligatorio";
    if (!address.trim()) e.address = "Indirizzo obbligatorio";
    if (isNaN(la) || la < -90 || la > 90) e.lat = "Latitudine non valida";
    if (isNaN(ln) || ln < -180 || ln > 180) e.lng = "Longitudine non valida";
    setErr(e);
    if (Object.keys(e).length) return;
    const body: CabinetInput = {
      code: code.trim().toUpperCase(),
      type,
      operator,
      status,
      address: address.trim(),
      city: city.trim(),
      region: region.trim(),
      ring: ring.trim(),
      province: existing?.province ?? "",
      source: existing?.source ?? "",
      lat: la,
      lng: ln,
      fiber_count: parseInt(fibers, 10) || 0,
      tubes: parseInt(tubes, 10) || 0,
      cable_in: cableIn.trim(),
      cable_out: cableOut.trim(),
      access_notes: access.trim(),
      notes: notes.trim(),
    };
    setBusy(true);
    try {
      const c = id ? await api<Cabinet>(`/cabinets/${id}`, { method: "PUT", body }) : await api<Cabinet>("/cabinets", { method: "POST", body });
      qc.setQueryData(["cabinet", c.id], c);
      qc.invalidateQueries({ queryKey: ["cabinets"] });
      toast(id ? "Armadio aggiornato" : "Armadio aggiunto", "success");
      if (id) router.back();
      else router.replace(`/cabinet/${c.id}`);
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  if (id && isLoading) return <View style={s.root}><Loading /></View>;

  return (
    <View style={s.root}>
      <ScreenHeader title={id ? "MODIFICA ARMADIO" : "NUOVO ARMADIO"} />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <Field label="Codice identificativo" testID="cabinet-form-code-input" value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="es. ROE-MI-0871" error={err.code} />
        <View>
          <Text style={s.label}>Tipo</Text>
          <View style={s.bleed}>
            <ChipRow options={CABINET_TYPES.map((t) => ({ key: t, label: t }))} value={type} onChange={setType} testIDPrefix="cabinet-form-type" colorsMap={TYPE_COLOR} />
          </View>
        </View>
        <View>
          <Text style={s.label}>Operatore</Text>
          <View style={s.bleed}>
            <ChipRow options={OPERATORS.map((o) => ({ key: o, label: o }))} value={operator} onChange={setOperator} testIDPrefix="cabinet-form-operator" />
          </View>
        </View>
        <View>
          <Text style={s.label}>Stato</Text>
          <View style={s.bleed}>
            <ChipRow options={STATUSES} value={status} onChange={setStatus} testIDPrefix="cabinet-form-status" />
          </View>
        </View>

        <Text style={s.group}>POSIZIONE</Text>
        <Button title="Usa la mia posizione" icon="crosshairs-gps" variant="secondary" loading={locating} testID="cabinet-form-locate-button" onPress={() => perm.run(useMyPosition)} />
        <View style={s.grid}>
          <Field style={{ flex: 1 }} label="Latitudine" testID="cabinet-form-lat-input" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" placeholder="45.4972" error={err.lat} />
          <Field style={{ flex: 1 }} label="Longitudine" testID="cabinet-form-lng-input" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" placeholder="9.2263" error={err.lng} />
        </View>
        <Field label="Indirizzo" testID="cabinet-form-address-input" value={address} onChangeText={setAddress} placeholder="Via Padova 45" error={err.address} />
        <Field label="Città" testID="cabinet-form-city-input" value={city} onChangeText={setCity} placeholder="Milano" />
        <View style={s.grid}>
          <Field style={{ flex: 1 }} label="Regione" testID="cabinet-form-region-input" value={region} onChangeText={setRegion} placeholder="Lombardia" />
          <Field style={{ flex: 1 }} label="Anello" testID="cabinet-form-ring-input" value={ring} onChangeText={setRing} placeholder="Anello 05" />
        </View>

        <Text style={s.group}>DATI TECNICI</Text>
        <View style={s.grid}>
          <Field style={{ flex: 1 }} label="N° fibre" testID="cabinet-form-fibers-input" value={fibers} onChangeText={setFibers} keyboardType="number-pad" placeholder="48" />
          <Field style={{ flex: 1 }} label="N° tubetti" testID="cabinet-form-tubes-input" value={tubes} onChangeText={setTubes} keyboardType="number-pad" placeholder="4" />
        </View>
        <Field label="Cavo ingresso" testID="cabinet-form-cable-in-input" value={cableIn} onChangeText={setCableIn} placeholder="es. 144F primario da PFP" />
        <Field label="Cavo uscita" testID="cabinet-form-cable-out-input" value={cableOut} onChangeText={setCableOut} placeholder="es. 24F verso ROE" />
        <Field label="Note di accesso" testID="cabinet-form-access-input" value={access} onChangeText={setAccess} multiline placeholder="Chiave, orari, riferimenti..." />
        <Field label="Note" testID="cabinet-form-notes-input" value={notes} onChangeText={setNotes} multiline placeholder="Altre informazioni utili" />
        {Object.keys(err).length ? <Text style={{ color: colors.error, fontFamily: fonts.medium }}>Controlla i campi evidenziati</Text> : null}
        <Button title={id ? "Salva modifiche" : "Aggiungi armadio"} icon="content-save" loading={busy} testID="cabinet-form-save-button" onPress={save} />
      </KeyboardAwareScrollView>
      <PermissionSheet
        visible={perm.sheet.visible}
        blocked={perm.sheet.blocked}
        icon="crosshairs-gps"
        title="POSIZIONE"
        message="Georeferenzia l'armadio con la tua posizione attuale."
        onContinue={perm.onContinue}
        onClose={perm.onClose}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  label: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 1 },
  bleed: { marginHorizontal: -spacing.lg },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.brandPrimary, letterSpacing: 1, marginTop: spacing.sm },
  grid: { flexDirection: "row", gap: spacing.md },
}));
