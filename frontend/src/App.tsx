import { useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AudioProvider, useAudio } from './context/AudioContext';
import { ToastProvider } from './components/ui';
import { Header, NavTab } from './components/Header';
import { Onboarding } from './components/Onboarding';
import { ApplianceDashboard } from './components/ApplianceDashboard';
import { ChoreDutyView } from './components/ChoreDutyView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { useHouseholdWebSocket } from './hooks/useHouseholdWebSocket';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useAppBadging } from './hooks/useAppBadging';
import { useAppliances } from './hooks/useAppliances';
import { useChores } from './hooks/useChores';
import { api } from './api/client';
import { Loader2 } from 'lucide-react';

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 30000 } },
});

function MainApp() {
  const { member, household, token, logout, updateStatus, refreshMe } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('appliances');
  const qc = useQueryClient();
  const push = usePushNotifications();
  const appliances = useAppliances();
  const chores = useChores();
  const { playPageFlip } = useAudio();

  useHouseholdWebSocket({
    householdId: household?.id,
    token,
    currentMemberId: member?.id,
    queryClient: qc,
    onHouseholdChanged: refreshMe,
    onUnauthorized: logout,
  });
  useAppBadging(appliances.pendingAttentionCount + chores.myPendingChoresCount);

  if (!member || !household) return null;

  const handleTab = (t: NavTab) => {
    if (t !== activeTab) {
      playPageFlip();
      setActiveTab(t);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-bg text-ink-navy dark:text-slate-100 flex flex-col items-center py-4 sm:py-8 px-4 sm:px-6 transition-colors duration-200">
      <div className="w-full max-w-5xl flex flex-col gap-6">
        <Header household={household} member={member} activeTab={activeTab} onTabChange={handleTab} />
        <main
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="w-full flex flex-col gap-6"
        >
          <PWAInstallPrompt />
          {activeTab === 'appliances' && <ApplianceDashboard />}
          {activeTab === 'chores' && <ChoreDutyView />}
          {activeTab === 'settings' && (
            <SettingsView
              household={household}
              member={member}
              onRegenerateCode={async () => {
                const res = await api.regenerateInviteCode();
                await refreshMe();
                return res.invite_code;
              }}
              onLogout={logout}
              onToggleAway={updateStatus}
              pushEnabled={push.isSubscribed}
              pushSupported={push.isSupported}
              pushLoading={push.isLoading}
              pushError={push.error}
              onTogglePush={push.toggleSubscription}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function RootView() {
  const { isAuthenticated, isLoading, login, join, createHousehold } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas-bg flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-accent-slate animate-spin" />
      </div>
    );
  }
  return !isAuthenticated ? (
    <Onboarding onLogin={login} onJoin={join} onCreate={createHousehold} />
  ) : (
    <MainApp />
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AudioProvider>
        <ToastProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <RootView />
            </AuthProvider>
          </QueryClientProvider>
        </ToastProvider>
      </AudioProvider>
    </ThemeProvider>
  );
}

export default App;
