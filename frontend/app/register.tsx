import { router } from "expo-router";
import React, { useState } from "react";
import { Pressable, Text } from "react-native";

import { useAuth } from "@/src/auth";
import AuthShell from "@/src/components/AuthForm";
import { Button, Field } from "@/src/components/ui";
import { fonts, useTheme } from "@/src/theme";

export default function Register() {
  const { register } = useAuth();
  const { colors } = useTheme();
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr("");
    if (name.trim().length < 2) return setErr("Inserisci nome e cognome");
    if (!email.includes("@")) return setErr("Email non valida");
    if (password.length < 8) return setErr("La password deve avere almeno 8 caratteri");
    setBusy(true);
    try {
      await register(name.trim(), email.trim(), password, company.trim());
      router.replace("/(tabs)/mappa");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Registrazione non riuscita");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="NUOVO GIUNTISTA" subtitle="Crea il tuo account e condividi i dati degli armadi con la squadra">
      <Field label="Nome e cognome" testID="register-name-input" value={name} onChangeText={setName} placeholder="Mario Rossi" />
      <Field label="Ditta (opzionale)" testID="register-company-input" value={company} onChangeText={setCompany} placeholder="Cogepapp" />
      <Field label="Email" testID="register-email-input" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="nome@azienda.it" />
      <Field label="Password" testID="register-password-input" value={password} onChangeText={setPassword} secureTextEntry placeholder="Minimo 8 caratteri" />
      {err ? (
        <Text testID="register-error" style={{ color: colors.error, fontFamily: fonts.medium }}>
          {err}
        </Text>
      ) : null}
      <Button title="Crea account" icon="account-plus" testID="register-submit-button" loading={busy} onPress={submit} />
      <Pressable testID="go-login-link" onPress={() => router.back()} style={{ paddingVertical: 12, alignItems: "center" }}>
        <Text style={{ color: colors.onSurfaceTertiary, fontFamily: fonts.regular }}>
          Hai già un account? <Text style={{ color: colors.brandPrimary, fontFamily: fonts.semibold }}>Accedi</Text>
        </Text>
      </Pressable>
    </AuthShell>
  );
}
