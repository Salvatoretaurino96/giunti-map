import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, IconName, tap } from "@/src/components/ui";
import { usesNativeTabs } from "@/src/navigation";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

const TOOLS: { n: string; title: string; sub: string; icon: IconName; route: string }[] = [
  { n: "01", title: "PFS", sub: "Permute e cartoline", icon: "view-grid", route: "/tools/cartoline" },
  { n: "02", title: "PTE", sub: "Verifica tubetto", icon: "check-circle-outline", route: "/tools/pte" },
  { n: "03", title: "Codici colore", sub: "Tabelle complete e ricerca fibra", icon: "palette", route: "/tools/colori" },
  { n: "04", title: "Ribattitura ottici", sub: "Cartelle PFS condivise con la squadra", icon: "folder-network", route: "/tools/ribattiture" },
  { n: "05", title: "Barcode", sub: "Code 128 per scanner", icon: "barcode", route: "/tools/barcode" },
  { n: "06", title: "Foto GPS", sub: "Timbro con PFS, indirizzo, coordinate e logo", icon: "camera-marker", route: "/tools/foto-gps" },
  { n: "07", title: "Posizioni per anello", sub: "Coordinate e navigazione per anello", icon: "map-marker-path", route: "/tools/anelli" },
  { n: "08", title: "Schema di giunzione", sub: "Più cavi N− / N+ · PDF", icon: "transit-connection-variant", route: "/tools/schema" },
  { n: "09", title: "Budget ottico", sub: "Attenuazione, potenza RX e margine", icon: "calculator-variant", route: "/tools/budget" },
  { n: "10", title: "Proponi posizione", sub: "Nuovi punti o correzioni con GPS e foto", icon: "map-marker-plus", route: "/tools/proponi" },
  { n: "11", title: "Rapportino lavoro", sub: "PDF per il committente · WhatsApp", icon: "file-document-outline", route: "/tools/rapportino" },
];

export default function ToolsHub() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={s.title}>STRUMENTI</Text>
        <Text style={s.sub}>Codici colore, permute, cartoline e ribattiture in un solo posto</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: bottomChrome + spacing.xl }}>
        {TOOLS.map((t, i) => (
          <Animated.View key={t.n} entering={FadeInDown.delay(i * 40)}>
            <Pressable
              testID={`tool-${t.route.split("/").pop()}`}
              onPress={() => {
                tap();
                router.push(t.route as never);
              }}
              style={({ pressed }) => [s.item, pressed && { backgroundColor: colors.surfaceTertiary }]}
            >
              <View style={s.iconBox}>
                <Icon name={t.icon} color={colors.brandPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{t.title}</Text>
                <Text style={s.itemSub}>{t.sub}</Text>
              </View>
              <Text style={s.num}>{t.n}</Text>
            </Pressable>
          </Animated.View>
        ))}
        <Text style={s.note}>Strumenti di supporto: verifica sempre con le specifiche del gestore di rete.</Text>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  title: { fontFamily: fonts.display, fontSize: 36, color: c.onSurface, letterSpacing: 1.5 },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 68, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md },
  iconBox: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontFamily: fonts.semibold, fontSize: 16, color: c.onSurface },
  itemSub: { fontFamily: fonts.regular, fontSize: 12, color: c.onSurfaceTertiary },
  num: { fontFamily: fonts.display, fontSize: 26, color: c.brandPrimary },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center", marginTop: spacing.md },
}));
