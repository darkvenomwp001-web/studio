'use client';

import { Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { AuthProvider } from '@/hooks/useAuth';
import { SplashWrapper } from '@/components/layout/SplashWrapper';
import PasswordSetupDialog from '@/components/auth/PasswordSetupDialog';
import { ScrollToTop } from '@/components/layout/ScrollToTop';
import { ThemeProvider } from '@/components/theme-provider';
import { StoryPreviewProvider } from '@/context/StoryPreviewProvider';
import { HomepageDisplayProvider } from '@/context/HomepageDisplayProvider';
import { DynamicIslandProvider } from '@/context/DynamicIslandContext';
import StoryPreviewDrawer from '@/components/story/StoryPreviewDrawer';
import FirebaseErrorListener from '@/components/FirebaseErrorListener';
import AppearanceManager from '@/components/layout/AppearanceManager';
import NativePermissionGuard from '@/components/layout/NativePermissionGuard';
import OfflineOverlay from '@/components/layout/OfflineOverlay';
import ServiceWorkerRegistrar from '@/components/layout/ServiceWorkerRegistrar';
import AutoNightModeManager from '@/components/layout/AutoNightModeManager';
import ChunkRecoveryGuard from '@/components/layout/ChunkRecoveryGuard';
import BotCheckGate from '@/components/security/BotCheckGate';
import { Loader2 } from 'lucide-react';

export default function ClientRootProviders({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      disableTransitionOnChange
    >
      <DynamicIslandProvider>
        <BotCheckGate>
          <AuthProvider>
            <ChunkRecoveryGuard />
            <ServiceWorkerRegistrar />
            <AutoNightModeManager />
            <AppearanceManager />
            <NativePermissionGuard />
            <OfflineOverlay />
            <HomepageDisplayProvider>
              <SplashWrapper>
                <StoryPreviewProvider>
                  <FirebaseErrorListener />
                  <ScrollToTop />
                  <div className="relative flex min-h-screen w-full min-w-0 flex-col overflow-x-clip">
                    <Suspense
                      fallback={
                        <div className="flex justify-center items-center h-screen bg-background">
                          <Loader2 className="animate-spin text-primary" />
                        </div>
                      }
                    >
                      {children}
                    </Suspense>
                  </div>
                  <Toaster />
                  <PasswordSetupDialog />
                  <StoryPreviewDrawer />
                </StoryPreviewProvider>
              </SplashWrapper>
            </HomepageDisplayProvider>
          </AuthProvider>
        </BotCheckGate>
      </DynamicIslandProvider>
    </ThemeProvider>
  );
}
