import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import {
  checkHandle,
  handleRules,
  handleGuidance,
  handleReview,
  type HandleEditorState,
  type HandleAction,
} from '@/lib/storefront-handle';

export function StorefrontHandle({ editor, reload }: { editor: HandleEditorState; reload: () => void }) {
  const [open, expand] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checked = checkHandle(value);
  const ink = { color: '#e4e4e7', lineHeight: 20 };
  const gold = '#dbb570';
  async function send(command: HandleAction) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/market/handle', { method: 'POST', body: JSON.stringify(command) });
      setValue('');
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  const button = (label: string, press: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy || disabled}
      accessibilityState={{ disabled: busy || disabled }}
      style={{ minHeight: 46, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
      onPress={press}
    >
      <Text style={{ color: gold, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ borderColor: '#383838', borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 }}>
      {button(editor.pending ? 'Handle under review' : 'Edit storefront handle', () => expand(!open))}
      {open && (
        <View style={{ gap: 10, paddingBottom: 12 }}>
          {editor.pending ? (
            <>
              <Text style={ink}>
                @{editor.pending.handle} is waiting for review. Your public name hasn’t changed.
              </Text>
              {button('Cancel request', () => send({ action: 'cancel', id: editor.pending!.id }))}
            </>
          ) : (
            <>
              {editor.declined && (
                <Text style={ink}>
                  That name wasn’t approved or was removed. Choose a different nickname.
                </Text>
              )}
              {editor.canRequest && (
                <>
                  <Text style={ink}>Public handle</Text>
                  <TextInput
                    accessibilityLabel="Public handle"
                    placeholder="mattempo"
                    placeholderTextColor="#aaa"
                    style={{
                      color: 'white',
                      fontSize: 16,
                      minHeight: 48,
                      paddingHorizontal: 12,
                      borderWidth: 1,
                      borderRadius: 12,
                      borderColor: gold,
                    }}
                    value={value}
                    autoCorrect={false}
                    autoCapitalize="none"
                    onChangeText={(v) => {
                      setValue(v);
                      setError('');
                    }}
                  />
                  <Text style={ink}>
                    {handleRules} {handleGuidance}
                  </Text>
                  <Text style={ink}>{handleReview}</Text>
                  {!!value && !checked.error && (
                    <Text style={{ color: gold }}>wrestlingguild.com/market/s/{checked.handle}</Text>
                  )}
                  {button(
                    'Request handle',
                    () => send({ action: 'request', handle: checked.handle }),
                    !!checked.error || checked.handle === editor.active?.handle,
                  )}
                </>
              )}
              {editor.active &&
                button('Restore ' + editor.fallback, () =>
                  Alert.alert(
                    'Restore ' + editor.fallback + '?',
                    'The old link will still work, but you can’t claim that name again.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Restore',
                        onPress: () => send({ action: 'reset', id: editor.active!.id }),
                      },
                    ],
                  ),
                )}
            </>
          )}
          <Text accessibilityLiveRegion="polite" style={{ color: gold }}>
            {error || (value && checked.error !== handleRules && checked.error)}
          </Text>
        </View>
      )}
    </View>
  );
}
