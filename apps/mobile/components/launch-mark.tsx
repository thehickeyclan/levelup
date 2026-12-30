import { View, StyleSheet } from 'react-native';
import { GuildLogo } from './guild-logo';

// Match the native launch asset while fonts or restored session are loading.
export function LaunchMark() {
  return (
    <View style={styles.root} accessible accessibilityRole="progressbar" accessibilityLabel="Opening The Guild">
      <GuildLogo size={192} variant="mark" />
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
});
