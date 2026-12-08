import { router } from "expo-router";
import React, { useState } from "react";
import { Pressable, Text } from "react-native";

import { useAuth } from "@/src/auth";
import AuthShell from "@/src/components/AuthForm";
import { Button, Field } from "@/src/components/ui";
import { fonts, useTheme } from "@/src/theme";

export default function Login() {
  const { login } = useAuth();
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr("");
    if (!email.trim() || !password) return setErr("Inserisci email e password");
    setBusy(true);
    try {
      await login(email.trim(), password);
      router.replace("/(tabs)/mappa");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Accesso non riuscito");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="ACCEDI AL CAMPO" subtitle="Armadi, schemi di giunzione e registro interventi Open Fiber · FiberCop">
      <Field label="Email" testID="login-email-input" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="nome@azienda.it" />
      <Field label="Password" testID="login-password-input" value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••••" onSubmitEditing={submit} returnKeyType="go" />
      {err ? (
        <Text testID="login-error" style={{ color: colors.error, fontFamily: fonts.medium }}>
          {err}
        </Text>
      ) : null}
      <Button title="Accedi" icon="login" testID="login-submit-button" loading={busy} onPress={submit} />
      <Pressable testID="go-register-link" onPress={() => router.push("/register")} style={{ paddingVertical: 12, alignItems: "center" }}>
        <Text style={{ color: colors.onSurfaceTertiary, fontFamily: fonts.regular }}>
          Nuovo giuntista? <Text style={{ color: colors.brandPrimary, fontFamily: fonts.semibold }}>Crea un account</Text>
        </Text>
      </Pressable>
      <Text testID="demo-hint" style={{ color: colors.muted, fontFamily: fonts.regular, fontSize: 12, textAlign: "center" }}>
        Demo: demo@cogepapp.it · Demo1234!
      </Text>
    </AuthShell>
  );
}
