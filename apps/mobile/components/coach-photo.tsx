import { useState } from 'react';
import { Image, View, type ImageStyle } from 'react-native';
import { GuildLogo } from './guild-logo';

export function CoachPhoto({ src, style }: { src: string | null | undefined; style: ImageStyle }) {
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src) {
    return <Image source={{ uri: src }} style={style} resizeMode="contain" onError={() => setFailed(src)} />;
  }
  return (
    <View style={[style, { backgroundColor: '#17130d', justifyContent: 'center' }]}>
      <GuildLogo variant="mark" style={{ width: '52%', height: '52%' }} />
    </View>
  );
}
