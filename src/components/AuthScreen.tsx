import React, { useEffect, useRef, useState } from 'react';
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
import { getBottomInset, getTopInset } from '../lib/safeArea';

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

type AuthMode = 'signIn' | 'signUp' | 'forgotPassword' | 'resetPassword';

interface AuthScreenProps {
  isRecoveryMode?: boolean;
  onEnterRecoveryMode?: () => void;
  onRecoveryComplete?: () => void;
}

export function AuthScreen({
  isRecoveryMode = false,
  onEnterRecoveryMode,
  onRecoveryComplete,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(
    isRecoveryMode ? 'resetPassword' : 'signIn'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showCodeEntry, setShowCodeEntry] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(
    null
  );
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const isSignUp = mode === 'signUp';
  const isForgotPassword = mode === 'forgotPassword';
  const isResetPassword = mode === 'resetPassword';

  useEffect(() => {
    if (isRecoveryMode) {
      setMode('resetPassword');
      setPassword('');
      setConfirmPassword('');
      setMessage({
        text: 'Enter a new password for your Uncorked account.',
        isError: false,
      });
    }
  }, [isRecoveryMode]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setConfirmPassword('');
    setRecoveryCode('');
    setShowCodeEntry(false);
    setMessage(null);
  };

  const handleAuth = async () => {
    if (loading) return;

    if (isResetPassword) {
      if (password.length < 8) {
        setMessage({
          text: 'Password must be at least 8 characters long.',
          isError: true,
        });
        return;
      }
      if (password !== confirmPassword) {
        setMessage({ text: 'Passwords do not match.', isError: true });
        return;
      }
      setLoading(true);
      setMessage(null);
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setPassword('');
        setConfirmPassword('');
        onRecoveryComplete?.();
      } catch (err) {
        setMessage({
          text:
            err instanceof Error
              ? err.message
              : 'Unable to update password right now. Please request a new reset link.',
          isError: true,
        });
      } finally {
        setLoading(false);
      }
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setMessage({ text: 'Please enter a valid email address.', isError: true });
      return;
    }

    if (isForgotPassword) {
      setLoading(true);
      setMessage(null);
      try {
        if (showCodeEntry && recoveryCode.trim()) {
          onEnterRecoveryMode?.();
          const { error } = await supabase.auth.verifyOtp({
            email: trimmedEmail,
            token: recoveryCode.trim(),
            type: 'recovery',
          });
          if (error) {
            onRecoveryComplete?.();
            throw error;
          }
          setMode('resetPassword');
          setPassword('');
          setConfirmPassword('');
          setRecoveryCode('');
          setMessage({
            text: 'Code verified! Choose your new password below.',
            isError: false,
          });
        } else {
          const { error } = await supabase.auth.resetPasswordForEmail(
            trimmedEmail,
            { redirectTo: 'uncorked://reset-password' }
          );
          if (error) throw error;
          setMessage({
            text: 'Check your email for a reset link and open it on this device, or enter the reset code below.',
            isError: false,
          });
          setShowCodeEntry(true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        setMessage({
          text:
            msg.includes('rate limit') || msg.includes('too many')
              ? 'Too many attempts. Please wait a moment and try again.'
              : showCodeEntry && recoveryCode.trim()
                ? 'Invalid or expired reset code. Please check your email and try again.'
                : 'Unable to send reset email right now. Please try again shortly.',
          isError: true,
        });
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setMessage({ text: 'Please enter both email and password.', isError: true });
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
            paddingTop: getTopInset() + 24,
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
          <Text style={styles.title}>
            {isResetPassword
              ? 'New Password'
              : isForgotPassword
                ? 'Reset Password'
                : 'Uncorked'}
          </Text>
          <Text style={styles.subtitle}>
            {isResetPassword
              ? 'Choose a new password (at least 8 characters) to unlock your cellar.'
              : isForgotPassword
                ? 'Enter your account email and we will send you a password reset link.'
                : 'Snap any wine label to uncover its grape varietals, tasting profile, food pairings, and log your personal ratings.'}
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

          {!isResetPassword && (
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
                returnKeyType={isForgotPassword ? 'done' : 'next'}
                blurOnSubmit={isForgotPassword}
                onSubmitEditing={
                  isForgotPassword
                    ? handleAuth
                    : () => passwordInputRef.current?.focus()
                }
                accessibilityLabel="Email address"
                value={email}
                onChangeText={setEmail}
              />
            </View>
          )}

          {isForgotPassword && showCodeEntry && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Reset code (optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter code from email"
                placeholderTextColor="#7A6268"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="number-pad"
                returnKeyType="done"
                onSubmitEditing={handleAuth}
                accessibilityLabel="Password reset code"
                value={recoveryCode}
                onChangeText={setRecoveryCode}
              />
            </View>
          )}

          {!isForgotPassword && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                {isResetPassword ? 'New password' : 'Password'}
              </Text>
              <View style={styles.passwordRow}>
                <TextInput
                  ref={passwordInputRef}
                  style={[styles.input, styles.passwordInput]}
                  placeholder="••••••••"
                  placeholderTextColor="#7A6268"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={
                    isSignUp || isResetPassword ? 'new-password' : 'current-password'
                  }
                  textContentType={
                    isSignUp || isResetPassword ? 'newPassword' : 'password'
                  }
                  returnKeyType={isSignUp || isResetPassword ? 'next' : 'done'}
                  onSubmitEditing={
                    isSignUp || isResetPassword ? undefined : handleAuth
                  }
                  accessibilityLabel={isResetPassword ? 'New password' : 'Password'}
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
          )}

          {mode === 'signIn' && (
            <Pressable
              style={styles.forgotButton}
              onPress={() => switchMode('forgotPassword')}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
          )}

          {(isSignUp || isResetPassword) && (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                {isResetPassword ? 'Confirm new password' : 'Confirm password'}
              </Text>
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
                accessibilityLabel={
                  isResetPassword ? 'Confirm new password' : 'Confirm password'
                }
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
            accessibilityLabel={
              isResetPassword
                ? 'Update Password'
                : isForgotPassword
                  ? showCodeEntry && recoveryCode.trim()
                    ? 'Verify Reset Code'
                    : 'Send Reset Link'
                  : isSignUp
                    ? 'Create Cellar Account'
                    : 'Sign In to Cellar'
            }
            accessibilityState={{ disabled: loading, busy: loading }}
          >
            {loading ? (
              <ActivityIndicator color="#FFF8F5" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {isResetPassword
                  ? 'Update Password'
                  : isForgotPassword
                    ? showCodeEntry && recoveryCode.trim()
                      ? 'Verify Reset Code'
                      : 'Send Reset Link'
                    : isSignUp
                      ? 'Create Cellar Account'
                      : 'Sign In to Cellar'}
              </Text>
            )}
          </Pressable>

          {isForgotPassword && !showCodeEntry && (
            <Pressable
              style={styles.switchButton}
              onPress={() => setShowCodeEntry(true)}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Enter a reset code instead"
            >
              <Text style={styles.switchText}>Already have a reset code?</Text>
            </Pressable>
          )}

          {!isResetPassword && (
            <Pressable
              style={styles.switchButton}
              onPress={() =>
                switchMode(
                  isForgotPassword || isSignUp ? 'signIn' : 'signUp'
                )
              }
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={
                isForgotPassword
                  ? 'Back to Sign In'
                  : isSignUp
                    ? 'Switch to Sign In'
                    : 'Switch to Create an account'
              }
            >
              <Text style={styles.switchText}>
                {isForgotPassword
                  ? 'Back to Sign In'
                  : isSignUp
                    ? 'Already have an account? Sign In'
                    : 'New to Uncorked? Create an account'}
              </Text>
            </Pressable>
          )}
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
  forgotButton: {
    alignSelf: 'flex-end',
    marginTop: -6,
    marginBottom: 12,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  forgotText: {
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
