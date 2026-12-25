import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  GraduationCap,
  Loader2,
  Lock,
  LogOut,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import api, { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import ProgressBar from '../components/ProgressBar';
import ConfirmSubmissionModal from '../components/ConfirmSubmissionModal';

const HEADER_GRADIENTS = {
  indigo: 'from-indigo-700 via-indigo-800 to-slate-900',
  emerald: 'from-emerald-700 via-teal-800 to-slate-900',
  violet: 'from-violet-700 via-purple-800 to-slate-900',
  amber: 'from-amber-600 via-orange-700 to-slate-900',
  rose: 'from-rose-600 via-pink-700 to-slate-900',
  sky: 'from-sky-600 via-cyan-700 to-slate-900',
};

function formatDate(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getDeadlineHint(dueIso, isAcknowledged) {
  if (isAcknowledged) return null;
  const diffMs = new Date(dueIso).getTime() - Date.now();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { label: 'Overdue', className: 'bg-red-100 text-red-700' };
  if (diffDays <= 2) return { label: `Due in ${diffDays || 1}d`, className: 'bg-amber-100 text-amber-700' };
  return { label: `${diffDays}d left`, className: 'bg-slate-100 text-slate-600' };
}

export default function CourseAssignmentsPage() {
  const { courseId } = useParams();
  const { user, logout } = useAuth();

  const [course, setCourse] = useState(null);
  const [myGroups, setMyGroups] = useState([]);
  const [activeGroup, setActiveGroup] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [summary, setSummary] = useState({ total: 0, completed: 0, pending: 0, progressPercent: 0 });
  const [filter, setFilter] = useState('ALL');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  function showToast(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  }

  const fetchCourse = useCallback(
    async (groupId = null) => {
      try {
        const url = groupId
          ? `/courses/${courseId}?groupId=${groupId}`
          : `/courses/${courseId}`;
        const { data } = await api.get(url);
        setCourse(data.course);
        setMyGroups(data.myGroups || []);
        setActiveGroup(data.activeGroup || null);
        setAssignments(data.assignments || []);
        setSummary(data.summary || { total: 0, completed: 0, pending: 0, progressPercent: 0 });
        setError('');
      } catch (err) {
        setError(getApiError(err, 'Could not load course assignments.'));
      } finally {
        setLoading(false);
      }
    },
    [courseId]
  );

  useEffect(() => {
    fetchCourse();
  }, [fetchCourse]);

  async function handleConfirmSubmission({ assignmentId, groupId, note }) {
    setSubmitting(true);
    try {
      const { data } = await api.post('/submissions/confirm', {
        assignmentId,
        groupId,
        confirmed: true,
        note,
      });
      setSelectedAssignment(null);
      showToast('success', data.message);
      await fetchCourse(activeGroup?.id || null);
    } catch (err) {
      showToast('error', getApiError(err, 'Could not acknowledge submission.'));
    } finally {
      setSubmitting(false);
    }
  }

  const visibleAssignments = useMemo(() => {
    if (filter === 'PENDING') return assignments.filter((a) => a.status !== 'ACKNOWLEDGED');
    if (filter === 'ACKNOWLEDGED') return assignments.filter((a) => a.status === 'ACKNOWLEDGED');
    if (filter === 'INDIVIDUAL') return assignments.filter((a) => a.submission_type === 'INDIVIDUAL');
    if (filter === 'GROUP') return assignments.filter((a) => a.submission_type === 'GROUP');
    return assignments;
  }, [assignments, filter]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          Loading course assignments...
        </div>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm space-y-4">
          <p className="text-sm font-medium text-red-700">{error || 'Course not found.'}</p>
          <Link
            to="/student"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const gradient = HEADER_GRADIENTS[course.accent_color] || HEADER_GRADIENTS.indigo;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/student"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Courses
            </Link>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
              <GraduationCap className="h-4 w-4 text-indigo-600" />
              <span className="font-semibold text-slate-800">{course.code}</span>
              <span>/ Assignments</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs font-medium text-slate-600 sm:block">
              {user?.name} ({user?.student_id})
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        {toast && (
          <div
            className={`animate-pop-in flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {toast.type === 'success' && <Sparkles className="h-4 w-4 shrink-0" />}
            <span>{toast.message}</span>
          </div>
        )}

        {/* Course Hero Banner */}
        <section
          className={`overflow-hidden rounded-2xl bg-gradient-to-br ${gradient} p-6 sm:p-8 text-white shadow-md animate-fade-in-up`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/20 px-3 py-0.5 text-xs font-bold tracking-wide">
                  {course.code}
                </span>
                <span className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium">
                  {course.semester}
                </span>
                <span className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium">
                  {course.professor_name}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold">{course.title}</h1>
              <p className="text-sm text-white/85 leading-relaxed">{course.description}</p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center shrink-0">
              <div className="rounded-xl bg-white/15 px-4 py-2.5 backdrop-blur">
                <p className="text-xl font-bold">{summary.total}</p>
                <p className="text-[11px] text-white/80">Total</p>
              </div>
              <div className="rounded-xl bg-emerald-500/30 px-4 py-2.5 backdrop-blur">
                <p className="text-xl font-bold">{summary.completed}</p>
                <p className="text-[11px] text-white/90">Done</p>
              </div>
              <div className="rounded-xl bg-amber-500/30 px-4 py-2.5 backdrop-blur">
                <p className="text-xl font-bold">{summary.pending}</p>
                <p className="text-[11px] text-white/90">Pending</p>
              </div>
            </div>
          </div>
        </section>

        {/* Progress Card + Group Switcher */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <ProgressBar
            label={`${course.code} Assignment Completion`}
            percent={summary.progressPercent}
            submitted={summary.completed}
            total={summary.total}
          />

          {myGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs font-semibold text-slate-500 mr-1">Active Group:</span>
              {myGroups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => fetchCourse(g.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    activeGroup?.id === g.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {g.my_role === 'LEADER' && <Crown className="h-3 w-3" />}
                  {g.name}
                  <span className="opacity-80">({g.my_role})</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL', label: `All (${assignments.length})` },
            { id: 'PENDING', label: `Pending (${summary.pending})` },
            { id: 'ACKNOWLEDGED', label: `Acknowledged (${summary.completed})` },
            { id: 'INDIVIDUAL', label: 'Individual' },
            { id: 'GROUP', label: 'Group' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Assignment Cards */}
        <section className="space-y-4">
          {visibleAssignments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No assignments match this filter.
            </div>
          ) : (
            visibleAssignments.map((a, idx) => {
              const isGroup = a.submission_type === 'GROUP';
              const isAck = a.status === 'ACKNOWLEDGED';
              const deadlineHint = getDeadlineHint(a.due_date, isAck);

              return (
                <article
                  key={a.id}
                  style={{ animationDelay: `${idx * 50}ms` }}
                  className={`animate-fade-in-up rounded-2xl border bg-white p-5 sm:p-6 shadow-sm transition hover:shadow-md ${
                    isAck ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900">{a.title}</h2>

                        {/* Submission Type Badge */}
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            isGroup
                              ? 'bg-violet-100 text-violet-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {isGroup ? <Users className="h-3 w-3" /> : <User className="h-3 w-3" />}
                          {a.submission_type}
                        </span>

                        {/* Status Badge */}
                        {isAck ? (
                          <span className="animate-pop-in inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Acknowledged
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Pending
                          </span>
                        )}

                        {deadlineHint && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${deadlineHint.className}`}
                          >
                            {deadlineHint.label}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        Deadline: <span className="font-medium text-slate-700">{formatDate(a.due_date)}</span>
                        <span>&middot;</span>
                        <span>Posted by {a.created_by_name}</span>
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">{a.description}</p>

                  {/* Status Banner */}
                  {isAck && (
                    <div className="mt-4 animate-pop-in flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>
                        {isGroup ? (
                          <>
                            Group submission acknowledged by{' '}
                            <span className="font-bold">
                              {a.acknowledged_by_name || a.confirmed_by_name || 'Group Leader'}
                            </span>{' '}
                            on {formatDate(a.confirmed_at)} — reflected across all members of{' '}
                            <span className="font-semibold">{activeGroup?.name || 'your group'}</span>.
                          </>
                        ) : (
                          <>
                            You acknowledged this individual submission on {formatDate(a.confirmed_at)}.
                          </>
                        )}
                        {a.submission_note && (
                          <span className="italic"> &ldquo;{a.submission_note}&rdquo;</span>
                        )}
                      </span>
                    </div>
                  )}

                  {!isAck && isGroup && a.requires_leader && (
                    <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
                      <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>
                        <strong>Leader-only action:</strong> Only your group leader (
                        <span className="font-semibold">{a.leader_name || 'Leader'}</span>) can
                        acknowledge this group assignment. Once acknowledged, it will automatically
                        update for you and all team members.
                      </span>
                    </div>
                  )}

                  {!isAck && isGroup && a.needs_group && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-800">
                      <span>
                        This is a <strong>Group assignment</strong>. Create or join a group to acknowledge submission.
                      </span>
                      <Link
                        to="/student"
                        className="font-bold underline hover:text-indigo-900"
                      >
                        Go to My Groups
                      </Link>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <a
                      href={a.onedrive_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open OneDrive Link
                    </a>

                    {!isAck && a.can_acknowledge && (
                      <button
                        type="button"
                        onClick={() => setSelectedAssignment(a)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition shadow-sm"
                      >
                        {isGroup ? <Crown className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                        {isGroup ? 'Acknowledge as Leader' : 'Acknowledge Submission'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>
      </main>

      {selectedAssignment && (
        <ConfirmSubmissionModal
          assignment={selectedAssignment}
          group={selectedAssignment.submission_type === 'GROUP' ? activeGroup : null}
          submitting={submitting}
          onClose={() => setSelectedAssignment(null)}
          onConfirm={handleConfirmSubmission}
        />
      )}
    </div>
  );
}
