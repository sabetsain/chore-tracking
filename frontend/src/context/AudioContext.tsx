import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { audioService } from '../utils/audioService';

export interface AudioContextValue {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  toggle: () => boolean;
  playClick: () => void;
  playStamp: (velocity?: number) => void;
  playPageFlip: () => void;
  playPencilScribble: (velocity?: number) => void;
  playTapePeel: () => void;
  playEraser: (velocity?: number) => void;
  triggerHaptic: (pattern: number | number[]) => void;
}

const AudioReactContext = createContext<AudioContextValue | undefined>(undefined);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState<boolean>(() => audioService.isEnabled());

  const setEnabled = useCallback((next: boolean) => {
    audioService.setEnabled(next);
    setEnabledState(next);
  }, []);

  const toggle = useCallback(() => {
    const next = audioService.toggle();
    setEnabledState(next);
    return next;
  }, []);

  const value = useMemo<AudioContextValue>(
    () => ({
      enabled,
      setEnabled,
      toggle,
      playClick: () => audioService.playClick(),
      playStamp: (velocity?: number) => audioService.playStamp(velocity),
      playPageFlip: () => audioService.playPageFlip(),
      playPencilScribble: (velocity?: number) => audioService.playPencilScribble(velocity),
      playTapePeel: () => audioService.playTapePeel(),
      playEraser: (velocity?: number) => audioService.playEraser(velocity),
      triggerHaptic: (pattern: number | number[]) => audioService.triggerHaptic(pattern),
    }),
    [enabled, setEnabled, toggle]
  );

  return <AudioReactContext.Provider value={value}>{children}</AudioReactContext.Provider>;
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioReactContext);
  if (!ctx) {
    throw new Error('useAudio must be used within an AudioProvider');
  }
  return ctx;
}
