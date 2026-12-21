import { CheckCircle2, Clock } from 'lucide-react';

export default function ProgressBar({ percent = 0, submitted = 0, total = 0 }) {
  const safePercent = Math.max(0, Math.min(100, percent));
  const isComplete = total > 0 && safePercent === 100;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-800">
            Group Submission Progress
          </span>
          {isComplete ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              All Complete
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
              <Clock className="h-3.5 w-3.5" />
              In Progress
            </span>
          )}
        </div>
        <span className="text-sm font-bold text-slate-900">
          {safePercent}% ({submitted}/{total})
        </span>
      </div>

      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            isComplete ? 'bg-emerald-500' : 'bg-indigo-600'
          }`}
          style={{ width: `${safePercent}%` }}
        />
      </div>
    </div>
  );
}
