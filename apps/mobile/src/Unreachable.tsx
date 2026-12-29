import { loadStrings, locales, type Strings } from "@hikairn/app/i18n";
import { useEffect, useState } from "react";
import { Button, StyleSheet, Text, View } from "react-native";
import type { Theme } from "./theme.ts";

const language = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);

/** Stands in for the site when it was never opened with a network, which it needs once to keep itself on the phone. */
export function Unreachable({ theme, retry }: { theme: Theme; retry: () => void }) {
  const [t, setT] = useState<Strings>();
  useEffect(() => void loadStrings(locales.find((locale) => locale === language) ?? locales[0]).then(setT), []);
  return (
    <View style={[StyleSheet.absoluteFill, { justifyContent: "center", gap: 24, padding: 32, backgroundColor: theme.background }]}>
      {t && <Text style={{ fontSize: 18, textAlign: "center", color: theme.foreground }}>{t.firstOpening}</Text>}
      {t && <Button title={t.retry} onPress={retry} />}
    </View>
  );
}
