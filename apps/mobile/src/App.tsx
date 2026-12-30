import { SITE } from "@hikairn/app/site";
import { FILE_TYPES, type FileFormat, type FromPhone, type ToPhone } from "@hikairn/engine";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { BackHandler, Linking, useColorScheme } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import * as recorder from "./recorder.ts";
import { themes } from "./theme.ts";
import { Unreachable } from "./Unreachable.tsx";

/** The site keeps itself on the phone the first time, then opens without a network. What the user saves belongs to this address. */
const HOME = `${SITE}/`;

/** Longest that the logo stays while the site gets ready, in milliseconds. A slow network then shows as such. */
const LONGEST = 5000;
SplashScreen.preventAutoHideAsync();

async function share(name: string, format: FileFormat, content: string) {
  const file = new File(Paths.cache, `${name.replace(/[/\\:*?"<>|]/g, " ").trim()}.${format}`);
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  await shareAsync(file.uri, { mimeType: FILE_TYPES[format] });
}

/** The site is the whole interface. The app only adds what a page cannot do. */
export function App() {
  const page = useRef<WebView<object>>(null);
  /** Whether something is open in the page, which the back button then closes instead of leaving. */
  const open = useRef(false);
  const theme = themes[useColorScheme() === "dark" ? "dark" : "light"];
  useEffect(() => void recorder.carryOn(), []);
  useEffect(() => {
    const timer = setTimeout(SplashScreen.hide, LONGEST);
    return () => clearTimeout(timer);
  }, []);

  const tell = (message: FromPhone) =>
    page.current?.injectJavaScript(`window.dispatchEvent(new CustomEvent("phone", { detail: ${JSON.stringify(message)} })); true;`);
  useEffect(() => {
    const pressed = BackHandler.addEventListener("hardwareBackPress", () => {
      if (open.current) tell({ type: "back" });
      return open.current;
    });
    return () => pressed.remove();
  }, []);

  const receive = (message: ToPhone) => {
    switch (message.type) {
      case "hello":
        SplashScreen.hide();
        return recorder.listen(tell);
      case "start": return recorder.start(message);
      case "pause": return recorder.change("paused");
      case "resume": return recorder.change("recording");
      case "finish": return recorder.change("finished");
      case "forget": return recorder.forget(message.id);
      case "open":
        open.current = message.any;
        return;
      case "share": return share(message.name, message.format, message.content);
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="auto" />
        <WebView<object>
          ref={page} source={{ uri: HOME }} applicationNameForUserAgent="Hikairn" style={{ flex: 1 }}
          geolocationEnabled domStorageEnabled setSupportMultipleWindows={false} overScrollMode="never"
          onLoadStart={() => { open.current = false; }}
          onMessage={({ nativeEvent }) => void receive(JSON.parse(nativeEvent.data))}
          onShouldStartLoadWithRequest={({ url }) => {
            if (url.startsWith(HOME)) return true;
            Linking.openURL(url);
            return false;
          }}
          onRenderProcessGone={() => page.current?.reload()}
          onError={SplashScreen.hide}
          renderError={() => <Unreachable theme={theme} retry={() => page.current?.reload()} />}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
