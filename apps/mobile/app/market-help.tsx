import { useState } from 'react';
import { ScrollView, Text, Pressable } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { marketHelp } from '@/lib/market-guide';
export default function Help() {
  const [open, set] = useState(useLocalSearchParams<{ topic?: string }>().topic);
  return (
    <ScrollView
      style={{ backgroundColor: '#080808' }}
      contentContainerStyle={{ padding: 20, paddingBottom: 72 }}
    >
      <Stack.Screen options={{ title: 'Market help' }} />
      {marketHelp.map(([key, label, body]) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === key }}
          onPress={() => set(open === key ? undefined : key)}
          style={{ paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: '#333' }}
        >
          <Text style={{ fontSize: 17, fontWeight: '700', color: 'white' }}>
            {open === key ? '−' : '+'} {label}
          </Text>
          {open === key && (
            <Text style={{ fontSize: 16, lineHeight: 24, color: '#ccc', marginTop: 10 }}>{body}</Text>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}
