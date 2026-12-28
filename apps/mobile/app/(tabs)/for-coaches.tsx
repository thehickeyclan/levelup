import { Redirect } from 'expo-router';

// Tab presses open the coach sales page in the in-app browser.
export default function ForCoachesTab() {
  return <Redirect href="/(tabs)/market" />;
}
