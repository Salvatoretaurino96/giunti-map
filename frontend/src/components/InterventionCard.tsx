import { router } from "expo-router";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { formatDate, Intervention, KINDS } from "@/src/api";
import { Icon, IconName } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function InterventionCard({ item, mine, onDelete }: { item: Intervention; mine: boolean; onDelete?: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const k = KINDS.find((x) => x.key === item.kind);
  const [arm, setArm] = useState(false);
  return (
    <Pressable testID={`intervention-item-${item.id}`} onPress={() => router.push(`/cabinet/${item.cabinet_id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
      <View style={s.iconBox}>
        <Icon name={(k?.icon ?? "wrench") as IconName} size={22} color={colors.brandPrimary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={s.row}>
          <Text style={s.code}>{item.cabinet_code}</Text>
          <Text style={s.date}>{formatDate(item.date)}</Text>
        </View>
        <Text style={s.kind}>
          {(k?.label ?? item.kind).toUpperCase()}
          {item.fibers_spliced ? ` · ${item.fibers_spliced}F` : ""}
          {item.measured_loss_db != null ? ` · ${item.measured_loss_db.toFixed(2)} dB` : ""}
          {item.wavelength_nm ? ` @${item.wavelength_nm}nm` : ""}
        </Text>
        {item.description ? (
          <Text style={s.desc} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}
        <View style={s.row}>
          <View style={s.userRow}>
            <Icon name="account-hard-hat" size={14} color={colors.muted} />
            <Text style={s.user}>{mine ? "Tu" : item.user_name}</Text>
          </View>
          {mine && onDelete ? (
            <Pressable
              testID={`intervention-delete-${item.id}`}
              hitSlop={6}
              onPress={() => (arm ? onDelete() : (setArm(true), setTimeout(() => setArm(false), 3000)))}
              style={[s.del, arm && { backgroundColor: colors.brandPrimary, width: "auto", paddingHorizontal: spacing.md }]}
            >
              {arm ? <Text style={s.confirm}>Conferma</Text> : <Icon name="delete-outline" size={20} color={colors.muted} />}
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: "row", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: spacing.md },
  iconBox: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  code: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1 },
  date: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary },
  kind: { fontFamily: fonts.semibold, fontSize: 12, color: c.brandPrimary, letterSpacing: 0.5 },
  desc: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceSecondary },
  userRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  user: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  del: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  confirm: { fontFamily: fonts.semibold, fontSize: 13, color: c.onBrandPrimary },
}));
