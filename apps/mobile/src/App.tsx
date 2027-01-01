import { SITE } from "@hikairn/app/site";
import { FILE_TYPES, type FileFormat, type FromPhone, type ToPhone } from "@hikairn/app/messages";
import { OPENING } from "@hikairn/app/stones";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Share, useColorScheme, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { Cover } from "./Cover.tsx";
import { askGoogle } from "./google.ts";
import * as recorder from "./recorder.ts";
import { themes } from "./theme.ts";
import { Unreachable } from "./Unreachable.tsx";

/**
 * The site keeps itself on the phone the first time, then opens without a network. What the user
 * saves belongs to this address.
 */
const HOME = `${SITE}/`;

async function share(name: string, format: FileFormat, content: string) {
  const file = new File(Paths.cache, `${name.replace(/[/\\:*?"<>|]/g, " ").trim()}.${format}`);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  await shareAsync(file.uri, { mimeType: FILE_TYPES[format] });
}

/** Shows the site, and adds what a page cannot do. */
export function App() {
  const page = useRef<WebView<object>>(null);
  /** Whether something is open in the page, which the back button then closes instead of leaving. */
  const open = useRef(false);
  const [ready, setReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const theme = themes[useColorScheme() === "dark" ? "dark" : "light"];
  useEffect(() => void recorder.carryOn(), []);

  const tell = (message: FromPhone) =>
    page.current?.injectJavaScript(
      `window.dispatchEvent(new CustomEvent("phone", { detail: ${JSON.stringify(message)} })); true;`,
    );
  useEffect(() => {
    const pressed = BackHandler.addEventListener("hardwareBackPress", () => {
      if (open.current) tell({ type: "back" });
      return open.current;
    });
    return () => pressed.remove();
  }, []);

  const receive = async (message: ToPhone) => {
    switch (message.type) {
      case "hello":
        return recorder.listen(tell);
      case "shown":
        return setReady(true);
      case "start":
        return recorder.start(message);
      case "pause":
        return recorder.change("paused");
      case "resume":
        return recorder.change("recording");
      case "finish":
        return recorder.change("finished");
      case "forget":
        return recorder.forget(message.id);
      case "open":
        open.current = message.any;
        return;
      case "share":
        return share(message.name, message.format, message.content);
      case "send":
        return Share.share({ message: message.text });
      case "warn":
        return recorder.warn(message.away);
      case "google":
        return tell({ type: "google", ...(await askGoogle(message.client, message.nonce)) });
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="auto" />
        <View style={{ flex: 1 }}>
          <WebView<object>
            ref={page}
            source={{ uri: HOME }}
            applicationNameForUserAgent="Hikairn"
            style={{ flex: 1 }}
            geolocationEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            overScrollMode="never"
            onLoadStart={() => {
              open.current = false;
            }}
            onLoadEnd={() => {
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setReady(true), OPENING.longest);
            }}
            onMessage={({ nativeEvent }) => void receive(JSON.parse(nativeEvent.data))}
            onShouldStartLoadWithRequest={({ url }) => {
              if (url.startsWith(HOME)) return true;
              Linking.openURL(url);
              return false;
            }}
            onRenderProcessGone={() => page.current?.reload()}
            onError={() => setReady(true)}
            renderError={() => <Unreachable theme={theme} retry={() => page.current?.reload()} />}
          />
          <Cover theme={theme} ready={ready} />
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
