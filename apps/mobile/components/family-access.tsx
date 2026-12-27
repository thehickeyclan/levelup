import { useState } from 'react';
import { Alert, Pressable, Share, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiFetch } from '@/lib/api';
import { colors } from '@/lib/theme';

type Access = { isPrimary: boolean; parents: { parentId: string; email: string; isPrimary: boolean }[] };
export function FamilyAccess({ id }: { id: string }) {
  const url = '/api/youth-wrestlers/' + encodeURIComponent(id) + '/parents';
  const router = useRouter();
  const [access, setAccess] = useState<Access | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(action: 'load' | 'invite' | 'remove', parentId?: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'invite') {
        const data = await apiFetch<{ url: string; code: string }>(url, {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setCode(data.code.match(/.{4}/g)?.join(' ') || '');
        await Share.share({
          message:
            'Your private Guild family invitation expires in 24 hours. Open it with the invited account. ' +
            data.url,
        });
      } else {
        if (action === 'remove') {
          setCode('');
          await apiFetch(url + (parentId ? '?parentId=' + encodeURIComponent(parentId) : ''), {
            method: 'DELETE',
          });
          if (!access?.isPrimary) {
            router.replace('/my-wrestlers');
            return;
          }
          setMessage('Access updated. Any outstanding link was canceled.');
        }
        setAccess(await apiFetch<Access>(url));
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Check family access and try again.');
    } finally {
      setBusy(false);
    }
  }
  function remove(parentId?: string) {
    Alert.alert(
      parentId || !access?.isPrimary ? 'Remove family access?' : 'Cancel pending invitation?',
      undefined,
      [
        { text: 'Go back', style: 'cancel' },
        { text: 'Confirm', style: 'destructive', onPress: () => void act('remove', parentId) },
      ],
    );
  }
  const style = { color: colors.accentLight, fontSize: 16, paddingVertical: 14 };
  return (
    <View>
      <Pressable disabled={busy} onPress={() => (access ? setAccess(null) : void act('load'))}>
        <Text style={style}>{access ? 'Close family access' : 'Manage family access'}</Text>
      </Pressable>
      {access && (
        <>
          {access.parents.map((parent) => (
            <View key={parent.parentId}>
              <Text style={{ color: colors.text }}>
                {parent.email}
                {parent.isPrimary ? ' · Primary' : ''}
              </Text>
              {access.isPrimary && !parent.isPrimary && (
                <Pressable disabled={busy} onPress={() => remove(parent.parentId)}>
                  <Text style={style}>Remove access</Text>
                </Pressable>
              )}
            </View>
          ))}
          {access.isPrimary ? (
            <>
              <Text style={{ color: colors.textMuted, marginTop: 12 }}>
                Invite a parent or guardian to view and edit training details and book sessions. Share
                privately. A new link cancels the previous invitation.
              </Text>
              <TextInput
                accessibilityLabel="Other guardian’s email"
                placeholderTextColor={colors.textMuted}
                placeholder="Other guardian’s email"
                value={email}
                editable={!busy}
                onChangeText={(value) => {
                  setEmail(value);
                  setCode('');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                style={{ color: colors.text, minHeight: 50, fontSize: 16 }}
              />
              <Pressable disabled={!email.trim() || busy} onPress={() => void act('invite')}>
                <Text style={style}>Share private invitation</Text>
              </Pressable>
              {!!code && (
                <View>
                  <Text style={{ color: colors.text }}>
                    Tell the guardian this code by phone or in person. Never send it with the link.
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700' }}>{code}</Text>
                </View>
              )}
              <Pressable disabled={busy} onPress={() => remove()}>
                <Text style={style}>Cancel pending invitation</Text>
              </Pressable>
            </>
          ) : (
            <Pressable disabled={busy} onPress={() => remove()}>
              <Text style={style}>Remove my access</Text>
            </Pressable>
          )}
        </>
      )}
      {!!message && <Text style={{ color: colors.text }}>{message}</Text>}
    </View>
  );
}
