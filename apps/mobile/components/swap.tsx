import { useState } from 'react';
import { Alert, View, Text, TextInput, Pressable, Linking } from 'react-native';
import { type Delivery, type Side, swapLabel, opposite, reasons } from '@/lib/swap';
import { trackingUrl } from '@/lib/market-shipping';
import { apiFetch } from '@/lib/api';
import { marketColors as c } from '@/lib/theme';
export function Swap({
  id,
  side,
  d,
  status,
  revision,
  refresh,
}: {
  id: string;
  side: Side;
  d: Delivery;
  status: string;
  revision: number;
  refresh: () => Promise<void>;
}) {
  const [carrier, select] = useState('USPS'),
    [tracking, set] = useState(''),
    [busy, wait] = useState(false);
  const sent = d[side],
    incoming = d[opposite(side)];
  async function submit(fields: object) {
    wait(true);
    try {
      await apiFetch('/api/market/trade/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ ...fields, revision }),
      });
      await refresh();
    } catch (e) {
      Alert.alert('Review trade', (e as Error).message);
      await refresh();
    } finally {
      wait(false);
    }
  }
  const button = (text: string, press: () => void) => (
    <Pressable
      key={text}
      disabled={busy}
      onPress={press}
      style={{
        minHeight: 46,
        paddingHorizontal: 13,
        backgroundColor: c.surface,
        borderRadius: 12,
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: c.accentLight, fontWeight: '600' }}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{swapLabel(status, d)}</Text>
      {[sent, incoming].map((leg, i) => (
        <View key={i}>
          <Text style={{ color: c.text }}>
            {i ? 'Coming to you' : 'Your shipment'} ·{' '}
            {leg?.received ? 'Received' : leg ? 'Tracking added' : 'Waiting for tracking'}
          </Text>
          {leg &&
            button(
              leg.carrier.toUpperCase() + ' ' + leg.tracking,
              () => void Linking.openURL(trackingUrl(leg.carrier, leg.tracking)!),
            )}
        </View>
      ))}
      {status === 'shipping' && (
        <>
          <Text style={{ color: c.text }}>
            Wait for confirmed shipping details. Keep addresses out of chat. Have a parent help if you’re a
            minor.
          </Text>
          {!sent && (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                {['USPS', 'UPS', 'FedEx'].map((k) =>
                  button((carrier === k ? '✓ ' : '') + k, () => select(k)),
                )}
              </View>
              <TextInput
                style={{ color: c.text, backgroundColor: c.surface, padding: 14 }}
                placeholderTextColor={c.textMuted}
                placeholder="Tracking number"
                value={tracking}
                onChangeText={set}
              />
              {button('Add tracking', () => void submit({ action: 'track', carrier, tracking }))}
            </>
          )}
          {incoming &&
            !incoming.received &&
            button('I received my pair', () =>
              Alert.alert('Did the shoes arrive as described?', undefined, [
                { text: 'Cancel' },
                { text: 'Confirm', onPress: () => void submit({ action: 'received' }) },
              ]),
            )}
          {button('Report a problem', () =>
            Alert.alert('Pause trade for review', 'Select the reason to report.', [
              ...reasons.map((reason) => ({
                text: reason,
                onPress: () => void submit({ action: 'issue', reason }),
              })),
              { text: 'Cancel' },
            ]),
          )}
        </>
      )}
      {(status === 'disputed' || status === 'shipping' || !d.initiator?.received || !d.receiver?.received) &&
        button(
          'Contact support',
          () => void Linking.openURL('mailto:info@wrestlingguild.com?subject=Trade%20' + id),
        )}
    </View>
  );
}
