import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Crown,
  GraduationCap,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
  Users,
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

export default function StudentDashboard() {
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState('courses');
  const [courses, setCourses] = useState([]);
  const [groups, setGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Join course by code
  const [showJoinCourse, setShowJoinCourse] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joiningCourse, setJoiningCourse] = useState(false);

  // Create group
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Add member
  const [memberIdentifier, setMemberIdentifier] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const activeGroup = groups.find((g) => g.id === activeGroupId) || null;

  function showToast(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  }

  const fetchDashboard = useCallback(async (preferredGroupId = null) => {
    try {
      const [coursesRes, groupsRes] = await Promise.all([
        api.get('/courses'),
        api.get('/groups/my'),
      ]);

      setCourses(coursesRes.data.courses || []);
      const myGroups = groupsRes.data.groups || [];
      setGroups(myGroups);

      const targetId =
        preferredGroupId && myGroups.some((g) => g.id === preferredGroupId)
          ? preferredGroupId
          : myGroups[0]?.id || null;
      setActiveGroupId(targetId);
    } catch (err) {
      showToast('error', getApiError(err, 'Failed to load dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  async function handleJoinCourse(e) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoiningCourse(true);

    try {
      const { data } = await api.post('/courses/enroll', { joinCode: joinCode.trim() });
      setJoinCode('');
      setShowJoinCourse(false);
      showToast('success', data.message);
      await fetchDashboard();
    } catch (err) {
      showToast('error', getApiError(err, 'Could not join course.'));
    } finally {
      setJoiningCourse(false);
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
      showToast('success', `Group "${data.group.name}" created! You are the Group Leader.`);
      await fetchDashboard(data.group.id);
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
      await fetchDashboard(activeGroup.id);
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
      await fetchDashboard(activeGroup.id);
    } catch (err) {
      showToast('error', getApiError(err, 'Could not remove member.'));
    }
  }

  const totalAssignments = courses.reduce((s, c) => s + (c.total_assignments || 0), 0);
  const completedAssignments = courses.reduce((s, c) => s + (c.completed_count || 0), 0);
  const pendingAssignments = Math.max(0, totalAssignments - completedAssignments);
  const overallPercent =
    totalAssignments > 0 ? Math.round((completedAssignments / totalAssignments) * 100) : 0;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          Loading your courses...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">Joineazy</h1>
              <p className="text-xs text-slate-500">Student Portal</p>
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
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

        {/* Overview Banner */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5 animate-fade-in-up">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Welcome back, {user?.name?.split(' ')[0]}!
              </h2>
              <p className="text-sm text-slate-500">
                Click any course card below to view assignments and acknowledge submissions.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowJoinCourse((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <KeyRound className="h-4 w-4" />
                Join Course
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('groups');
                  setShowCreateGroup(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition shadow-sm"
              >
                <Plus className="h-4 w-4" />
                New Group
              </button>
            </div>
          </div>

          {showJoinCourse && (
            <form
              onSubmit={handleJoinCourse}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 animate-fade-in-up"
            >
              <input
                type="text"
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter Course Join Code (e.g., DBMS26)"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <button
                type="submit"
                disabled={joiningCourse}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {joiningCourse && <Loader2 className="h-4 w-4 animate-spin" />}
                Enroll
              </button>
              <button
                type="button"
                onClick={() => setShowJoinCourse(false)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </form>
          )}

          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Enrolled Courses
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{courses.length}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                Acknowledged
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-800">{completedAssignments}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
                Pending
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-800">{pendingAssignments}</p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                My Groups
              </p>
              <p className="mt-1 text-2xl font-bold text-indigo-900">{groups.length}</p>
            </div>
          </div>

          <ProgressBar
            label="Overall Course Progress"
            percent={overallPercent}
            submitted={completedAssignments}
            total={totalAssignments}
          />
        </section>

        {/* Tab Navigation */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('courses')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'courses'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Enrolled Courses ({courses.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'groups'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Users className="h-4 w-4" />
            My Groups ({groups.length})
          </button>
        </div>

        {/* TAB 1: CLICKABLE ENROLLED COURSES GRID */}
        {activeTab === 'courses' && (
          <section>
            {courses.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
                <BookOpen className="mx-auto h-10 w-10 text-slate-300" />
                <p className="text-sm font-medium text-slate-600">
                  You aren&apos;t enrolled in any courses yet.
                </p>
                <button
                  type="button"
                  onClick={() => setShowJoinCourse(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <KeyRound className="h-4 w-4" />
                  Join with Course Code
                </button>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {courses.map((course, idx) => {
                  const accent = ACCENT_STYLES[course.accent_color] || ACCENT_STYLES.indigo;
                  const isDone =
                    course.total_assignments > 0 && course.progress_percent === 100;

                  return (
                    <Link
                      key={course.id}
                      to={`/courses/${course.id}`}
                      style={{ animationDelay: `${idx * 60}ms` }}
                      className="group animate-fade-in-up flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
                    >
                      <div className={`h-2 w-full bg-gradient-to-r ${accent.bar}`} />

                      <div className="flex flex-1 flex-col p-5 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${accent.pill}`}
                          >
                            {course.code}
                          </span>
                          {isDone ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Complete
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-slate-400">
                              {course.semester}
                            </span>
                          )}
                        </div>

                        <div>
                          <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-700 transition">
                            {course.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                            {course.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 text-[11px] font-medium text-slate-600">
                          <span className="rounded-lg bg-slate-100 px-2 py-1">
                            {course.professor_name}
                          </span>
                          <span className="rounded-lg bg-sky-50 text-sky-700 px-2 py-1">
                            {course.individual_count} Individual
                          </span>
                          <span className="rounded-lg bg-violet-50 text-violet-700 px-2 py-1">
                            {course.group_count} Group
                          </span>
                        </div>

                        <div className="mt-auto pt-2 space-y-3">
                          <ProgressBar
                            compact
                            label="Completion"
                            percent={course.progress_percent}
                            submitted={course.completed_count}
                            total={course.total_assignments}
                          />

                          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-indigo-600">
                            <span>
                              {course.pending_count > 0
                                ? `${course.pending_count} pending assignment${
                                    course.pending_count === 1 ? '' : 's'
                                  }`
                                : 'View assignments'}
                            </span>
                            <span className="inline-flex items-center gap-1 transition-transform group-hover:translate-x-1">
                              Open Course
                              <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: GROUP MANAGEMENT */}
        {activeTab === 'groups' && (
          <section className="space-y-4 animate-fade-in-up">
            {showCreateGroup && (
              <form
                onSubmit={handleCreateGroup}
                className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Create a New Group</h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    <Crown className="h-3 w-3" />
                    You become Group Leader
                  </span>
                </div>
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
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {creatingGroup && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Group
                  </button>
                </div>
              </form>
            )}

            {groups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
                <Users className="mx-auto h-10 w-10 text-slate-300" />
                <p className="text-sm text-slate-600">
                  You aren&apos;t in a group yet. Create one to collaborate on <strong>GROUP</strong> assignments!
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
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-3">
                  {groups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setActiveGroupId(g.id)}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        g.id === activeGroupId
                          ? 'border-indigo-500 bg-indigo-50/60 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-slate-900">{g.name}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            g.my_role === 'LEADER'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {g.my_role}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {g.members.length} member{g.members.length === 1 ? '' : 's'} &middot; Leader:{' '}
                        {g.leader_name}
                      </p>
                    </button>
                  ))}
                </div>

                {activeGroup && (
                  <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900">{activeGroup.name}</h3>
                        <p className="text-sm text-slate-500">
                          {activeGroup.description || 'Reusable student collaboration group.'}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-700">
                        <Crown className="h-3.5 w-3.5" />
                        Leader: {activeGroup.leader_name}
                      </span>
                    </div>

                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-800">
                      For <strong>Group</strong> assignments, only the <strong>Group Leader</strong> can acknowledge submission. Once acknowledged, it automatically reflects across all group members.
                    </div>

                    <form onSubmit={handleAddMember} className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Add Registered Student (Email or Student ID)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={memberIdentifier}
                          onChange={(e) => setMemberIdentifier(e.target.value)}
                          placeholder="alice@college.edu or CS2026-002"
                          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                        />
                        <button
                          type="submit"
                          disabled={addingMember}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {addingMember ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <UserPlus className="h-4 w-4" />
                          )}
                          Add
                        </button>
                      </div>
                    </form>

                    <ul className="divide-y divide-slate-100">
                      {activeGroup.members.map((m) => {
                        const isMe = m.id === user?.id;
                        const canRemove =
                          (activeGroup.my_role === 'LEADER' && !isMe) ||
                          (isMe && m.role_in_group !== 'LEADER');

                        return (
                          <li key={m.id} className="flex items-center justify-between gap-2 py-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-sm font-semibold text-slate-900">
                                  {m.name}{' '}
                                  {isMe && <span className="text-xs text-slate-400">(You)</span>}
                                </p>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    m.role_in_group === 'LEADER'
                                      ? 'bg-indigo-100 text-indigo-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {m.role_in_group === 'LEADER' && <Crown className="h-2.5 w-2.5" />}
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
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
