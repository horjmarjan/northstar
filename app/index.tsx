import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import {
  getNorthStars,
  getActiveNorthStarId,
  setActiveNorthStarId,
  getNorthStar,
  saveNorthStar,
  getMilestones,
  clearAll,
  deleteNorthStarAndData,
  getGoalImage,
  saveGoalImage,
  invitePartner,
  createInviteLink,
  getPrimaryNorthStarId,
  setPrimaryNorthStarId,
} from '../lib/storage';
import { isLoggedIn, restoreSession, clearSession, getUsername, getToken } from '../lib/auth';
import { API } from '../lib/apiUrl';
import { NorthStar, Milestone } from '../lib/types';
import { colors, gradients, spacing, radius, logo, accentFor, tint } from '../lib/theme';
import { DatePickerModal } from '../components/DatePickerModal';
import { Icon } from '../components/Icon';

// Bump this whenever a deploy goes out so we can verify which build each platform runs.
const BUILD_VERSION = 'logout-everywhere-2026-12-09';

function confirmReset(onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm('Reset this North Star? This will permanently delete this goal, its plan, and all progress. This cannot be undone.')) {
      onConfirm();
    }
  } else {
    Alert.alert(
      'Reset this North Star?',
      'This will permanently delete this goal, its plan, and all progress. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Yes, delete it', style: 'destructive', onPress: onConfirm },
      ]
    );
  }
}

// ─── Keyword extractor for goal images ────────────────────────────────────
const STOP_WORDS = new Set([
  'a','an','the','to','for','and','or','of','in','on','at','is','my','i',
  'want','be','get','have','make','do','with','from','into','by','up','as',
  'it','its','that','this','will','can','about','after','become','new','own',
  'more','one','start','build','grow','learn','achieve','reach','create','run',
]);

function extractImageKeywords(goal: string): string {
  const words = goal.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/);
  const keywords = words.filter(w => w.length > 3 && !STOP_WORDS.has(w));
  return (keywords.length ? keywords.slice(0, 3) : ['goal', 'inspiration']).join(',');
}

let _splashShown = false;

