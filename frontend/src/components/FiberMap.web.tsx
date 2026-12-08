import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { View } from "react-native";

import { FiberMapHandle, FiberMapProps, MAP_HTML, MapCommand } from "./map-html";

// Web preview: same Leaflet document in an iframe, bridged with postMessage.
const FiberMap = forwardRef<FiberMapHandle, FiberMapProps>(function FiberMap({ markers, onSelect }, ref) {
  const frame = useRef<any>(null);
  const ready = useRef(false);
  const markersRef = useRef(markers);
  markersRef.current = markers;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const send = useCallback((c: MapCommand) => {
    if (ready.current) frame.current?.contentWindow?.postMessage(JSON.stringify(c), "*");
  }, []);
  useImperativeHandle(ref, () => ({ send }), [send]);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (m.type === "ready") {
          ready.current = true;
          send({ cmd: "markers", data: markersRef.current });
        } else if (m.type === "select") onSelectRef.current(m.id);
        else if (m.type === "deselect") onSelectRef.current(null);
      } catch {}
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [send]);

  useEffect(() => {
    send({ cmd: "markers", data: markers });
  }, [markers, send]);

  return (
    <View style={{ flex: 1 }} testID="fiber-map">
      {React.createElement("iframe", {
        ref: frame,
        srcDoc: MAP_HTML,
        style: { border: 0, width: "100%", height: "100%" },
        title: "mappa",
      })}
    </View>
  );
});

export default FiberMap;
