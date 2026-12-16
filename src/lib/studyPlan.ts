import type { DocumentPickerAsset } from 'expo-document-picker';

import { useCollection } from '@/lib/collection';
import { addDays, dateKey, fromKey } from '@/lib/dates';
import { readText, readUri } from '@/lib/localFiles';
import { supabase } from '@/lib/supabase';
import { newId, occursOn, type Task } from '@/lib/tasks';

export type Topic = { id: string; title: string; doneOn: string | null };

export type StudyPlan = {
  id: string;
  taskId: string;
  topics: Topic[];
  /** Set once the "all done" question has been answered with Keep. */
  finishedAck: boolean;
  createdAt: number;
  updatedAt: number;
};

export type StudyPlanRow = {
  id: string;
  task_id: string;
  topics: Topic[];
  finished_ack: boolean;
  created_at: number;
  updated_at: number;
};

export const planFromRow = (r: StudyPlanRow): StudyPlan => ({
  id: r.id,
  taskId: r.task_id,
  topics: Array.isArray(r.topics) ? r.topics : [],
  finishedAck: r.finished_ack,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

export const planToRow = (p: StudyPlan): StudyPlanRow => ({
  id: p.id,
  task_id: p.taskId,
  topics: p.topics,
  finished_ack: p.finishedAck,
  created_at: p.createdAt,
  updated_at: p.updatedAt,
});

const BULLET = /^[\s•\-*–—·●○▪■►>✓✔☐☑]+/;
const NUMBER = /^\(?\d{1,3}\s*[).:\-–]\s*/;
const LABEL = /^(day|week|module|unit|chapter|lesson|topic|part|session)\s*\d+\s*[:.\-–)]\s*/i;

/** One topic per line, without bullets, numbering or "Day 3:" labels. */
export function parseTopics(text: string): string[] {
  const rows = text
    .split(/\r?\n/)
    .map((raw) => {
      const line = raw.trim();
      const marked = BULLET.test(line) || LABEL.test(line) || NUMBER.test(line);
      const title = line.replace(BULLET, '').replace(LABEL, '').replace(NUMBER, '').replace(/\s+/g, ' ').trim();
      return { title, marked };
    })
    .filter((r) => r.title.length > 1);
  // When most lines are numbered, labelled or bulleted, the others are titles or headings.
  const markedCount = rows.filter((r) => r.marked).length;
  let lines = (markedCount >= 2 && markedCount * 2 >= rows.length ? rows.filter((r) => r.marked) : rows).map(
    (r) => r.title,
  );
  // A single line like "OOP, Collections, Streams" → three topics.
  if (lines.length === 1 && /[,;]/.test(lines[0])) {
    lines = lines[0]
      .split(/[,;]/)
      .map((l) => l.trim())
      .filter((l) => l.length > 1);
  }
  return lines.slice(0, 500).map((l) => l.slice(0, 200));
}

export const toTopics = (titles: string[]): Topic[] => titles.map((title) => ({ id: newId(), title, doneOn: null }));

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|text|json|rtf)$/i;

/** The text of a picked plan file. Plain text is read on the device; PDF and Word go to plan-extract. */
export async function readPlanFile(asset: DocumentPickerAsset): Promise<string> {
  const type = asset.mimeType ?? '';
  if (type.startsWith('text/') || TEXT_EXT.test(asset.name)) {
    return asset.file ? asset.file.text() : readText(asset.uri);
  }
  if (!supabase) throw new Error('Paste the text instead');
  const bytes = asset.file ? await asset.file.arrayBuffer() : await readUri(asset.uri);
  const { data, error } = await supabase.functions.invoke('plan-extract', {
    body: bytes,
    headers: { 'Content-Type': type || 'application/octet-stream', 'x-file-name': asset.name },
  });
  if (error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response && context.status === 404) throw new Error('plan-extract not deployed');
    throw new Error('Couldn’t read this file');
  }
  return String((data as { text?: string })?.text ?? '');
}

export const isFinished = (p: StudyPlan) => p.topics.length > 0 && p.topics.every((t) => t.doneOn !== null);

/**
 * The topic for a day:
 * - a day with a topic completed on it shows that topic;
 * - today shows the first topic not done yet;
 * - later days are projected, one topic per day the task is on the schedule;
 * - earlier days with nothing completed show nothing.
 */
export function topicFor(plan: StudyPlan, task: Task, day: string, today: string): Topic | null {
  const doneThatDay = plan.topics.find((t) => t.doneOn === day);
  if (doneThatDay) return doneThatDay;
  if (day < today) return null;
  const pending = plan.topics.filter((t) => t.doneOn === null);
  if (!pending.length) return null;
  if (day === today) return pending[0];

  const doneToday = plan.topics.some((t) => t.doneOn === today);
  let offset = doneToday || !occursOn(task, today) ? -1 : 0;
  const end = fromKey(day);
  for (let d = addDays(fromKey(today), 1); d <= end; d = addDays(d, 1)) {
    if (occursOn(task, dateKey(d))) offset += 1;
  }
  return offset >= 0 ? (pending[offset] ?? null) : null;
}

/** Tick or untick the task on a day: completes that day's topic, or puts it back. */
export function markDay(plan: StudyPlan, task: Task, day: string, today: string, done: boolean): Topic[] {
  if (!done) return plan.topics.map((t) => (t.doneOn === day ? { ...t, doneOn: null } : t));
  if (plan.topics.some((t) => t.doneOn === day)) return plan.topics;
  // Ticking a future day doesn't use up a topic; past or today takes the next one.
  if (day > today) return plan.topics;
  const next = topicFor(plan, task, today, today) ?? plan.topics.find((t) => t.doneOn === null);
  if (!next) return plan.topics;
  return plan.topics.map((t) => (t.id === next.id ? { ...t, doneOn: day } : t));
}

/** All study plans, synced like any other collection. */
export const useStudyPlans = () =>
  useCollection<StudyPlan, StudyPlanRow>({ table: 'study_plans', fromRow: planFromRow, toRow: planToRow });
