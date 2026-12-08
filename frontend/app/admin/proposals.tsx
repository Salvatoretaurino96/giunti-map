import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import React, { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, formatDate, Proposal, UserStatus } from "@/src/api";
import ProposalStatus, { STATUS_FILTERS } from "@/src/components/ProposalStatus";
import ScreenHeader from "@/src/components/ScreenHeader";
import { ChipRow, Icon, Loading, StateView } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function AdminProposals() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [status, setStatus] = useState<UserStatus>("pending");
  const q = useQuery({ queryKey: ["proposals", "admin", status], queryFn: () => api<Proposal[]>(`/proposals?status=${status}`) });

  return (
    <View style={s.root}>
      <ScreenHeader title="PROPOSTE POSIZIONI" />
      <View style={{ paddingTop: spacing.sm }}>
        <ChipRow options={STATUS_FILTERS} value={status} onChange={setStatus} testIDPrefix="admin-proposals-filter" />
      </View>
      {q.isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={q.data ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} tintColor={colors.brandPrimary} />}
          ListEmptyComponent={<StateView icon="map-marker-check" title="Nessuna proposta" testID="admin-proposals-empty" />}
          renderItem={({ item: p }) => (
            <Pressable style={s.card} onPress={() => router.push(`/admin/proposal/${p.id}`)} testID={`admin-proposal-${p.id}`}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={s.row}>
                  <Text style={s.code}>
                    {p.type} {p.code}
                  </Text>
                  <ProposalStatus status={p.status} />
                </View>
                <Text style={s.sub}>{p.kind === "new" ? "Nuovo punto" : "Correzione punto esistente"} · {p.photos.length} foto</Text>
                <Text style={s.sub} numberOfLines={1}>
                  {p.address}
                </Text>
                <Text style={s.sub}>
                  {p.created_by_name} · {formatDate(p.created_at)}
                </Text>
              </View>
              <Icon name="chevron-right" color={colors.onSurfaceTertiary} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  code: { flex: 1, fontFamily: fonts.semibold, fontSize: 16, color: c.onSurface },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
}));
