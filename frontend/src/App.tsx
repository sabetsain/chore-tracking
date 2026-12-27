import { useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Loading, Theme } from '@carbon/react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AudioProvider, useAudio } from './context/AudioContext';
import './styles/carbon.scss';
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
    enabled: !!member && !!household,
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
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--cds-background)', color: 'var(--cds-text-primary)' }}>
      <Header
        household={household}
        member={member}
        activeTab={activeTab}
        onTabChange={handleTab}
        onToggleAway={updateStatus}
        onLogout={logout}
      />
      <main
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-label={activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
        className="chores-main-content"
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
  );
}

function RootView() {
  const { isAuthenticated, isLoading, login, join, createHousehold } = useAuth();
  if (isLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          backgroundColor: 'var(--cds-background)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Loading withOverlay={false} description="Loading household" />
      </div>
    );
  }
  return !isAuthenticated ? (
    <Onboarding onLogin={login} onJoin={join} onCreate={createHousehold} />
  ) : (
    <MainApp />
  );
}

function ThemedRoot() {
  const { isDark } = useTheme();
  return (
    <Theme theme={isDark ? 'g100' : 'g10'}>
      <AudioProvider>
        <ToastProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <RootView />
            </AuthProvider>
          </QueryClientProvider>
        </ToastProvider>
      </AudioProvider>
    </Theme>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <ThemedRoot />
    </ThemeProvider>
  );
}

export default App;
