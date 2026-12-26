import React from 'react';
import {
  Sparkles,
  Play,
  CheckCircle2,
  Trash2,
  Waves,
  Wind,
  CookingPot,
  Coffee,
  WashingMachine,
  Box,
  Zap,
} from 'lucide-react';
import { Appliance, ApplianceState } from '../types';

export function computeNextState(appliance: Appliance): ApplianceState {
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

export function getApplianceIcon(
  typeOrIcon?: string
): React.ComponentType<{ className?: string }> {
  const key = (typeOrIcon || '').toLowerCase();
  switch (key) {
    case 'coffee':
      return Coffee;
    case 'washer':
    case 'washing machine':
      return WashingMachine;
    case 'dryer':
      return Wind;
    case 'dishwasher':
    case 'pot':
      return CookingPot;
    case 'box':
      return Box;
    case 'wind':
      return Wind;
    case 'waves':
      return Waves;
    case 'zap':
      return Zap;
    case 'sparkles':
    default:
      return Sparkles;
  }
}

export function formatStateLabel(state: ApplianceState): string {
  switch (state) {
    case 'running':
      return 'Start Cycle';
    case 'needs_attention':
      return 'Mark Done';
    case 'clean':
      return 'Mark Clean';
    case 'empty':
    case 'dirty':
    case 'clean_needs_emptying':
      return 'Mark Emptied';
    default:
      return `Mark ${(state as string).replace(/_/g, ' ')}`;
  }
}

export function getActionStyle(nextState: ApplianceState): {
  variant: 'primary' | 'sage';
  icon: React.ComponentType<{ className?: string }>;
} {
  switch (nextState) {
    case 'running':
      return {
        variant: 'primary',
        icon: Play,
      };
    case 'needs_attention':
    case 'clean':
      return {
        variant: 'sage',
        icon: CheckCircle2,
      };
    case 'empty':
    case 'dirty':
    case 'clean_needs_emptying':
    default:
      return {
        variant: 'primary',
        icon: Trash2,
      };
  }
}
