import { useState } from 'react';
import { CheckCircle2, ExternalLink, ShieldCheck, X } from 'lucide-react';

/**
 * Two-Step Verification Modal:
 * Step 1: Student clicks "Yes, I have submitted" after uploading to OneDrive.
 * Step 2: Final review & "Confirm Submission" button sends POST /api/submissions/confirm
 *         with { confirmed: true }.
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

  if (!assignment || !group) return null;

  async function handleFinalConfirm() {
    await onConfirm({
      assignmentId: assignment.id,
      groupId: group.id,
      note,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
              {step === 1 ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                Step {step} of 2
              </p>
              <h3 className="text-lg font-bold text-slate-900">
                {step === 1 ? 'Verify External Upload' : 'Final Confirmation'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step Indicator Bar */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="h-1.5 rounded-full bg-indigo-600" />
          <div
            className={`h-1.5 rounded-full transition-colors ${
              step === 2 ? 'bg-indigo-600' : 'bg-slate-200'
            }`}
          />
        </div>

        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <p className="font-semibold text-slate-900">{assignment.title}</p>
          <p className="mt-1 text-slate-600">
            Group: <span className="font-medium text-slate-800">{group.name}</span>
          </p>
        </div>

        {step === 1 ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              Before confirming here, please make sure your group has uploaded the
              completed work to the professor&apos;s OneDrive link.
            </p>

            <a
              href={assignment.onedrive_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-4 w-4" />
              Open OneDrive Submission Link
            </a>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Not Yet
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Yes, I have submitted
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              This will mark <span className="font-semibold text-slate-900">{assignment.title}</span> as{' '}
              <span className="font-semibold text-emerald-700">SUBMITTED</span> for your entire
              group (<span className="font-medium">{group.name}</span>). This action cannot be undone.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Optional Note (e.g., uploaded file name)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., TeamAlpha_Report_v2.pdf"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="flex gap-3 pt-2">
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
                className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? 'Confirming...' : 'Confirm Submission'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
