import { useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { getMe, getWhatsApp, setWhatsApp, testWhatsApp, updateMe, WhatsAppStatus } from '../lib/account';
import { colors, gradients, radius, spacing } from '../lib/theme';

export default function ProfileScreen() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [wa, setWa] = useState<WhatsAppStatus | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [waNote, setWaNote] = useState('');

  useEffect(() => {
    (async () => {
      const me = await getMe(true);
      if (me) {
        setUsername(me.username);
        setEmail(me.email);
        setPhone(me.phone);
      }
      setWa(await getWhatsApp());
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

  const toggleWhatsApp = async (on: boolean) => {
    setWaBusy(true);
    setWaNote('');
    try {
      if (on) await updateMe(email.trim(), phone.trim()); // use the number on screen
      await setWhatsApp(on);
      setWa(await getWhatsApp());
      setWaNote(on ? "You're on. You'll get one message about 10 minutes after someone else makes changes." : 'WhatsApp updates are off.');
    } catch (e: any) {
      setWaNote(e?.message || 'Something went wrong.');
    }
    setWaBusy(false);
  };

  const sendTest = async () => {
    setWaBusy(true);
    setWaNote('');
    try {
      await testWhatsApp();
      setWaNote('Test sent. Check WhatsApp.');
    } catch (e: any) {
      setWaNote(e?.message || "Couldn't send a test.");
    }
    setWaBusy(false);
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
          Your phone is used to reset your password by text, for WhatsApp updates if you turn them on, and lets partners find you. Include the country code. We never share it.
        </Text>

        <Pressable style={styles.btnWrapper} onPress={save} disabled={saving}>
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.btn}>
            <Text style={styles.btnText}>{saving ? 'Saving…' : saved ? '✓ Saved' : 'Save'}</Text>
          </LinearGradient>
        </Pressable>

        <View style={styles.waCard}>
          <View style={styles.waRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.waTitle}>WhatsApp updates</Text>
              <Text style={styles.waText}>
                When someone changes a North Star you share, get one WhatsApp message with what they did.
              </Text>
            </View>
            <Switch
              value={!!wa?.on}
              onValueChange={toggleWhatsApp}
              disabled={waBusy}
              trackColor={{ true: colors.success, false: colors.cardBorder }}
            />
          </View>
          {wa && !wa.ready ? (
            <Text style={styles.waText}>WhatsApp isn't connected to North Star yet, so nothing will be sent. You can still turn this on now.</Text>
          ) : null}
          {wa?.on && wa.ready ? (
            <Pressable onPress={sendTest} disabled={waBusy} style={styles.waTest}>
              <Text style={styles.waTestText}>Send me a test</Text>
            </Pressable>
          ) : null}
          {waNote ? <Text style={styles.waNote}>{waNote}</Text> : null}
          {wa?.problem ? (
            <Text style={styles.waNote}>Last problem sending ({new Date(wa.problem.at).toLocaleString()}): {wa.problem.text}</Text>
          ) : null}
        </View>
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
  waCard: {
    marginTop: spacing.xl, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.cardBorder, padding: spacing.md, gap: spacing.sm,
  },
  waRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  waTitle: { color: colors.text, fontWeight: '700', fontSize: 15, marginBottom: 2 },
  waText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  waTest: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
  waTestText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  waNote: { color: colors.text, fontSize: 13, lineHeight: 18 },
});
