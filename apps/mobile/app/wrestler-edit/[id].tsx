import { FamilyAccess } from '@/components/family-access';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiFetch, ApiError } from '@/lib/api';
import { colors, typography } from '@/lib/theme';
import {
  athleteError,
  blankAthlete,
  fromAthlete,
  levels,
  trainingPayload,
  type TrainingAthlete,
} from '@/lib/family-training';

export default function TrainingDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const adding = id === 'new';
  const path = adding ? '/api/youth-wrestlers' : '/api/youth-wrestlers/' + encodeURIComponent(id);
  const [a, setA] = useState(blankAthlete);
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(adding);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!adding)
      void apiFetch<{ youthWrestler: Record<string, unknown> }>(path)
        .then(({ youthWrestler }) => {
          if (active) {
            setA(fromAthlete(youthWrestler));
            setReady(true);
          }
        })
        .catch(() => {
          if (active) setError('Could not load this wrestler. Go back and try again.');
        });
    return () => {
      active = false;
    };
  }, [path, adding]);
  function change(key: keyof TrainingAthlete, value: string) {
    setError('');
    setA((old) => ({ ...old, [key]: value }));
  }
  async function save(allowDuplicate = false) {
    if (busy || !ready) return;
    const issue = athleteError(a, step === 0 ? 0 : undefined);
    if (issue) {
      setError(issue);
      return;
    }
    if (step === 0) {
      setStep(1);
      setError('');
      return;
    }
    setBusy(true);
    try {
      await apiFetch(path, {
        method: adding ? 'POST' : 'PUT',
        body: JSON.stringify({ ...trainingPayload(a), allowDuplicate }),
      });
      if (router.canGoBack()) router.back();
      else router.replace('/my-wrestlers');
    } catch (e) {
      if (adding && e instanceof ApiError && e.status === 409) {
        Alert.alert('Check your wrestlers', 'A wrestler with this name is already in your family.', [
          { text: 'Review family', onPress: () => router.replace('/my-wrestlers') },
          { text: 'Add a different wrestler', onPress: () => void save(true) },
          { text: 'Cancel', style: 'cancel' },
        ]);
      } else setError(e instanceof Error ? e.message : 'Could not save this wrestler.');
    } finally {
      setBusy(false);
    }
  }
  function field(
    key: keyof TrainingAthlete,
    label: string,
    keyboardType: 'default' | 'number-pad' | 'decimal-pad' | 'phone-pad' = 'default',
  ) {
    return (
      <View style={{ flex: 1, gap: 7 }}>
        <Text style={s.label}>{label}</Text>
        <TextInput
          style={s.input}
          accessibilityLabel={label}
          editable={!busy}
          keyboardType={keyboardType}
          autoCapitalize="words"
          value={a[key]}
          onChangeText={(v) => change(key, v)}
          maxLength={key === 'club' ? 120 : 80}
        />
      </View>
    );
  }
  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <Text style={s.step}>STEP {step + 1} OF 2</Text>
        <Text style={s.title}>
          {step ? 'Training details' : adding ? 'Who’s training?' : 'Edit wrestler'}
        </Text>
        <Text style={s.info}>
          {step
            ? 'Enter the athlete’s cell number and graduation year.'
            : 'Age, weight and experience help coaches match partners.'}
        </Text>
        {!ready && !error && <ActivityIndicator color={colors.accent} />}
        {ready &&
          (step === 0 ? (
            <>
              <View style={s.row}>
                {field('firstName', 'First name')}
                {field('lastName', 'Last name')}
              </View>
              <View style={s.row}>
                {field('age', 'Age', 'number-pad')}
                {field('weightClass', 'Weight (lb)', 'decimal-pad')}
              </View>
              <Text style={s.label}>Experience</Text>
              <View style={s.row}>
                {levels.map((level) => (
                  <Pressable
                    key={level}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: a.skillLevel === level }}
                    style={[s.choice, level === a.skillLevel && s.chosen]}
                    onPress={() => change('skillLevel', level)}
                  >
                    <Text style={[s.label, { textTransform: 'capitalize' }]}>{level}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <>
              {field('phone', 'Athlete phone', 'phone-pad')}
              {field('graduationYear', 'High school graduation year', 'number-pad')}
              {field('club', 'Club (optional)')}
            </>
          ))}
        {error && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {error}
          </Text>
        )}
        {ready && (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save()} style={s.button}>
            <Text style={s.action}>
              {busy ? 'Saving…' : step === 0 ? 'Continue' : adding ? 'Add wrestler' : 'Save changes'}
            </Text>
          </Pressable>
        )}
        {step === 1 && (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            style={s.back}
            onPress={() => {
              setError('');
              setStep(0);
            }}
          >
            <Text style={s.label}>Back</Text>
          </Pressable>
        )}
        {ready && !adding && step === 0 && <FamilyAccess id={id} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16, paddingBottom: 64 },
  step: { ...typography.bodyBold, fontSize: 12, color: colors.accentLight, letterSpacing: 1.4 },
  title: { ...typography.bodyBold, fontSize: 26, color: colors.text },
  info: { ...typography.body, fontSize: 15, color: colors.textMuted, lineHeight: 21 },
  label: { ...typography.bodySemi, fontSize: 14, color: colors.text },
  input: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    paddingHorizontal: 12,
    minHeight: 50,
    fontSize: 16,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  choice: {
    minWidth: '45%',
    flexGrow: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chosen: { backgroundColor: '#382D1D', borderColor: colors.accent },
  button: {
    backgroundColor: colors.accentLight,
    minHeight: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  action: { ...typography.bodyBold, color: colors.black, fontSize: 16 },
  back: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
