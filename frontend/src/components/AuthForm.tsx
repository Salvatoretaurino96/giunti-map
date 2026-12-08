import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/src/components/ui";
import { fonts, makeStyles, spacing, useTheme } from "@/src/theme";

const HERO = "https://images.unsplash.com/photo-1702822903693-0a18874d881e?crop=entropy&cs=srgb&fm=jpg&q=70&w=1200";

export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <View style={s.root}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }} keyboardShouldPersistTaps="handled">
        <View style={s.hero}>
          <Image source={{ uri: HERO }} style={s.heroImg} contentFit="cover" />
          <LinearGradient colors={["rgba(16,16,16,0.2)", colors.surface]} style={s.heroImg} />
          <View style={[s.brandRow, { paddingTop: insets.top + spacing.lg }]}>
            <View style={s.logo}>
              <Icon name="transit-connection-variant" size={22} color={colors.onBrandPrimary} />
            </View>
            <Text style={s.brand}>COGEPAPP GIUNTISTI</Text>
          </View>
        </View>
        <Animated.View entering={FadeInDown.duration(400)} style={s.body}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.sub}>{subtitle}</Text>
          <View style={{ gap: spacing.lg, marginTop: spacing.xl }}>{children}</View>
        </Animated.View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { height: 240 },
  heroImg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.xl },
  logo: { width: 40, height: 40, borderRadius: 8, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  brand: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, letterSpacing: 2 },
  body: { paddingHorizontal: spacing.xl, marginTop: -spacing.xl },
  title: { fontFamily: fonts.display, fontSize: 44, color: c.onSurface, letterSpacing: 1, lineHeight: 46 },
  sub: { fontFamily: fonts.regular, fontSize: 15, color: c.onSurfaceTertiary, marginTop: spacing.xs },
}));
