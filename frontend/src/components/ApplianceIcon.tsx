import React from 'react';
import {
  Cafe,
  Clean,
  Cube,
  Flash,
  Play,
  CheckmarkOutline,
  RainDrop,
  TrashCan,
  Windy,
} from '@carbon/icons-react';
import type { TagBaseProps } from '@carbon/react/lib/components/Tag/Tag';
import { Appliance, ApplianceState } from '../types';

export interface ApplianceGlyphProps {
  size?: number;
  className?: string;
}

/**
 * Minimal 20px Carbon-stroke SVG for a front-loading washer (not in @carbon/icons-react).
 */
export function WasherIcon({ size = 20, className }: ApplianceGlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="2" width="14" height="16" />
      <line x1="3" y1="6" x2="17" y2="6" />
      <circle cx="6" cy="4" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="4" r="0.6" fill="currentColor" stroke="none" />
      <circle cx="10" cy="12" r="4" />
      <path d="M7.5 12c1-1.2 4-1.2 5 0" />
    </svg>
  );
}

/**
 * Minimal 20px Carbon-stroke SVG for a built-in dishwasher (not in @carbon/icons-react).
 */
export function DishwasherIcon({ size = 20, className }: ApplianceGlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="2" width="14" height="16" />
      <line x1="3" y1="6" x2="17" y2="6" />
      <line x1="6" y1="4" x2="10" y2="4" />
      <circle cx="14" cy="4" r="0.6" fill="currentColor" stroke="none" />
      <line x1="5.5" y1="10.5" x2="14.5" y2="10.5" />
      <line x1="6.5" y1="14.5" x2="13.5" y2="14.5" />
      <path d="M8 10.5V8.5M12 10.5V8.5M10 14.5V12.5" />
    </svg>
  );
}

export interface CarbonApplianceIconOption {
  id: string;
  label: string;
  icon: React.ComponentType<ApplianceGlyphProps>;
}

/**
 * Distinct icon options for the appliance editor (no duplicate glyphs).
 */
export const CARBON_APPLIANCE_ICON_OPTIONS: CarbonApplianceIconOption[] = [
  { id: 'dishwasher', label: 'Dishwasher', icon: DishwasherIcon },
  { id: 'washer', label: 'Washer', icon: WasherIcon },
  { id: 'dryer', label: 'Dryer', icon: Windy },
  { id: 'coffee', label: 'Coffee', icon: Cafe },
  { id: 'sparkles', label: 'Sanitizer', icon: Clean },
  { id: 'box', label: 'Unit', icon: Cube },
  { id: 'waves', label: 'Water', icon: RainDrop },
  { id: 'zap', label: 'Power', icon: Flash },
];

export function getApplianceIconComponent(
  typeOrIcon?: string
): React.ComponentType<ApplianceGlyphProps> {
  const key = (typeOrIcon || '').toLowerCase();
  switch (key) {
    case 'coffee':
    case 'espresso':
      return Cafe;
    case 'washer':
    case 'washing machine':
      return WasherIcon;
    case 'dryer':
    case 'wind':
      return Windy;
    case 'dishwasher':
    case 'pot':
      return DishwasherIcon;
    case 'box':
    case 'cube':
      return Cube;
    case 'waves':
      return RainDrop;
    case 'zap':
    case 'flash':
      return Flash;
    case 'sparkles':
    case 'clean':
    default:
      return Clean;
  }
}

export interface StepItem {
  id: string;
  state: ApplianceState;
}

let nextStepKey = 0;
export function makeStepItem(state: ApplianceState): StepItem {
  nextStepKey += 1;
  return { id: `step-${nextStepKey}`, state };
}

export const CANONICAL_CYCLE_STATES: {
  id: ApplianceState;
  label: string;
  description: string;
}[] = [
  { id: 'empty', label: 'Empty', description: 'Idle, ready to run or load' },
  { id: 'dirty', label: 'Dirty', description: 'Loaded with items awaiting run' },
  { id: 'running', label: 'Running', description: 'Active cycle operation' },
  { id: 'needs_attention', label: 'Ready to empty', description: 'Finished running, awaiting unload' },
  { id: 'clean', label: 'Clean', description: 'Sanitized and ready for use' },
];

