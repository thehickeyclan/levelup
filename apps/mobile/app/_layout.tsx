import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { Stack, usePathname, useRootNavigationState, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { PlayfairDisplay_400Regular, PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display';
import { AuthProvider } from '@/lib/auth';
import { colors, marketColors } from '@/lib/theme';
import { getNotificationDeepLink } from '@/lib/push';
import { LaunchMark } from '@/components/launch-mark';
import { MobileCartProvider } from '@/lib/mobile-cart';

// Keep the native launch screen only until the real navigator is ready.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: false, duration: 180 });

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const isMarketScreen =
    pathname === '/market' ||
    pathname === '/my-market' ||
    pathname === '/collect' ||
    pathname === '/shoe-scan' ||
    pathname.startsWith('/seller/') ||
    pathname.startsWith('/listing/') ||
    pathname === '/add-shoe' ||
    pathname.startsWith('/manage-listing/') ||
    pathname.startsWith('/make-offer/') ||
    pathname === '/market-offers' ||
    pathname === '/market-activity' ||
    pathname.startsWith('/market-trade/') ||
    pathname.startsWith('/order/');
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    PlayfairDisplay_400Regular,
    PlayfairDisplay_700Bold,
  });

  // Cold start from a push: navigating before the root navigator has mounted
  // throws the expo-router error screen. Hold the tapped link until the
  // navigation state exists, then push once.
  const navigationState = useRootNavigationState();
  const navReady = Boolean(navigationState?.key);
  const handledInitialPush = useRef(false);

  useEffect(() => {
    let mounted = true;
    const update = (reduce: boolean) => {
      if (mounted) SplashScreen.setOptions({ fade: !reduce, duration: 180 });
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { mounted = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && navReady) void SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError, navReady]);

  useEffect(() => {
    if (!navReady || handledInitialPush.current) return;
    handledInitialPush.current = true;
    const initialResponse = Notifications.getLastNotificationResponse();
    if (initialResponse) {
      const data = initialResponse.notification.request.content.data as Record<string, unknown>;
      const href = getNotificationDeepLink(data);
      if (href) setTimeout(() => router.push(href as never), 0);
    }
  }, [navReady, router]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, unknown>;
      const href = getNotificationDeepLink(data);
      if (href) router.push(href as never);
    });
    return () => sub.remove();
  }, [router]);

  if (!fontsLoaded && !fontError) return <LaunchMark />;

  return (
    <AuthProvider>
      <MobileCartProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: {
              backgroundColor: isMarketScreen ? marketColors.background : colors.background,
            },
            headerTintColor: isMarketScreen ? marketColors.text : colors.accent,
            headerTitleStyle: {
              fontFamily: 'Inter_600SemiBold',
              color: isMarketScreen ? marketColors.text : colors.text,
            },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: {
              backgroundColor: isMarketScreen ? marketColors.background : colors.background,
            },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/login" options={{ title: 'Sign in', headerShown: false }} />
          <Stack.Screen name="(auth)/signup" options={{ title: 'Join the Guild', headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="coach/[id]" options={{ title: 'Coach' }} />
          <Stack.Screen name="coach-small-groups/[id]" options={{ title: 'Small groups' }} />
          <Stack.Screen name="coach-directory" options={{ title: 'Coach Directory' }} />
          <Stack.Screen name="coach-share" options={{ title: 'Share coaching page' }} />
          <Stack.Screen name="coach-public-availability/[id]" options={{ title: 'Public availability' }} />
          <Stack.Screen name="coach-map" options={{ title: 'Coach map' }} />
          <Stack.Screen name="book/[athleteId]" options={{ title: 'Book private' }} />
          <Stack.Screen name="session/[id]" options={{ title: 'Session' }} />
          <Stack.Screen name="booking/[id]" options={{ title: 'Booking' }} />
          <Stack.Screen name="invite" options={{ title: 'Invite & earn' }} />
          <Stack.Screen name="seller/[id]" options={{ title: 'Seller' }} />
          <Stack.Screen name="notifications" options={{ title: 'Alerts' }} />
          <Stack.Screen name="notification-settings" options={{ title: 'Notification settings' }} />
          <Stack.Screen name="thread/[id]" options={{ title: 'Messages' }} />
          <Stack.Screen name="new-message" options={{ title: 'New message' }} />
          <Stack.Screen name="session-message/[id]" options={{ title: 'Text roster' }} />
          <Stack.Screen name="coach-earnings" options={{ title: 'Earnings' }} />
          <Stack.Screen name="coach-athletes" options={{ title: 'My Athletes' }} />
          <Stack.Screen name="coach-athlete/[id]" options={{ title: 'Athlete' }} />
          <Stack.Screen name="coach-availability-setup" options={{ title: 'Normal week' }} />
          <Stack.Screen name="coach-availability-custom" options={{ title: 'Weekly availability' }} />
          <Stack.Screen name="select-coach" options={{ title: 'Select coach' }} />
          <Stack.Screen name="create-session" options={{ title: 'Create session' }} />
          <Stack.Screen name="offer-session" options={{ title: 'Offer a session' }} />
          <Stack.Screen name="request-session" options={{ title: 'Request a session' }} />
          <Stack.Screen name="coach-session-closeout/[id]" options={{ title: 'Close out session' }} />
          <Stack.Screen name="coach-session-reschedule/[id]" options={{ title: 'Reschedule session' }} />
          <Stack.Screen name="coach-locations" options={{ title: 'Training locations' }} />
          <Stack.Screen name="activity" options={{ title: 'Activity' }} />
          <Stack.Screen name="my-wrestlers" options={{ title: 'My wrestlers' }} />
          <Stack.Screen name="wrestler-edit/[id]" options={{ title: 'Wrestler profile' }} />
          <Stack.Screen name="my-coaches" options={{ title: 'My coaches' }} />
          <Stack.Screen name="athlete-community" options={{ title: 'Wrestling community' }} />
          <Stack.Screen name="wallet" options={{ title: 'Wallet' }} />
          <Stack.Screen name="coach-profile-edit" options={{ title: 'Coach profile' }} />
          <Stack.Screen name="coach-playbook" options={{ title: 'Coach Playbook' }} />
          <Stack.Screen name="coach-playbook-add" options={{ title: 'Share a coach tip' }} />
          <Stack.Screen name="listing/[id]" options={{ title: 'Listing' }} />
          <Stack.Screen name="my-market" options={{ title: 'My Vault' }} />
          <Stack.Screen
            name="add-shoe"
            options={{ presentation: 'modal', gestureEnabled: false, headerShown: false }}
          />
          <Stack.Screen name="collect" options={{ title: 'Saved' }} />
          <Stack.Screen name="shoe-scan" options={{ title: 'Find by photo' }} />
          <Stack.Screen name="manage-listing/[id]" options={{ title: 'Manage listing' }} />
          <Stack.Screen name="make-offer/[id]" options={{ presentation: 'modal', title: 'Make offer' }} />
          <Stack.Screen name="market-offers" options={{ title: 'Offers' }} />
          <Stack.Screen name="market-activity" options={{ title: 'Activity' }} />
          <Stack.Screen name="market-trade/[id]" options={{ title: 'Trade status' }} />
          <Stack.Screen name="order/[id]" options={{ title: 'Order' }} />
        </Stack>
      </MobileCartProvider>
    </AuthProvider>
  );
}
