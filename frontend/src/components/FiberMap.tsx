import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";

import { FiberMapHandle, FiberMapProps, MAP_HTML, MapCommand } from "./map-html";

function script(c: MapCommand) {
  switch (c.cmd) {
    case "markers":
      return `window.setMarkers(${JSON.stringify(c.data)},${JSON.stringify(c.clusters)});true;`;
    case "select":
      return `window.setSelected(${JSON.stringify(c.id)});true;`;
    case "fly":
      return `window.flyTo(${c.lat},${c.lng},${c.z ?? 16});true;`;
    case "me":
      return `window.setMe(${c.lat},${c.lng});true;`;
  }
}

const FiberMap = forwardRef<FiberMapHandle, FiberMapProps>(function FiberMap({ markers, clusters, onSelect, onBounds }, ref) {
  const wv = useRef<WebView>(null);
  const ready = useRef(false);
  const send = useCallback((c: MapCommand) => {
    if (ready.current) wv.current?.injectJavaScript(script(c));
  }, []);
  useImperativeHandle(ref, () => ({ send }), [send]);
  useEffect(() => {
    send({ cmd: "markers", data: markers, clusters });
  }, [markers, clusters, send]);
  return (
    <WebView
      ref={wv}
      testID="fiber-map"
      originWhitelist={["*"]}
      source={{ html: MAP_HTML }}
      style={styles.map}
      javaScriptEnabled
      domStorageEnabled
      onMessage={(e) => {
        try {
          const m = JSON.parse(e.nativeEvent.data);
          if (m.type === "ready") {
            ready.current = true;
            send({ cmd: "markers", data: markers, clusters });
          } else if (m.type === "bounds") onBounds(m);
          else if (m.type === "select") onSelect(m.id);
          else if (m.type === "deselect") onSelect(null);
        } catch {}
      }}
    />
  );
});

const styles = StyleSheet.create({ map: { flex: 1, backgroundColor: "transparent" } });

export default FiberMap;
