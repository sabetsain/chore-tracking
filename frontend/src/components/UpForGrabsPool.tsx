import { Sparkles } from 'lucide-react';
import { Chore } from '../types';
import { PaperCard } from './stationery/PaperCard';
import { ChoreCard } from './ChoreCard';
import { useChores } from '../hooks/useChores';
import { useToast } from './ui';

export interface UpForGrabsPoolProps {
  onEditChore?: (chore: Chore) => void;
}

export function UpForGrabsPool({ onEditChore }: UpForGrabsPoolProps) {
  const { upForGrabs, claimChore, deleteChore } = useChores();
  const { showToast } = useToast();

  if (upForGrabs.length === 0) {
    return (
      <PaperCard variant="card" className="p-8 text-center border-dashed border-2 border-stone-300 dark:border-slate-700 bg-[#FDFAF6] dark:bg-[#1F1D1A]">
        <Sparkles className="w-8 h-8 text-accent-slate mx-auto mb-2 opacity-80" />
        <h3 className="text-xl font-sans font-bold text-ink-navy dark:text-slate-100">No Chores Up for Grabs</h3>
        <p className="text-xs text-ink-muted dark:text-slate-400 mt-1 font-sans">
          All chores are currently assigned to active roommates!
        </p>
      </PaperCard>
    );
  }

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between pb-2 border-b border-stone-200/80 dark:border-slate-700/80">
        <div>
          <h3 className="text-2xl font-sans font-bold text-ink-navy dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-accent-slate" />
            <span>Up for Grabs Pool</span>
          </h3>
          <p className="text-xs text-ink-graphite dark:text-slate-400 font-sans mt-0.5">
            Open chores and duties available to be claimed by active roommates.
          </p>
        </div>
        <span className="px-3 py-1 rounded-lg bg-stone-100 dark:bg-slate-800 text-accent-slate dark:text-slate-200 text-xs font-sans font-bold border border-border-stone dark:border-slate-700 shadow-sm">
          {upForGrabs.length} Available
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4">
        {upForGrabs.map((assignment, idx) => (
          <ChoreCard
            key={assignment.id}
            variant="pool"
            assignment={assignment}
            onClaim={claimChore}
            onEdit={onEditChore}
            onDelete={deleteChore}
            onError={(msg) => showToast(msg, 'error')}
            tilt={idx % 2 === 0 ? 'left' : 'right'}
          />
        ))}
      </div>
    </div>
  );
}

export default UpForGrabsPool;
