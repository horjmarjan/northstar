import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getMe, adminListUsers, adminDeleteUser, AdminUser } from '../lib/account';
import { colors, radius, spacing } from '../lib/theme';
import { Icon } from '../components/Icon';

export default function AdminScreen() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const me = await getMe(true);
    if (!me?.isAdmin) { setAllowed(false); setLoading(false); return; }
    setAllowed(true);
    try {
      setUsers(await adminListUsers());
    } catch (e: any) {
      setError(e.message || 'Could not load users');
    }
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const confirmDelete = (u: AdminUser) => {
    const doDelete = async () => {
      try {
        await adminDeleteUser(u.id);
        setUsers(prev => prev.filter(x => x.id !== u.id));
      } catch (e: any) {
        Alert.alert('Could not delete', e.message);
      }
    };
    const msg = `Permanently delete @${u.username} and all their data? This can't be undone.`;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(msg)) doDelete();
    } else {
      Alert.alert('Delete user', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDelete },
      ]);
    }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={colors.primary} size="large" /></View>;
  }

  if (allowed === false) {
    return (
      <View style={styles.center}>
        <Icon name="people" size={40} color={colors.muted} />
        <Text style={styles.deniedText}>Admins only</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Admin · Users</Text>
      <Text style={styles.sub}>{users.length} {users.length === 1 ? 'account' : 'accounts'}</Text>

      {!!error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View>}

      {users.map(u => (
        <View key={u.id} style={styles.row}>
          <View style={styles.rowMain}>
            <Text style={styles.rowName}>
              @{u.username}{u.isAdmin ? '  ·  admin' : ''}
            </Text>
            <Text style={styles.rowMeta}>{u.email || 'no email'}  ·  {u.phone || 'no phone'}</Text>
            <Text style={styles.rowMetaDim}>{u.goalCount} goal{u.goalCount === 1 ? '' : 's'}  ·  joined {u.createdAt?.slice(0, 10)}</Text>
          </View>
          {!u.isAdmin && (
            <Pressable style={styles.deleteBtn} onPress={() => confirmDelete(u)} hitSlop={8}>
              <Icon name="trash" style={styles.deleteIcon} />
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  content: { padding: spacing.lg, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13, marginBottom: spacing.lg },
  deniedText: { color: colors.muted, fontSize: 18, fontWeight: '700' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.cardBorder,
    padding: spacing.md, marginBottom: spacing.sm,
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  rowMeta: { color: colors.muted, fontSize: 13, marginTop: 2 },
  rowMetaDim: { color: colors.muted, fontSize: 12, marginTop: 2, opacity: 0.8 },
  deleteBtn: { padding: spacing.sm },
  deleteIcon: { color: colors.danger, fontSize: 18 },
  errorBox: { backgroundColor: colors.warnBg, borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.warnBorder },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});
