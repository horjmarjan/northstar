import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { Icon, IconName } from './Icon';
import { colors, radius, spacing } from '../lib/theme';

type Dest = { label: string; route: string; icon: IconName };

const DESTS: Dest[] = [
  { label: 'Home', route: '/', icon: 'home' },
  { label: 'Plan', route: '/plan', icon: 'plan' },
  { label: 'Timeline', route: '/timeline', icon: 'timeline' },
  { label: 'Supporters', route: '/supporters', icon: 'supporters' },
  { label: '7·7·7', route: '/sevens', icon: 'star' },
];

function isActive(pathname: string, route: string) {
  if (route === '/') return pathname === '/' || pathname === '/index';
  return pathname.startsWith(route);
}

/**
 * Master navigation. Two styles to compare:
 *   variant="bar"       — a horizontal menu bar across the top
 *   variant="hamburger" — a compact header with a hamburger that opens a menu
 */
export function AppMenu({ variant }: { variant: 'bar' | 'hamburger' }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const go = (route: string) => {
    setOpen(false);
    if (!isActive(pathname, route)) router.push(route as any);
  };

  if (variant === 'bar') {
    return (
      <View style={styles.bar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.barContent}
        >
          {DESTS.map(d => {
            const active = isActive(pathname, d.route);
            return (
              <Pressable key={d.route} style={[styles.barItem, active && styles.barItemActive]} onPress={() => go(d.route)}>
                <Icon name={d.icon} size={16} color={active ? colors.primary : colors.muted} />
                <Text style={[styles.barLabel, active && styles.barLabelActive]}>{d.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  // hamburger
  return (
    <>
      <View style={styles.hbBar}>
        <Pressable style={styles.hbBrand} onPress={() => go('/')}>
          <Icon name="compass" size={18} color={colors.primary} />
          <Text style={styles.hbBrandText}>NorthStar</Text>
        </Pressable>
        <Pressable style={styles.hbBtn} onPress={() => setOpen(true)} hitSlop={8}>
          <Icon name="menu" size={22} color={colors.text} />
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.hbOverlay} onPress={() => setOpen(false)} />
        <View style={styles.hbDrawer}>
          <Text style={styles.hbDrawerTitle}>Menu</Text>
          {DESTS.map(d => {
            const active = isActive(pathname, d.route);
            return (
              <Pressable key={d.route} style={[styles.hbRow, active && styles.hbRowActive]} onPress={() => go(d.route)}>
                <Icon name={d.icon} size={20} color={active ? colors.primary : colors.text} />
                <Text style={[styles.hbRowLabel, active && styles.hbRowLabelActive]}>{d.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // ── Top bar variant ──
  bar: { backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.cardBorder },
  barContent: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs, alignItems: 'center' },
  barItem: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.md,
    borderRadius: radius.full, borderWidth: 1, borderColor: 'transparent',
  },
  barItemActive: { backgroundColor: colors.primaryDim, borderColor: colors.primary + '55' },
  barLabel: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  barLabelActive: { color: colors.primary },

  // ── Hamburger variant ──
  hbBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.cardBorder,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  hbBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hbBrandText: { color: colors.text, fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
  hbBtn: { padding: spacing.xs },
  hbOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.25)' },
  hbDrawer: {
    position: 'absolute', top: spacing.sm, right: spacing.sm,
    backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.cardBorder,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, minWidth: 210,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  hbDrawerTitle: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, textTransform: 'uppercase' },
  hbRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, borderRadius: radius.md },
  hbRowActive: { backgroundColor: colors.primaryDim },
  hbRowLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  hbRowLabelActive: { color: colors.primary },
});
