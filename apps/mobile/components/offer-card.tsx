import { useEffect, useState } from 'react';
import { Text, ScrollView, View, Pressable, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { negotiation, quote, type Deal } from '@/lib/negotiation';
import { saleCents } from '@/lib/vault';
import { dollars } from '@/lib/market-stories';
import { apiFetch } from '@/lib/api';
export function OfferCard({ deal: d, refresh }: { deal: Deal; refresh: () => Promise<void> }) {
  const [busy, set] = useState(false),
    [price, edit] = useState<string | null>(null),
    [error, fail] = useState(''),
    [history, show] = useState(false);
  const router = useRouter(),
    { turn, title, subtitle } = negotiation(d);
  const amount = saleCents(price || '');
  useEffect(() => edit(null), [d.version]);
  async function respond(action: string) {
    if (busy) return;
    set(true);
    fail('');
    try {
      await apiFetch('/api/market/offers/' + d.id + '/respond', {
        method: 'POST',
        body: JSON.stringify({ action, amount, version: d.version }),
      });
      edit(null);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Check the latest terms.');
    } finally {
      await refresh();
      set(false);
    }
  }
  const button = (label: string, fn: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      style={{
        minHeight: 44,
        justifyContent: 'center',
        borderRadius: 12,
        paddingHorizontal: 10,
        backgroundColor: primary ? '#dfbb78' : '#242424',
      }}
      onPress={fn}
    >
      <Text style={{ fontWeight: '700', color: primary ? 'black' : 'white' }}>{label}</Text>
    </Pressable>
  );
  return (
    <ScrollView
      style={{ maxHeight: '40%', flexGrow: 0 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 12, gap: 6 }}
    >
      <Text style={{ fontSize: 18, color: '#dfbb78', fontWeight: '700' }}>{title}</Text>
      <Text style={{ color: 'white' }}>
        {d.shoe}
        {d.ask ? ' · Asking ' + dollars(d.ask) : ''}
        {d.trade ? ' for ' + d.trade : ''}
      </Text>
      {d.note && <Text style={{ color: 'white' }}>{d.note}</Text>}
      <Text style={{ color: '#ccc' }}>{subtitle}</Text>
      {turn && (
        <>
          <Text style={{ color: '#eee' }}>{quote(d, price === null ? d.amount : (amount ?? 0))}</Text>
          {price !== null && (
            <TextInput
              autoFocus
              value={price}
              onChangeText={edit}
              placeholder="Buyer pays ($)"
              accessibilityLabel="Buyer pays in dollars"
              keyboardType="decimal-pad"
              placeholderTextColor="#aaa"
              style={{ color: 'white', padding: 12, backgroundColor: '#222' }}
            />
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
            {price === null ? (
              <>
                {button('Accept', () => respond('accept'), true)}
                {d.counter && button('Counter', () => edit(''))}
                {button('Decline', () => respond('decline'))}
              </>
            ) : (
              <>
                {button('Send counter', () => respond('counter'), true)}
                {button('Back', () => edit(null))}
              </>
            )}
          </View>
        </>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: '#ffb09f' }}>
          {error}
        </Text>
      )}
      {d.status === 'accepted' &&
        (d.swap || d.order) &&
        button(
          'View deal',
          () => router.push(d.swap ? `/market-trade/${d.swap}` : `/order/${d.order}`),
          true,
        )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {d.history.length > 0 && button('History', () => show(!history))}
        {button('Refresh', refresh)}
        {button('Fees', () => router.push('/market-help?topic=fees'))}
      </View>
      {history &&
        d.history.map((h, i) => (
          <Text style={{ color: '#ddd' }} key={i}>
            {h.seller ? 'Seller' : 'Buyer'} · {d.trade ? 'Pair ' : ''}
            {h.amount ? dollars(h.amount) : 'only'}
          </Text>
        ))}
    </ScrollView>
  );
}
