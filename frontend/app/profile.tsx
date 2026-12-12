import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import React from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, CABINET_TYPES, DONATION_URL, TYPE_COLOR, TYPE_LABEL } from "@/src/api";
import { useAuth } from "@/src/auth";
import ScreenHeader from "@/src/components/ScreenHeader";
import { Button, Icon } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Stats = { cabinets: number; my_cabinets: number; interventions: number; my_interventions: number };

export default function Profile() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user, logout } = useAuth();
  const { data } = useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>("/stats") });
  const counts = useQuery({
    queryKey: ["admin-counts"],
    queryFn: () => api<{ users: number; proposals: number }>("/admin/pending-counts"),
    enabled: !!user?.is_admin,
  });

  return (
    <View style={s.root}>
      <ScreenHeader title="PROFILO" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={s.card}>
          <View style={s.avatar}>
            <Icon name="account-hard-hat" size={32} color={colors.onBrandPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.name} testID="profile-name">
              {user?.name}
            </Text>
            <Text style={s.email} testID="profile-email">
              {user?.email}
            </Text>
            {user?.company ? <Text style={s.email}>{user.company}</Text> : null}
          </View>
        </View>
        <View style={s.grid}>
          {[
            ["Armadi inseriti", data?.my_cabinets],
            ["Interventi", data?.my_interventions],
            ["Armadi squadra", data?.cabinets],
            ["Interventi squadra", data?.interventions],
          ].map(([l, v]) => (
            <View key={l as string} style={s.stat}>
              <Text style={s.statVal}>{typeof v === "number" ? v.toLocaleString("it-IT") : "–"}</Text>
              <Text style={s.statLbl}>{l}</Text>
            </View>
          ))}
        </View>
        <Text style={s.group}>LEGENDA PUNTI RETE</Text>
        <View style={s.legend}>
          {CABINET_TYPES.map((t) => (
            <View key={t} style={s.legRow}>
              <View style={[s.dot, { backgroundColor: TYPE_COLOR[t] }]} />
              <Text style={s.legCode}>{t}</Text>
              <Text style={s.legName}>{TYPE_LABEL[t]}</Text>
            </View>
          ))}
        </View>
        {user?.is_admin ? (
          <>
            <Text style={s.group}>AMMINISTRAZIONE</Text>
            <Button
              title={`Richieste iscrizione${counts.data ? ` (${counts.data.users})` : ""}`}
              icon="account-clock"
              variant={counts.data?.users ? "primary" : "secondary"}
              testID="profile-admin-users-button"
              onPress={() => router.push("/admin/users")}
            />
            <Button
              title={`Proposte posizioni${counts.data ? ` (${counts.data.proposals})` : ""}`}
              icon="map-marker-check"
              variant={counts.data?.proposals ? "primary" : "secondary"}
              testID="profile-admin-proposals-button"
              onPress={() => router.push("/admin/proposals")}
            />
            <Button title="Import massivo CSV / Excel" icon="file-upload" variant="secondary" testID="profile-import-button" onPress={() => router.push("/import")} />
          </>
        ) : null}
        <Button title="Proponi posizione" icon="map-marker-plus" variant="secondary" testID="profile-propose-button" onPress={() => router.push("/tools/proponi")} />
        <Button
          title="Esci"
          icon="logout"
          variant="danger"
          testID="profile-logout-button"
          onPress={async () => {
            await logout();
            router.replace("/login");
          }}
        />
        <View style={s.info} testID="profile-app-info">
          <Text style={s.infoTitle}>COGEPAPP GIUNTISTI · v1.0</Text>
          <Text style={s.ver} testID="profile-credit">
            Creato e riservato da Salvatore Taurino e Zazzà per i colleghi dipendenti di Cogepa SPA
          </Text>
          <Button
            title="Sostieni l'app con una donazione"
            icon="heart"
            testID="profile-donate-button"
            style={{ alignSelf: "stretch", marginTop: spacing.md }}
            onPress={() => Linking.openURL(DONATION_URL)}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  card: { flexDirection: "row", alignItems: "center", gap: spacing.lg, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.lg },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, letterSpacing: 1 },
  email: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stat: { flexBasis: "47%", flexGrow: 1, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  statVal: { fontFamily: fonts.display, fontSize: 40, color: c.brandPrimary },
  statLbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1 },
  legend: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: spacing.sm },
  legRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 32 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  legCode: { width: 72, fontFamily: fonts.bold, fontSize: 13, color: c.onSurface },
  legName: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceSecondary },
  ver: { fontFamily: fonts.medium, fontSize: 13, color: c.onSurfaceTertiary, textAlign: "center" },
  info: { alignItems: "center", gap: 2, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: c.divider },
  infoTitle: { fontFamily: fonts.display, fontSize: 18, color: c.brandPrimary, letterSpacing: 1.5 },
}));
