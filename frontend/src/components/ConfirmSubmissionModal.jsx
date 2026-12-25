import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';

/**
 * Two-Step Verification & Acknowledgment Modal:
 * Works for BOTH Individual assignments and Group assignments (leader-only).
 */
export default function ConfirmSubmissionModal({
  assignment,
  group,
  onClose,
  onConfirm,
  submitting,
}) {
  const [step, setStep] = useState(1);
  const [note, setNote] = useState('');

  if (!assignment) return null;
  const isGroup = assignment.submission_type === 'GROUP';

  async function handleFinalConfirm() {
    await onConfirm({
      assignmentId: assignment.id,
      groupId: isGroup ? group?.id : null,
      note,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-fade-in-up">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                step === 1
                  ? 'bg-indigo-100 text-indigo-600'
                  : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              {step === 1 ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5 animate-pop-in" />
              )}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                Step {step} of 2
              </p>
              <h3 className="text-lg font-bold text-slate-900">
                {step === 1 ? 'Verify External Upload' : 'Confirm Acknowledgment'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="h-1.5 rounded-full bg-indigo-600" />
          <div
            className={`h-1.5 rounded-full transition-colors duration-300 ${
              step === 2 ? 'bg-emerald-500' : 'bg-slate-200'
            }`}
          />
        </div>

        {/* Assignment Context Card */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">{assignment.title}</p>
            <span
              className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                isGroup
                  ? 'bg-violet-100 text-violet-700'
                  : 'bg-sky-100 text-sky-700'
              }`}
            >
              {isGroup ? <Users className="h-3 w-3" /> : <User className="h-3 w-3" />}
              {assignment.submission_type}
            </span>
          </div>
          {isGroup && group ? (
            <p className="text-xs text-slate-600">
              Acknowledging as <span className="font-semibold text-indigo-700">Group Leader</span> for{' '}
              <span className="font-semibold text-slate-900">{group.name}</span>. All group members
              will automatically see this as acknowledged.
            </p>
          ) : (
            <p className="text-xs text-slate-600">
              This individual acknowledgment applies strictly to your student account.
            </p>
          )}
        </div>

        {step === 1 ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              Make sure your completed work is uploaded to the professor&apos;s OneDrive folder
              before acknowledging submission here.
            </p>

            <a
              href={assignment.onedrive_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <ExternalLink className="h-4 w-4" />
              Open OneDrive Submission Link
            </a>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Not Yet
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition shadow-sm"
              >
                Yes, I have submitted
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              {isGroup && group ? (
                <>
                  This will mark <span className="font-semibold text-slate-900">{assignment.title}</span> as{' '}
                  <span className="font-semibold text-emerald-700">ACKNOWLEDGED</span> for{' '}
                  <span className="font-semibold text-slate-900">every member of {group.name}</span>.
                </>
              ) : (
                <>
                  This will mark <span className="font-semibold text-slate-900">{assignment.title}</span> as{' '}
                  <span className="font-semibold text-emerald-700">ACKNOWLEDGED</span> for your account.
                </>
              )}{' '}
              This action cannot be undone.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Optional Note (e.g., uploaded file name)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Final_Submission_v2.pdf"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={submitting}
                className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleFinalConfirm}
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition shadow-sm"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? 'Saving...' : 'Confirm & Acknowledge'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
