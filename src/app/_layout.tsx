import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { Drawer } from 'expo-router/drawer';
import {
  useFonts,
  Inter_200ExtraLight,
  Inter_300Light,
  Inter_400Regular,
  Inter_500Medium,
} from '@expo-google-fonts/inter';
import { Caveat_500Medium } from '@expo-google-fonts/caveat';

import { DrawerMenu } from '@/components/DrawerMenu';
import { SignIn, Splash } from '@/components/SignIn';
import { AuthProvider, useAuth } from '@/store/AuthProvider';
import { TasksProvider } from '@/store/TasksProvider';
import { VisionProvider } from '@/store/VisionProvider';
import { VisionReview } from '@/components/VisionReview';
import { StorageAlert } from '@/components/StorageAlert';
import { ThemeProvider, useTheme } from '@/theme';

export default function RootLayout() {
  return (
    <ThemeProvider>
      <Root />
    </ThemeProvider>
  );
}

function Root() {
  const theme = useTheme();
  const [loaded] = useFonts({
    Inter_200ExtraLight,
    Inter_300Light,
    Inter_400Regular,
    Inter_500Medium,
    Caveat_500Medium,
  });

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.background);
  }, [theme.background]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

/** With sync set up, ask to sign in first; without it, go straight in (on-device only). */
function Gate() {
  const auth = useAuth();
  if (!auth.ready) return <Splash />;
  if (auth.enabled && !auth.session) return <SignIn />;
  return (
    <TasksProvider>
      <VisionProvider>
        <Navigator />
        <VisionReview />
        {auth.enabled ? <StorageAlert /> : null}
      </VisionProvider>
    </TasksProvider>
  );
}

function Navigator() {
  const theme = useTheme();
  return (
    <Drawer
      drawerContent={(props) => <DrawerMenu {...props} />}
      screenOptions={{
        headerShown: false,
        drawerType: 'front',
        overlayColor: theme.overlay,
        drawerStyle: { backgroundColor: theme.background, width: 280 },
        sceneStyle: { backgroundColor: theme.background },
        swipeEdgeWidth: 40,
      }}
    >
      <Drawer.Screen name="index" options={{ title: 'Kairos' }} />
      <Drawer.Screen name="journal" options={{ title: 'Journal' }} />
      <Drawer.Screen name="daily" options={{ title: 'Daily' }} />
      <Drawer.Screen name="weekly" options={{ title: 'Weekly' }} />
      <Drawer.Screen name="monthly" options={{ title: 'Monthly' }} />
      <Drawer.Screen name="yearly" options={{ title: 'Yearly' }} />
      <Drawer.Screen name="vision" options={{ title: 'Vision board' }} />
      <Drawer.Screen name="ideas" options={{ title: 'Content ideas' }} />
      <Drawer.Screen name="wishlist" options={{ title: 'Wishlist' }} />
      <Drawer.Screen name="budget" options={{ title: 'Budget' }} />
      <Drawer.Screen name="settings" options={{ title: 'Settings' }} />
    </Drawer>
  );
}
