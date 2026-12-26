import React from 'react';
import {
  Coffee,
  WashingMachine,
  Wind,
  CookingPot,
  Sparkles,
  Box,
  Waves,
  Zap,
} from 'lucide-react';
import { ApplianceState } from '../types';

export interface StepItem {
  id: string;
  state: ApplianceState;
}

let nextStepKey = 0;
export function makeStepItem(state: ApplianceState): StepItem {
  nextStepKey += 1;
  return { id: `step-${nextStepKey}`, state };
}

export const CANONICAL_STATES: {
  id: ApplianceState;
  label: string;
  description: string;
}[] = [
  { id: 'empty', label: 'Empty', description: 'Idle, ready to run or load' },
  { id: 'dirty', label: 'Dirty', description: 'Loaded with items awaiting run' },
  { id: 'running', label: 'Running', description: 'Active cycle operation' },
  { id: 'needs_attention', label: 'Needs Attention', description: 'Finished running, awaiting unload' },
  { id: 'clean', label: 'Clean', description: 'Sanitized and ready for use' },
];

export const ICON_OPTIONS: {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dishwasher', label: 'Dishwasher', icon: CookingPot },
  { id: 'washer', label: 'Washer', icon: WashingMachine },
  { id: 'dryer', label: 'Dryer', icon: Wind },
  { id: 'coffee', label: 'Coffee', icon: Coffee },
  { id: 'sparkles', label: 'Sparkles', icon: Sparkles },
  { id: 'box', label: 'Box', icon: Box },
  { id: 'wind', label: 'Wind', icon: Wind },
  { id: 'waves', label: 'Waves', icon: Waves },
  { id: 'zap', label: 'Zap', icon: Zap },
];

export interface AppliancePresetTemplate {
  name: string;
  type: string;
  steps: ApplianceState[];
  timerEnabled: boolean;
  defaultMinutes: number;
}

export const PRESET_TEMPLATES: AppliancePresetTemplate[] = [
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
