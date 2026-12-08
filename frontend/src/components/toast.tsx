import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { Text } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts, radius, spacing, useTheme } from "@/src/theme";

type Kind = "success" | "error" | "info";
const Ctx = createContext<(msg: string, kind?: Kind) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; kind: Kind; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const show = useCallback((msg: string, kind: Kind = "info") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ msg, kind, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 2800);
  }, []);
  const bg = toast?.kind === "success" ? colors.success : toast?.kind === "error" ? colors.brandPrimary : colors.surfaceInverse;
  const fg = toast?.kind === "info" ? colors.onSurfaceInverse : colors.onSuccess;
  return (
    <Ctx.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={FadeInUp}
          exiting={FadeOutUp}
          testID="toast"
          pointerEvents="none"
          style={{
            position: "absolute",
            top: insets.top + spacing.sm,
            left: spacing.lg,
            right: spacing.lg,
            backgroundColor: bg,
            borderRadius: radius.md,
            padding: spacing.md,
          }}
        >
          <Text style={{ color: fg, fontFamily: fonts.medium, fontSize: 14 }}>{toast.msg}</Text>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
