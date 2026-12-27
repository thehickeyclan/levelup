import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { coachIsBookable } from '@/lib/coach-eligibility';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { coachResources, firstSessionSteps } from '@/lib/coach-start';
import { colors, typography } from '@/lib/theme';

export default function CoachStart() {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const { user, role, loading } = useAuth();
  const coachId = role === 'coach' ? user?.id : undefined;
  const [access, setAccess] = useState<{ id: string; allowed: boolean } | null>(null);
  useFocusEffect(useCallback(() => {
    let current = true;
    setAccess(null);
    if (coachId) {
      void supabase.from('athletes').select('status, active').eq('id', coachId).maybeSingle()
        .then(({ data, error }) => {
          if (current) setAccess({ id: coachId, allowed: !error && coachIsBookable(data) });
        });
    }
    return () => { current = false; };
  }, [coachId]));
  if (loading || !coachId || access?.id !== coachId || !access.allowed) {
    const checking = loading || (coachId && access?.id !== coachId);
    return (
      <View style={s.content}>
        <Text style={s.text}>{checking ? 'Opening your schedule…' : 'Coach setup is unavailable for this account.'}</Text>
        <Pressable style={s.row} onPress={() => router.replace('/(tabs)')}>
          <Text style={s.link}>Go home</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.heading}>Welcome to The Guild</Text>
      <Text style={s.text}>Start with one practice. Pick a time, set your price and share the link.</Text>
      <Pressable style={s.action} onPress={() => router.push('/create-session')}>
        <Text style={s.actionText}>Create your first session</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: show }}
        style={s.row}
        onPress={() => setShow(!show)}
      >
        <Text style={s.link}>Show me how {show ? '−' : '+'}</Text>
      </Pressable>
      {show &&
        firstSessionSteps.map(({ title, text }, i) => (
          <View key={title}>
            <Text style={s.title}>
              {i + 1}. {title}
            </Text>
            <Text style={s.text}>{text}</Text>
          </View>
        ))}
      <Pressable style={s.row} onPress={() => router.push('/coach-availability-setup')}>
        <Text style={s.link}>Set recurring hours</Text>
      </Pressable>
      <Pressable style={s.row} onPress={() => router.push('/coach-share')}>
        <Text style={s.link}>Booking link and QR code</Text>
      </Pressable>
      <Pressable style={s.row} onPress={() => router.replace('/(tabs)')}>
        <Text style={s.link}>Go to Schedule</Text>
      </Pressable>
      <Text style={s.title}>Payment</Text>
      <Text style={s.text}>
        You set your price. Check the payout shown for each session. After practice, close out the session and
        check Earnings.
      </Text>
      <View style={s.links}>
        {coachResources.map(([label, path]) => (
          <Pressable
            key={path}
            style={s.row}
            onPress={() => void WebBrowser.openBrowserAsync('https://www.wrestlingguild.com' + path)}
          >
            <Text style={s.link}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 50, gap: 10 },
  heading: { ...typography.bodyBold, fontSize: 28, color: colors.text },
  text: { ...typography.body, fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  title: { ...typography.bodyBold, fontSize: 16, color: colors.text },
  row: { minHeight: 44, justifyContent: 'center' },
  link: { ...typography.bodySemi, color: colors.accent, fontSize: 15 },
  links: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  action: {
    backgroundColor: colors.accent,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    marginVertical: 8,
  },
  actionText: { ...typography.bodyBold, color: colors.black, fontSize: 16 },
});
