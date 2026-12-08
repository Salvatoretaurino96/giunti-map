import { useQuery } from "@tanstack/react-query";
import * as Location from "expo-location";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import { FlatList, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, TYPE_COLOR } from "@/src/api";
import PermissionSheet from "@/src/components/PermissionSheet";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Icon, Loading, StateView, tap } from "@/src/components/ui";
import { usePermissionFlow } from "@/src/hooks/usePermissionFlow";
import { useCabinets } from "@/src/queries";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Ring = { ring: string; count: number; region: string; city: string; lat: number; lng: number };

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function navigateTo(lat: number, lng: number) {
  const url = Platform.select({
    ios: `maps://?daddr=${lat},${lng}`,
    android: `google.navigation:q=${lat},${lng}`,
    default: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  });
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`));
}

function RingPoints({ ring, region, total, me }: { ring: string; region: string; total: number; me: { lat: number; lng: number } | null }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { data, isLoading } = useCabinets({ ring, region: region || undefined, limit: 500 });
  const sorted = useMemo(() => {
    const list = [...(data ?? [])];
    if (me) list.sort((a, b) => km(me, a) - km(me, b));
    else list.sort((a, b) => a.code.localeCompare(b.code));
    return list;
  }, [data, me]);
  if (isLoading) return <Loading />;
  return (
    <View style={{ gap: spacing.xs, paddingTop: spacing.sm }}>
      {total > sorted.length ? (
        <Text style={s.small} testID="ring-truncated-notice">
          Mostrati {sorted.length} di {total} punti{me ? " (i più vicini)" : ""}. Usa la ricerca in Armadi per gli altri.
        </Text>
      ) : null}
      {sorted.map((c) => (
        <View key={c.id} style={s.pt}>
          <View style={[s.dot, { backgroundColor: TYPE_COLOR[c.type] }]} />
          <Pressable style={{ flex: 1 }} onPress={() => router.push(`/cabinet/${c.id}`)} testID={`ring-point-${c.code}`}>
            <Text style={s.ptCode}>{c.code}</Text>
            <Text style={s.small} numberOfLines={1}>
              {c.type} · {c.address}
              {me ? ` · ${km(me, c).toFixed(1)} km` : ""}
            </Text>
          </Pressable>
          <Pressable style={s.nav} onPress={() => navigateTo(c.lat, c.lng)} testID={`ring-navigate-${c.code}`}>
            <Icon name="navigation-variant" color={colors.onBrandPrimary} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export default function Anelli() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["rings", q.trim()], queryFn: () => api<Ring[]>(`/rings${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`) });
  const perm = usePermissionFlow(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);

  const rings = useMemo(() => {
    const list = [...(data ?? [])];
    if (me) list.sort((a, b) => km(me, a) - km(me, b));
    return list;
  }, [data, me]);

  const nearMe = async () => {
    try {
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setMe({ lat: p.coords.latitude, lng: p.coords.longitude });
      toast("Anelli ordinati per distanza", "success");
    } catch {
      toast("Posizione non disponibile", "error");
    }
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="POSIZIONI PER ANELLO" />
      <View style={s.bar}>
        <View style={s.search}>
          <Icon name="magnify" color={colors.muted} />
          <TextInput testID="rings-search-input" value={q} onChangeText={setQ} placeholder="Cerca anello" placeholderTextColor={colors.muted} style={s.searchInp} selectionColor={colors.brandPrimary} />
        </View>
        <Pressable testID="rings-near-me-button" style={[s.near, me && { backgroundColor: colors.brandPrimary }]} onPress={() => (tap(), perm.run(nearMe))}>
          <Icon name="crosshairs-gps" color={me ? colors.onBrandPrimary : colors.onSurface} />
        </Pressable>
      </View>
      {isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={rings}
          keyExtractor={(r) => `${r.ring}|${r.region}`}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + spacing.xl }}
          keyboardDismissMode="on-drag"
          ListHeaderComponent={
            (data?.length ?? 0) >= 500 ? (
              <Text style={s.small} testID="rings-truncated-notice">
                Mostrati i primi 500 anelli: cerca per sigla (es. NA_01) per trovare gli altri.
              </Text>
            ) : null
          }
          ListEmptyComponent={<StateView icon="map-marker-path" title="Nessun anello" subtitle="Assegna l'anello ai punti (scheda armadio o import massivo)." testID="rings-empty" />}
          renderItem={({ item }) => (
            <View style={s.card}>
              <Pressable style={s.cardHead} onPress={() => (tap(), setOpen(open === `${item.ring}|${item.region}` ? null : `${item.ring}|${item.region}`))} testID={`ring-${item.ring}`}>
                <View style={s.ringIcon}>
                  <Icon name="vector-circle" color={colors.brandPrimary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.ringName}>{item.ring}</Text>
                  <Text style={s.small}>
                    {item.count} punti{item.region ? ` · ${item.region}` : ""}
                    {me ? ` · ${km(me, item).toFixed(1)} km` : ""}
                  </Text>
                </View>
                <Icon name={open === `${item.ring}|${item.region}` ? "chevron-up" : "chevron-down"} color={colors.muted} />
              </Pressable>
              {open === `${item.ring}|${item.region}` ? <RingPoints ring={item.ring} region={item.region} total={item.count} me={me} /> : null}
            </View>
          )}
        />
      )}
      <PermissionSheet visible={perm.sheet.visible} blocked={perm.sheet.blocked} icon="crosshairs-gps" title="POSIZIONE" message="Ordina anelli e punti dal più vicino a te." onContinue={perm.onContinue} onClose={perm.onClose} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  bar: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, minHeight: 48 },
  searchInp: { flex: 1, color: c.onSurface, fontFamily: fonts.regular, fontSize: 15 },
  near: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  cardHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 },
  ringIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  ringName: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, letterSpacing: 1 },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  pt: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 52, borderTopWidth: 1, borderTopColor: c.divider },
  dot: { width: 12, height: 12, borderRadius: 6 },
  ptCode: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
  nav: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
