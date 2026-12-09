import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { getInviteInfo, redeemInvite, setActiveNorthStarId } from '../lib/storage';
import { isLoggedIn, restoreSession } from '../lib/auth';
import { setPendingInvite, clearPendingInvite } from '../lib/pendingInvite';
import { colors, gradients, radius, spacing } from '../lib/theme';

export default function JoinScreen() {
  const params = useLocalSearchParams<{ invite?: string | string[] }>();
  const token = Array.isArray(params.invite) ? params.invite[0] : params.invite;

  const [info, setInfo] = useState<{ goal: string; invitedByName: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      await restoreSession();
      setLoggedIn(isLoggedIn());
      if (token) setInfo(await getInviteInfo(token));
      setLoading(false);
    })();
  }, [token]);

  const join = async () => {
    if (!token) return;
    setError('');
    setJoining(true);
    const r = await redeemInvite(token);
    setJoining(false);
    if (!r.ok) { setError(r.error); return; }
    await setActiveNorthStarId(r.nsId);
    await clearPendingInvite();
    router.replace('/');
  };

  const goAuth = async () => {
    if (token) await setPendingInvite(token);
    router.replace('/login');
  };

  if (loading) {
    return (
      <View style={styles.center}><ActivityIndicator color={colors.primary} size="large" /></View>
    );
  }

  return (
    <View style={styles.container}>
      <Image source={require('../assets/north_star_logo.png')} style={styles.logo} resizeMode="contain" />

      {!token || (!info && !error) ? (
        <>
          <Text style={styles.title}>Invite not found</Text>
          <Text style={styles.sub}>This invite link is invalid or has expired.</Text>
          <Pressable style={styles.secondaryBtn} onPress={() => router.replace('/')}>
            <Text style={styles.secondaryText}>Go to NorthStar</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.eyebrow}>YOU'RE INVITED</Text>
          <Text style={styles.title}>{info?.goal || 'A shared North Star'}</Text>
          <Text style={styles.sub}>
            {info?.invitedByName ? `@${info.invitedByName} invited you to ` : 'You’ve been invited to '}
            build and work this plan together.
          </Text>

          {!!error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>}

          {loggedIn ? (
            <Pressable style={styles.btnWrapper} onPress={join} disabled={joining}>
              <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.btn}>
                <Text style={styles.btnText}>{joining ? 'Joining…' : 'Join this North Star'}</Text>
              </LinearGradient>
            </Pressable>
          ) : (
            <>
              <Pressable style={styles.btnWrapper} onPress={goAuth}>
                <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.btn}>
                  <Text style={styles.btnText}>Create account / Sign in to join</Text>
                </LinearGradient>
              </Pressable>
              <Text style={styles.hint}>You'll be added to this goal automatically once you're signed in.</Text>
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 110, height: 110, marginBottom: spacing.lg },
  eyebrow: { color: colors.primary, fontSize: 12, fontWeight: '800', letterSpacing: 2, marginBottom: spacing.sm },
  title: { color: colors.text, fontSize: 24, fontWeight: '800', textAlign: 'center', marginBottom: spacing.sm },
  sub: { color: colors.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: spacing.lg, paddingHorizontal: spacing.md },
  btnWrapper: { borderRadius: radius.full, overflow: 'hidden', alignSelf: 'stretch', marginHorizontal: spacing.md },
  btn: { paddingVertical: spacing.md, alignItems: 'center', borderRadius: radius.full },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: spacing.md, paddingHorizontal: spacing.lg },
  secondaryBtn: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  secondaryText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  errorBox: { backgroundColor: colors.warnBg, borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.warnBorder },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
