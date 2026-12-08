import * as Clipboard from "expo-clipboard";
import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, IconButton } from "@/src/components/ui";
import { code128 } from "@/src/fiber";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

const RECENT_KEY = "barcode_recent";
const HEIGHTS = { bassa: 60, media: 100, alta: 150 };

// Barcode surface is always white with black bars, so scanners read it in any theme.
function Bars({ modules, width, height, testID }: { modules: number[]; width: number; height: number; testID?: string }) {
  const quiet = 10;
  const total = modules.reduce((a, b) => a + b, 0) + quiet * 2;
  const unit = width / total;
  return (
    <View testID={testID} style={{ width, height, backgroundColor: "#FFFFFF", flexDirection: "row", paddingHorizontal: quiet * unit }}>
      {modules.map((w, i) => (
        <View key={i} style={{ width: w * unit, height, backgroundColor: i % 2 === 0 ? "#000000" : "#FFFFFF" }} />
      ))}
    </View>
  );
}

export default function BarcodeScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const toast = useToast();
  const [text, setText] = useState("");
  const [kb, setKb] = useState<"num" | "text">("num");
  const [h, setH] = useState<keyof typeof HEIGHTS>("media");
  const [recent, setRecent] = useState<string[]>([]);
  const [full, setFull] = useState(false);
  const [boxW, setBoxW] = useState(320);
  const modules = useMemo(() => code128(text.trim()), [text]);

  useEffect(() => {
    storage.getItem(RECENT_KEY, [] as string[]).then((r) => setRecent((r as string[]) ?? []));
  }, []);

  const remember = (v: string) => {
    if (!v) return;
    const next = [v, ...recent.filter((x) => x !== v)].slice(0, 10);
    setRecent(next);
    storage.setItem(RECENT_KEY, next);
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="BARCODE CODE 128" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View>
          <Text style={s.lbl}>NUMERO / TESTO DA CODIFICARE · {text.length} / 48</Text>
          <TextInput
            testID="barcode-input"
            value={text}
            onChangeText={(t) => setText(t.slice(0, 48))}
            onBlur={() => remember(text.trim())}
            keyboardType={kb === "num" ? "number-pad" : "default"}
            autoCapitalize="characters"
            placeholder="es. 1234567890"
            placeholderTextColor={colors.muted}
            style={s.input}
            selectionColor={colors.brandPrimary}
          />
        </View>
        <View style={{ marginHorizontal: -spacing.lg, gap: spacing.xs }}>
          <ChipRow
            options={[
              { key: "num", label: "Tastiera solo numeri" },
              { key: "text", label: "Testo completo" },
            ]}
            value={kb}
            onChange={setKb}
            testIDPrefix="barcode-kb"
          />
          <ChipRow
            options={[
              { key: "bassa", label: "Barre basse" },
              { key: "media", label: "Medie" },
              { key: "alta", label: "Alte" },
            ]}
            value={h}
            onChange={setH}
            testIDPrefix="barcode-height"
          />
        </View>
        <View style={s.preview} onLayout={(e) => setBoxW(e.nativeEvent.layout.width - spacing.lg * 2)}>
          {modules ? (
            <>
              <Bars modules={modules} width={boxW} height={HEIGHTS[h]} testID="barcode-bars" />
              <Text style={s.code} testID="barcode-text">
                {text.trim()}
              </Text>
            </>
          ) : (
            <Text style={s.empty} testID="barcode-empty">
              {text ? "Carattere non supportato (usa lettere, numeri e simboli standard)" : "Scrivi un codice per generare il barcode"}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button title="Schermo" icon="fullscreen" style={{ flex: 1 }} disabled={!modules} testID="barcode-fullscreen-button" onPress={() => (remember(text.trim()), setFull(true))} />
          <Button
            title="Copia"
            icon="content-copy"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={!text}
            testID="barcode-copy-button"
            onPress={async () => {
              await Clipboard.setStringAsync(text.trim());
              toast("Copiato", "success");
            }}
          />
        </View>
        {recent.length ? (
          <View style={{ gap: spacing.sm }}>
            <View style={s.rowBetween}>
              <Text style={s.lbl}>ULTIMI CODICI</Text>
              <Pressable
                testID="barcode-clear-recent"
                onPress={() => {
                  setRecent([]);
                  storage.setItem(RECENT_KEY, []);
                }}
              >
                <Text style={s.link}>Cancella</Text>
              </Pressable>
            </View>
            {recent.map((r) => (
              <Pressable key={r} style={s.recent} onPress={() => setText(r)} testID={`barcode-recent-${r}`}>
                <Text style={s.recentTxt}>{r}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)} supportedOrientations={["portrait", "landscape"]}>
        <View style={s.full} testID="barcode-fullscreen" onLayout={(e) => setBoxW(Math.min(e.nativeEvent.layout.width - 32, 900))}>
          <View style={[s.close, { top: insets.top + spacing.sm }]}>
            <IconButton icon="close" testID="barcode-fullscreen-close" color="#000000" onPress={() => setFull(false)} />
          </View>
          {modules ? <Bars modules={modules} width={boxW} height={HEIGHTS[h] * 1.6} /> : null}
          <Text style={s.fullCode}>{text.trim()}</Text>
          <Text style={s.fullHint}>Alza la luminosità dello schermo per una lettura migliore</Text>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 0.8, marginBottom: spacing.xs },
  input: { height: 60, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, fontFamily: fonts.display, fontSize: 30, color: c.onSurface, letterSpacing: 2 },
  preview: { backgroundColor: "#FFFFFF", borderRadius: radius.lg, padding: spacing.lg, alignItems: "center", gap: spacing.sm, minHeight: 120, justifyContent: "center" },
  code: { fontFamily: fonts.semibold, fontSize: 18, color: "#000000", letterSpacing: 3 },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: "#555555", textAlign: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: c.brandPrimary, padding: spacing.sm },
  recent: { minHeight: 48, justifyContent: "center", paddingHorizontal: spacing.md, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  recentTxt: { fontFamily: fonts.semibold, fontSize: 16, color: c.onSurface, letterSpacing: 1 },
  full: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.lg },
  close: { position: "absolute", right: spacing.md },
  fullCode: { fontFamily: fonts.bold, fontSize: 28, color: "#000000", letterSpacing: 4 },
  fullHint: { fontFamily: fonts.regular, fontSize: 13, color: "#555555" },
}));
