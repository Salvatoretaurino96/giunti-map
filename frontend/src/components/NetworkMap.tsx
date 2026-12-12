import * as Location from "expo-location";
import { router } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CabinetType, TYPE_COLOR, TYPE_LABEL } from "@/src/api";
import FiberMap from "@/src/components/FiberMap";
import { FiberMapHandle, MapBounds, MapMarker } from "@/src/components/map-html";
import PermissionSheet from "@/src/components/PermissionSheet";
import { useToast } from "@/src/components/toast";
import { Button, Chip, Icon, IconButton, StatusBadge, tap } from "@/src/components/ui";
import { usePermissionFlow } from "@/src/hooks/usePermissionFlow";
import { usesNativeTabs } from "@/src/navigation";
import { useCabinet, useMapData } from "@/src/queries";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export type Network = "FiberCop" | "Open Fiber";

// each network has its own map: points of the other operator are never shown
export const NETWORK_TYPES: Record<Network, { quick: CabinetType[]; other: CabinetType[] }> = {
  FiberCop: { quick: ["CRO", "CNO"], other: ["ROE", "PTE", "MUFFOLA", "ARMADIO", "PFS", "PFP"] },
  "Open Fiber": { quick: ["POP", "PCN", "PFS"], other: ["PFP", "PTE", "ROE", "MUFFOLA", "ARMADIO"] },
};

