import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';

import { useDriveState } from '../../lib/store';
import { colors, fonts } from '../../theme';

type IconName = keyof typeof Ionicons.glyphMap;

const icon = (active: IconName, idle: IconName) =>
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Ionicons name={focused ? active : idle} size={24} color={typeof color === 'string' ? color : undefined} />;
  };

export default function TabsLayout() {
  const { driving } = useDriveState();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.yellow,
        tabBarInactiveTintColor: colors.textMuted,
        // While driving the Drive screen is the whole app: nothing to mis-tap.
        tabBarStyle: driving
          ? { display: 'none' }
          : { backgroundColor: colors.bar, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Drive', tabBarIcon: icon('navigate', 'navigate-outline') }} />
      <Tabs.Screen name="map" options={{ title: 'Map', tabBarIcon: icon('map', 'map-outline') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('options', 'options-outline') }} />
    </Tabs>
  );
}
