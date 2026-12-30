import { listingReturn } from '@/lib/market-intent';
import { coachReturn } from '@/lib/booking-intent';
import { coachMode, loginDestination } from '@/lib/entry-route';
import { coachAccess, coachPayment } from '@/lib/coach-access';
import { useState } from 'react';
import { adultCoachBirthDate } from '@/lib/coach-birth-date';
import { signupAge, type BirthInput } from '@/lib/signup-age';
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
import { Redirect, useRouter, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { GuildLogo } from '@/components/guild-logo';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, typography } from '@/lib/theme';

// Keep the guardian handoff across navigation without saving a birth date.
let needsGuardian = false;

export default function SignupScreen() {
  const router = useRouter();
  const { coach, intent, listing, size } = useLocalSearchParams<{
    coach?: string; intent?: string; listing?: string; size?: string;
  }>();
  const resume = coachReturn(coach, intent) ?? listingReturn(listing, size);
  const { signIn, session, loading, isCoachView } = useAuth();
  const [birth, setBirth] = useState<BirthInput | null>(null);
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [day, setDay] = useState('');
  const [blocked, setBlocked] = useState(needsGuardian);
  const [isCoach, setIsCoach] = useState(false);
  const needsDay = signupAge({ month, year }) === 'day-needed';
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  // Coach business signup extras
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [coachType, setCoachType] = useState<'ncaa_athlete' | 'former_college_athlete' | 'club_hs_coach'>('ncaa_athlete');
  const [school, setSchool] = useState('');
  const [bio, setBio] = useState('');
  const [agreesToTerms, setAgreesToTerms] = useState(false);
  const [hasSafeSport, setHasSafeSport] = useState(false);
  const [hasUsaWrestling, setHasUsaWrestling] = useState(false);
  const [hasBackgroundCheck, setHasBackgroundCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && session && !submitting) return <Redirect href={loginDestination(resume, isCoachView)} />;

  function continueSignup() {
    const info = { month, year, ...(needsDay ? { day } : {}) };
    const age = signupAge(info);
    if (age === 'invalid' || age === 'day-needed') return setError('Enter a valid birth date.');
    setError(null);
    if (age === 'child') {
      needsGuardian = true;
      setBlocked(true);
      return;
    }
    setBirth(info);
  }

  async function onSubmit() {
    if (submitting || !birth || needsGuardian) return;
    setError(null);
    if (!firstName.trim() || !lastName.trim()) return setError('Enter your first and last name.');
    if (!email.trim()) return setError('Enter your email.');
    if (!phone.trim()) return setError('Enter your cell phone.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (isCoach) {
      if (!adultCoachBirthDate(dateOfBirth.trim())) {
        return setError('Coaches must be at least 18. Enter a valid date of birth as MM/DD/YYYY.');
      }
      if (!agreesToTerms) return setError('Read and accept the coach agreement to continue.');
      if (!school.trim()) return setError('Enter your school or club.');
    }

    setSubmitting(true);
    let created = false;
    try {
      if (isCoach) {
        await apiFetch('/api/auth/coach-application', {
          method: 'POST',
          body: JSON.stringify({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            dateOfBirth: dateOfBirth.trim(),
            coachType,
            school: school.trim(),
            bio: bio.trim(),
            agreesToTerms,
            hasSafeSport,
            hasUsaWrestling,
            hasBackgroundCheck,
            password,
          }),
        });
      } else {
        await apiFetch('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            role: 'market',
            birth,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            password,
            ...(referralCode.trim()
              ? { referralCode: referralCode.trim() }
              : {}),
          }),
        });
      }

      created = true;
      const role = await signIn(email.trim().toLowerCase(), password);
      const destination = loginDestination(resume, coachMode(role, false, false, false));

      router.replace(destination);
      if (isCoach) Alert.alert('Coach account created', coachAccess);
    } catch (e) {
      if (created) {
        // The account already exists; retry sign-in (or complete verification if required)
        // instead of submitting the account creation again. Keep the original intent.
        Alert.alert('Account created', 'Sign in to continue. If email verification is required, complete it first.');
        router.replace({ pathname: '/(tabs)/join', params: { coach, intent, listing, size } });
      } else {
        setError(e instanceof Error ? e.message : 'Could not create the account — try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Pressable
            onPress={() => router.replace({ pathname: '/(tabs)/join', params: { coach, intent, listing, size } })}
            accessibilityRole="link"
            accessibilityLabel="Back to home"
          >
            <GuildLogo size={84} variant="mark" />
          </Pressable>
          <Text style={styles.kicker}>JOIN THE GUILD</Text>
          <Text style={styles.heading}>{isCoach ? 'Create your coaching business' : 'Create a free account'}</Text>
          {isCoach ? <Text style={styles.coachIntro}>{coachAccess} {coachPayment}</Text> : null}
        </View>

        {blocked ? (
          <View>
            <Text style={styles.coachIntro}>Ask a parent or guardian to manage your account.</Text>
            <Pressable style={styles.button} accessibilityRole="button" onPress={() => router.replace('/(tabs)/market')}>
              <Text style={styles.buttonText}>Browse Market</Text>
            </Pressable>
          </View>
        ) : !birth ? (
          <View>
            <Text style={styles.coachIntro}>When were you born?</Text>
            <View style={styles.nameRow}>
              <Input flex label="MONTH" placeholder="MM" value={month} onChangeText={v => { setMonth(v); setDay(''); }} keyboardType="number-pad" maxLength={2} />
              <Input flex label="YEAR" placeholder="YYYY" value={year} onChangeText={v => { setYear(v); setDay(''); }} keyboardType="number-pad" maxLength={4} />
            </View>
            {needsDay && <Input label="DAY OF BIRTH" placeholder="DD" value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={2} />}
            {error && <Text style={styles.error}>{error}</Text>}
            <Pressable style={styles.button} accessibilityRole="button" onPress={continueSignup}>
              <Text style={styles.buttonText}>Continue</Text>
            </Pressable>
          </View>
        ) : (<>
        <View style={styles.nameRow}>
          <Input flex label="FIRST NAME" value={firstName} onChangeText={setFirstName} placeholder="Jordan" />
          <Input flex label="LAST NAME" value={lastName} onChangeText={setLastName} placeholder="Smith" />
        </View>
        <Input label="EMAIL" value={email} onChangeText={setEmail} placeholder="you@email.com" keyboardType="email-address" autoCapitalize="none" />
        <Input label="CELL PHONE" value={phone} onChangeText={setPhone} placeholder="(919) 555-1234" keyboardType="phone-pad" />
        {!isCoach && signupAge(birth) === 'adult' ? (
          <Input
            label="REFERRAL CODE (OPTIONAL)"
            value={referralCode}
            onChangeText={setReferralCode}
            placeholder="From a friend's invite link"
            autoCapitalize="none"
          />
        ) : null}

        {isCoach ? (
          <>
            <Input label="DATE OF BIRTH" value={dateOfBirth} onChangeText={setDateOfBirth} placeholder="MM/DD/YYYY" keyboardType="numbers-and-punctuation" />
            <Text style={styles.label}>COACH TYPE</Text>
            <View style={styles.roleRow}>
              <Pressable
                style={[styles.roleChip, coachType === 'ncaa_athlete' && styles.roleChipActive]}
                onPress={() => setCoachType('ncaa_athlete')}
              >
                <Text style={[styles.roleChipText, coachType === 'ncaa_athlete' && styles.roleChipTextActive]}>College athlete</Text>
              </Pressable>
              <Pressable
                style={[styles.roleChip, coachType === 'former_college_athlete' && styles.roleChipActive]}
                onPress={() => setCoachType('former_college_athlete')}
              >
                <Text style={[styles.roleChipText, coachType === 'former_college_athlete' && styles.roleChipTextActive]}>Former college</Text>
              </Pressable>
              <Pressable
                style={[styles.roleChip, coachType === 'club_hs_coach' && styles.roleChipActive]}
                onPress={() => setCoachType('club_hs_coach')}
              >
                <Text style={[styles.roleChipText, coachType === 'club_hs_coach' && styles.roleChipTextActive]}>Club / HS coach</Text>
              </Pressable>
            </View>
            <Input label="SCHOOL / COLLEGE / CLUB" value={school} onChangeText={setSchool} placeholder="NC State" />
            <Input label="SHORT INTRO (OPTIONAL)" value={bio} onChangeText={setBio} placeholder="What do you coach best? You can finish this later." multiline />
            <Text style={styles.label}>CREDENTIALS YOU HAVE TODAY (OPTIONAL)</Text>
            <Text style={styles.credentialNote}>Review the certification requirements in the agreement before you accept.</Text>
            <Attestation label="SafeSport trained" value={hasSafeSport} onPress={() => setHasSafeSport((value) => !value)} />
            <Attestation label="USA Wrestling coaching credential" value={hasUsaWrestling} onPress={() => setHasUsaWrestling((value) => !value)} />
            <Attestation label="Current background check" value={hasBackgroundCheck} onPress={() => setHasBackgroundCheck((value) => !value)} />
            <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync('https://www.wrestlingguild.com/coach-agreement')} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={styles.termsLink}>Read the coach agreement</Text>
            </Pressable>
            <Attestation label="I accept the Independent Contractor Agreement" value={agreesToTerms} onPress={() => setAgreesToTerms(value => !value)} />
          </>
        ) : null}

        <Input label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry />

        <Text style={styles.termsText}>
          By creating an account you agree to the Guild{' '}
          <Text style={styles.termsLink} onPress={() => void WebBrowser.openBrowserAsync('https://www.wrestlingguild.com/terms')}>Terms</Text>
          {' '}and{' '}
          <Text style={styles.termsLink} onPress={() => void WebBrowser.openBrowserAsync('https://www.wrestlingguild.com/privacy')}>Privacy Policy</Text>.
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable style={[styles.button, submitting && styles.buttonDisabled]} onPress={() => void onSubmit()} disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color={colors.black} />
          ) : (
            <Text style={styles.buttonText}>{isCoach ? 'Create coach account' : 'Create account'}</Text>
          )}
        </Pressable>

        {signupAge(birth) === 'adult' && (
          <Pressable accessibilityRole="button" disabled={submitting} style={styles.signinRow} onPress={() => { setIsCoach(v => !v); setError(null); }}>
            <Text style={styles.signinLink}>{isCoach ? 'Back to free signup' : 'Create a coach account'}</Text>
          </Pressable>
        )}
        </>)}
        <Pressable style={styles.signinRow} onPress={() => router.replace({ pathname: '/(tabs)/join', params: { coach, intent, listing, size } })}>
          <Text style={styles.signinText}>
            Already in the Guild? <Text style={styles.signinLink}>Sign in</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Input({
  label,
  flex,
  multiline,
  ...props
}: { label: string; flex?: boolean; multiline?: boolean } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={[styles.inputWrap, flex && { flex: 1 }]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        {...props}
        multiline={multiline}
        placeholderTextColor={colors.textSecondary}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}

function Attestation({ label, value, onPress }: { label: string; value: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.attestRow} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: value }}>
      <View style={[styles.attestDot, value && styles.attestDotOn]} />
      <Text style={styles.attestText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  attestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface },
  attestDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border },
  attestDotOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  attestText: { ...typography.body, color: colors.textMuted, fontSize: 12, flex: 1, lineHeight: 17 },
  termsText: { ...typography.body, color: colors.textSecondary, fontSize: 12, marginTop: 16, textAlign: 'center', lineHeight: 17 },
  termsLink: { ...typography.bodySemi, color: colors.accent },
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 24, paddingBottom: 48 },
  hero: { alignItems: 'center', marginTop: 24, marginBottom: 20 },
  kicker: { ...typography.brand, fontSize: 11, color: colors.accent, marginTop: 12 },
  heading: { ...typography.display, fontSize: 28, color: colors.text, marginTop: 6 },
  coachIntro: { ...typography.body, color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 8, maxWidth: 340 },
  label: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 10, letterSpacing: 1, marginTop: 14, marginBottom: 6 },
  roleRow: { flexDirection: 'row', gap: 8 },
  roleChip: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  roleChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  roleChipText: { ...typography.bodySemi, color: colors.textMuted, fontSize: 12 },
  roleChipTextActive: { color: colors.black },
  credentialNote: { ...typography.body, color: colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: 8 },
  roleHint: { ...typography.body, color: colors.textMuted, fontSize: 12, marginTop: 8 },
  nameRow: { flexDirection: 'row', gap: 10 },
  inputWrap: {},
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 12, ...typography.body, fontSize: 15 },
  inputMultiline: { minHeight: 90, paddingTop: 12, textAlignVertical: 'top' },
  error: { ...typography.body, color: colors.danger, fontSize: 13, marginTop: 14 },
  button: { marginTop: 20, backgroundColor: colors.accent, borderRadius: 8, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { ...typography.bodyBold, color: colors.black, fontSize: 15, letterSpacing: 0.4 },
  signinRow: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  signinText: { ...typography.body, color: colors.textMuted, fontSize: 14 },
  signinLink: { ...typography.bodyBold, color: colors.accent },
});
