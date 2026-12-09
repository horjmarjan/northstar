import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from './Icon';
import { getMe, clearProfileCache } from '../lib/account';
import { clearSession } from '../lib/auth';
import { colors, radius, spacing } from '../lib/theme';

type Dest = { label: string; route: string; icon: IconName };

const DESTS: Dest[] = [
  { label: 'Home', route: '/', icon: 'home' },
  { label: 'Plan', route: '/plan', icon: 'plan' },
  { label: 'Timeline', route: '/timeline', icon: 'timeline' },
  { label: 'Supporters', route: '/supporters', icon: 'supporters' },
  { label: '7·7·7', route: '/sevens', icon: 'star' },
  { label: 'Profile', route: '/profile', icon: 'people' },
];
const ADMIN_DEST: Dest = { label: 'Admin', route: '/admin', icon: 'grid' };

function isActive(pathname: string, route: string) {
  if (route === '/') return pathname === '/' || pathname === '/index';
  return pathname.startsWith(route);
}

/**
 * The app's master header: brand or back on the left, the screen title, and a
 * hamburger menu on the right that opens navigation from anywhere.
 */
export function AppHeader({ title, showBack }: { title?: string; showBack?: boolean }) {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    getMe().then(me => { if (active && me?.isAdmin) setIsAdmin(true); });
    return () => { active = false; };
  }, []);

  const dests = isAdmin ? [...DESTS, ADMIN_DEST] : DESTS;

  const go = (route: string) => {
    setOpen(false);
    if (!isActive(pathname, route)) router.push(route as any);
  };

  const logout = () => {
    setOpen(false);
    clearSession();
    clearProfileCache();
    router.replace('/login');
  };

  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.left}>
        {showBack ? (
          <Pressable onPress={() => router.back()} style={styles.iconBtn} hitSlop={10}>
            <Icon name="back" size={22} color={colors.text} />
          </Pressable>
        ) : (
          <Icon name="compass" size={20} color={colors.primary} />
        )}
        <Text style={styles.title} numberOfLines={1}>{title || 'NorthStar'}</Text>
      </View>

      <Pressable style={styles.iconBtn} onPress={() => setOpen(true)} hitSlop={10}>
        <Icon name="menu" size={22} color={colors.text} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)} />
        <View style={[styles.drawer, { top: insets.top + 48 }]}>
          <Text style={styles.drawerTitle}>Menu</Text>
          {dests.map(d => {
            const active = isActive(pathname, d.route);
            return (
              <Pressable key={d.route} style={[styles.row, active && styles.rowActive]} onPress={() => go(d.route)}>
                <Icon name={d.icon} size={20} color={active ? colors.primary : colors.text} />
                <Text style={[styles.rowLabel, active && styles.rowLabelActive]}>{d.label}</Text>
              </Pressable>
            );
          })}
          <View style={styles.drawerDivider} />
          <Pressable style={styles.row} onPress={logout}>
            <Icon name="logout" size={20} color={colors.danger} />
            <Text style={[styles.rowLabel, { color: colors.danger }]}>Log out</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.cardBorder,
    paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: 0.2, flexShrink: 1 },
  iconBtn: { padding: spacing.xs },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.25)' },
  drawer: {
    position: 'absolute', right: spacing.sm,
    backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.cardBorder,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, minWidth: 210,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  drawerTitle: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, textTransform: 'uppercase' },
  drawerDivider: { height: 1, backgroundColor: colors.cardBorder, marginVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, borderRadius: radius.md },
  rowActive: { backgroundColor: colors.primaryDim },
  rowLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  rowLabelActive: { color: colors.primary },
});
