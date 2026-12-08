import { router } from "expo-router";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/toast";
import { Button, Icon } from "@/src/components/ui";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

export default function Pending() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user, refresh, logout } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const rejected = user?.status === "rejected";

  const check = async () => {
    setBusy(true);
    try {
      const u = await refresh();
      if (u.status === "pending") toast("Richiesta ancora in attesa di approvazione", "info");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.root, { paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xl }]} testID="pending-screen">
      <View style={s.center}>
        <Icon name={rejected ? "account-cancel" : "account-clock"} size={72} color={rejected ? colors.error : colors.brandPrimary} />
        <Text style={s.h} testID="pending-title">
          {rejected ? "RICHIESTA RIFIUTATA" : "IN ATTESA DI APPROVAZIONE"}
        </Text>
        <Text style={s.p}>
          {rejected
            ? "Un amministratore ha rifiutato la tua iscrizione. Se pensi sia un errore contatta il tuo responsabile COGEPA."
            : `Ciao ${user?.name ?? ""}, la tua iscrizione è stata ricevuta. Potrai vedere mappa, armadi e strumenti appena un amministratore approverà il tuo account.`}
        </Text>
        <Text style={s.email}>{user?.email}</Text>
      </View>
      <View style={{ gap: spacing.md }}>
        {!rejected ? <Button title="Verifica stato" icon="refresh" loading={busy} testID="pending-refresh-button" onPress={check} /> : null}
        <Button
          title="Esci"
          icon="logout"
          variant="ghost"
          testID="pending-logout-button"
          onPress={async () => {
            await logout();
            router.replace("/login");
          }}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface, paddingHorizontal: spacing.xl, justifyContent: "space-between" },
  center: { alignItems: "center", gap: spacing.lg, paddingTop: spacing.xxl },
  h: { fontFamily: fonts.display, fontSize: 32, color: c.onSurface, letterSpacing: 1, textAlign: "center" },
  p: { fontFamily: fonts.regular, fontSize: 15, color: c.onSurfaceTertiary, textAlign: "center", lineHeight: 22 },
  email: { fontFamily: fonts.medium, fontSize: 14, color: c.onSurfaceSecondary },
}));
