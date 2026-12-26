import { Pressable, Text, View, StyleSheet } from 'react-native';
import { vaultChoices, type VaultMode } from '@/lib/vault';
import { typography } from '@/lib/theme';

export function VaultChoices({
  mode,
  choose,
  disabled,
}: {
  mode?: VaultMode;
  choose: (id: VaultMode) => void;
  disabled?: boolean;
}) {
  return (
    <View style={s.grid}>
      {vaultChoices.map((choice) => {
        const selected = mode === choice.id;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected }}
            disabled={disabled}
            key={choice.id}
            style={[s.choice, selected && s.active]}
            onPress={() => choose(choice.id)}
          >
            <Text style={s.label}>
              {choice.label}
              {selected ? ' ✓' : ''}
            </Text>
            <Text style={s.hint}>{choice.hint}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  choice: {
    width: '48%',
    paddingVertical: 14,
    paddingHorizontal: 10,
    minHeight: 78,
    borderRadius: 14,
    backgroundColor: '#f2f1ed',
  },
  active: { backgroundColor: '#dfbb78' },
  label: { ...typography.bodyBold, fontSize: 15, color: '#111' },
  hint: { ...typography.body, fontSize: 13, color: '#353535', marginTop: 4 },
});
