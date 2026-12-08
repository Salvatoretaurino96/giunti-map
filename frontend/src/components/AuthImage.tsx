import { Image, ImageStyle } from "expo-image";
import React from "react";
import { Platform, StyleProp } from "react-native";

import { fileUrl, getToken } from "@/src/api";

export default function AuthImage({ path, style, testID }: { path: string; style: StyleProp<ImageStyle>; testID?: string }) {
  const token = getToken() ?? "";
  const source =
    Platform.OS === "web"
      ? { uri: `${fileUrl(path)}?token=${encodeURIComponent(token)}` }
      : { uri: fileUrl(path), headers: { Authorization: `Bearer ${token}` } };
  return <Image testID={testID} source={source} style={style} contentFit="cover" transition={200} cachePolicy="disk" />;
}
