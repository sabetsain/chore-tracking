import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StationerySoundEngine } from './soundEngine';
import { audioService, AUDIO_ENABLED_STORAGE_KEY } from './audioService';

describe('StationerySoundEngine compatibility shim', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('delegates enabled state to unified audioService and chores_audio_enabled key', () => {
    const engine = new StationerySoundEngine();
    engine.setEnabled(true);
    expect(audioService.isEnabled()).toBe(true);
    expect(engine.getEnabled()).toBe(true);
    expect(localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY)).toBe('true');

    engine.setEnabled(false);
    expect(audioService.isEnabled()).toBe(false);
    expect(engine.getEnabled()).toBe(false);
  });

  it('delegates playback and haptic methods to audioService', () => {
    const engine = new StationerySoundEngine();
    const stampSpy = vi.spyOn(audioService, 'playStamp').mockImplementation(() => {});
    const flipSpy = vi.spyOn(audioService, 'playPageFlip').mockImplementation(() => {});
    const scribbleSpy = vi.spyOn(audioService, 'playPencilScribble').mockImplementation(() => {});
    const peelSpy = vi.spyOn(audioService, 'playTapePeel').mockImplementation(() => {});
    const eraserSpy = vi.spyOn(audioService, 'playEraser').mockImplementation(() => {});
    const hapticSpy = vi.spyOn(audioService, 'triggerHaptic').mockImplementation(() => {});

    engine.playStampSound(1.2);
    engine.playPageFlipSound();
    engine.playPencilScribbleSound(1.5);
    engine.playTapePeelSound();
    engine.playEraserSound(0.9);
    engine.triggerHaptic([10, 20]);

    expect(stampSpy).toHaveBeenCalledWith(1.2);
    expect(flipSpy).toHaveBeenCalledTimes(1);
    expect(scribbleSpy).toHaveBeenCalledWith(1.5);
    expect(peelSpy).toHaveBeenCalledTimes(1);
    expect(eraserSpy).toHaveBeenCalledWith(0.9);
    expect(hapticSpy).toHaveBeenCalledWith([10, 20]);
  });
});
