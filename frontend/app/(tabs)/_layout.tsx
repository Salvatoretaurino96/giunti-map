import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import React from "react";
import { Platform } from "react-native";

import { useAuth } from "@/src/auth";
import { usesNativeTabs } from "@/src/navigation";
import { colors, fonts } from "@/src/theme";

export default function TabsLayout() {
  const { user, loading } = useAuth();
  if (!loading && !user) return <Redirect href="/login" />;

  if (usesNativeTabs) {
    return (
      <NativeTabs tintColor={colors.brandPrimary}>
        <NativeTabs.Trigger name="mappa">
          <NativeTabs.Trigger.Icon sf="map.fill" />
          <NativeTabs.Trigger.Label>FiberCop</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="openfiber">
          <NativeTabs.Trigger.Icon sf="map" />
          <NativeTabs.Trigger.Label>Open Fiber</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="armadi">
          <NativeTabs.Trigger.Icon sf="server.rack" />
          <NativeTabs.Trigger.Label>Armadi</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="registro">
          <NativeTabs.Trigger.Icon sf="list.clipboard.fill" />
          <NativeTabs.Trigger.Label>Registro</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="calcolatore">
          <NativeTabs.Trigger.Icon sf="wrench.and.screwdriver.fill" />
          <NativeTabs.Trigger.Label>Strumenti</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  const icon = (name: React.ComponentProps<typeof MaterialDesignIcons>["name"]) =>
    function TabIcon({ color }: { color: string }) {
      return <MaterialDesignIcons name={name} size={24} color={color} />;
    };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          ...(Platform.OS === "web" ? { height: 64 } : {}),
        },
        tabBarItemStyle: { alignSelf: "center" },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: colors.surface },
      }}
    >
      <Tabs.Screen name="mappa" options={{ title: "FiberCop", tabBarIcon: icon("map-marker-radius"), tabBarButtonTestID: "tab-mappa" }} />
      <Tabs.Screen name="openfiber" options={{ title: "Open Fiber", tabBarIcon: icon("map-marker-radius-outline"), tabBarButtonTestID: "tab-openfiber" }} />
      <Tabs.Screen name="armadi" options={{ title: "Armadi", tabBarIcon: icon("server-network"), tabBarButtonTestID: "tab-armadi" }} />
      <Tabs.Screen name="registro" options={{ title: "Registro", tabBarIcon: icon("clipboard-list"), tabBarButtonTestID: "tab-registro" }} />
      <Tabs.Screen name="calcolatore" options={{ title: "Strumenti", tabBarIcon: icon("toolbox"), tabBarButtonTestID: "tab-calcolatore" }} />
    </Tabs>
  );
}
