'use client';

import { useEffect } from 'react';
import { APP_VERSION } from '@/lib/app-version';

const NATIVE_PERM_STORAGE_KEY = 'dvhideout_native_permissions_checked';
const LEGACY_NATIVE_PERM_KEY = `dvhideout_native_permissions_v${APP_VERSION}_checked`;

interface CapacitorPluginPermissions {
  checkPermissions?: () => Promise<Record<string, string>>;
  requestPermissions?: () => Promise<Record<string, string>>;
}

/**
 * NativePermissionGuard (v1.2)
 * - Protects offline/account data integrity via Persistent Storage API where supported.
 * - On native Android/iOS APK launches, checks runtime Notification permission at most once
 *   (so the standard OS Allow / Don't allow dialog never loops on restart), while leaving
 *   Camera/Photos to standard on-demand OS prompts when the user opens those features.
 */
export default function NativePermissionGuard() {
  useEffect(() => {
    let active = true;

    const protectDataIntegrity = async () => {
      if (typeof navigator === 'undefined') return;
      try {
        if (navigator.storage?.persisted && navigator.storage?.persist) {
          const alreadyPersisted = await navigator.storage.persisted();
          if (!alreadyPersisted) {
            await navigator.storage.persist();
          }
        }
      } catch {
        // Best-effort storage persistence
      }
    };

    const initializePermissions = async () => {
      await protectDataIntegrity();

      if (typeof window === 'undefined') return;
      const cap = (window as any).Capacitor;
      const isNative = Boolean(cap?.isNativePlatform?.());
      if (!isNative || !active) return;

      try {
        if (
          localStorage.getItem(NATIVE_PERM_STORAGE_KEY) ||
          localStorage.getItem(LEGACY_NATIVE_PERM_KEY)
        ) {
          return;
        }
        // Mark as checked BEFORE prompting so interrupted/settings-redirected flows never loop
        localStorage.setItem(
          NATIVE_PERM_STORAGE_KEY,
          JSON.stringify({ version: APP_VERSION, checkedAt: new Date().toISOString() })
        );
      } catch {
        return;
      }

      // Only request Notifications once if not yet decided (uses standard Allow / Don't allow dialog)
      try {
        const pushPlugin: CapacitorPluginPermissions | undefined = cap?.Plugins?.PushNotifications;
        const localPlugin: CapacitorPluginPermissions | undefined = cap?.Plugins?.LocalNotifications;

        if (pushPlugin?.requestPermissions) {
          const pushStatus = await pushPlugin.checkPermissions?.();
          if (pushStatus?.receive === 'prompt' || pushStatus?.receive === 'prompt-with-rationale') {
            await pushPlugin.requestPermissions();
          }
        } else if (localPlugin?.requestPermissions) {
          const localStatus = await localPlugin.checkPermissions?.();
          if (localStatus?.display === 'prompt' || localStatus?.display === 'prompt-with-rationale') {
            await localPlugin.requestPermissions();
          }
        } else if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      } catch (err) {
        console.warn('APK Permission (Notifications):', err);
      }
    };

    void initializePermissions();
    return () => {
      active = false;
    };
  }, []);

  return null;
}

