import { CheckCircle2, Clock, Sparkles } from 'lucide-react';

export default function ProgressBar({
  percent = 0,
  submitted = 0,
  total = 0,
  label = 'Progress',
  compact = false,
}) {
  const safePercent = Math.max(0, Math.min(100, percent));
  const isComplete = total > 0 && safePercent === 100;
  const isStarted = submitted > 0 && !isComplete;

  return (
    <div className="w-full">
      <div className={`flex items-center justify-between ${compact ? 'mb-1.5' : 'mb-2'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`truncate font-semibold text-slate-800 ${
              compact ? 'text-xs' : 'text-sm'
            }`}
          >
            {label}
          </span>
          {!compact && (
            <>
              {isComplete ? (
                <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  All Acknowledged
                </span>
              ) : isStarted ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                  <Clock className="h-3.5 w-3.5" />
                  In Progress
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                  <Clock className="h-3.5 w-3.5" />
                  Pending
                </span>
              )}
            </>
          )}
        </div>
        <span
          className={`shrink-0 font-bold flex items-center gap-1 ${
            compact ? 'text-xs' : 'text-sm'
          } ${isComplete ? 'text-emerald-700' : 'text-slate-900'}`}
        >
          {isComplete && <CheckCircle2 className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
          {safePercent}% ({submitted}/{total})
        </span>
      </div>

      <div
        className={`w-full overflow-hidden rounded-full bg-slate-200/80 ${
          compact ? 'h-2' : 'h-3'
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${
            isComplete
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
              : 'bg-gradient-to-r from-indigo-600 to-violet-500'
          }`}
          style={{ width: `${safePercent}%` }}
        />
      </div>
    </div>
  );
}
