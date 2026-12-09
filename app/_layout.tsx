import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { colors } from '../lib/theme';
import { AppHeader } from '../components/AppMenu';

// Custom master header (brand/back + title + hamburger menu) for navigable screens.
const menuHeader = ({ navigation, options }: any) => (
  <AppHeader title={options.title} showBack={navigation.canGoBack?.() ?? false} />
);

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle:      { backgroundColor: colors.bg },
          headerTintColor:  colors.text,
          headerTitleStyle: { fontWeight: '600' },
          contentStyle:     { backgroundColor: colors.bg },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="index"      options={{ header: menuHeader }} />
        <Stack.Screen name="login"      options={{ headerShown: false }} />
        <Stack.Screen name="join"       options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="setup"      options={{ title: 'Set Your North Star', headerBackTitle: 'Back' }} />
        <Stack.Screen name="plan"       options={{ title: 'Action Plan',       header: menuHeader }} />
        <Stack.Screen name="supporters" options={{ title: 'Supporters',        header: menuHeader }} />
        <Stack.Screen name="timeline"   options={{ title: 'Timeline',          header: menuHeader }} />
        <Stack.Screen name="sevens"     options={{ title: 'Seven Seven Seven', header: menuHeader }} />
        <Stack.Screen name="profile"    options={{ title: 'Profile',           header: menuHeader }} />
        <Stack.Screen name="admin"      options={{ title: 'Admin',             header: menuHeader }} />
        <Stack.Screen name="milestone"  options={{ title: 'Milestone',         header: menuHeader }} />
      </Stack>
    </>
  );
}
