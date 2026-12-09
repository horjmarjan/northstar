import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Remembers an invite token across the login/register flow so a brand-new user
// is joined to the shared North Star right after creating their account.
const KEY = 'ns:pendingInvite';
const isWeb = Platform.OS === 'web';

export async function setPendingInvite(token: string): Promise<void> {
  try {
    if (isWeb && typeof localStorage !== 'undefined') localStorage.setItem(KEY, token);
    else await AsyncStorage.setItem(KEY, token);
  } catch {}
}

export async function getPendingInvite(): Promise<string | null> {
  try {
    if (isWeb && typeof localStorage !== 'undefined') return localStorage.getItem(KEY);
    return await AsyncStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export async function clearPendingInvite(): Promise<void> {
  try {
    if (isWeb && typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
    else await AsyncStorage.removeItem(KEY);
  } catch {}
}
