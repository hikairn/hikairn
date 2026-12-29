import type { FromPhone, ToPhone } from "@hikairn/engine";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { Linking, useColorScheme } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import * as recorder from "./recorder.ts";
import { Unreachable } from "./Unreachable.tsx";

/** The site keeps itself on the phone the first time, then opens without a network. What the user saves belongs to this address. */
const SITE = "https://hikairn.pages.dev/";

async function share(name: string, content: string) {
  const file = new File(Paths.cache, `${name.replace(/[/\\:*?"<>|]/g, " ").trim()}.gpx`);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  await shareAsync(file.uri, { mimeType: "application/gpx+xml" });
}

/** The site is the whole interface. The app only adds what a page cannot do. */
export function App() {
  const page = useRef<WebView<object>>(null);
  const dark = useColorScheme() === "dark";
  useEffect(() => void recorder.carryOn(), []);

  const tell = (message: FromPhone) =>
    page.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent("phone", { detail: ${JSON.stringify(message)} })); true;`);
  const receive = (message: ToPhone) => {
    switch (message.type) {
      case "hello": return recorder.listen(tell);
      case "start": return recorder.start(message);
      case "pause": return recorder.change("paused");
      case "resume": return recorder.change("recording");
      case "finish": return recorder.change("finished");
      case "forget": return recorder.forget(message.id);
      case "share": return share(message.name, message.content);
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: dark ? "#1b1b1b" : "#ffffff" }}>
        <StatusBar style="auto" />
        <WebView<object>
          ref={page} source={{ uri: SITE }} applicationNameForUserAgent="Hikairn" style={{ flex: 1 }}
          geolocationEnabled domStorageEnabled setSupportMultipleWindows={false} overScrollMode="never"
          onMessage={({ nativeEvent }) => void receive(JSON.parse(nativeEvent.data))}
          onShouldStartLoadWithRequest={({ url }) => {
            if (url.startsWith(SITE)) return true;
            Linking.openURL(url);
            return false;
          }}
          onRenderProcessGone={() => page.current?.reload()}
          renderError={() => <Unreachable dark={dark} retry={() => page.current?.reload()} />}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
