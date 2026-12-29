import { loadStrings, locales, type Strings } from "@hikairn/app/i18n";
import { useEffect, useState } from "react";
import { Button, StyleSheet, Text, View } from "react-native";

const language = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);

/** Stands in for the site when it was never opened with a network, which it needs once to keep itself on the phone. */
export function Unreachable({ dark, retry }: { dark: boolean; retry: () => void }) {
  const [t, setT] = useState<Strings>();
  useEffect(() => void loadStrings(locales.find((locale) => locale === language) ?? locales[0]).then(setT), []);
  return (
    <View style={[StyleSheet.absoluteFill, { justifyContent: "center", gap: 24, padding: 32, backgroundColor: dark ? "#1b1b1b" : "#ffffff" }]}>
      {t && <Text style={{ fontSize: 18, textAlign: "center", color: dark ? "#f2f2ee" : "#20262e" }}>{t.firstOpening}</Text>}
      {t && <Button title={t.retry} onPress={retry} />}
    </View>
  );
}
