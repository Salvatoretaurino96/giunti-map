import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Share, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, formatDate } from "@/src/api";
import { useAuth } from "@/src/auth";
import ScreenHeader from "@/src/components/ScreenHeader";
import { useToast } from "@/src/components/toast";
import { Button, ChipRow, Field, Icon } from "@/src/components/ui";
import { fonts, makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Ottico = { n: number; permuta: string; note: string };
type Folder = { id: string; pfs_code: string; splitter: string; ottici: Ottico[]; notes: string; created_by: string; updated_by_name: string; updated_at: string };

const empty = (count: number): Ottico[] => Array.from({ length: count }, (_, i) => ({ n: i + 1, permuta: "", note: "" }));

export default function Ribattiture() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [pfs, setPfs] = useState("");
  const [splitter, setSplitter] = useState("");
  const [count, setCount] = useState<"8" | "16" | "32">("16");
  const [ottici, setOttici] = useState<Ottico[]>(empty(16));
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [armDel, setArmDel] = useState<string | null>(null);
  const params = useLocalSearchParams<{ pfs?: string; splitter?: string }>();
  const opened = useRef(false);
  useEffect(() => {
    if (params.pfs) setSearch(params.pfs);
  }, [params.pfs]);
  const { data: folders } = useQuery({ queryKey: ["ribattiture", search], queryFn: () => api<Folder[]>(`/ribattiture${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ""}`) });

  useEffect(() => {
    const n = parseInt(count, 10);
    setOttici((o) => (o.length === n ? o : Array.from({ length: n }, (_, i) => o[i] ?? { n: i + 1, permuta: "", note: "" })));
  }, [count]);

  useEffect(() => {
    if (opened.current || !params.pfs || !folders) return;
    const f = folders.find((x) => x.pfs_code === params.pfs && (!params.splitter || x.splitter === params.splitter));
    if (f) {
      opened.current = true;
      load(f);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders, params.pfs, params.splitter]);

  const filled = ottici.filter((o) => o.permuta.trim()).length;
  const asText = () =>
    [`PFS ${pfs.trim().toUpperCase()}${splitter.trim() ? ` · ${splitter.trim()}` : ""}`, ...ottici.filter((o) => o.permuta.trim() || o.note.trim()).map((o) => `O${o.n}: ${o.permuta.trim()}${o.note.trim() ? ` – ${o.note.trim()}` : ""}`), notes.trim()]
      .filter(Boolean)
      .join("\n");

  const save = async () => {
    if (!pfs.trim()) return toast("Inserisci il codice PFS", "error");
    setBusy(true);
    try {
      await api("/ribattiture", { method: "POST", body: { pfs_code: pfs, splitter, ottici, notes } });
      qc.invalidateQueries({ queryKey: ["ribattiture"] });
      toast("Cartella PFS salvata e condivisa con la squadra", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setBusy(false);
    }
  };

  const load = (f: Folder) => {
    setPfs(f.pfs_code);
    setSplitter(f.splitter);
    const n = f.ottici.length > 16 ? "32" : f.ottici.length > 8 ? "16" : "8";
    setCount(n);
    setOttici(Array.from({ length: parseInt(n, 10) }, (_, i) => f.ottici.find((o) => o.n === i + 1) ?? { n: i + 1, permuta: "", note: "" }));
    setNotes(f.notes);
    toast(`Aperta cartella ${f.pfs_code}`, "info");
  };

  const clear = () => {
    setPfs("");
    setSplitter("");
    setOttici(empty(parseInt(count, 10)));
    setNotes("");
  };

  const del = async (id: string) => {
    try {
      await api(`/ribattiture/${id}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["ribattiture"] });
      toast("Cartella eliminata", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Errore", "error");
    }
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="RIBATTITURA OTTICI" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
        <Field label="Nome / codice PFS" testID="rib-pfs-input" value={pfs} onChangeText={setPfs} autoCapitalize="characters" placeholder="es. NA_05/08W22" />
        <Field label="Splitter" testID="rib-splitter-input" value={splitter} onChangeText={setSplitter} placeholder="es. Splitter 1, Primary..." />
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ChipRow
            options={[
              { key: "8", label: "Ottici 1 – 8" },
              { key: "16", label: "Ottici 1 – 16" },
              { key: "32", label: "Ottici 1 – 32" },
            ]}
            value={count}
            onChange={setCount}
            testIDPrefix="rib-count"
          />
        </View>
        <Text style={s.lbl} testID="rib-filled-count">
          OTTICI COMPILATI · {filled} / {ottici.length}
        </Text>
        {ottici.map((o, i) => (
          <View key={o.n} style={s.ottRow}>
            <View style={[s.ottN, o.permuta.trim() ? { backgroundColor: colors.brandPrimary } : null]}>
              <Text style={s.ottNTxt}>O{o.n}</Text>
            </View>
            <TextInput
              testID={`rib-permuta-${o.n}`}
              value={o.permuta}
              onChangeText={(t) => setOttici((arr) => arr.map((x, j) => (j === i ? { ...x, permuta: t } : x)))}
              placeholder="Permuta ID"
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              style={[s.inp, { width: 110 }]}
              selectionColor={colors.brandPrimary}
            />
            <TextInput
              testID={`rib-note-${o.n}`}
              value={o.note}
              onChangeText={(t) => setOttici((arr) => arr.map((x, j) => (j === i ? { ...x, note: t } : x)))}
              placeholder="Note"
              placeholderTextColor={colors.muted}
              style={[s.inp, { flex: 1 }]}
              selectionColor={colors.brandPrimary}
            />
          </View>
        ))}
        <Text style={s.small}>Es. «O7: Via Roma 20» · «Tolta P186 ID 2218». Nel campo ID resta solo il codice.</Text>
        <Field label="Note cartella" testID="rib-notes-input" value={notes} onChangeText={setNotes} multiline placeholder="Annotazioni generali" />
        <Button title="Salva in cartella PFS" icon="content-save" loading={busy} testID="rib-save-button" onPress={save} />
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button
            title="Copia"
            icon="content-copy"
            variant="secondary"
            style={{ flex: 1 }}
            testID="rib-copy-button"
            onPress={async () => {
              await Clipboard.setStringAsync(asText());
              toast("Testo copiato", "success");
            }}
          />
          <Button title="Condividi" icon="share-variant" variant="secondary" style={{ flex: 1 }} testID="rib-share-button" onPress={() => Share.share({ message: asText() })} />
        </View>
        <Button title="Svuota modulo" variant="ghost" testID="rib-clear-button" onPress={clear} />

        <Text style={s.group}>ARCHIVIO CARTELLE PFS · {folders?.length ?? 0}</Text>
        <View style={s.search}>
          <Icon name="magnify" color={colors.muted} />
          <TextInput testID="rib-search-input" value={search} onChangeText={setSearch} placeholder="Cerca PFS, splitter o permuta" placeholderTextColor={colors.muted} style={s.searchInp} selectionColor={colors.brandPrimary} />
        </View>
        {(folders ?? []).map((f) => (
          <Pressable key={f.id} style={s.folder} onPress={() => load(f)} testID={`rib-folder-${f.pfs_code}`}>
            <Icon name="folder" color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={s.folderName}>
                {f.pfs_code}
                {f.splitter ? ` · ${f.splitter}` : ""}
              </Text>
              <Text style={s.small}>
                {f.ottici.filter((o) => o.permuta).length} ottici · {f.updated_by_name} · {formatDate(f.updated_at)}
              </Text>
            </View>
            {f.created_by === user?.id || user?.is_admin ? (
              <Pressable
                testID={`rib-delete-${f.pfs_code}`}
                style={[s.del, armDel === f.id && { backgroundColor: colors.brandPrimary }]}
                onPress={() => (armDel === f.id ? (setArmDel(null), del(f.id)) : (setArmDel(f.id), setTimeout(() => setArmDel(null), 3000)))}
              >
                <Icon name={armDel === f.id ? "check" : "delete-outline"} size={20} color={armDel === f.id ? colors.onBrandPrimary : colors.muted} />
              </Pressable>
            ) : null}
          </Pressable>
        ))}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  lbl: { fontFamily: fonts.medium, fontSize: 12, color: c.onSurfaceTertiary, letterSpacing: 0.8 },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  ottRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  ottN: { width: 44, height: 48, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  ottNTxt: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  inp: { height: 48, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.sm, fontFamily: fonts.regular, fontSize: 15, color: c.onSurface },
  group: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, letterSpacing: 1, marginTop: spacing.lg },
  search: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: c.surfaceTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, minHeight: 48 },
  searchInp: { flex: 1, color: c.onSurface, fontFamily: fonts.regular, fontSize: 15 },
  folder: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, backgroundColor: c.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingLeft: spacing.md },
  folderName: { fontFamily: fonts.semibold, fontSize: 15, color: c.onSurface },
  del: { width: 48, height: 58, alignItems: "center", justifyContent: "center", borderTopRightRadius: radius.md, borderBottomRightRadius: radius.md },
}));
