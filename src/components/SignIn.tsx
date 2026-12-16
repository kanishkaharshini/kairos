import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useAuth } from '@/store/AuthProvider';
import { fonts, useTheme } from '@/theme';

/** Quiet sign-in / sign-up screen shown before the app when sync is set up. */
export function SignIn() {
  const theme = useTheme();
  const { signIn, signUp, resendConfirmation } = useAuth();
  const [unconfirmed, setUnconfirmed] = useState(false);

  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const canSubmit = /\S+@\S+\.\S+/.test(email) && password.length >= 6 && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setNote(null);
    setUnconfirmed(false);
    if (mode === 'in') {
      const result = await signIn(email.trim(), password);
      setError(result.error);
      setUnconfirmed(result.unconfirmed);
    } else {
      const result = await signUp(email.trim(), password);
      setError(result.error);
      if (result.note) {
        setNote(result.note);
        setMode('in');
      }
    }
    setBusy(false);
  };

  const resend = async () => {
    setBusy(true);
    const err = await resendConfirmation(email.trim());
    setError(err);
    if (!err) {
      setUnconfirmed(false);
      setNote('Sent a new confirmation link. Open it, then sign in here.');
    }
    setBusy(false);
  };

  const input = [
    styles.input,
    { color: theme.text, borderBottomColor: theme.border },
    Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.center}
      >
        <Animated.View entering={FadeIn.duration(700)} style={styles.card}>
          <Text style={[styles.brand, { color: theme.text }]}>kairos</Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            {mode === 'in' ? 'Sign in to sync your days.' : 'Create your account.'}
          </Text>

          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor={theme.faint}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            style={input}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password (6+ characters)"
            placeholderTextColor={theme.faint}
            secureTextEntry
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            textContentType={mode === 'in' ? 'password' : 'newPassword'}
            returnKeyType="go"
            onSubmitEditing={submit}
            style={input}
          />

          {error ? <Text style={[styles.message, { color: '#C0605A' }]}>{error}</Text> : null}
          {unconfirmed ? (
            <Pressable onPress={resend} disabled={busy} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.message, styles.link, { color: theme.text }]}>
                Resend confirmation email
              </Text>
            </Pressable>
          ) : null}
          {note ? <Text style={[styles.message, { color: theme.accent }]}>{note}</Text> : null}

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: theme.text, opacity: !canSubmit ? 0.25 : pressed ? 0.7 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color={theme.background} />
            ) : (
              <Text style={[styles.buttonText, { color: theme.background }]}>
                {mode === 'in' ? 'Sign in' : 'Create account'}
              </Text>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              setMode(mode === 'in' ? 'up' : 'in');
              setError(null);
              setNote(null);
              setUnconfirmed(false);
            }}
            hitSlop={10}
            style={styles.switch}
          >
            <Text style={[styles.switchText, { color: theme.muted }]}>
              {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
            </Text>
          </Pressable>
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  card: { width: '100%', maxWidth: 360 },
  brand: {
    fontFamily: fonts.light,
    fontSize: 28,
    letterSpacing: 6,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.light,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 40,
  },
  input: {
    fontFamily: fonts.light,
    fontSize: 17,
    paddingVertical: 12,
    marginBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
  },
  message: { fontFamily: fonts.regular, fontSize: 13, marginTop: 4, lineHeight: 19 },
  link: { textDecorationLine: 'underline', marginTop: 8 },
  button: {
    marginTop: 28,
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fonts.medium, fontSize: 15, letterSpacing: 0.5 },
  switch: { alignSelf: 'center', marginTop: 22 },
  switchText: { fontFamily: fonts.regular, fontSize: 13 },
});

export function Splash() {
  const theme = useTheme();
  return <View style={{ flex: 1, backgroundColor: theme.background }} />;
}
