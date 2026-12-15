import { stateAt, stepsForPhase, tapGroups, tapTime, type AnimStep } from "../../shared/animations";
import type { VoiceState } from "./VoiceOver";
import AnimLayer from "./AnimLayer";

// Decides what a slide's animation steps show right now.
// Voice-over on and the slide has narration: steps follow the audio clock (so pause, seek and skip carry them).
// Otherwise: each tap (Next, → key, presenter clicker) brings in the next group of steps.

export type AnimSlide = {
  animations?: AnimStep[] | null;
  audio_start: number | null;
  audio_end: number | null;
  reveal_audio_start: number | null;
  reveal_audio_end: number | null;
};

export function slidePlayback(slide: AnimSlide, revealed: boolean, voice: VoiceState, audioSrc: string | null, taps: number, forcedT?: number) {
  const steps = stepsForPhase(slide.animations, revealed ? "reveal" : "main");
  const segStart = revealed ? slide.reveal_audio_start : slide.audio_start;
  const segEnd = revealed ? slide.reveal_audio_end : slide.audio_end;
  const timed = voice.enabled && !!audioSrc && segStart != null;
  const groups = tapGroups(steps).length;
  let t: number;
  if (forcedT !== undefined) t = forcedT;
  else if (timed) {
    // Right after a slide change the player may still report the previous slide's position for a frame.
    const inSeg = voice.pos >= segStart! - 0.25 && (segEnd == null || voice.pos <= segEnd + 0.25);
    t = inSeg ? voice.pos : -Infinity;
  } else t = tapTime(steps, taps);
  const { visible, zoom } = stateAt(steps, t);
  // Freeze the looping effects while the learner has paused the narration (not when it reached the end).
  const paused = timed && forcedT === undefined && !voice.playing && !(segEnd != null && voice.pos >= segEnd - 0.3);
  return {
    steps,
    timed,
    groups,
    t,
    visible,
    zoom: zoom ? { x: zoom.x, y: zoom.y, w: zoom.w ?? 0.5, h: zoom.h ?? 0.5 } : null,
    /** Taps still to go before Next moves on to the next slide (only when not following the audio). */
    pendingTaps: timed || forcedT !== undefined ? 0 : Math.max(0, groups - taps),
    overlay: (d: { vbW: number; vbH: number; upp: number }) => (
      <AnimLayer steps={visible} {...d} paused={paused} />
    ),
  };
}

export const tapCount = (slide: AnimSlide, revealed: boolean) => tapGroups(stepsForPhase(slide.animations, revealed ? "reveal" : "main")).length;
