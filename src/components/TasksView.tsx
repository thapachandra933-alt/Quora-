import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  MessageSquarePlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { buildSparkApiHeaders } from '../services/accountService';
import type { SmartTask, TaskPriority } from '../types';

interface TasksViewProps {
  tasks: SmartTask[];
  responseLanguage?: string;
  onAddTasks: (newTasks: SmartTask[]) => void;
  onToggleTask: (id: string) => void;
  onChangePriority: (id: string, priority: TaskPriority) => void;
  onDeleteTask: (id: string) => void;
  onClearCompleted: () => void;
  onBreakDownInChat: (task: SmartTask) => void;
}

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const PRIORITY_STYLES: Record<
  TaskPriority,
  { label: string; textClass: string; dotClass: string }
> = {
  high: {
    label: 'High Priority',
    textClass: 'text-red-600 dark:text-red-400',
    dotClass: 'bg-red-600 dark:bg-red-400',
  },
  medium: {
    label: 'Medium Priority',
    textClass: 'text-amber-600 dark:text-amber-400',
    dotClass: 'bg-amber-600 dark:bg-amber-400',
  },
  low: {
    label: 'Low Priority',
    textClass: 'text-slate-500 dark:text-slate-400',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
  },
};

const SAMPLE_BATCHES: Array<{ label: string; input: string }> = [
  {
    label: 'Product Launch Sprint',
    input: `- Fix checkout timeout bug reported by EU customers before 5pm today
- Draft release notes and customer email for v2.4 launch
- Research PostgreSQL read-replica pricing for Q3 scaling
- Clean up unused staging branches in GitHub`,
  },
  {
    label: 'Study & Weekly Errands',
    input: `- Complete calculus problem set 4 due tomorrow morning
- Renew passport application and book appointment
- Read two chapters on cellular respiration for Friday seminar
- Organize desktop downloads folder`,
  },
];

function createTaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function TasksView({
  tasks,
  responseLanguage,
  onAddTasks,
  onToggleTask,
  onChangePriority,
  onDeleteTask,
  onClearCompleted,
  onBreakDownInChat,
}: TasksViewProps) {
  const [input, setInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('active');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const stats = useMemo(() => {
    const active = tasks.filter((t) => !t.completed);
    const highCount = active.filter((t) => t.priority === 'high').length;
    const totalMinutes = active.reduce(
      (sum, t) => sum + t.suggestedDurationMinutes,
      0
    );
    const completedCount = tasks.length - active.length;
    return {
      activeCount: active.length,
      highCount,
      totalMinutes,
      completedCount,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...tasks]
      .filter((t) => {
        if (statusFilter === 'active' && t.completed) return false;
        if (statusFilter === 'completed' && !t.completed) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (
          q &&
          !t.title.toLowerCase().includes(q) &&
          !t.category.toLowerCase().includes(q) &&
          !t.nextStep.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        if (pDiff !== 0) return pDiff;
        return b.createdAt - a.createdAt;
      });
  }, [tasks, statusFilter, priorityFilter, categoryFilter, searchQuery]);

  const handleAnalyzeAndAdd = async (overrideInput?: string) => {
    const raw = (overrideInput ?? input).trim();
    if (raw.length < 3) {
      setError('Enter a task description or paste a to-do list to analyze.');
      return;
    }

    setIsAnalyzing(true);
    setError(null);

    try {
      const sparkHeaders = await buildSparkApiHeaders();
      const res = await fetch('/api/tasks/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...sparkHeaders },
        body: JSON.stringify({
          input: raw,
          existingCategories: categories,
          currentTimeIso: new Date().toISOString(),
          responseLanguage,
        }),
      });

      const data = (await res.json()) as {
        tasks?: Array<Omit<SmartTask, 'id' | 'completed' | 'createdAt'>>;
        latencyMs?: number;
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.tasks) || data.tasks.length === 0) {
        throw new Error(data.error || 'Could not analyze tasks.');
      }

      const now = Date.now();
      const created: SmartTask[] = data.tasks.map((t, index) => ({
        ...t,
        id: createTaskId(),
        completed: false,
        createdAt: now + index,
      }));

      onAddTasks(created);
      if (!overrideInput) setInput('');
      setLastLatencyMs(data.latencyMs ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to analyze tasks.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const cyclePriority = (task: SmartTask) => {
    const order: TaskPriority[] = ['high', 'medium', 'low'];
    const next = order[(order.indexOf(task.priority) + 1) % order.length];
    onChangePriority(task.id, next);
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header & Metrics Strip */}
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              AI Task Manager
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Enter one task or paste an entire list. Spark automatically assigns priority levels, realistic completion times, schedule windows, and categories.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {stats.activeCount}
              </strong>{' '}
              active
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono font-semibold text-red-600 dark:text-red-400">
                {stats.highCount}
              </strong>{' '}
              high priority
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {formatDuration(stats.totalMinutes)}
              </strong>{' '}
              estimated
            </span>
            {stats.completedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {stats.completedCount}
                  </strong>{' '}
                  done
                </span>
              </>
            )}
          </div>
        </div>

        {/* AI Task Intake Composer */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-display font-semibold text-slate-900 dark:text-slate-100">
              Add & Analyze Tasks
            </span>
            {lastLatencyMs !== null && (
              <span className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                Analyzed in {(lastLatencyMs / 1000).toFixed(1)}s
              </span>
            )}
          </div>

          <textarea
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleAnalyzeAndAdd();
              }
            }}
            placeholder="Describe a task or paste multiple lines (e.g., 'Fix payment webhook bug before 4pm', 'Prepare Q2 roadmap slides', 'Book dentist appointment')..."
            aria-label="Task input"
            className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Quick test:
              </span>
              {SAMPLE_BATCHES.map((batch) => (
                <button
                  key={batch.label}
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => {
                    setInput(batch.input);
                    void handleAnalyzeAndAdd(batch.input);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500/60 hover:text-blue-600 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-blue-500/60 dark:hover:text-blue-400 whitespace-nowrap shrink-0"
                >
                  <span>{batch.label}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleAnalyzeAndAdd()}
              disabled={isAnalyzing || input.trim().length < 3}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{isAnalyzing ? 'Analyzing Tasks...' : 'Analyze & Add'}</span>
            </button>
          </div>

          {error && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
        </section>

        {/* Filter & Search Toolbar */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Task status filter"
              className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900"
            >
              {(['active', 'all', 'completed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Priority filter"
              className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900"
            >
              {(['all', 'high', 'medium', 'low'] as const).map((prio) => (
                <button
                  key={prio}
                  type="button"
                  onClick={() => setPriorityFilter(prio)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                    priorityFilter === prio
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {prio === 'all' ? 'All Priorities' : prio}
                </button>
              ))}
            </div>

            {categories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-56 sm:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tasks..."
                aria-label="Filter tasks"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            {stats.completedCount > 0 && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Clear Done
              </button>
            )}
          </div>
        </div>

        {/* Task List */}
        {isAnalyzing && (
          <div className="space-y-2.5">
            <div className="h-20 w-full animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-20 w-full animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
        )}

        {filteredTasks.length === 0 && !isAnalyzing ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white/60 p-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
            <p className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200">
              {tasks.length === 0
                ? 'No tasks added yet'
                : 'No tasks match your current filters'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {tasks.length === 0
                ? 'Type or paste tasks above and click Analyze & Add to prioritize, estimate time, and categorize automatically.'
                : 'Adjust the status, priority, or category filters above to view other tasks.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {filteredTasks.map((task) => {
              const pStyle = PRIORITY_STYLES[task.priority];
              return (
                <li
                  key={task.id}
                  className={`flex flex-col gap-3 p-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-start sm:justify-between dark:hover:bg-slate-800/40 ${
                    task.completed ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={
                        task.completed
                          ? `Mark "${task.title}" active`
                          : `Mark "${task.title}" completed`
                      }
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        task.completed
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white hover:border-blue-500 dark:border-slate-600 dark:bg-slate-950'
                      }`}
                    >
                      {task.completed && <Check className="h-3.5 w-3.5" />}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div
                        className={`font-display text-sm font-semibold text-slate-900 dark:text-slate-100 ${
                          task.completed ? 'line-through' : ''
                        }`}
                      >
                        {task.title}
                      </div>

                      {/* Unboxed inline metadata line */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <button
                          type="button"
                          onClick={() => cyclePriority(task)}
                          title="Click to cycle priority"
                          className={`inline-flex items-center gap-1.5 font-medium ${pStyle.textClass} hover:underline`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${pStyle.dotClass}`}
                            aria-hidden="true"
                          />
                          <span>{pStyle.label}</span>
                        </button>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {task.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <Clock className="h-3 w-3" />
                          <span>{formatDuration(task.suggestedDurationMinutes)}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{task.suggestedWindow}</span>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          Next step:
                        </span>{' '}
                        {task.nextStep}
                        {task.priorityReason ? ` — ${task.priorityReason}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 pl-8 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => onBreakDownInChat(task)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400 whitespace-nowrap shrink-0"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      <span>Plan in Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      aria-label={`Delete "${task.title}"`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