export default function NetworkMap({ network }: { network: Network }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [type, setType] = useState<CabinetType | "">("");
  const [selId, setSelId] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const mapRef = useRef<FiberMapHandle>(null);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const boundsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onBounds = useCallback((b: MapBounds) => {
    if (boundsTimer.current) clearTimeout(boundsTimer.current);
    boundsTimer.current = setTimeout(() => setBounds(b), 250);
  }, []);
  const { data: mapData, isLoading, isError, refetch } = useMapData(bounds, type || undefined, network);
  const { data: selected } = useCabinet(selId);

  const markers: MapMarker[] = useMemo(
    () => (mapData?.points ?? []).map((c) => ({ id: c.id, lat: c.lat, lng: c.lng, color: TYPE_COLOR[c.type], short: c.type.slice(0, 3) })),
    [mapData],
  );
  const clusters = useMemo(() => mapData?.clusters ?? [], [mapData]);

  const perm = usePermissionFlow(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);

  const locate = useCallback(async () => {
    setLocating(true);
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      mapRef.current?.send({ cmd: "me", lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch {
      toast("Posizione non disponibile", "error");
    } finally {
      setLocating(false);
    }
  }, [toast]);

  return (
    <View style={s.root}>
      <FiberMap ref={mapRef} markers={markers} clusters={clusters} onSelect={setSelId} onBounds={onBounds} />

      <View style={[s.top, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
        <View style={s.topBar}>
          <View style={{ flex: 1 }}>
            <Text style={s.brand} testID="map-network-title">
              MAPPA {network.toUpperCase()}
            </Text>
            <Text style={s.count} testID="map-cabinet-count">
              {isLoading || !mapData ? "Caricamento..." : `${mapData.total.toLocaleString("it-IT")} ${mapData.total === 1 ? "punto" : "punti"} in quest\u2019area${mapData.clusters.length ? " · ingrandisci per i dettagli" : ""}`}
            </Text>
          </View>
          <IconButton icon="account-circle" testID="map-profile-button" onPress={() => router.push("/profile")} filled />
        </View>
        <View style={s.netRow}>
          {(["FiberCop", "Open Fiber"] as Network[]).map((n) => (
            <Pressable
              key={n}
              onPress={() => n !== network && router.navigate(n === "FiberCop" ? "/(tabs)/mappa" : "/(tabs)/openfiber")}
              style={[s.netBtn, n === network && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]}
              testID={`map-network-${n === "FiberCop" ? "fibercop" : "openfiber"}`}
            >
              <Text style={[s.netTxt, n === network && { color: colors.onBrandPrimary }]}>Mappa {n}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={s.chipsWrap}>
          <Chip label="Tutti" selected={type === ""} onPress={() => setType("")} testID="map-filter-all" />
          {NETWORK_TYPES[network].quick.map((t) => (
            <Chip
              key={t}
              label={t}
              selected={type === t}
              dotColor={TYPE_COLOR[t]}
              onPress={() => setType(type === t ? "" : t)}
              testID={`map-filter-${t.toLowerCase()}`}
            />
          ))}
          <View style={s.chipSep} />
          {NETWORK_TYPES[network].other.map((t) => (
            <Chip key={t} label={t} selected={type === t} dotColor={TYPE_COLOR[t]} onPress={() => setType(type === t ? "" : t)} testID={`map-filter-${t.toLowerCase()}`} />
          ))}
        </ScrollView>
      </View>

      {isError ? (
        <View style={s.errorBox} testID="map-error">
          <Text style={s.errorText}>Impossibile caricare i dati</Text>
          <Button title="Riprova" variant="secondary" onPress={() => refetch()} testID="map-retry-button" />
        </View>
      ) : null}

      <View style={[s.bottom, { bottom: bottomChrome + spacing.lg }]} pointerEvents="box-none">
        {selected && selId ? (
          <Animated.View entering={FadeInDown.duration(250)} exiting={FadeOutDown.duration(200)} style={s.card} testID="map-preview-card">
            <View style={s.cardHead}>
              <View style={[s.typeDot, { backgroundColor: TYPE_COLOR[selected.type] }]} />
              <View style={{ flex: 1 }}>
                <Text style={s.code} testID="map-preview-code">
                  {selected.code}
                </Text>
                <Text style={s.typeLbl}>
                  {TYPE_LABEL[selected.type]} · {selected.operator}
                </Text>
              </View>
              <IconButton icon="close" testID="map-preview-close" onPress={() => setSelId(null)} />
            </View>
            <View style={s.row}>
              <Icon name="map-marker" size={16} color={colors.muted} />
              <Text style={s.addr} numberOfLines={1}>
                {selected.address}, {selected.city}
              </Text>
              <StatusBadge status={selected.status} />
            </View>
            <Button title="Apri scheda" icon="chevron-right" testID="map-preview-open-button" onPress={() => router.push(`/cabinet/${selected.id}`)} />
          </Animated.View>
        ) : null}
        <View style={s.fabRow} pointerEvents="box-none">
          <Pressable
            testID="map-locate-button"
            style={s.fabSmall}
            onPress={() => {
              tap();
              perm.run(locate);
            }}
          >
            {locating ? <ActivityIndicator color={colors.onSurface} /> : <Icon name="crosshairs-gps" />}
          </Pressable>
          <Pressable
            testID="map-add-cabinet-button"
            style={s.fab}
            onPress={() => {
              tap();
              router.push({ pathname: "/cabinet/form", params: { operator: network } });
            }}
          >
            <Icon name="plus" size={28} color={colors.onBrandPrimary} />
          </Pressable>
        </View>
      </View>

      <PermissionSheet
        visible={perm.sheet.visible}
        blocked={perm.sheet.blocked}
        icon="crosshairs-gps"
        title="POSIZIONE"
        message="Mostra la tua posizione per trovare gli armadi più vicini a te."
        onContinue={perm.onContinue}
        onClose={perm.onClose}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  topBar: {
    marginHorizontal: spacing.lg,
    backgroundColor: c.glass,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    flexDirection: "row",
    alignItems: "center",
  },
  brand: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1.5 },
  count: { fontFamily: fonts.regular, fontSize: 12, color: c.onSurfaceTertiary },
  netRow: { flexDirection: "row", gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.sm },
  netBtn: { flex: 1, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.glass },
  netTxt: { fontFamily: fonts.semibold, fontSize: 14, color: c.onSurface },
  chipsWrap: { flexGrow: 0, height: 56 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center" },
  chipSep: { width: 1, height: 24, backgroundColor: c.border },
  bottom: { position: "absolute", left: spacing.lg, right: spacing.lg, gap: spacing.md },
  fabRow: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: spacing.md },
  fab: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  fabSmall: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: spacing.md },
  cardHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  typeDot: { width: 14, height: 14, borderRadius: 7 },
  code: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface, letterSpacing: 1 },
  typeLbl: { fontFamily: fonts.regular, fontSize: 12, color: c.onSurfaceTertiary },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  addr: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: c.onSurfaceSecondary },
  errorBox: { position: "absolute", top: "45%", left: spacing.xl, right: spacing.xl, backgroundColor: c.surfaceSecondary, padding: spacing.lg, borderRadius: radius.lg, gap: spacing.md },
  errorText: { fontFamily: fonts.medium, color: c.onSurface, textAlign: "center" },
}));
