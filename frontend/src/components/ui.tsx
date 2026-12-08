import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";

import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

export type IconName = React.ComponentProps<typeof MaterialDesignIcons>["name"];

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useTheme();
  return <MaterialDesignIcons name={name} size={size} color={color ?? colors.onSurface} />;
}

export function tap() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
}

type BtnProps = {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = "primary", icon, loading, disabled, testID, style }: BtnProps) {
  const s = useStyles();
  const { colors } = useTheme();
  const bg =
    variant === "primary" ? colors.brandPrimary : variant === "danger" ? colors.brandTertiary : variant === "secondary" ? colors.surfaceTertiary : "transparent";
  const fg = variant === "primary" ? colors.onBrandPrimary : variant === "danger" ? colors.onBrandTertiary : colors.onSurface;
  return (
    <Pressable
      testID={testID}
      disabled={disabled || loading}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        variant === "ghost" && s.btnGhost,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={fg} /> : null}
          <Text style={[s.btnText, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, testID, color, filled }: { icon: IconName; onPress: () => void; testID?: string; color?: string; filled?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [s.iconBtn, filled && { backgroundColor: colors.surfaceTertiary }, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon name={icon} size={22} color={color} />
    </Pressable>
  );
}

export function Field({ label, error, style, testID, ...rest }: TextInputProps & { label: string; error?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[s.field, style as StyleProp<ViewStyle>]}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        testID={testID}
        placeholderTextColor={colors.muted}
        selectionColor={colors.brandPrimary}
        style={[s.input, error ? { borderColor: colors.error } : null, rest.multiline ? s.inputMulti : null]}
        {...rest}
      />
      {error ? <Text style={s.errorText}>{error}</Text> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress, testID, dotColor }: { label: string; selected: boolean; onPress: () => void; testID?: string; dotColor?: string }) {
  const s = useStyles();
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[s.chip, selected && s.chipSel]}
    >
      {dotColor ? <View style={[s.dot, { backgroundColor: dotColor }]} /> : null}
      <Text style={[s.chipText, selected && s.chipTextSel]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
  colorsMap,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testIDPrefix: string;
  colorsMap?: Partial<Record<T, string>>;
}) {
  const s = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow} style={s.chipRowWrap}>
      {options.map((o) => (
        <Chip
          key={o.key}
          label={o.label}
          selected={value === o.key}
          onPress={() => onChange(o.key)}
          testID={`${testIDPrefix}-${o.key.toLowerCase().replace(/\s/g, "-")}`}
          dotColor={colorsMap?.[o.key]}
        />
      ))}
    </ScrollView>
  );
}

export function Badge({ label, color, textColor }: { label: string; color: string; textColor: string }) {
  const s = useStyles();
  return (
    <View style={[s.badge, { backgroundColor: color }]}>
      <Text style={[s.badgeText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { colors } = useTheme();
  const map: Record<string, [string, string, string]> = {
    attivo: [colors.success, colors.onSuccess, "ATTIVO"],
    in_lavorazione: [colors.warning, colors.onWarning, "IN LAVORAZIONE"],
    guasto: [colors.brandPrimary, colors.onBrandPrimary, "GUASTO"],
    pianificato: [colors.info, colors.onInfo, "PIANIFICATO"],
  };
  const [bg, fg, l] = map[status] ?? [colors.surfaceTertiary, colors.onSurface, status];
  return <Badge label={l} color={bg} textColor={fg} />;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  const s = useStyles();
  return <Text style={s.section}>{children}</Text>;
}

export function StateView({ icon, title, subtitle, action, testID }: { icon: IconName; title: string; subtitle?: string; action?: React.ReactNode; testID?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.state} testID={testID}>
      <Icon name={icon} size={48} color={colors.brandPrimary} />
      <Text style={s.stateTitle}>{title}</Text>
      {subtitle ? <Text style={s.stateSub}>{subtitle}</Text> : null}
      {action}
    </View>
  );
}

export function Loading() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xxl }}>
      <ActivityIndicator color={colors.brandPrimary} size="large" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  btn: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  btnGhost: { borderWidth: 1, borderColor: c.borderStrong },
  btnText: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: 0.5, textTransform: "uppercase" },
  iconBtn: { width: 48, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  field: { gap: spacing.xs },
  label: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, textTransform: "uppercase", letterSpacing: 1 },
  input: {
    minHeight: 50,
    backgroundColor: c.surfaceTertiary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: spacing.md,
    color: c.onSurface,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  inputMulti: { minHeight: 96, paddingTop: spacing.md, textAlignVertical: "top" },
  errorText: { color: c.error, fontFamily: fonts.regular, fontSize: 12 },
  chipRowWrap: { flexGrow: 0, height: 56 },
  chipRow: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center" },
  chip: {
    height: 36,
    flexShrink: 0,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceSecondary,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chipSel: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: c.onSurfaceSecondary },
  chipTextSel: { color: c.onBrandPrimary },
  dot: { width: 10, height: 10, borderRadius: 5 },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm, alignSelf: "flex-start" },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8 },
  section: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1, marginTop: spacing.lg, marginBottom: spacing.sm },
  state: { alignItems: "center", justifyContent: "center", padding: spacing.xxl, gap: spacing.md },
  stateTitle: { fontFamily: fonts.semibold, fontSize: 17, color: c.onSurface, textAlign: "center" },
  stateSub: { fontFamily: fonts.regular, fontSize: 14, color: c.muted, textAlign: "center" },
}));
