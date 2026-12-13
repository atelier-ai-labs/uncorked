import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import brandMark from '../../assets/brand-mark.png';
import { supabase } from '../lib/supabase';
import { getBottomInset, getStatusBarInset } from '../lib/safeArea';

function mapSignUpError(err: unknown): string {
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (msg.includes('password') && (msg.includes('weak') || msg.includes('length') || msg.includes('character'))) {
    return 'Password does not meet security requirements. Please choose a stronger password.';
  }
  return 'Unable to create account right now. Please check your details or try signing in.';
}

export function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(
    null
  );
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const handleAuth = async () => {
    if (loading) return;
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setMessage({ text: 'Please enter both email and password.', isError: true });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setMessage({ text: 'Please enter a valid email address.', isError: true });
      return;
    }

    if (isSignUp && password.length < 8) {
      setMessage({
        text: 'Password must be at least 8 characters long.',
        isError: true,
      });
      return;
    }

    if (isSignUp && password !== confirmPassword) {
      setMessage({ text: 'Passwords do not match.', isError: true });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: { emailRedirectTo: 'uncorked://' },
        });
        if (error) throw error;
        if (data.user && !data.session) {
          setMessage({
            text: 'Check your email to confirm your account, then sign in!',
            isError: false,
          });
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
      }
    } catch (err) {
      setMessage({
        text: isSignUp ? mapSignUpError(err) : 'Invalid email or password.',
        isError: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: getStatusBarInset() + 24,
            paddingBottom: getBottomInset() + 24,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Image
            source={brandMark}
            style={styles.logo}
            accessibilityLabel="Uncorked logo"
          />
          <Text style={styles.badge}>POCKET SOMMELIER & CELLAR</Text>
          <Text style={styles.title}>Uncorked</Text>
          <Text style={styles.subtitle}>
            Snap any wine label to uncover its grape varietals, tasting profile, food
            pairings, and log your personal ratings.
          </Text>

          {message && (
            <View
              style={[
                styles.banner,
                message.isError ? styles.bannerError : styles.bannerSuccess,
              ]}
              accessibilityLiveRegion="polite"
            >
              <Text style={styles.bannerText}>{message.text}</Text>
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor="#7A6268"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              keyboardType="email-address"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              accessibilityLabel="Email address"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                ref={passwordInputRef}
                style={[styles.input, styles.passwordInput]}
                placeholder="••••••••"
                placeholderTextColor="#7A6268"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                textContentType={isSignUp ? 'newPassword' : 'password'}
                returnKeyType={isSignUp ? 'next' : 'done'}
                onSubmitEditing={isSignUp ? undefined : handleAuth}
                accessibilityLabel="Password"
                value={password}
                onChangeText={setPassword}
              />
              <Pressable
                style={styles.toggleButton}
                onPress={() => setShowPassword((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Text style={styles.toggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </Pressable>
            </View>
          </View>

          {isSignUp && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Confirm password</Text>
              <TextInput
                style={styles.input}
                placeholder="••••••••"
                placeholderTextColor="#7A6268"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={handleAuth}
                accessibilityLabel="Confirm password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            </View>
          )}

          <Pressable
            style={[styles.primaryButton, loading && styles.buttonDisabled]}
            onPress={handleAuth}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={isSignUp ? 'Create Cellar Account' : 'Sign In to Cellar'}
            accessibilityState={{ disabled: loading, busy: loading }}
          >
            {loading ? (
              <ActivityIndicator color="#FFF8F5" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {isSignUp ? 'Create Cellar Account' : 'Sign In to Cellar'}
              </Text>
            )}
          </Pressable>

          <Pressable
            style={styles.switchButton}
            onPress={() => {
              setIsSignUp(!isSignUp);
              setConfirmPassword('');
              setMessage(null);
            }}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={
              isSignUp
                ? 'Switch to Sign In'
                : 'Switch to Create an account'
            }
          >
            <Text style={styles.switchText}>
              {isSignUp
                ? 'Already have an account? Sign In'
                : 'New to Uncorked? Create an account'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#12090C',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: '#1E1116',
    borderRadius: 24,
    padding: 28,
    borderWidth: 1,
    borderColor: '#382028',
  },
  logo: {
    width: 68,
    height: 68,
    borderRadius: 18,
    backgroundColor: '#12090C',
    borderWidth: 1,
    borderColor: '#4A2833',
    marginBottom: 14,
  },
  badge: {
    color: '#D49B6A',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  title: {
    color: '#FAF3F0',
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  subtitle: {
    color: '#B89FA5',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 24,
  },
  banner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  bannerError: {
    backgroundColor: 'rgba(220, 62, 72, 0.18)',
    borderWidth: 1,
    borderColor: '#DC3E48',
  },
  bannerSuccess: {
    backgroundColor: 'rgba(67, 160, 110, 0.18)',
    borderWidth: 1,
    borderColor: '#43A06E',
  },
  bannerText: {
    color: '#FAF3F0',
    fontSize: 13,
    lineHeight: 18,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  label: {
    color: '#D8C3C8',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#140B0E',
    borderWidth: 1,
    borderColor: '#382028',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FAF3F0',
    fontSize: 15,
  },
  passwordRow: {
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 64,
  },
  toggleButton: {
    position: 'absolute',
    right: 0,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toggleText: {
    color: '#D49B6A',
    fontSize: 13,
    fontWeight: '600',
  },
  primaryButton: {
    backgroundColor: '#9E2A3A',
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: '#FFF8F5',
    fontSize: 16,
    fontWeight: '700',
  },
  switchButton: {
    marginTop: 10,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchText: {
    color: '#D49B6A',
    fontSize: 13,
    fontWeight: '600',
  },
});
