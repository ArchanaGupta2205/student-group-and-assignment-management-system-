import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import api, { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import ProgressBar from '../components/ProgressBar';
import ConfirmSubmissionModal from '../components/ConfirmSubmissionModal';

function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function StudentDashboard() {
  const { user, logout } = useAuth();

  const [groups, setGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    submitted: 0,
    pending: 0,
    progressPercent: 0,
  });

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Create Group form state
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Add Member form state
  const [memberIdentifier, setMemberIdentifier] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Two-step confirmation modal state
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const activeGroup = groups.find((g) => g.id === activeGroupId) || null;

  function showToast(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }

  const fetchData = useCallback(async (groupIdToLoad = null) => {
    try {
      const { data: groupData } = await api.get('/groups/my');
      const myGroups = groupData.groups || [];
      setGroups(myGroups);

      const targetId =
        groupIdToLoad && myGroups.some((g) => g.id === groupIdToLoad)
          ? groupIdToLoad
          : myGroups[0]?.id || null;

      setActiveGroupId(targetId);

      const assignmentUrl = targetId
        ? `/assignments?groupId=${targetId}`
        : '/assignments';
      const { data: assignmentData } = await api.get(assignmentUrl);

      setAssignments(assignmentData.assignments || []);
      setSummary(
        assignmentData.summary || {
          total: 0,
          submitted: 0,
          pending: 0,
          progressPercent: 0,
        }
      );
    } catch (err) {
      showToast('error', getApiError(err, 'Failed to load dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  async function handleSelectGroup(groupId) {
    setActiveGroupId(groupId);
    try {
      const { data } = await api.get(`/assignments?groupId=${groupId}`);
      setAssignments(data.assignments || []);
      setSummary(
        data.summary || {
          total: 0,
          submitted: 0,
          pending: 0,
          progressPercent: 0,
        }
      );
    } catch (err) {
      showToast('error', getApiError(err, 'Failed to load group assignments.'));
    }
  }

  async function handleCreateGroup(e) {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);

    try {
      const { data } = await api.post('/groups', {
        name: newGroupName,
        description: newGroupDesc,
      });
      setNewGroupName('');
      setNewGroupDesc('');
      setShowCreateGroup(false);
      showToast('success', `Group "${data.group.name}" created!`);
      await fetchData(data.group.id);
    } catch (err) {
      showToast('error', getApiError(err, 'Could not create group.'));
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleAddMember(e) {
    e.preventDefault();
    if (!activeGroup || !memberIdentifier.trim()) return;
    setAddingMember(true);

    try {
      const { data } = await api.post(`/groups/${activeGroup.id}/members`, {
        identifier: memberIdentifier.trim(),
      });
      setMemberIdentifier('');
      showToast('success', data.message);
      await fetchData(activeGroup.id);
    } catch (err) {
      showToast('error', getApiError(err, 'Could not add member.'));
    } finally {
      setAddingMember(false);
    }
  }

  async function handleRemoveMember(memberId, memberName) {
    if (!activeGroup) return;
    try {
      await api.delete(`/groups/${activeGroup.id}/members/${memberId}`);
      showToast('success', `Removed ${memberName} from group.`);
      await fetchData(activeGroup.id);
    } catch (err) {
      showToast('error', getApiError(err, 'Could not remove member.'));
    }
  }

  async function handleConfirmSubmission({ assignmentId, groupId, note }) {
    setConfirming(true);
    try {
      const { data } = await api.post('/submissions/confirm', {
        assignmentId,
        groupId,
        confirmed: true,
        note,
      });
      setSelectedAssignment(null);
      showToast('success', data.message);
      await fetchData(groupId);
    } catch (err) {
      showToast('error', getApiError(err, 'Failed to confirm submission.'));
    } finally {
      setConfirming(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-600">Loading your dashboard...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Joineazy</h1>
              <p className="text-xs text-slate-500">Student Dashboard</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-900">{user?.name}</p>
              <p className="text-xs text-slate-500">
                {user?.student_id} &middot; {user?.email}
              </p>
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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        {/* Toast feedback */}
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

        {/* Group Switcher + Progress Overview */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Welcome, {user?.name?.split(' ')[0]}!
              </h2>
              <p className="text-sm text-slate-500">
                {activeGroup
                  ? `Viewing progress for ${activeGroup.name}`
                  : 'Create or join a group to start confirming assignment submissions.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateGroup((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              New Group
            </button>
          </div>

          {showCreateGroup && (
            <form
              onSubmit={handleCreateGroup}
              className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">Create a New Group</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Group Name (e.g., Team Alpha)"
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                <input
                  type="text"
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(false)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="rounded-xl bg-indigo-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {creatingGroup ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          )}

          {groups.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSelectGroup(g.id)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                    g.id === activeGroupId
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  {g.name}
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      g.id === activeGroupId
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-slate-600'
                    }`}
                  >
                    {g.progress_percent}%
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Assignments
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                Submitted
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-800">{summary.submitted}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                Pending
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-800">{summary.pending}</p>
            </div>
          </div>

          <ProgressBar
            percent={summary.progressPercent}
            submitted={summary.submitted}
            total={summary.total}
          />
        </section>

        {/* Main 2-column grid */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Assignments (2 columns on desktop) */}
          <section className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">Assignments</h2>
            </div>

            {assignments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                No assignments posted yet. Check back soon!
              </div>
            ) : (
              assignments.map((a) => {
                const isSubmitted = a.submission_status === 'SUBMITTED';
                const isPastDue = !isSubmitted && new Date(a.due_date) < new Date();

                return (
                  <article
                    key={a.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{a.title}</h3>
                          {isSubmitted ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Submitted
                            </span>
                          ) : isPastDue ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                              <Clock className="h-3.5 w-3.5" />
                              Overdue
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              <Clock className="h-3.5 w-3.5" />
                              Pending
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Posted by {a.created_by_name} &middot;{' '}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            Due {formatDate(a.due_date)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                      {a.description}
                    </p>

                    {isSubmitted && (
                      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2 text-xs text-emerald-800">
                        Confirmed by <span className="font-semibold">{a.confirmed_by_name}</span> on{' '}
                        {formatDate(a.confirmed_at)}
                        {a.submission_note ? ` — "${a.submission_note}"` : ''}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      <a
                        href={a.onedrive_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-4 w-4" />
                        OneDrive Link
                      </a>

                      {!isSubmitted && activeGroup && (
                        <button
                          type="button"
                          onClick={() => setSelectedAssignment(a)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Confirm Submission
                        </button>
                      )}

                      {!isSubmitted && !activeGroup && (
                        <span className="text-xs font-medium text-amber-700">
                          Create a group above to confirm submission.
                        </span>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>

          {/* My Group Panel (1 column on desktop) */}
          <aside className="space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">Group Members</h2>
            </div>

            {!activeGroup ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  You aren&apos;t in a group yet. Create one to invite classmates and confirm
                  submissions.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateGroup(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  Create Your Group
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{activeGroup.name}</h3>
                  {activeGroup.description && (
                    <p className="mt-0.5 text-xs text-slate-500">{activeGroup.description}</p>
                  )}
                </div>

                {/* Add Member Form */}
                <form onSubmit={handleAddMember} className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Add Member (Email or Student ID)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={memberIdentifier}
                      onChange={(e) => setMemberIdentifier(e.target.value)}
                      placeholder="alice@college.edu or CS2026-002"
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                    <button
                      type="submit"
                      disabled={addingMember}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </form>

                {/* Member List */}
                <ul className="divide-y divide-slate-100">
                  {activeGroup.members.map((m) => {
                    const isMe = m.id === user?.id;
                    const canRemove =
                      (activeGroup.my_role === 'LEADER' && !isMe) ||
                      (isMe && m.role_in_group !== 'LEADER');

                    return (
                      <li key={m.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {m.name} {isMe && <span className="text-xs text-slate-400">(You)</span>}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                m.role_in_group === 'LEADER'
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {m.role_in_group}
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {m.student_id} &middot; {m.email}
                          </p>
                        </div>

                        {canRemove && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id, m.name)}
                            title={isMe ? 'Leave group' : 'Remove member'}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* Two-Step Submission Confirmation Modal */}
      {selectedAssignment && (
        <ConfirmSubmissionModal
          assignment={selectedAssignment}
          group={activeGroup}
          submitting={confirming}
          onClose={() => setSelectedAssignment(null)}
          onConfirm={handleConfirmSubmission}
        />
      )}
    </div>
  );
}
