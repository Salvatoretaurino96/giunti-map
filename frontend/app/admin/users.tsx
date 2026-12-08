import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, formatDate, User, UserStatus } from "@/src/api";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, Loading, StateView } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Row = User & { created_at: string };
const FILTERS: { key: UserStatus; label: string }[] = [
  { key: "pending", label: "In attesa" },
  { key: "approved", label: "Approvati" },
  { key: "rejected", label: "Rifiutati" },
];

export default function AdminUsers() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<UserStatus>("pending");
  const [busy, setBusy] = useState("");
  const q = useQuery({ queryKey: ["admin-users", status], queryFn: () => api<Row[]>(`/admin/users?status=${status}`) });

  const act = async (u: Row, action: "approve" | "reject") => {
    setBusy(u.id + action);
    try {
      await api(`/admin/users/${u.id}/${action}`, { method: "POST" });
      toast(action === "approve" ? `${u.name} approvato` : `${u.name} rifiutato`, "success");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-counts"] });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="RICHIESTE ISCRIZIONE" />
      <View style={{ paddingTop: spacing.sm }}>
        <ChipRow options={FILTERS} value={status} onChange={setStatus} testIDPrefix="admin-users-filter" />
      </View>
      {q.isLoading ? (
        <Loading />
      ) : (
        <FlatList
          data={q.data ?? []}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} tintColor={colors.brandPrimary} />}
          ListEmptyComponent={<StateView icon="account-check" title={status === "pending" ? "Nessuna richiesta in attesa" : "Nessun utente"} testID="admin-users-empty" />}
          renderItem={({ item: u }) => (
            <View style={s.card} testID={`admin-user-${u.email}`}>
              <Text style={s.name}>{u.name}</Text>
              <Text style={s.sub}>{u.email}</Text>
              <Text style={s.sub}>
                {[u.company, u.created_at ? `Iscritto il ${formatDate(u.created_at)}` : ""].filter(Boolean).join(" · ")}
              </Text>
              {!u.is_admin ? (
                <View style={s.row}>
                  {u.status !== "rejected" ? (
                    <Button title="Rifiuta" variant="ghost" style={{ flex: 1 }} loading={busy === u.id + "reject"} testID={`admin-user-reject-${u.email}`} onPress={() => act(u, "reject")} />
                  ) : null}
                  {u.status !== "approved" ? (
                    <Button title="Approva" icon="check" style={{ flex: 1 }} loading={busy === u.id + "approve"} testID={`admin-user-approve-${u.email}`} onPress={() => act(u, "approve")} />
                  ) : null}
                </View>
              ) : (
                <Text style={s.admin}>Amministratore</Text>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg, gap: 4 },
  name: { fontFamily: fonts.semibold, fontSize: 17, color: c.onSurface },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  row: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  admin: { fontFamily: fonts.medium, fontSize: 13, color: c.brandPrimary, marginTop: spacing.sm },
}));
