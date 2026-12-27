import { useEffect, useState } from 'react';
import { Button, Tile } from '@carbon/react';
import { Add, Close, Download, Mobile, Share } from '@carbon/icons-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PWAInstallPromptProps {
  onDismiss?: () => void;
}

export function PWAInstallPrompt({ onDismiss }: PWAInstallPromptProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const standaloneMode =
      (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)').matches
        : false) || (navigator as any).standalone === true;
    setIsStandalone(Boolean(standaloneMode));

    const iosDevice =
      /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOS(iosDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  if (dismissed || isStandalone) {
    return null;
  }

  if (!deferredPrompt && !isIOS) {
    return null;
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choiceResult = await deferredPrompt.userChoice;
    if (choiceResult.outcome === 'accepted') {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    if (onDismiss) {
      onDismiss();
    }
  };

  return (
    <aside
      aria-label="Install Household App"
      style={{ padding: '1rem 1rem 0', maxWidth: '1056px', margin: '0 auto' }}
    >
      <Tile
        style={{
          borderLeft: '3px solid var(--cds-interactive)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Mobile size={20} style={{ flexShrink: 0, color: 'var(--cds-interactive)' }} />
            <div>
              <h4 style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: 'var(--cds-text-primary)' }}>
                Install Household App
              </h4>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--cds-text-secondary)' }}>
                Add to your home screen for instant updates and push notifications.
              </p>
            </div>
          </div>

          <Button
            hasIconOnly
            kind="ghost"
            size="sm"
            renderIcon={Close}
            iconDescription="Dismiss install prompt"
            onClick={handleDismiss}
          />
        </div>

        {deferredPrompt && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <Button kind="ghost" size="sm" onClick={handleDismiss}>
              Dismiss
            </Button>
            <Button kind="primary" size="sm" renderIcon={Download} onClick={handleInstallClick}>
              Install App
            </Button>
          </div>
        )}

        {!deferredPrompt && isIOS && (
          <div
            style={{
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--cds-border-subtle-01)',
              fontSize: '0.75rem',
              color: 'var(--cds-text-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.375rem',
            }}
          >
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--cds-text-primary)' }}>
              Add to Home Screen (iOS):
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
              <span>1. Tap Share</span>
              <Share size={14} />
              <span>in Safari</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
              <span>2. Select &quot;Add to Home Screen&quot;</span>
              <Add size={14} />
            </div>
          </div>
        )}
      </Tile>
    </aside>
  );
}
