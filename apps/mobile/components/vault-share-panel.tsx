import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, Share, StyleSheet, Text } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { WEB_ORIGIN } from '@/lib/config';
import { colors, typography } from '@/lib/theme';
import { pairPath, storyPath } from '@/lib/vault';

export function VaultSharePanel({ id }: { id: string }) {
  const [file, setFile] = useState<File>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let closed = false;
    const target = new File(Paths.cache, 'guild-market-' + Date.now() + '.png');
    const clear = () => {
      if (target.exists) target.delete();
    };
    File.downloadFileAsync(WEB_ORIGIN + storyPath(id), target)
      .then((result) => {
        if (closed) clear();
        else setFile(result);
      })
      .catch(() => {
        if (!closed) fail(true);
      });
    return () => {
      closed = true;
      clear();
    };
  }, [id]);
  async function share(image: boolean) {
    try {
      if (image && file && Platform.OS === 'ios') await Share.share({ url: file.uri });
      else await Share.share({ message: WEB_ORIGIN + pairPath(id) });
    } catch {
      Alert.alert('Could not share', 'Check your connection and try again.');
    }
  }
  return (
    <>
      <Text style={s.title}>Share this pair</Text>
      {failed ? (
        <Text style={s.meta}>No story image available. You can still share the link.</Text>
      ) : file ? (
        <Image
          style={s.preview}
          resizeMode="contain"
          source={{ uri: file.uri }}
          onError={() => fail(true)}
        />
      ) : (
        <ActivityIndicator color={gold} />
      )}
      <Text style={s.meta}>
        Check for faces, addresses and phone numbers. Anyone with the link can see the public listing.
      </Text>
      {Platform.OS === 'ios' && file && !failed && (
        <Pressable style={s.primary} onPress={() => share(true)}>
          <Text style={s.dark}>Share or save story</Text>
        </Pressable>
      )}
      <Pressable style={s.secondary} onPress={() => share(false)}>
        <Text style={s.name}>Share listing link</Text>
      </Pressable>
      {Platform.OS === 'ios' && (
        <Text style={s.meta}>Save the image for Instagram. Add the listing link with a story sticker.</Text>
      )}
    </>
  );
}

const gold = '#dfbb78';
const control = {
  minHeight: 46,
  paddingHorizontal: 13,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  borderRadius: 14,
};
const s = StyleSheet.create({
  name: { ...typography.bodyBold, color: 'white', fontSize: 15 },
  dark: { ...typography.bodyBold, color: '#111', fontSize: 15 },
  title: { ...typography.bodyBold, color: 'white', fontSize: 27, letterSpacing: -1 },
  meta: { ...typography.body, color: '#bdbdbd', fontSize: 13, lineHeight: 18 },
  primary: { ...control, backgroundColor: gold },
  secondary: { ...control, backgroundColor: colors.surfaceRaised },
  preview: { width: '100%', aspectRatio: 9 / 16, maxHeight: 400 },
});
