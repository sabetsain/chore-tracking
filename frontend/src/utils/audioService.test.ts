import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AUDIO_ENABLED_STORAGE_KEY, AudioService } from './audioService';

describe('AudioService (unified audio & haptics)', () => {
  let mockAudioContext: any;
  let mockOscillator: any;
  let mockGain: any;
  let mockBufferSource: any;
  let mockBiquadFilter: any;
  let vibrateMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    vibrateMock = vi.fn();
    Object.defineProperty(navigator, 'vibrate', {
      writable: true,
      configurable: true,
      value: vibrateMock,
    });

    mockGain = {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
    mockOscillator = {
      type: 'sine',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    mockBufferSource = {
      buffer: null,
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    mockBiquadFilter = {
      type: 'bandpass',
      frequency: {
        value: 0,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
    mockAudioContext = {
      currentTime: 0,
      sampleRate: 44100,
      state: 'running',
      destination: {},
      createGain: vi.fn().mockReturnValue(mockGain),
      createOscillator: vi.fn().mockReturnValue(mockOscillator),
      createBufferSource: vi.fn().mockReturnValue(mockBufferSource),
      createBiquadFilter: vi.fn().mockReturnValue(mockBiquadFilter),
      createBuffer: vi.fn().mockReturnValue({
        getChannelData: vi.fn().mockReturnValue(new Float32Array(256)),
      }),
      resume: vi.fn().mockResolvedValue(undefined),
    };
    window.AudioContext = vi.fn().mockImplementation(() => mockAudioContext);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('persists enabled state under the single chores_audio_enabled key', () => {
    const svc = new AudioService();
    expect(svc.isEnabled()).toBe(false);

    svc.setEnabled(true);
    expect(localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY)).toBe('true');
    expect(svc.isEnabled()).toBe(true);

    expect(svc.toggle()).toBe(false);
    expect(localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY)).toBe('false');
  });

  it('gates both audio synthesis AND haptics behind enabled state', () => {
    const svc = new AudioService();
    svc.playStamp();
    svc.playClick();
    svc.playPageFlip();
    svc.playPencilScribble();
    svc.playTapePeel();
    svc.playEraser();

    expect(window.AudioContext).not.toHaveBeenCalled();
    expect(vibrateMock).not.toHaveBeenCalled();
  });

  it('reuses a single AudioContext and calls noise.stop() on every noise burst', () => {
    const svc = new AudioService();
    svc.setEnabled(true);

    svc.playStamp();
    svc.playPageFlip();
    svc.playTapePeel();
    svc.playEraser();
    svc.playPencilScribble();

    expect(window.AudioContext).toHaveBeenCalledTimes(1);
    expect(mockBufferSource.start.mock.calls.length).toBeGreaterThan(0);
    expect(mockBufferSource.stop).toHaveBeenCalledTimes(mockBufferSource.start.mock.calls.length);
  });

  it('preserves canonical haptic patterns when enabled', () => {
    const svc = new AudioService();
    svc.setEnabled(true);

    svc.playStamp();
    expect(vibrateMock).toHaveBeenCalledWith([20, 40, 30]);

    svc.playPencilScribble();
    expect(vibrateMock).toHaveBeenCalledWith([12]);
  });

  it('removes dead playChimeSound method', () => {
    const svc = new AudioService() as unknown as Record<string, unknown>;
    expect(svc.playChimeSound).toBeUndefined();
  });
});
