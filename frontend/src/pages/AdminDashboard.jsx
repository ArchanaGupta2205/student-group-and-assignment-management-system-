import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import api, { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import ProgressBar from '../components/ProgressBar';

const ACCENT_STYLES = {
  indigo: { bar: 'from-indigo-600 to-blue-500', pill: 'bg-indigo-100 text-indigo-700' },
  emerald: { bar: 'from-emerald-600 to-teal-500', pill: 'bg-emerald-100 text-emerald-700' },
  violet: { bar: 'from-violet-600 to-purple-500', pill: 'bg-violet-100 text-violet-700' },
  amber: { bar: 'from-amber-500 to-orange-500', pill: 'bg-amber-100 text-amber-700' },
  rose: { bar: 'from-rose-500 to-pink-500', pill: 'bg-rose-100 text-rose-700' },
  sky: { bar: 'from-sky-500 to-cyan-500', pill: 'bg-sky-100 text-sky-700' },
};

function formatDate(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function toInputDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

function CompletionRing({ percent = 0 }) {
  const safe = Math.max(0, Math.min(100, percent));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safe / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="12" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={safe === 100 ? '#10b981' : '#4f46e5'}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute text-center">
        <p className="text-2xl font-bold text-slate-900">{safe}%</p>
        <p className="text-[11px] font-medium text-slate-500">Complete</p>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState('courses');
  const [courses, setCourses] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [groups, setGroups] = useState([]);
  const [tracking, setTracking] = useState({ groupWise: [], studentWise: [] });

  const [courseFilter, setCourseFilter] = useState('');
  const [selectedAssignmentFilter, setSelectedAssignmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [studentSearch, setStudentSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Create Course modal
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [savingCourse, setSavingCourse] = useState(false);
  const [courseForm, setCourseForm] = useState({
    code: '',
    title: '',
    description: '',
    semester: 'Fall 2026',
    joinCode: '',
    accentColor: 'indigo',
  });

  // Create / Edit Assignment modal
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [form, setForm] = useState({
    courseId: '',
    title: '',
    description: '',
    dueDate: '',
    onedriveLink: '',
    submissionType: 'GROUP',
    assignTo: 'ALL',
    targetGroupIds: [],
  });

  function showToast(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }

  const fetchAll = useCallback(
    async (cFilter = courseFilter, aFilter = selectedAssignmentFilter, sFilter = statusFilter) => {
      try {
        const params = new URLSearchParams();
        if (cFilter) params.set('courseId', cFilter);
        if (aFilter) params.set('assignmentId', aFilter);
        if (sFilter && sFilter !== 'ALL') params.set('status', sFilter);
        const trackingUrl = `/admin/tracking${params.toString() ? `?${params.toString()}` : ''}`;
        const assignmentUrl = cFilter
          ? `/admin/assignments?courseId=${cFilter}`
          : '/admin/assignments';

        const [coursesRes, analyticsRes, assignmentsRes, groupsRes, trackingRes] =
          await Promise.all([
            api.get('/courses'),
            api.get('/admin/analytics'),
            api.get(assignmentUrl),
            api.get('/admin/groups'),
            api.get(trackingUrl),
          ]);

        setCourses(coursesRes.data.courses || []);
        setAnalytics(analyticsRes.data);
        setAssignments(assignmentsRes.data.assignments || []);
        setGroups(groupsRes.data.groups || []);
        setTracking(trackingRes.data || { groupWise: [], studentWise: [] });
      } catch (err) {
        showToast('error', getApiError(err, 'Failed to load professor dashboard.'));
      } finally {
        setLoading(false);
      }
    },
    [courseFilter, selectedAssignmentFilter, statusFilter]
  );

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  function openCreateModal() {
    setEditingId(null);
    setForm({
      courseId: courseFilter || String(courses[0]?.id || ''),
      title: '',
      description: '',
      dueDate: '',
      onedriveLink: '',
      submissionType: 'GROUP',
      assignTo: 'ALL',
      targetGroupIds: [],
    });
    setShowModal(true);
  }

  function openEditModal(assignment) {
    setEditingId(assignment.id);
    setForm({
      courseId: assignment.course_id ? String(assignment.course_id) : '',
      title: assignment.title,
      description: assignment.description || '',
      dueDate: toInputDateTime(assignment.due_date),
      onedriveLink: assignment.onedrive_link,
      submissionType: assignment.submission_type || 'GROUP',
      assignTo: assignment.assign_to,
      targetGroupIds: assignment.target_group_ids || [],
    });
    setShowModal(true);
  }

  function toggleTargetGroup(groupId) {
    setForm((prev) => ({
      ...prev,
      targetGroupIds: prev.targetGroupIds.includes(groupId)
        ? prev.targetGroupIds.filter((id) => id !== groupId)
        : [...prev.targetGroupIds, groupId],
    }));
  }

  async function handleSaveCourse(e) {
    e.preventDefault();
    setSavingCourse(true);
    try {
      const { data } = await api.post('/courses', courseForm);
      setShowCourseModal(false);
      setCourseForm({
        code: '',
        title: '',
        description: '',
        semester: 'Fall 2026',
        joinCode: '',
        accentColor: 'indigo',
      });
      showToast('success', data.message);
      await fetchAll();
    } catch (err) {
      showToast('error', getApiError(err, 'Could not create course.'));
    } finally {
      setSavingCourse(false);
    }
  }

  async function handleSaveAssignment(e) {
    e.preventDefault();
    setSavingAssignment(true);
    try {
      const payload = {
        ...form,
        courseId: form.courseId ? Number(form.courseId) : null,
        targetGroupIds:
          form.submissionType === 'GROUP' && form.assignTo === 'SPECIFIC'
            ? form.targetGroupIds
            : [],
      };

      if (editingId) {
        const { data } = await api.put(`/admin/assignments/${editingId}`, payload);
        showToast('success', data.message);
      } else {
        const { data } = await api.post('/admin/assignments', payload);
        showToast('success', data.message);
      }

      setShowModal(false);
      await fetchAll();
    } catch (err) {
      showToast('error', getApiError(err, 'Could not save assignment.'));
    } finally {
      setSavingAssignment(false);
    }
  }

  async function handleDeleteAssignment(id, title) {
    const ok = window.confirm(`Delete "${title}"? This will also remove its submission acknowledgments.`);
    if (!ok) return;
    try {
      const { data } = await api.delete(`/admin/assignments/${id}`);
      showToast('success', data.message);
      await fetchAll();
    } catch (err) {
      showToast('error', getApiError(err, 'Could not delete assignment.'));
    }
  }

  async function applyFilters(nextCourse, nextAssignment, nextStatus) {
    setCourseFilter(nextCourse);
    setSelectedAssignmentFilter(nextAssignment);
    setStatusFilter(nextStatus);
    await fetchAll(nextCourse, nextAssignment, nextStatus);
  }

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return tracking.studentWise;
    return tracking.studentWise.filter(
      (row) =>
        row.student_name?.toLowerCase().includes(q) ||
        row.student_id?.toLowerCase().includes(q) ||
        row.email?.toLowerCase().includes(q) ||
        row.group_name?.toLowerCase().includes(q) ||
        row.course_code?.toLowerCase().includes(q)
    );
  }, [tracking.studentWise, studentSearch]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          Loading professor dashboard...
        </div>
      </div>
    );
  }

  const summary = analytics?.summary || {
    totalStudents: 0,
    totalCourses: 0,
    totalGroups: 0,
    totalAssignments: 0,
    totalSubmissions: 0,
    totalExpectedSubmissions: 0,
    overallCompletionPercent: 0,
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Joineazy</h1>
              <p className="text-xs text-slate-500">Professor (Admin) Dashboard</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-900">{user?.name}</p>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {toast && (
          <div
            className={`animate-fade-in-up rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {toast.message}
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid gap-4 grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Courses</p>
            <p className="mt-1.5 text-3xl font-bold text-slate-900">{summary.totalCourses}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Students</p>
            <p className="mt-1.5 text-3xl font-bold text-slate-900">{summary.totalStudents}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Groups</p>
            <p className="mt-1.5 text-3xl font-bold text-slate-900">{summary.totalGroups}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Assignments</p>
            <p className="mt-1.5 text-3xl font-bold text-slate-900">{summary.totalAssignments}</p>
          </div>
          <div className="col-span-2 lg:col-span-1 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">Completion</p>
            <p className="mt-1.5 text-3xl font-bold text-indigo-900">
              {summary.overallCompletionPercent}%
            </p>
            <p className="text-[11px] text-indigo-700">
              {summary.totalSubmissions}/{summary.totalExpectedSubmissions} acknowledged
            </p>
          </div>
        </section>

        {/* Navigation Tabs + CTAs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'courses', label: 'Courses', icon: BookOpen },
              { id: 'analytics', label: 'Analytics', icon: BarChart3 },
              { id: 'assignments', label: 'Assignments', icon: Calendar },
              { id: 'groups', label: 'Group Tracking', icon: Users },
              { id: 'students', label: 'Student Tracking', icon: GraduationCap },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  activeTab === id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowCourseModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              New Course
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm"
            >
              <Plus className="h-4 w-4" />
              Create Assignment
            </button>
          </div>
        </div>

        {/* Active Course Filter Pill */}
        {courseFilter && (
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full bg-indigo-100 px-3 py-1 font-semibold text-indigo-700">
              Filtered to: {courses.find((c) => String(c.id) === String(courseFilter))?.code || 'Course'}
            </span>
            <button
              type="button"
              onClick={() => applyFilters('', '', statusFilter)}
              className="font-semibold text-slate-600 underline hover:text-slate-900"
            >
              Show All Courses
            </button>
          </div>
        )}

        {/* TAB 1: COURSES BEING TAUGHT */}
        {activeTab === 'courses' && (
          <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c, idx) => {
              const accent = ACCENT_STYLES[c.accent_color] || ACCENT_STYLES.indigo;
              return (
                <div
                  key={c.id}
                  style={{ animationDelay: `${idx * 60}ms` }}
                  className="animate-fade-in-up flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-md transition"
                >
                  <div className={`h-2 w-full bg-gradient-to-r ${accent.bar}`} />
                  <div className="flex flex-1 flex-col p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${accent.pill}`}>
                        {c.code}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                        Code: {c.join_code}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900">{c.title}</h3>
                      <p className="mt-1 text-xs text-slate-500 line-clamp-2">{c.description}</p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-lg bg-slate-50 border border-slate-200 py-2">
                        <p className="text-base font-bold text-slate-900">{c.student_count}</p>
                        <p className="text-slate-500">Students</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 py-2">
                        <p className="text-base font-bold text-slate-900">{c.assignment_count}</p>
                        <p className="text-slate-500">Tasks</p>
                      </div>
                      <div className="rounded-lg bg-amber-50 border border-amber-200 py-2">
                        <p className="text-base font-bold text-amber-800">{c.pending_count}</p>
                        <p className="text-amber-700">Pending</p>
                      </div>
                    </div>

                    <div className="mt-auto space-y-3">
                      <ProgressBar
                        compact
                        label="Submissions"
                        percent={c.completion_percent}
                        submitted={c.total_confirmed}
                        total={c.total_expected}
                      />

                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await applyFilters(String(c.id), '', 'ALL');
                            setActiveTab('assignments');
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Manage Tasks
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await applyFilters(String(c.id), '', 'ALL');
                            setActiveTab('students');
                          }}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Tracking
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* TAB 2: ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col items-center justify-center text-center">
              <h2 className="text-base font-bold text-slate-900 mb-4">Overall Completion Rate</h2>
              <CompletionRing percent={summary.overallCompletionPercent} />
              <div className="mt-5 grid w-full grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-emerald-50 p-3">
                  <p className="text-xs font-medium text-emerald-700">Acknowledged</p>
                  <p className="text-xl font-bold text-emerald-800">{summary.totalSubmissions}</p>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <p className="text-xs font-medium text-amber-700">Pending</p>
                  <p className="text-xl font-bold text-amber-800">
                    {Math.max(0, summary.totalExpectedSubmissions - summary.totalSubmissions)}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900">Completion by Assignment</h2>
              <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                {analytics?.assignmentCompletion?.map((a) => (
                  <div key={a.assignment_id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm gap-2">
                      <span className="font-semibold text-slate-800 truncate">
                        {a.course_code && (
                          <span className="mr-1.5 text-xs font-bold text-indigo-600">
                            {a.course_code}
                          </span>
                        )}
                        {a.title}
                        <span className="ml-2 text-[10px] font-bold uppercase text-slate-400">
                          ({a.submission_type})
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-slate-700 text-xs">
                        {a.submitted_groups}/{a.assigned_groups} ({a.completion_percent}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          a.completion_percent === 100 ? 'bg-emerald-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${a.completion_percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900">Group Performance Overview</h2>
              {analytics?.groupPerformance?.length === 0 ? (
                <p className="text-sm text-slate-500">No student groups formed yet.</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {analytics?.groupPerformance?.map((g) => {
                    const members = groups.find((item) => item.id === g.group_id)?.members || [];
                    return (
                      <div
                        key={g.group_id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-bold text-slate-900">{g.group_name}</p>
                            <p className="text-xs text-slate-500">
                              {g.member_count} member{g.member_count === 1 ? '' : 's'}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-indigo-700">
                            {g.completion_percent}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              g.completion_percent === 100 ? 'bg-emerald-500' : 'bg-indigo-600'
                            }`}
                            style={{ width: `${g.completion_percent}%` }}
                          />
                        </div>
                        <p className="text-xs text-slate-600">
                          {g.submitted_count} acknowledged &middot; {g.pending_count} pending
                        </p>
                        {members.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {members.map((m) => (
                              <span
                                key={m.id}
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                  m.role_in_group === 'LEADER'
                                    ? 'bg-indigo-100 text-indigo-700'
                                    : 'bg-white border border-slate-200 text-slate-700'
                                }`}
                              >
                                {m.name}
                                {m.role_in_group === 'LEADER' && ' (Leader)'}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ASSIGNMENTS CRUD */}
        {activeTab === 'assignments' && (
          <section className="space-y-4">
            {assignments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No assignments found. Click &ldquo;Create Assignment&rdquo; to post one.
              </div>
            ) : (
              assignments.map((a) => (
                <article
                  key={a.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2">
                        {a.course_code && (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                            {a.course_code}
                          </span>
                        )}
                        <h3 className="text-base font-bold text-slate-900">{a.title}</h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            a.submission_type === 'GROUP'
                              ? 'bg-violet-100 text-violet-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {a.submission_type === 'GROUP' ? (
                            <Users className="h-3 w-3" />
                          ) : (
                            <User className="h-3 w-3" />
                          )}
                          {a.submission_type}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        Due {formatDate(a.due_date)} &middot; {a.submitted_group_count}/
                        {a.assigned_group_count} acknowledged ({a.completion_percent}%)
                      </p>
                      <p className="text-sm text-slate-600">{a.description}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={a.onedrive_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        OneDrive
                      </a>
                      <button
                        type="button"
                        onClick={() => openEditModal(a)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAssignment(a.id, a.title)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))
            )}
          </section>
        )}

        {/* TAB 4: GROUP TRACKING */}
        {activeTab === 'groups' && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <h2 className="text-base font-bold text-slate-900">Group Assignment Tracking</h2>
              <div className="flex flex-wrap gap-2">
                <select
                  value={courseFilter}
                  onChange={(e) => applyFilters(e.target.value, '', statusFilter)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                >
                  <option value="">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedAssignmentFilter}
                  onChange={(e) => applyFilters(courseFilter, e.target.value, statusFilter)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                >
                  <option value="">All Assignments</option>
                  {assignments
                    .filter((a) => a.submission_type === 'GROUP')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => applyFilters(courseFilter, selectedAssignmentFilter, e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACKNOWLEDGED">Acknowledged</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Group</th>
                    <th className="px-4 py-3">Assignment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Acknowledged By</th>
                    <th className="px-4 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tracking.groupWise.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-8 text-center text-slate-500">
                        No matching group submission records.
                      </td>
                    </tr>
                  ) : (
                    tracking.groupWise.map((row) => (
                      <tr key={`${row.assignment_id}-${row.group_id}`} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-xs font-bold text-indigo-700">
                          {row.course_code || '—'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {row.group_name}{' '}
                          <span className="text-xs font-normal text-slate-500">({row.member_count})</span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.assignment_title}</td>
                        <td className="px-4 py-3">
                          {row.status === 'ACKNOWLEDGED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Acknowledged
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.confirmed_by_name || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{formatDate(row.confirmed_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 5: STUDENT TRACKING */}
        {activeTab === 'students' && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <h2 className="text-base font-bold text-slate-900">Student-Wise Tracking</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student, ID, course..."
                    className="rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={courseFilter}
                  onChange={(e) => applyFilters(e.target.value, '', statusFilter)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                >
                  <option value="">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => applyFilters(courseFilter, selectedAssignmentFilter, e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACKNOWLEDGED">Acknowledged</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Assignment</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Acknowledged By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-8 text-center text-slate-500">
                        No matching records found.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((row, idx) => (
                      <tr
                        key={`${row.student_user_id}-${row.assignment_id}-${idx}`}
                        className="hover:bg-slate-50"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{row.student_name}</p>
                          <p className="text-xs text-slate-500">
                            {row.student_id} &middot; {row.group_name || 'No group'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-indigo-700">
                          {row.course_code}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.assignment_title}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              row.submission_type === 'GROUP'
                                ? 'bg-violet-100 text-violet-700'
                                : 'bg-sky-100 text-sky-700'
                            }`}
                          >
                            {row.submission_type}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {row.status === 'ACKNOWLEDGED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Acknowledged
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {row.acknowledged_by_name
                            ? row.confirmed_by_this_student
                              ? `${row.acknowledged_by_name} (self)`
                              : `${row.acknowledged_by_name} (Leader)`
                            : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* CREATE COURSE MODAL */}
      {showCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Create New Course</h3>
              <button
                type="button"
                onClick={() => setShowCourseModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCourse} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Course Code</label>
                  <input
                    required
                    value={courseForm.code}
                    onChange={(e) => setCourseForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="CS405"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Join Code</label>
                  <input
                    value={courseForm.joinCode}
                    onChange={(e) => setCourseForm((p) => ({ ...p, joinCode: e.target.value }))}
                    placeholder="AI2026 (optional)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Course Title</label>
                <input
                  required
                  value={courseForm.title}
                  onChange={(e) => setCourseForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Distributed Systems"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows="2"
                  value={courseForm.description}
                  onChange={(e) => setCourseForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Course overview..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                  <input
                    value={courseForm.semester}
                    onChange={(e) => setCourseForm((p) => ({ ...p, semester: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Card Theme</label>
                  <select
                    value={courseForm.accentColor}
                    onChange={(e) => setCourseForm((p) => ({ ...p, accentColor: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="indigo">Indigo</option>
                    <option value="emerald">Emerald</option>
                    <option value="violet">Violet</option>
                    <option value="sky">Sky</option>
                    <option value="amber">Amber</option>
                    <option value="rose">Rose</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCourse}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingCourse && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create Course
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE / EDIT ASSIGNMENT MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto animate-fade-in-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Assignment' : 'Create New Assignment'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignment} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Course</label>
                  <select
                    required
                    value={form.courseId}
                    onChange={(e) => setForm((p) => ({ ...p, courseId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select course...</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Submission Type
                  </label>
                  <select
                    value={form.submissionType}
                    onChange={(e) => setForm((p) => ({ ...p, submissionType: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="GROUP">Group (Leader acknowledges)</option>
                    <option value="INDIVIDUAL">Individual (Each student)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g., Docker Deployment Project"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows="3"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Instructions and deliverables..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
                  <input
                    type="datetime-local"
                    required
                    value={form.dueDate}
                    onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                {form.submissionType === 'GROUP' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Assign To</label>
                    <select
                      value={form.assignTo}
                      onChange={(e) => setForm((p) => ({ ...p, assignTo: e.target.value }))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                    >
                      <option value="ALL">All Groups</option>
                      <option value="SPECIFIC">Specific Groups</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  OneDrive Submission Link
                </label>
                <input
                  type="url"
                  required
                  value={form.onedriveLink}
                  onChange={(e) => setForm((p) => ({ ...p, onedriveLink: e.target.value }))}
                  placeholder="https://onedrive.live.com/..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              {form.submissionType === 'GROUP' && form.assignTo === 'SPECIFIC' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">Select Target Groups</p>
                  <div className="grid gap-2 sm:grid-cols-2 max-h-36 overflow-y-auto">
                    {groups.map((g) => (
                      <label
                        key={g.id}
                        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={form.targetGroupIds.includes(g.id)}
                          onChange={() => toggleTargetGroup(g.id)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span className="truncate">{g.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAssignment}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingAssignment && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingId ? 'Save Changes' : 'Post Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
