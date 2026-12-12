import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Cabinet, CabinetType, TYPE_COLOR } from "@/src/api";
import { Network, NETWORK_TYPES } from "@/src/components/NetworkMap";
import AuthImage from "@/src/components/AuthImage";
import { Button, Chip, Icon, IconButton, Loading, StateView, StatusBadge } from "@/src/components/ui";
import { usesNativeTabs } from "@/src/navigation";
import { useAuth } from "@/src/auth";
import { useCabinetPages } from "@/src/queries";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function CabinetsScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [type, setType] = useState<CabinetType | "">("");
  const [network, setNetwork] = useState<Network>("FiberCop");
  const types = [...NETWORK_TYPES[network].quick, ...NETWORK_TYPES[network].other];
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { user } = useAuth();
  const { data: pages, isLoading, isError, refetch, isRefetching, fetchNextPage, hasNextPage, isFetchingNextPage } = useCabinetPages({ type: type || undefined, q: dq || undefined, operator: network });
  const data = pages?.pages.flat();

  const renderItem = ({ item, index }: { item: Cabinet; index: number }) => (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40)}>
      <Pressable testID={`cabinet-item-${item.code}`} onPress={() => router.push(`/cabinet/${item.id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
        <View style={[s.stripe, { backgroundColor: TYPE_COLOR[item.type] }]} />
        {item.photos[0] ? (
          <AuthImage path={item.photos[0]} style={s.thumb} />
        ) : (
          <View style={[s.thumb, s.thumbEmpty]}>
            <Icon name="server-network" size={26} color={colors.muted} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={s.rowBetween}>
            <Text style={s.code}>{item.code}</Text>
            <StatusBadge status={item.status} />
          </View>
          <Text style={s.meta}>
            {item.type} · {item.operator} · {item.fiber_count}F{item.ring ? ` · ${item.ring}` : ""}
          </Text>
          <Text style={s.addr} numberOfLines={1}>
            {item.address}{item.city && item.city !== item.address ? `, ${item.city}` : ""}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={s.titleRow}>
          <Text style={s.title}>ARMADI</Text>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            {user?.is_admin ? <IconButton icon="file-upload" testID="cabinets-import-button" filled onPress={() => router.push("/import")} /> : null}
            <IconButton icon="plus" testID="cabinets-add-button" filled onPress={() => router.push({ pathname: "/cabinet/form", params: { operator: network } })} />
          </View>
        </View>
        <View style={s.search}>
          <Icon name="magnify" color={colors.muted} />
          <TextInput
            testID="cabinets-search-input"
            value={q}
            onChangeText={setQ}
            placeholder="Cerca codice, indirizzo, città"
            placeholderTextColor={colors.muted}
            style={s.searchInput}
            selectionColor={colors.brandPrimary}
            returnKeyType="search"
          />
          {q ? <IconButton icon="close" testID="cabinets-search-clear" onPress={() => setQ("")} /> : null}
        </View>
        <View style={s.netRow}>
          {(["FiberCop", "Open Fiber"] as Network[]).map((n) => (
            <Pressable
              key={n}
              onPress={() => {
                setNetwork(n);
                setType("");
              }}
              style={[s.netBtn, network === n && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]}
              testID={`cabinets-network-${n === "FiberCop" ? "fibercop" : "openfiber"}`}
            >
              <Text style={[s.netTxt, network === n && { color: colors.onBrandPrimary }]}>{n}</Text>
            </Pressable>
          ))}
        </View>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={["", ...types] as (CabinetType | "")[]}
          keyExtractor={(i) => i || "all"}
          style={s.chipsWrap}
          contentContainerStyle={s.chips}
          renderItem={({ item }) => (
            <Chip
              label={item || "Tutti"}
              selected={type === item}
              dotColor={item ? TYPE_COLOR[item] : undefined}
              onPress={() => setType(item)}
              testID={`cabinets-filter-${item ? item.toLowerCase() : "all"}`}
            />
          )}
        />
      </View>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <StateView icon="alert-circle" title="Impossibile caricare gli armadi" testID="cabinets-error" action={<Button title="Riprova" onPress={() => refetch()} variant="secondary" testID="cabinets-retry-button" />} />
      ) : (
        <FlatList
          testID="cabinets-list"
          data={data}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: bottomChrome + spacing.xl }}
          keyboardDismissMode="on-drag"
          onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={isFetchingNextPage ? <Loading /> : null}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.brandPrimary} />}
          ListEmptyComponent={
            <StateView
              icon="server-off"
              title="Nessun armadio trovato"
              subtitle="Prova un'altra ricerca o aggiungi tu il primo punto."
              testID="cabinets-empty"
              action={
                <Button
                  title="Azzera filtri"
                  variant="secondary"
                  testID="cabinets-clear-filters-button"
                  onPress={() => {
                    setQ("");
                    setType("");
                  }}
                />
              }
            />
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  title: { fontFamily: fonts.display, fontSize: 36, color: c.onSurface, letterSpacing: 1.5 },
  search: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceTertiary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    paddingLeft: spacing.md,
    minHeight: 48,
    gap: spacing.sm,
  },
  netRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md, paddingHorizontal: spacing.lg },
  netBtn: { flex: 1, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  netTxt: { fontFamily: fonts.semibold, fontSize: 14, color: c.onSurface },
  searchInput: { flex: 1, color: c.onSurface, fontFamily: fonts.regular, fontSize: 15, paddingVertical: spacing.sm },
  chipsWrap: { flexGrow: 0, height: 56 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: c.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
    paddingLeft: spacing.lg,
    overflow: "hidden",
  },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  thumbEmpty: { backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  code: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, letterSpacing: 1, flexShrink: 1 },
  meta: { fontFamily: fonts.medium, fontSize: 12, color: c.brandPrimary },
  addr: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
}));
