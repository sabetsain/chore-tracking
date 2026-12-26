import {
  Appliance,
  ApplianceStateLog,
  Chore,
  ChoreAssignment,
  Household,
  Member,
} from '../types';

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

export function makeHousehold(overrides: Partial<Household> = {}): Household {
  return {
    id: nextId('h'),
    name: 'Maple House',
    invite_code: 'MAP123',
    timezone: 'UTC',
    chore_rotation_active: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: nextId('m'),
    household_id: 'h-1',
    nickname: 'Alex',
    role: 'member',
    status: 'active',
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function makeChore(overrides: Partial<Chore> = {}): Chore {
  return {
    id: nextId('c'),
    household_id: 'h-1',
    title: 'Clean Kitchen Counters',
    description: 'Wipe counters and stove',
    effort_weight: 2,
    completion_type: 'single_weekly',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function makeAssignment(overrides: Partial<ChoreAssignment> = {}): ChoreAssignment {
  const chore = overrides.chore ?? makeChore();
  return {
    id: nextId('asg'),
    chore_id: chore.id,
    member_id: overrides.member?.id ?? null,
    week_start_date: '2026-08-24',
    status: 'pending',
    duty_instances_count: 0,
    chore,
    member: null,
    ...overrides,
  };
}

export function makeAppliance(overrides: Partial<Appliance> = {}): Appliance {
  return {
    id: nextId('app'),
    household_id: 'h-1',
    name: 'Kitchen Dishwasher',
    type: 'dishwasher',
    current_state: 'dirty',
    state_step_1: 'dirty',
    state_step_2: 'running',
    state_step_3: 'needs_attention',
    timer_enabled: true,
    default_timer_minutes: 60,
    state_updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

export function makeApplianceLog(
  overrides: Partial<ApplianceStateLog> = {}
): ApplianceStateLog {
  return {
    id: nextId('log'),
    appliance_id: 'app-1',
    from_state: 'dirty',
    to_state: 'running',
    trigger_source: 'manual',
    actor_member_id: null,
    actor_member: null,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}
