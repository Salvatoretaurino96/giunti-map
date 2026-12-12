import { Image } from "expo-image";
import React from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts, makeStyles, spacing } from "@/src/theme";

export default function AuthShell({ children }: { children: React.ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={s.root}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        <View style={[s.hero, { paddingTop: insets.top + spacing.lg }]} testID="auth-logo-hero">
          <Image source={require("../../assets/images/cogepa-logo.png")} style={s.logoImg} contentFit="contain" testID="auth-logo-image" />
          <Text style={s.brand} testID="auth-roles">
            GIUNTISTI-IMPIANTISTI
          </Text>
        </View>
        <Animated.View entering={FadeInDown.duration(400)} style={s.body}>
          <View style={{ gap: spacing.lg }}>{children}</View>
          <Text style={s.credit} testID="auth-credit">
            Creato e riservato da Salvatore Taurino e Zazzà per i colleghi dipendenti di Cogepa SPA
          </Text>
        </Animated.View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  // Logo artwork has a white background, so its panel stays white in any theme.
  hero: { backgroundColor: "#FFFFFF", alignItems: "center", paddingBottom: spacing.lg, borderBottomWidth: 3, borderBottomColor: c.brandPrimary },
  logoImg: { width: 280, height: 140 },
  brand: { fontFamily: fonts.display, fontSize: 22, color: "#101010", letterSpacing: 3, marginTop: -spacing.sm, textAlign: "center" },
  body: { paddingHorizontal: spacing.xl, marginTop: spacing.xl },
  credit: { fontFamily: fonts.medium, fontSize: 12, color: c.muted, textAlign: "center", marginTop: spacing.xxl, letterSpacing: 0.5 },
}));
