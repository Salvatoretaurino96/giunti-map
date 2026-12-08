import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ColorSwatch from "@/src/components/ColorSwatch";
import ResultPanel from "@/src/components/ResultPanel";
import ScreenHeader from "@/src/components/ScreenHeader";
import Stepper from "@/src/components/Stepper";
import { ChipRow } from "@/src/components/ui";
import { COLOR_CODES } from "@/src/fiber";
import { fonts, makeStyles, spacing } from "@/src/theme";

type Mode = "quartina" | "cartolina" | "fibra";
const PAL = COLOR_CODES.fibercop.colors.slice(0, 8);
const MAX_FIBER = 384;

export default function Cartoline() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>("quartina");
  const [q, setQ] = useState(1);
  const [qp, setQp] = useState(1);
  const [cart, setCart] = useState(1);
  const [cp, setCp] = useState(1);
  const [fib, setFib] = useState(1);

  const fiber = mode === "quartina" ? (q - 1) * 4 + qp : mode === "cartolina" ? (cart - 1) * 8 + cp : fib;
  const cartolina = Math.ceil(fiber / 8);
  const posCart = ((fiber - 1) % 8) + 1;
  const quartina = Math.ceil(fiber / 4);
  const posQ = ((fiber - 1) % 4) + 1;
  const color = PAL[posCart - 1];

  return (
    <View style={s.root}>
      <ScreenHeader title="PFS · CARTOLINE" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}>
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow
            options={[
              { key: "quartina", label: "Da quartina" },
              { key: "cartolina", label: "Da cartolina" },
              { key: "fibra", label: "Da N° fibra" },
            ]}
            value={mode}
            onChange={setMode}
            testIDPrefix="cartoline-mode"
          />
        </View>
        <Text style={s.info}>Lato rastrelliera · i colori si ripetono ogni 8 fibre: ogni cartolina (2 quartine) riparte da ROSSO e finisce con ROSA.</Text>

        {mode === "quartina" ? (
          <>
            <Stepper label="N° quartina" value={q} onChange={setQ} min={1} max={96} testID="cartoline-quartina" />
            <Stepper label="Posizione" value={qp} onChange={setQp} min={1} max={4} testID="cartoline-quartina-pos" />
          </>
        ) : null}
        {mode === "cartolina" ? (
          <>
            <Stepper label="N° cartolina" value={cart} onChange={setCart} min={1} max={48} testID="cartoline-cartolina" />
            <Text style={s.lbl}>POSIZIONE NELLA CARTOLINA</Text>
            <View style={s.posRow}>
              {PAL.map((c, i) => (
                <Pressable key={c.name} style={[s.pos, cp === i + 1 && s.posSel]} onPress={() => setCp(i + 1)} testID={`cartoline-pos-${i + 1}`}>
                  <ColorSwatch name={c.name} hex={c.hex} label={i + 1} size={34} />
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        {mode === "fibra" ? <Stepper label="N° fibra globale" value={fib} onChange={setFib} min={1} max={MAX_FIBER} testID="cartoline-fibra" /> : null}

        <ResultPanel
          title="RISULTATO FIBERCOP"
          testID="cartoline-result"
          color={color}
          lines={[
            ["Fibra globale", String(fiber)],
            ["Cartolina", String(cartolina)],
            ["Pos. cartolina", String(posCart)],
            ["Quartina", String(quartina)],
            ["Pos. quartina", String(posQ)],
          ]}
        />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  info: { fontFamily: fonts.regular, fontSize: 13, color: c.onSurfaceTertiary, lineHeight: 19 },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 0.8, marginBottom: -spacing.sm },
  posRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pos: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
  posSel: { borderColor: c.brandPrimary },
}));
