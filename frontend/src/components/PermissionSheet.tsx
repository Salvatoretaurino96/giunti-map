import React from "react";
import { Linking, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Icon, IconName } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

// Pre-permission explanation, and the "Open Settings" path once the OS will not ask again.
export default function PermissionSheet({
  visible,
  icon,
  title,
  message,
  blocked,
  onContinue,
  onClose,
}: {
  visible: boolean;
  icon: IconName;
  title: string;
  message: string;
  blocked: boolean;
  onContinue: () => void;
  onClose: () => void;
}) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} testID="permission-backdrop" />
      <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.lg }]} testID="permission-sheet">
        <View style={s.handle} />
        <Icon name={icon} size={40} color={colors.brandPrimary} />
        <Text style={s.title}>{title}</Text>
        <Text style={s.msg}>{blocked ? `${message}\n\nL'accesso è stato negato. Abilitalo dalle impostazioni del dispositivo.` : message}</Text>
        {blocked ? (
          <Button
            title="Apri impostazioni"
            icon="cog"
            testID="permission-open-settings-button"
            onPress={() => {
              Linking.openSettings();
              onClose();
            }}
          />
        ) : (
          <Button title="Continua" testID="permission-continue-button" onPress={onContinue} />
        )}
        <Button title="Non ora" variant="ghost" testID="permission-cancel-button" onPress={onClose} />
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: {
    backgroundColor: c.surfaceSecondary,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
    borderTopWidth: 1,
    borderColor: c.border,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.borderStrong, marginBottom: spacing.sm },
  title: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface, letterSpacing: 1 },
  msg: { fontFamily: fonts.regular, fontSize: 15, color: c.onSurfaceTertiary, lineHeight: 22 },
}));
