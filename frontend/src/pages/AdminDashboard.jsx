import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import api, { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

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
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="12"
        />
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

  const [activeTab, setActiveTab] = useState('analytics');
  const [analytics, setAnalytics] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [groups, setGroups] = useState([]);
  const [tracking, setTracking] = useState({ groupWise: [], studentWise: [] });
  const [selectedAssignmentFilter, setSelectedAssignmentFilter] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Create / Edit Assignment modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    dueDate: '',
    onedriveLink: '',
    assignTo: 'ALL',
    targetGroupIds: [],
  });

  function showToast(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }

  const fetchAll = useCallback(
    async (assignmentFilter = selectedAssignmentFilter) => {
      try {
        const trackingUrl = assignmentFilter
          ? `/admin/tracking?assignmentId=${assignmentFilter}`
          : '/admin/tracking';

        const [analyticsRes, assignmentsRes, groupsRes, trackingRes] =
          await Promise.all([
            api.get('/admin/analytics'),
            api.get('/admin/assignments'),
            api.get('/admin/groups'),
            api.get(trackingUrl),
          ]);

        setAnalytics(analyticsRes.data);
        setAssignments(assignmentsRes.data.assignments || []);
        setGroups(groupsRes.data.groups || []);
        setTracking(trackingRes.data || { groupWise: [], studentWise: [] });
      } catch (err) {
        showToast('error', getApiError(err, 'Failed to load admin dashboard.'));
      } finally {
        setLoading(false);
      }
    },
    [selectedAssignmentFilter]
  );

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  function openCreateModal() {
    setEditingId(null);
    setForm({
      title: '',
      description: '',
      dueDate: '',
      onedriveLink: '',
      assignTo: 'ALL',
      targetGroupIds: [],
    });
    setShowModal(true);
  }

  function openEditModal(assignment) {
    setEditingId(assignment.id);
    setForm({
      title: assignment.title,
      description: assignment.description || '',
      dueDate: toInputDateTime(assignment.due_date),
      onedriveLink: assignment.onedrive_link,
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

  async function handleSaveAssignment(e) {
    e.preventDefault();
    setSavingAssignment(true);

    try {
      const payload = {
        ...form,
        targetGroupIds: form.assignTo === 'SPECIFIC' ? form.targetGroupIds : [],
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
    const ok = window.confirm(`Delete "${title}"? This will also remove its submission confirmations.`);
    if (!ok) return;

    try {
      const { data } = await api.delete(`/admin/assignments/${id}`);
      showToast('success', data.message);
      await fetchAll();
    } catch (err) {
      showToast('error', getApiError(err, 'Could not delete assignment.'));
    }
  }

  async function handleFilterChange(value) {
    setSelectedAssignmentFilter(value);
    await fetchAll(value);
  }

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return tracking.studentWise;
    return tracking.studentWise.filter(
      (row) =>
        row.student_name?.toLowerCase().includes(q) ||
        row.student_id?.toLowerCase().includes(q) ||
        row.email?.toLowerCase().includes(q) ||
        row.group_name?.toLowerCase().includes(q)
    );
  }, [tracking.studentWise, studentSearch]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-600">Loading professor dashboard...</p>
      </div>
    );
  }

  const summary = analytics?.summary || {
    totalStudents: 0,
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
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {toast.message}
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Registered Students
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{summary.totalStudents}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Groups
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{summary.totalGroups}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Assignments Posted
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{summary.totalAssignments}</p>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Submission Completion
            </p>
            <p className="mt-2 text-3xl font-bold text-indigo-900">
              {summary.overallCompletionPercent}%
            </p>
            <p className="mt-0.5 text-xs text-indigo-700">
              {summary.totalSubmissions} of {summary.totalExpectedSubmissions} confirmed
            </p>
          </div>
        </section>

        {/* Navigation Tabs + CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'analytics', label: 'Analytics', icon: BarChart3 },
              { id: 'assignments', label: 'Assignments', icon: BookOpen },
              { id: 'groups', label: 'Group Tracking', icon: Users },
              { id: 'students', label: 'Student Tracking', icon: GraduationCap },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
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

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Assignment
          </button>
        </div>

        {/* TAB 1: ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Overall Donut Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col items-center justify-center text-center">
              <h2 className="text-base font-bold text-slate-900 mb-4">
                Overall Completion Rate
              </h2>
              <CompletionRing percent={summary.overallCompletionPercent} />
              <div className="mt-5 grid w-full grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-emerald-50 p-3">
                  <p className="text-xs font-medium text-emerald-700">Confirmed</p>
                  <p className="text-xl font-bold text-emerald-800">
                    {summary.totalSubmissions}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <p className="text-xs font-medium text-amber-700">Pending</p>
                  <p className="text-xl font-bold text-amber-800">
                    {Math.max(0, summary.totalExpectedSubmissions - summary.totalSubmissions)}
                  </p>
                </div>
              </div>
            </div>

            {/* Assignment Completion Bar Chart */}
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Completion by Assignment
              </h2>
              {analytics?.assignmentCompletion?.length === 0 ? (
                <p className="text-sm text-slate-500">No assignments posted yet.</p>
              ) : (
                <div className="space-y-4">
                  {analytics?.assignmentCompletion?.map((a) => (
                    <div key={a.assignment_id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold text-slate-800 truncate pr-4">
                          {a.title}
                        </span>
                        <span className="shrink-0 font-bold text-slate-700">
                          {a.submitted_groups}/{a.assigned_groups} groups ({a.completion_percent}%)
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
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
              )}
            </div>

            {/* Group Performance Bar Chart */}
            <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Group Performance Overview
              </h2>
              {analytics?.groupPerformance?.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No student groups have been formed yet.
                </p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {analytics?.groupPerformance?.map((g) => {
                    const groupDetail = groups.find((item) => item.id === g.group_id);
                    const members = groupDetail?.members || [];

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
                          {g.submitted_count} submitted &middot; {g.pending_count} pending
                        </p>
                        {members.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {members.map((m) => (
                              <span
                                key={m.id}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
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

        {/* TAB 2: ASSIGNMENTS CRUD */}
        {activeTab === 'assignments' && (
          <section className="space-y-4">
            {assignments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No assignments created yet. Click &ldquo;Create Assignment&rdquo; to post your first one.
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
                        <h3 className="text-base font-bold text-slate-900">{a.title}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            a.assign_to === 'ALL'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-purple-100 text-purple-700'
                          }`}
                        >
                          {a.assign_to === 'ALL'
                            ? 'All Students'
                            : `${a.target_groups.length} Specific Group(s)`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        Due {formatDate(a.due_date)} &middot; {a.submitted_group_count}/
                        {a.assigned_group_count} groups submitted ({a.completion_percent}%)
                      </p>
                      <p className="text-sm text-slate-600">{a.description}</p>
                      {a.assign_to === 'SPECIFIC' && a.target_groups.length > 0 && (
                        <p className="text-xs text-slate-500">
                          Assigned to:{' '}
                          <span className="font-medium text-slate-700">
                            {a.target_groups.map((g) => g.name).join(', ')}
                          </span>
                        </p>
                      )}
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

        {/* TAB 3: GROUP-WISE TRACKING */}
        {activeTab === 'groups' && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <h2 className="text-base font-bold text-slate-900">
                Group-Wise Submission Confirmations
              </h2>
              <select
                value={selectedAssignmentFilter}
                onChange={(e) => handleFilterChange(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Assignments</option>
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Group</th>
                    <th className="px-4 py-3">Assignment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Confirmed By</th>
                    <th className="px-4 py-3">Confirmed At</th>
                    <th className="px-4 py-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tracking.groupWise.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-8 text-center text-slate-500">
                        No matching group submission records yet.
                      </td>
                    </tr>
                  ) : (
                    tracking.groupWise.map((row) => (
                      <tr key={`${row.assignment_id}-${row.group_id}`} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {row.group_name}
                          <span className="ml-1.5 text-xs font-normal text-slate-500">
                            ({row.member_count})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.assignment_title}</td>
                        <td className="px-4 py-3">
                          {row.status === 'SUBMITTED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Submitted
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
                        <td className="px-4 py-3 text-xs text-slate-500">{row.note || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: STUDENT-WISE TRACKING */}
        {activeTab === 'students' && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <h2 className="text-base font-bold text-slate-900">
                Student-Wise Submission Tracking
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student or group..."
                    className="rounded-xl border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={selectedAssignmentFilter}
                  onChange={(e) => handleFilterChange(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">All Assignments</option>
                  {assignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Student ID</th>
                    <th className="px-4 py-3">Group</th>
                    <th className="px-4 py-3">Assignment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Confirmed At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-8 text-center text-slate-500">
                        No matching students found.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((row, idx) => (
                      <tr
                        key={`${row.student_user_id}-${row.group_id || 'nogroup'}-${row.assignment_id || idx}`}
                        className="hover:bg-slate-50"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{row.student_name}</p>
                          <p className="text-xs text-slate-500">{row.email}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.student_id}</td>
                        <td className="px-4 py-3 text-slate-700">
                          {row.group_name || (
                            <span className="text-xs italic text-slate-400">No group yet</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {row.assignment_title || '—'}
                        </td>
                        <td className="px-4 py-3">
                          {!row.assignment_id ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : row.status === 'SUBMITTED' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Submitted
                              {row.confirmed_by_this_student && ' (by student)'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{formatDate(row.confirmed_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Create / Edit Assignment Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Assignment' : 'Create New Assignment'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignment} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g., Docker Deployment Project"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows="3"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Instructions and deliverables for students..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Due Date
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={form.dueDate}
                    onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Assign To
                  </label>
                  <select
                    value={form.assignTo}
                    onChange={(e) => setForm((p) => ({ ...p, assignTo: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="ALL">All Students / Groups</option>
                    <option value="SPECIFIC">Specific Groups</option>
                  </select>
                </div>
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
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              {form.assignTo === 'SPECIFIC' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Select Target Groups
                  </p>
                  {groups.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No groups exist yet. Students must create a group first.
                    </p>
                  ) : (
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
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="truncate">{g.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAssignment}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingAssignment
                    ? 'Saving...'
                    : editingId
                    ? 'Save Changes'
                    : 'Post Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
