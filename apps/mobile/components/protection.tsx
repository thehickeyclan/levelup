import { useState } from 'react';
import { Modal, ScrollView, View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { protection } from '@/lib/market-guide';
export function Protection() {
  const [open, set] = useState(false),
    router = useRouter();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => set(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, flexWrap: 'wrap' }}
      >
        <Ionicons name="shield-checkmark-outline" size={18} color="#dfbb78" />
        <Text style={{ fontWeight: '700', color: 'white' }}>Guild Protection</Text>
        <Text style={{ color: '#ddd' }}>· How it works ›</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" transparent onRequestClose={() => set(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' }}>
          <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={() => set(false)} />
          <ScrollView
            accessibilityViewIsModal
            style={{
              maxHeight: '90%',
              flexGrow: 0,
              backgroundColor: '#181818',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
            }}
            contentContainerStyle={{ padding: 22, paddingBottom: 42, gap: 18 }}
          >
            <Text style={{ fontSize: 24, fontWeight: '800', color: 'white' }}>Guild Protection</Text>
            {protection.map(([label, text]) => (
              <View key={label}>
                <Text style={{ color: 'white', fontWeight: '700', fontSize: 16 }}>{label}</Text>
                <Text style={{ color: '#ccc', lineHeight: 21, marginTop: 4 }}>{text}</Text>
              </View>
            ))}
            <Pressable
              accessibilityRole="link"
              onPress={() => {
                set(false);
                router.push('/market-help?topic=fees');
              }}
            >
              <Text style={{ color: '#dfbb78', paddingVertical: 14 }}>View complete fees and policies</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => set(false)}
              style={{ backgroundColor: '#dfbb78', borderRadius: 16, padding: 16 }}
            >
              <Text style={{ fontWeight: '700', textAlign: 'center' }}>Got it</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
