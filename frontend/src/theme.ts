// Design tokens for CogepappGiuntisti. Dark-only "rosso e nero" industrial theme.
// Keys match the "color" block of /app/design_guidelines.json.

import { useMemo } from "react";
import { Appearance, StyleSheet } from "react-native";

export type ColorScheme = "light" | "dark";

const dark = {
  surface: "#101010",
  onSurface: "#F5F5F5",
  surfaceSecondary: "#1A1A1A",
  onSurfaceSecondary: "#E0E0E0",
  surfaceTertiary: "#242424",
  onSurfaceTertiary: "#B0B0B0",
  surfaceInverse: "#F5F5F5",
  onSurfaceInverse: "#101010",
  muted: "#8A8A8A",

  brand: "#D32F2F",
  onBrand: "#FFFFFF",
  brandPrimary: "#D32F2F",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#B71C1C",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#3E1515",
  onBrandTertiary: "#FFCDD2",

  success: "#2E7D32",
  onSuccess: "#FFFFFF",
  warning: "#F9A825",
  onWarning: "#000000",
  error: "#EF5350",
  onError: "#FFFFFF",
  info: "#0288D1",
  onInfo: "#FFFFFF",

  border: "#333333",
  borderStrong: "#555555",
  divider: "#2A2A2A",
  scrim: "rgba(16,16,16,0.85)",
  glass: "rgba(26,26,26,0.88)",
};

export type ThemeColors = typeof dark;

export const defaultScheme = "dark" satisfies ColorScheme;

export const themes: { light: ThemeColors; dark: ThemeColors } = { light: dark, dark };

export const colors = dark;

export const fonts = {
  display: "BebasNeue",
  regular: "IBMPlexSans-Regular",
  medium: "IBMPlexSans-Medium",
  semibold: "IBMPlexSans-SemiBold",
  bold: "IBMPlexSans-Bold",
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 4, md: 8, lg: 12, pill: 999 };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

setColorScheme?.("dark");

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  return { scheme: "dark", colors: dark };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors: c } = useTheme();
    return useMemo(() => StyleSheet.create(factory(c)), [c]);
  };
}