export interface AppliancePresetTemplate {
  name: string;
  type: string;
  steps: ApplianceState[];
  timerEnabled: boolean;
  defaultMinutes: number;
}

export const APPLIANCE_PRESET_TEMPLATES: AppliancePresetTemplate[] = [
  {
    name: 'Washer / Dryer Loop',
    type: 'washer',
    steps: ['empty', 'running', 'needs_attention'],
    timerEnabled: true,
    defaultMinutes: 45,
  },
  {
    name: 'Dishwasher Loop',
    type: 'dishwasher',
    steps: ['dirty', 'running', 'needs_attention'],
    timerEnabled: true,
    defaultMinutes: 60,
  },
  {
    name: 'Sanitize / Clean Loop',
    type: 'sparkles',
    steps: ['dirty', 'running', 'clean'],
    timerEnabled: true,
    defaultMinutes: 30,
  },
  {
    name: 'Espresso Maker',
    type: 'coffee',
    steps: ['empty', 'running', 'needs_attention'],
    timerEnabled: false,
    defaultMinutes: 5,
  },
];

export function computeNextApplianceState(appliance: Appliance): ApplianceState {
  if (appliance.next_state) {
    return appliance.next_state as ApplianceState;
  }

  const steps = [
    appliance.state_step_1,
    appliance.state_step_2,
    appliance.state_step_3,
    appliance.state_step_4,
    appliance.state_step_5,
  ].filter(Boolean) as ApplianceState[];

  if (steps.length === 0) {
    if (appliance.type === 'dishwasher') {
      return appliance.current_state === 'dirty' ? 'running' : 'dirty';
    }
    return appliance.current_state === 'empty' ? 'running' : 'empty';
  }

  let current = appliance.current_state;
  if (current === 'clean_needs_emptying' && steps.includes('needs_attention')) {
    current = 'needs_attention';
  }

  const idx = steps.indexOf(current);
  if (idx === -1) {
    return steps[0];
  }
  return steps[(idx + 1) % steps.length];
}

export type CarbonTagType = NonNullable<TagBaseProps['type']>;

export function getApplianceStatusTag(
  state: ApplianceState,
  isTimerExpired = false
): { label: string; type: CarbonTagType } {
  if (state === 'running' && isTimerExpired) {
    return { label: 'Cycle complete', type: 'magenta' };
  }
  switch (state) {
    case 'empty':
      return { label: 'Empty', type: 'cool-gray' };
    case 'dirty':
      return { label: 'Dirty', type: 'warm-gray' };
    case 'running':
      return { label: 'Running', type: 'blue' };
    case 'needs_attention':
    case 'clean_needs_emptying':
      return { label: 'Ready to empty', type: 'teal' };
    case 'clean':
      return { label: 'Clean', type: 'green' };
    default:
      return {
        label: String(state).replace(/_/g, ' '),
        type: 'gray',
      };
  }
}

export function formatApplianceActionLabel(nextState: ApplianceState): string {
  switch (nextState) {
    case 'running':
      return 'Start Cycle';
    case 'needs_attention':
      return 'Mark Ready';
    case 'clean':
      return 'Mark Clean';
    case 'empty':
    case 'dirty':
    case 'clean_needs_emptying':
      return 'Mark Emptied';
    default:
      return `Mark ${String(nextState).replace(/_/g, ' ')}`;
  }
}

export function getApplianceActionIcon(
  nextState: ApplianceState
): React.ComponentType<ApplianceGlyphProps> {
  switch (nextState) {
    case 'running':
      return Play;
    case 'needs_attention':
    case 'clean':
      return CheckmarkOutline;
    case 'empty':
    case 'dirty':
    case 'clean_needs_emptying':
    default:
      return TrashCan;
  }
}
