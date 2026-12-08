import { router } from "expo-router";
import React from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "@/src/components/ui";
import { fonts, makeStyles, spacing } from "@/src/theme";

export default function ScreenHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.wrap, { paddingTop: insets.top + spacing.xs }]}>
      <IconButton icon="arrow-left" testID="header-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/mappa"))} />
      <Text style={s.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={s.right}>{right}</View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.sm, paddingBottom: spacing.xs, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.divider },
  title: { flex: 1, fontFamily: fonts.display, fontSize: 26, color: c.onSurface, letterSpacing: 1, marginLeft: spacing.xs },
  right: { flexDirection: "row", minWidth: 48, justifyContent: "flex-end" },
}));
