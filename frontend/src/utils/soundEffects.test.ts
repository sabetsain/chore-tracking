import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SoundEffects, soundEffects } from './soundEffects';
import { audioService, AUDIO_ENABLED_STORAGE_KEY } from './audioService';

describe('SoundEffects compatibility shim', () => {
  beforeEach(() => {
    localStorage.clear();
    audioService.setEnabled(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports singleton SoundEffects instance delegating mute state to audioService', () => {
    expect(soundEffects).toBeInstanceOf(SoundEffects);
    expect(soundEffects.getMuted()).toBe(true);

    soundEffects.setMuted(false);
    expect(audioService.isEnabled()).toBe(true);
    expect(soundEffects.getMuted()).toBe(false);
    expect(localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY)).toBe('true');

    expect(soundEffects.toggleMuted()).toBe(true);
    expect(audioService.isEnabled()).toBe(false);
    expect(localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY)).toBe('false');
  });

  it('delegates playWoodClick to audioService.playClick', () => {
    const clickSpy = vi.spyOn(audioService, 'playClick').mockImplementation(() => {});
    soundEffects.playWoodClick();
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});
