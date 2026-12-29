import { Alert } from 'react-native';
import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Guests can browse; acting requires an account. One consistent prompt. */
export function promptSignIn(router: Router, action = 'do that', params: { coach?: string; intent?: 'request' | 'book'; listing?: string; size?: string } = {}) {
  Alert.alert('Join the Guild', `Create a free account or sign in to ${action}.`, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Sign in', onPress: () => router.push({ pathname: '/(auth)/login', params }) },
    { text: 'Create free account', onPress: () => router.push({ pathname: '/(tabs)/signup', params }) },
  ]);
}
