import { useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { getMe, updateMe } from '../lib/account';
import { colors, gradients, radius, spacing } from '../lib/theme';

export default function ProfileScreen() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      const me = await getMe(true);
      if (me) {
        setUsername(me.username);
        setEmail(me.email);
        setPhone(me.phone);
      }
      setLoading(false);
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    const me = await updateMe(email.trim(), phone.trim());
    setSaving(false);
    if (me) { setSaved(true); setTimeout(() => setSaved(false), 2500); }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={colors.primary} size="large" /></View>;
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Your profile</Text>

        <Text style={styles.label}>Username</Text>
        <View style={styles.readonly}><Text style={styles.readonlyText}>@{username}</Text></View>
        <Text style={styles.hint}>Your username can't be changed.</Text>

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
        />

        <Text style={styles.label}>Phone</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="+1 555 555 0123"
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
        />
        <Text style={styles.hint}>
          Your phone is used to reset your password by text, and lets partners find you. We never share it.
        </Text>

        <Pressable style={styles.btnWrapper} onPress={save} disabled={saving}>
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.btn}>
            <Text style={styles.btnText}>{saving ? 'Saving…' : saved ? '✓ Saved' : 'Save'}</Text>
          </LinearGradient>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: spacing.lg },
  label: { color: colors.text, fontWeight: '700', fontSize: 14, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.inputBg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.cardBorder,
    color: colors.text, fontSize: 15, padding: spacing.md, marginBottom: spacing.xs,
  },
  readonly: {
    backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.cardBorder,
    padding: spacing.md, marginBottom: spacing.xs,
  },
  readonlyText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: spacing.lg },
  btnWrapper: { borderRadius: radius.full, overflow: 'hidden', marginTop: spacing.sm },
  btn: { paddingVertical: spacing.md, alignItems: 'center', borderRadius: radius.full },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
