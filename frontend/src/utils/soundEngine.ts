import { audioService } from './audioService';

/**
 * Temporary thin compatibility shim delegating to unified `audioService`.
 * Deleted in Iteration 8 once all components migrate to `useAudio()` / `audioService`.
 */
export class StationerySoundEngine {
  public setEnabled(enabled: boolean): void {
    audioService.setEnabled(enabled);
  }
  public getEnabled(): boolean {
    return audioService.isEnabled();
  }
  public triggerHaptic(pattern: number | number[]): void {
    audioService.triggerHaptic(pattern);
  }
  public playStampSound(velocity?: number): void {
    audioService.playStamp(velocity);
  }
  public playPageFlipSound(): void {
    audioService.playPageFlip();
  }
  public playPencilScribbleSound(velocity?: number): void {
    audioService.playPencilScribble(velocity);
  }
  public playTapePeelSound(): void {
    audioService.playTapePeel();
  }
  public playEraserSound(velocity?: number): void {
    audioService.playEraser(velocity);
  }
}

export const soundEngine = new StationerySoundEngine();
export default soundEngine;
