import { audioService } from './audioService';

/**
 * Temporary thin compatibility shim delegating to unified `audioService`.
 * Deleted in Iteration 8 once all components migrate to `useAudio()` / `audioService`.
 */
export class SoundEffects {
  public getMuted(): boolean {
    return !audioService.isEnabled();
  }
  public setMuted(muted: boolean): void {
    audioService.setEnabled(!muted);
  }
  public toggleMuted(): boolean {
    const enabled = audioService.toggle();
    return !enabled;
  }
  public playWoodClick(): void {
    audioService.playClick();
  }
}

export const soundEffects = new SoundEffects();
export default soundEffects;
