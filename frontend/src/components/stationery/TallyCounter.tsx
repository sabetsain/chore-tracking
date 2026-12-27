import React from 'react';
import clsx from 'clsx';
import '../../styles/chores.scss';

export interface TallyCounterProps {
  count: number;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const VERTICAL_X = [5, 11, 17, 23];

const TallyCluster: React.FC<{ strokes: number; size: 'sm' | 'md' | 'lg' }> = ({
  strokes,
  size,
}) => {
  const isFull = strokes >= 5;
  const numVertical = Math.min(strokes, 4);

  return (
    <svg
      viewBox="0 0 28 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={clsx('chores-tally__cluster', `chores-tally__cluster--${size}`)}
    >
      {VERTICAL_X.slice(0, numVertical).map((x) => (
        <line
          key={x}
          x1={x}
          y1={3}
          x2={x}
          y2={21}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="square"
        />
      ))}
      {isFull && (
        <line
          x1={2}
          y1={19}
          x2={26}
          y2={5}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="square"
        />
      )}
    </svg>
  );
};

export const TallyCounter: React.FC<TallyCounterProps> = ({
  count,
  label,
  size = 'md',
  className,
}) => {
  const safeCount = Math.max(0, Math.floor(count));
  const fullClusters = Math.floor(safeCount / 5);
  const remainder = safeCount % 5;

  const ariaDescription = `Tally count: ${safeCount}${label ? ` ${label}` : ''}`;

  return (
    <div
      role="img"
      aria-label={ariaDescription}
      className={clsx('chores-tally', className)}
    >
      {safeCount === 0 ? (
        <span className="chores-tally__label">
          0 {label || 'instances'}
        </span>
      ) : (
        <>
          {Array.from({ length: fullClusters }).map((_, idx) => (
            <TallyCluster key={`cluster-${idx}`} strokes={5} size={size} />
          ))}
          {remainder > 0 && (
            <TallyCluster key="remainder" strokes={remainder} size={size} />
          )}
          {label && (
            <span className="chores-tally__label">
              {safeCount} {label}
            </span>
          )}
        </>
      )}
    </div>
  );
};

export default TallyCounter;
