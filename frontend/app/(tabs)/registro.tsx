import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import React, { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import InterventionCard from "@/src/components/InterventionCard";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, IconButton, Loading, StateView } from "@/src/components/ui";
import { usesNativeTabs } from "@/src/navigation";
import { useInterventions } from "@/src/queries";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

export default function RegistryScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [scope, setScope] = useState<"all" | "mine">("all");
  const { data, isLoading, isError, refetch, isRefetching } = useInterventions({ mine: scope === "mine" });

  const del = async (id: string) => {
    try {
      await api(`/interventions/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["interventions"] });
      toast("Intervento eliminato", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    }
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={s.titleRow}>
          <View>
            <Text style={s.title}>REGISTRO</Text>
            <Text style={s.sub} testID="registry-count">
              {data ? `${data.length} interventi` : " "}
            </Text>
          </View>
          <IconButton icon="plus" filled testID="registry-add-button" onPress={() => router.push("/intervention/new")} />
        </View>
        <ChipRow
          options={[
            { key: "all", label: "Tutta la squadra" },
            { key: "mine", label: "I miei" },
          ]}
          value={scope}
          onChange={setScope}
          testIDPrefix="registry-scope"
        />
      </View>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <StateView icon="alert-circle" title="Impossibile caricare il registro" testID="registry-error" action={<Button title="Riprova" variant="secondary" onPress={() => refetch()} testID="registry-retry-button" />} />
      ) : (
        <FlatList
          testID="registry-list"
          data={data}
          keyExtractor={(i) => i.id}
          renderItem={({ item }) => <InterventionCard item={item} mine={item.user_id === user?.id} onDelete={() => del(item.id)} />}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: bottomChrome + spacing.xl }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.brandPrimary} />}
          ListEmptyComponent={
            <StateView
              icon="clipboard-text-off"
              title="Nessun intervento registrato"
              subtitle="Registra giunzioni, collaudi e sopralluoghi per tenerne traccia."
              testID="registry-empty"
              action={<Button title="Registra il primo" icon="plus" testID="registry-empty-add-button" onPress={() => router.push("/intervention/new")} />}
            />
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { borderBottomWidth: 1, borderBottomColor: c.divider },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  title: { fontFamily: fonts.display, fontSize: 36, color: c.onSurface, letterSpacing: 1.5 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: c.onSurfaceTertiary, marginTop: -4 },
}));