export default function HomeScreen() {
  const [allNorthStars, setAllNorthStars] = useState<NorthStar[]>([]);
  const [northStar, setNorthStar] = useState<NorthStar | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [goalDraft, setGoalDraft] = useState('');
  const [whyDraft, setWhyDraft] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [goalImage, setGoalImage] = useState<string | null>(null);
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviting, setInviting] = useState(false);
  const [splashVisible, setSplashVisible] = useState(() => {
    const show = !_splashShown;
    _splashShown = true;
    return show;
  });
  const splashOpacity = useRef(new Animated.Value(0)).current;

  // Reload every time this screen comes into focus
  useFocusEffect(useCallback(() => {
    loadData();
  }, []));

  const loadData = async () => {
    try {
      await restoreSession();
      if (!isLoggedIn()) {
        setLoading(false);
        router.replace('/login');
        return;
      }
      const [nsList, activeId, primId] = await Promise.all([getNorthStars(), getActiveNorthStarId(), getPrimaryNorthStarId()]);
      setAllNorthStars(nsList);
      // Default: if nothing is designated yet, treat the first goal as the North Star.
      setPrimaryId(primId ?? nsList[0]?.id ?? null);

      if (nsList.length === 0) {
        setLoading(false);
        router.replace('/onboarding');
        return;
      }

      const ns = nsList.find(n => n.id === activeId) ?? nsList[0];
      setNorthStar(ns);

      const [ms, cachedImg] = await Promise.all([getMilestones(ns.id), getGoalImage(ns.id)]);
      setMilestones(ms);

      if (cachedImg) {
        setGoalImage(cachedImg);
      } else if (ns.goal) {
        fetchGoalImage(ns.id, ns.goal);
      }
    } catch (e: any) {
      Alert.alert('Could not load data', e.message || 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const switchNorthStar = async (ns: NorthStar) => {
    await setActiveNorthStarId(ns.id);
    setNorthStar(ns);
    setGoalImage(null);
    const [ms, img] = await Promise.all([getMilestones(ns.id), getGoalImage(ns.id)]);
    setMilestones(ms);
    if (img) {
      setGoalImage(img);
    } else if (ns.goal) {
      fetchGoalImage(ns.id, ns.goal);
    }
  };

  const fetchGoalImage = async (nsId: string, goal: string) => {
    try {
      const keywords = extractImageKeywords(goal);
      const url = `https://source.unsplash.com/featured/400x400/?${encodeURIComponent(keywords)}`;
      const res = await fetch(url, { redirect: 'follow' });
      const stableUrl = res.url && res.url !== url ? res.url : url;
      setGoalImage(stableUrl);
      await saveGoalImage(nsId, stableUrl);
    } catch {
      // Silently fail
    }
  };

  // Splash animation
  const splashShownRef = useRef(false);
  if (splashVisible && !splashShownRef.current) {
    splashShownRef.current = true;
    Animated.timing(splashOpacity, { toValue: 1, duration: 600, useNativeDriver: true }).start(() => {
      setTimeout(() => {
        Animated.timing(splashOpacity, { toValue: 0, duration: 700, useNativeDriver: true }).start(() => {
          setSplashVisible(false);
        });
      }, 2800);
    });
  }

  const openEdit = () => {
    setGoalDraft(northStar?.goal ?? '');
    setWhyDraft(northStar?.why ?? '');
    setEditing(true);
  };

  const makeNorthStar = async (id: string) => {
    setPrimaryId(id);
    await setPrimaryNorthStarId(id);
  };

  const shareInviteLink = async () => {
    if (!northStar) return;
    setInviting(true);
    const result = await createInviteLink(northStar.id);
    setInviting(false);
    if (!result.ok) { Alert.alert('Could not create link', result.error); return; }
    const origin = (typeof window !== 'undefined' && window.location?.origin)
      ? window.location.origin
      : API;
    const link = `${origin}/join?invite=${result.token}`;
    const message = `Join me on "${northStar.goal}" in NorthStar: ${link}`;
    setShowInvite(false);
    try {
      if (Platform.OS === 'web') {
        const nav: any = typeof navigator !== 'undefined' ? navigator : null;
        if (nav?.share) {
          await nav.share({ title: 'Join my North Star', text: message, url: link });
        } else if (nav?.clipboard?.writeText) {
          await nav.clipboard.writeText(link);
          Alert.alert('Link copied', 'Invite link copied — paste it into a text or email to your partner.');
        } else {
          Alert.alert('Invite link', link);
        }
      } else {
        await Share.share({ message });
      }
    } catch {
      Alert.alert('Invite link', link);
    }
  };

  const submitInvite = async () => {
    if (!northStar || !inviteUsername.trim()) return;
    setInviting(true);
    const result = await invitePartner(northStar.id, inviteUsername.trim());
    setInviting(false);
    if (!result.ok) {
      Alert.alert('Could not share', result.error);
      return;
    }
    setShowInvite(false);
    setInviteUsername('');
    Alert.alert('Shared!', `This North Star is now shared with @${inviteUsername.trim().toLowerCase()}.`);
    loadData();
  };

  const saveEdit = async () => {
    if (!northStar || !goalDraft.trim()) return;
    const updated: NorthStar = { ...northStar, goal: goalDraft.trim(), why: whyDraft.trim() };
    await saveNorthStar(updated);
    setNorthStar(updated);
    setAllNorthStars(prev => prev.map(n => n.id === updated.id ? updated : n));
    setEditing(false);
    if (goalDraft.trim() !== northStar.goal) {
      setGoalImage(null);
      await saveGoalImage(northStar.id, '');
      fetchGoalImage(northStar.id, goalDraft.trim());
    }
  };

  const saveTargetDate = async (date: string) => {
    if (!northStar) return;
    const updated = { ...northStar, targetDate: date };
    await saveNorthStar(updated);
    setNorthStar(updated);
  };

  const handleReset = () => {
    confirmReset(async () => {
      setEditing(false);
      if (allNorthStars.length <= 1) {
        // Last goal — wipe everything and restart
        await clearAll();
        router.replace('/onboarding');
      } else {
        // Delete just this one, stay in the app
        const deletedId = northStar!.id;
        const nextId = await deleteNorthStarAndData(deletedId);
        const remaining = allNorthStars.filter(n => n.id !== deletedId);
        setAllNorthStars(remaining);
        // If we deleted the designated North Star, promote the next goal.
        if (primaryId === deletedId) {
          const newPrimary = remaining[0]?.id ?? null;
          setPrimaryId(newPrimary);
          if (newPrimary) await setPrimaryNorthStarId(newPrimary);
        }
        const next = remaining.find(n => n.id === nextId) ?? remaining[0];
        await switchNorthStar(next);
      }
    });
  };

  const handleRecoverOldNS = async () => {
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/recover-old-ns`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json();
      if (json.status === 'recovered') {
        Alert.alert('Recovered!', `"${json.goal}" has been restored. Reloading…`);
        loadData();
      } else if (json.status === 'already_in_list') {
        Alert.alert('Already there', 'Your old North Star is already in your list.');
      } else {
        Alert.alert('Nothing found', 'No old North Star data was found to recover.');
      }
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const pickGoalImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo access to change your goal image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const uri = asset.base64
      ? `data:image/jpeg;base64,${asset.base64}`
      : asset.uri;
    setGoalImage(uri);
    if (northStar) await saveGoalImage(northStar.id, uri);
  };

  const handleLogout = () => {
    const doLogout = () => {
      clearSession();
      router.replace('/login');
    };
    if (typeof window !== 'undefined' && window.confirm) {
      if (window.confirm(`Log out of @${getUsername()}?`)) doLogout();
    } else {
      Alert.alert('Log out', `Log out of @${getUsername()}?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log out', style: 'destructive', onPress: doLogout },
      ]);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <Image source={require('../assets/north_star_logo.png')} style={styles.logoSpin} />
      </View>
    );
  }

  const allTasks = milestones.flatMap((m) => m.tasks);
  const doneTasks = allTasks.filter((t) => t.completed).length;
  const pct = allTasks.length > 0 ? Math.round((doneTasks / allTasks.length) * 100) : 0;
  const lockedIn = northStar?.lockedInMilestoneId
    ? milestones.find((m) => m.id === northStar.lockedInMilestoneId)
    : null;

  return (
    <>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {northStar ? (
          <>
            {/* ── North Star card ─────────────────────────────────────────── */}
            <View style={styles.nsCard}>
              <View style={styles.nsCardHeader}>
                <Text style={styles.nsLabel}>
                  {northStar.id === primaryId
                    ? (northStar.shared ? '★ SHARED NORTH STAR' : '★ YOUR NORTH STAR')
                    : (northStar.shared ? 'SHARED GOAL' : 'GOAL')}
                </Text>
                <View style={styles.nsCardHeaderBtns}>
                  <Pressable style={styles.editBtn} onPress={() => setShowInvite(true)}>
                    <Text style={styles.editBtnText}><Icon name="people" style={styles.editBtnText} />  {northStar.shared ? 'Members' : 'Share'}</Text>
                  </Pressable>
                  <Pressable style={styles.editBtn} onPress={openEdit}>
                    <Text style={styles.editBtnText}><Icon name="edit" style={styles.editBtnText} />  Edit</Text>
                  </Pressable>
                </View>
              </View>

              {northStar.shared && !!northStar.members?.length && (
                <View style={styles.membersRow}>
                  {northStar.members.map(m => (
                    <View key={m.userId} style={styles.memberChip}>
                      <View style={styles.memberAvatar}>
                        <Text style={styles.memberAvatarText}>{m.username.slice(0, 1).toUpperCase()}</Text>
                      </View>
                      <Text style={styles.memberName}>@{m.username}{m.role === 'owner' ? ' · owner' : ''}</Text>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.nsGoalRow}>
                <Pressable style={styles.goalImageContainer} onPress={pickGoalImage}>
                  {goalImage ? (
                    <Image source={{ uri: goalImage }} style={styles.goalImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.goalImagePlaceholder}>
                      <Icon name="star" style={styles.goalImagePlaceholderText} />
                    </View>
                  )}
                  <View style={styles.goalImageEditBadge}>
                    <Icon name="edit" style={styles.goalImageEditText} />
                  </View>
                </Pressable>
                <View style={styles.nsGoalTextBlock}>
                  <Text style={styles.nsGoal}>{northStar.goal}</Text>
                  {!!northStar.why && <Text style={styles.nsWhy}>{northStar.why}</Text>}
                </View>
              </View>

              {northStar.id !== primaryId && (
                <Pressable style={styles.makeNsBtn} onPress={() => makeNorthStar(northStar.id)}>
                  <Icon name="star" style={styles.makeNsIcon} />
                  <Text style={styles.makeNsText}>Make this my North Star</Text>
                </Pressable>
              )}

              <Pressable style={styles.dateRow} onPress={() => setShowDatePicker(true)}>
                <Icon name="calendar" style={styles.dateIcon} />
                <Text style={styles.dateText}>
                  {northStar.targetDate ? `Target: ${northStar.targetDate}` : 'Set a target date'}
                </Text>
              </Pressable>

              <View style={styles.progressRow}>
                <View style={styles.progressBar}>
                  <View style={[styles.progressFill, { flex: pct }]} />
                  <View style={{ flex: 100 - pct }} />
                </View>
                <Text style={styles.progressPct}>{pct}%</Text>
              </View>
              <Text style={styles.progressSub}>{doneTasks} of {allTasks.length} tasks complete</Text>
            </View>

            {/* ── Your goals (in support of the North Star) ────────────────── */}
            <Text style={styles.goalsHeader}>YOUR GOALS</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.nsSwitcher}
              contentContainerStyle={styles.nsSwitcherContent}
            >
              {allNorthStars.filter(ns => ns.id !== northStar.id).map(ns => (
                <Pressable
                  key={ns.id}
                  style={styles.nsTab}
                  onPress={() => switchNorthStar(ns)}
                >
                  <Text style={styles.nsTabText} numberOfLines={1}>
                    {ns.id === primaryId ? '★ ' : ''}{ns.goal.length > 22 ? ns.goal.slice(0, 22) + '…' : ns.goal}
                  </Text>
                </Pressable>
              ))}
              <Pressable style={styles.nsAddBtn} onPress={() => router.push('/onboarding')}>
                <Text style={styles.nsAddBtnText}>+ New Goal</Text>
              </Pressable>
            </ScrollView>

            {/* ── Action buttons (above Focus Mode) ────────────────────────── */}
            <View style={styles.actions}>
              <Pressable
                style={[styles.actionBtn, { backgroundColor: tint(accentFor(0)), borderColor: tint(accentFor(0), '44') }]}
                onPress={() => router.push('/plan')}
              >
                <Icon name="plan" style={[styles.actionIcon, { color: accentFor(0) }]} />
                <Text style={styles.actionLabel}>View Plan</Text>
              </Pressable>
              <Pressable
                style={[styles.actionBtn, { backgroundColor: tint(accentFor(1)), borderColor: tint(accentFor(1), '44') }]}
                onPress={() => router.push('/supporters')}
              >
                <Icon name="supporters" style={[styles.actionIcon, { color: accentFor(1) }]} />
                <Text style={styles.actionLabel}>Supporters</Text>
              </Pressable>
              <Pressable
                style={[styles.actionBtn, { backgroundColor: tint(accentFor(2)), borderColor: tint(accentFor(2), '44') }]}
                onPress={() => router.push('/timeline')}
              >
                <Icon name="timeline" style={[styles.actionIcon, { color: accentFor(2) }]} />
                <Text style={styles.actionLabel}>Timeline</Text>
              </Pressable>
            </View>

            {/* ── Focus Mode (compact button) ──────────────────────────────── */}
            <Pressable style={styles.focusBtn} onPress={() => router.push('/plan')}>
              <Icon name="focus" style={styles.focusBtnIcon} />
              <Text style={styles.focusBtnText} numberOfLines={1}>
                {lockedIn ? `Focus: ${lockedIn.title}` : 'Enter Focus Mode'}
              </Text>
              <Icon name="forward" style={styles.focusBtnArrow} />
            </Pressable>

            {/* ── Seven Seven Seven reflection ─────────────────────────────── */}
            <Pressable style={styles.sevensCard} onPress={() => router.push('/sevens')}>
              <View style={styles.sevensTextWrap}>
                <Text style={styles.sevensTitle}>7 · 7 · 7</Text>
                <Text style={styles.sevensSub}>
                  Map the people, places & behaviors that shape your life — then make one conscious shift.
                </Text>
              </View>
              <Icon name="forward" style={styles.sevensArrow} />
            </Pressable>

            {/* ── Account / manage (bottom of page) ────────────────────────── */}
            <View style={styles.manageSection}>
              <Pressable onPress={handleRecoverOldNS}>
                <Text style={[styles.resetText, { color: colors.blue }]}>Recover old North Star data</Text>
              </Pressable>
              <Pressable onPress={handleLogout} style={{ marginTop: spacing.sm }}>
                <Text style={[styles.resetText, { color: colors.muted }]}>Log out (@{getUsername()})</Text>
              </Pressable>
              <Text style={[styles.resetText, { color: colors.muted, marginTop: spacing.sm, fontSize: 11 }]}>
                build {BUILD_VERSION}
              </Text>
            </View>
          </>
        ) : null}
      </ScrollView>

      <DatePickerModal
        visible={showDatePicker}
        current={northStar?.targetDate}
        onSelect={saveTargetDate}
        onClose={() => setShowDatePicker(false)}
      />

      {/* Invite / Members modal */}
      <Modal visible={showInvite} transparent animationType="slide" onRequestClose={() => setShowInvite(false)}>
        <Pressable style={styles.overlay} onPress={() => setShowInvite(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.kvAvoid}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>{northStar?.shared ? 'Members' : 'Invite a partner'}</Text>

            {northStar?.shared && !!northStar.members?.length && (
              <View style={{ marginBottom: spacing.md }}>
                {northStar.members.map(m => (
                  <Text key={m.userId} style={styles.sheetLabel}>• @{m.username}{m.role === 'owner' ? '  (owner)' : ''}</Text>
                ))}
              </View>
            )}

            <Text style={styles.sheetLabel}>Partner's username</Text>
            <TextInput
              style={styles.sheetInput}
              value={inviteUsername}
              onChangeText={setInviteUsername}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={40}
              placeholder="their username"
              placeholderTextColor={colors.muted}
              autoFocus
            />
            <Text style={styles.inviteHint}>
              They need a NorthStar account with this username. You'll both be able to build and work this plan together.
            </Text>

            <View style={styles.sheetActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowInvite(false)}>
                <Text style={styles.cancelText}>Close</Text>
              </Pressable>
              <Pressable
                style={[styles.saveBtn, (!inviteUsername.trim() || inviting) && styles.saveBtnDisabled]}
                onPress={submitInvite}
                disabled={!inviteUsername.trim() || inviting}
              >
                <Text style={styles.saveText}>{inviting ? 'Sharing…' : 'Share'}</Text>
              </Pressable>
            </View>

            <View style={styles.inviteOrRow}>
              <View style={styles.inviteOrLine} />
              <Text style={styles.inviteOrText}>or</Text>
              <View style={styles.inviteOrLine} />
            </View>

            <Pressable style={styles.inviteLinkBtn} onPress={shareInviteLink} disabled={inviting}>
              <Icon name="supporters" style={styles.inviteLinkIcon} />
              <Text style={styles.inviteLinkText}>Invite by text or email (send a link)</Text>
            </Pressable>
            <Text style={styles.inviteHint}>
              Don't know their username? Send a link — they tap it, create an account, and join automatically.
            </Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit North Star modal */}
      <Modal visible={editing} transparent animationType="slide" onRequestClose={() => setEditing(false)}>
        <Pressable style={styles.overlay} onPress={() => setEditing(false)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.kvAvoid}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>{northStar?.id === primaryId ? 'Edit North Star' : 'Edit goal'}</Text>

            <Text style={styles.sheetLabel}>Your goal</Text>
            <TextInput
              style={styles.sheetInput}
              value={goalDraft}
              onChangeText={setGoalDraft}
              multiline
              maxLength={200}
              placeholder="e.g. Become someone who lives boldly and gives back"
              placeholderTextColor={colors.muted}
              autoFocus
            />

            <Text style={styles.sheetLabel}>Why it matters</Text>
            <TextInput
              style={styles.sheetInput}
              value={whyDraft}
              onChangeText={setWhyDraft}
              multiline
              maxLength={300}
              placeholder="What makes this goal meaningful?"
              placeholderTextColor={colors.muted}
            />

            <View style={styles.sheetActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setEditing(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.saveBtn, !goalDraft.trim() && styles.saveBtnDisabled]}
                onPress={saveEdit}
                disabled={!goalDraft.trim()}
              >
                <Text style={styles.saveText}>Save</Text>
              </Pressable>
            </View>

            <Pressable style={styles.deleteGoalBtn} onPress={handleReset}>
              <Icon name="trash" style={styles.deleteGoalIcon} />
              <Text style={styles.deleteGoalText}>
                {allNorthStars.length > 1 ? 'Delete this goal' : 'Delete & start over'}
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Splash overlay */}
      {splashVisible && (
        <Animated.View style={[styles.splash, { opacity: splashOpacity }]} pointerEvents="none">
          <Image source={require('../assets/north_star_logo.png')} style={styles.splashLogo} resizeMode="contain" />
          <View style={styles.splashQuoteBlock}>
            <Text style={styles.splashQuote}>A goal without a plan is just a dream.</Text>
          </View>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.lg, width: '100%', maxWidth: 760, alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  logoSpin: { width: logo.loading, height: logo.loading, opacity: 0.8 },

  // North Star switcher
  goalsHeader: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: spacing.sm },
  nsSwitcher: { flexGrow: 0, marginBottom: spacing.lg },
  nsSwitcherContent: { gap: spacing.sm, flexDirection: 'row', alignItems: 'center' },
  nsTab: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    maxWidth: 200,
  },
  nsTabActive: {
    backgroundColor: colors.primaryDim,
    borderColor: colors.primary + '55',
  },
  nsTabText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  nsTabTextActive: { color: colors.primary },
  nsAddBtn: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.blue + '55',
    backgroundColor: colors.card,
  },
  nsAddBtnText: { color: colors.blue, fontSize: 13, fontWeight: '600' },

  nsCard: { backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.lg, borderWidth: 1, borderColor: colors.cardBorder, marginBottom: spacing.lg },
  nsCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  nsLabel: { color: colors.primary, fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  editBtn: { backgroundColor: colors.primaryDim, borderRadius: radius.full, paddingVertical: 4, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.primary + '44' },
  editBtnText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  nsCardHeaderBtns: { flexDirection: 'row', gap: spacing.xs },
  membersRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  memberChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primaryDim, borderRadius: radius.full, paddingVertical: 3, paddingHorizontal: spacing.sm },
  memberAvatar: { width: 20, height: 20, borderRadius: radius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  memberName: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  inviteHint: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2, marginBottom: spacing.sm },
  inviteOrRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
  inviteOrLine: { flex: 1, height: 1, backgroundColor: colors.cardBorder },
  inviteOrText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  inviteLinkBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.primaryDim, borderRadius: radius.full, borderWidth: 1, borderColor: colors.primary + '44', paddingVertical: spacing.md, marginBottom: spacing.xs },
  inviteLinkIcon: { color: colors.primary, fontSize: 16 },
  inviteLinkText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  makeNsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: spacing.sm, backgroundColor: colors.primaryDim, borderRadius: radius.full, paddingVertical: 6, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.primary + '44' },
  makeNsIcon: { color: colors.primary, fontSize: 13 },
  makeNsText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  deleteGoalBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: spacing.md, paddingVertical: spacing.sm },
  deleteGoalIcon: { color: colors.danger, fontSize: 15 },
  deleteGoalText: { color: colors.danger, fontSize: 14, fontWeight: '700' },

  nsGoalRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginBottom: spacing.sm },
  goalImageContainer: { flexShrink: 0, width: 72, height: 72, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.cardBorder },
  goalImage: { width: 72, height: 72 },
  goalImagePlaceholder: { width: 72, height: 72, backgroundColor: colors.primaryDim, alignItems: 'center', justifyContent: 'center' },
  goalImagePlaceholderText: { color: colors.primary, fontSize: 28 },
  goalImageEditBadge: { position: 'absolute', bottom: 0, right: 0, backgroundColor: colors.primary, width: 20, height: 20, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  goalImageEditText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  nsGoalTextBlock: { flex: 1 },
  nsGoal: { color: colors.text, fontSize: 22, fontWeight: '700', lineHeight: 30, marginBottom: 4 },
  nsWhy: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md },
  dateIcon: { fontSize: 14, color: colors.primary },
  dateText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  progressBar: { flex: 1, height: 6, backgroundColor: colors.cardBorder, borderRadius: radius.full, overflow: 'hidden', flexDirection: 'row' },
  progressFill: { height: 6, backgroundColor: colors.progress, borderRadius: radius.full },
  progressPct: { color: colors.progress, fontWeight: '700', fontSize: 14, minWidth: 36 },
  progressSub: { color: colors.muted, fontSize: 12 },
  cardDivider: { height: 1, backgroundColor: colors.cardBorder, marginVertical: spacing.md },
  manageSection: { marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.cardBorder, alignItems: 'center' },
  resetText: { color: colors.danger, fontSize: 13, textAlign: 'center' },

  lockInCardWrapper: { borderRadius: radius.xl, marginBottom: spacing.lg, overflow: 'hidden' },
  lockInCard: { borderRadius: radius.xl, padding: spacing.lg },
  lockInLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '700', letterSpacing: 2, marginBottom: spacing.sm },
  lockInTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', lineHeight: 28, marginBottom: spacing.xs },
  lockInDesc: { color: 'rgba(255,255,255,0.6)', fontSize: 14, lineHeight: 20, marginBottom: spacing.sm },
  lockInRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  lockInMeta: { color: 'rgba(255,255,255,0.5)', fontSize: 12 },
  lockInView: { color: colors.primary, fontSize: 13, fontWeight: '700' },

  lockInEmpty: {
    backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.lg, marginBottom: spacing.lg,
    alignItems: 'center', borderWidth: 2, borderColor: colors.cardBorder, borderStyle: 'dashed', gap: spacing.xs,
  },
  lockInEmptyIcon: { fontSize: 28, color: colors.primary, marginBottom: spacing.xs },
  actionIconTeal: { color: colors.primary },
  lockInEmptyText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  lockInEmptySub: { color: colors.muted, fontSize: 13, textAlign: 'center' },

  actions: { flexDirection: 'row', gap: spacing.sm },
  actionBtn: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, alignItems: 'center', borderWidth: 1, borderColor: colors.cardBorder },
  actionIcon: { fontSize: 24, marginBottom: spacing.xs },
  actionLabel: { color: colors.text, fontSize: 12, fontWeight: '600' },
  focusBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.primaryDim, borderRadius: radius.full, borderWidth: 1, borderColor: colors.primary + '44', paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, marginTop: spacing.md },
  focusBtnIcon: { color: colors.primary, fontSize: 16 },
  focusBtnText: { flex: 1, color: colors.primary, fontSize: 14, fontWeight: '700' },
  focusBtnArrow: { color: colors.primary, fontSize: 16 },

  sevensCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryDim,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary + '33',
    padding: spacing.md,
    marginTop: spacing.sm,
    gap: spacing.md,
  },
  sevensTextWrap: { flex: 1 },
  sevensTitle: { color: colors.primary, fontSize: 18, fontWeight: '800', letterSpacing: 1, marginBottom: 2 },
  sevensSub: { color: colors.text, fontSize: 13, lineHeight: 18, opacity: 0.8 },
  sevensArrow: { color: colors.primary, fontSize: 22, fontWeight: '700' },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  kvAvoid: { justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, paddingBottom: 40, borderTopWidth: 1, borderColor: colors.cardBorder },
  handle: { width: 36, height: 4, backgroundColor: colors.muted, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: spacing.md },
  sheetLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginBottom: spacing.xs },
  sheetInput: { backgroundColor: colors.inputBg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.cardBorder, color: colors.text, fontSize: 15, padding: spacing.md, minHeight: 70, textAlignVertical: 'top', marginBottom: spacing.md },
  sheetActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  cancelBtn: { flex: 1, backgroundColor: colors.card, borderRadius: radius.full, paddingVertical: spacing.md, alignItems: 'center', borderWidth: 1, borderColor: colors.cardBorder },
  cancelText: { color: colors.muted, fontWeight: '600', fontSize: 15 },
  saveBtn: { flex: 2, backgroundColor: colors.primary, borderRadius: radius.full, paddingVertical: spacing.md, alignItems: 'center' },
  saveBtnDisabled: { opacity: 0.4 },
  saveText: { color: colors.bg, fontWeight: '700', fontSize: 15 },

  splash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'flex-start',
    paddingTop: '18%', zIndex: 100, gap: spacing.lg,
  },
  splashLogo: { width: logo.splash, height: logo.splash },
  splashQuoteBlock: { alignItems: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  splashQuote: { color: colors.text, fontSize: 17, fontWeight: '600', lineHeight: 26, textAlign: 'center', letterSpacing: 0.2 },
});
