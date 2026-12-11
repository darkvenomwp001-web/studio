'use client';

import { useEffect } from 'react';
import { Camera } from '@capacitor/camera';
import { Filesystem } from '@capacitor/filesystem';
import { Geolocation } from '@capacitor/geolocation';
import { Contacts } from '@capacitor-community/contacts';
import { APP_VERSION } from '@/lib/app-version';

const NATIVE_PERM_STORAGE_KEY = `dvhideout_native_permissions_v${APP_VERSION}_checked`;

interface CapacitorPluginPermissions {
  checkPermissions?: () => Promise<Record<string, string>>;
  requestPermissions?: () => Promise<Record<string, string>>;
}

/**
 * NativePermissionGuard (v1.2)
 * - Protects offline/account data integrity via Persistent Storage API where supported.
 * - On native Android/iOS APK launches, checks and requests Camera/Media, Storage (Filesystem),
 *   Location, Contacts, and Notification runtime permissions without altering existing user data.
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
        if (localStorage.getItem(NATIVE_PERM_STORAGE_KEY)) return;
      } catch {
        return;
      }

      // 1. Camera & Media / Photos
      try {
        const camStatus = await Camera.checkPermissions();
        if (camStatus.camera !== 'granted' || camStatus.photos !== 'granted') {
          await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
        }
      } catch (err) {
        console.warn('APK Permission (Camera/Photos):', err);
      }

      // 2. Storage / Filesystem
      try {
        const fsStatus = await Filesystem.checkPermissions();
        if (fsStatus.publicStorage !== 'granted') {
          await Filesystem.requestPermissions();
        }
      } catch (err) {
        console.warn('APK Permission (Storage/Filesystem):', err);
      }

      // 3. Location
      try {
        const geoStatus = await Geolocation.checkPermissions();
        if (geoStatus.location !== 'granted' && geoStatus.coarseLocation !== 'granted') {
          await Geolocation.requestPermissions();
        }
      } catch (err) {
        console.warn('APK Permission (Location):', err);
      }

      // 4. Contacts
      try {
        const contactStatus = await Contacts.checkPermissions();
        if (contactStatus.contacts !== 'granted') {
          await Contacts.requestPermissions();
        }
      } catch (err) {
        console.warn('APK Permission (Contacts):', err);
      }

      // 5. Notifications (Android 13+ / Capacitor plugin or WebView Notification API)
      try {
        const pushPlugin: CapacitorPluginPermissions | undefined = cap?.Plugins?.PushNotifications;
        const localPlugin: CapacitorPluginPermissions | undefined = cap?.Plugins?.LocalNotifications;

        if (pushPlugin?.requestPermissions) {
          const pushStatus = await pushPlugin.checkPermissions?.();
          if (pushStatus?.receive !== 'granted') {
            await pushPlugin.requestPermissions();
          }
        } else if (localPlugin?.requestPermissions) {
          const localStatus = await localPlugin.checkPermissions?.();
          if (localStatus?.display !== 'granted') {
            await localPlugin.requestPermissions();
          }
        } else if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      } catch (err) {
        console.warn('APK Permission (Notifications):', err);
      }

      if (!active) return;
      try {
        localStorage.setItem(
          NATIVE_PERM_STORAGE_KEY,
          JSON.stringify({ version: APP_VERSION, checkedAt: new Date().toISOString() })
        );
      } catch {
        // ignore quota errors
      }
    };

    void initializePermissions();
    return () => {
      active = false;
    };
  }, []);

  return null;
}

