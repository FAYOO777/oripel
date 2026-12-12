import {
  translate,
  type AppLanguage,
  type MessageKey,
} from '@oripel/core/i18n';
import { localizedError } from './localized-error';
import { applyAiPlan } from '@oripel/core/ai';
import {
  materializeAiMultiStep,
  multiNavigationVersion,
  validateAiMultiPlan,
  type AiMultiExecutionPlan,
  type MultiStepOutcome,
} from '@oripel/core/ai-multi';
import type { BookmarkNode, BookmarkWritePlan } from '@oripel/core/bookmarks';
import type { NavigationPreferences } from '@oripel/core/navigation';

export interface MultiExecutionIo {
  read(): NavigationPreferences;
  writable(): boolean;
  write(plan: ReturnType<typeof materializeAiMultiStep>): boolean;
  checkpoint(outcomes: MultiStepOutcome[]): Promise<void>;
  bookmarks?: () => {
    ready: boolean;
    canWrite: boolean;
    nodes: readonly BookmarkNode[];
    execute: (
      plan: BookmarkWritePlan,
      signal: AbortSignal,
    ) => Promise<string | undefined>;
  };
}
export interface MultiExecutionResult {
  outcomes: MultiStepOutcome[];
  message: string;
  complete: boolean;
}
class ExecutionError extends Error {}
const attempted = new WeakSet<AiMultiExecutionPlan>();
/** Caller holds the existing AI navigation lock for the entire run. */
export async function runAiMulti(
  plan: AiMultiExecutionPlan,
  signal: AbortSignal,
  io: MultiExecutionIo,
  language: AppLanguage = 'zh-CN',
): Promise<MultiExecutionResult> {
  const t = (key: MessageKey, params?: Record<string, string | number>) =>
    translate(language, key, params);
  const explain = (error: unknown, key: MessageKey) =>
    error instanceof ExecutionError
      ? error.message
      : localizedError(error, language, t(key));
  const outcomes: MultiStepOutcome[] = plan.steps.map(() => ({
    state: 'waiting',
    at: null,
    message: '',
  }));
  const read = () => structuredClone(io.read());
  const done = () => outcomes.filter((o) => o.state === 'completed').length;
  const finish = (message: string): MultiExecutionResult => {
    outcomes.forEach((o) => {
      if (o.state === 'waiting') o.state = 'not_run';
    });
    return {
      outcomes,
      message: t('ai.multi.progress', {
        done: done(),
        total: outcomes.length,
        message,
      }),
      complete: done() === outcomes.length,
    };
  };
  if (attempted.has(plan)) return finish(t('ai.multi.repeat'));
  attempted.add(plan);
  let expected: NavigationPreferences;
  try {
    signal.throwIfAborted();
    if (!io.writable()) return finish(t('ai.multi.unsaved'));
    expected = read();
    const bm = io.bookmarks?.();
    if (
      plan.steps.some((s) => Boolean(s.bookmark)) &&
      (!bm || !bm.canWrite || !bm.ready)
    )
      return finish(t('ai.multi.permission'));
    validateAiMultiPlan(plan, expected, bm?.nodes);
  } catch (error) {
    return finish(explain(error, 'ai.multi.validation'));
  }
  const outputs = new Map<string, string>();

  for (const [index, template] of plan.steps.entries()) {
    const outcome = outcomes[index]!;
    if (template.bookmark) {
      let step: ReturnType<typeof materializeAiMultiStep>;
      const bmIo = io.bookmarks?.();
      try {
        signal.throwIfAborted();
        if (!bmIo || !bmIo.canWrite || !bmIo.ready)
          throw new ExecutionError(t('ai.multi.revoked'));
        step = materializeAiMultiStep(template, read(), outputs, bmIo.nodes);
        outcome.state = 'running';
        outcome.at = Date.now();
        await io.checkpoint(structuredClone(outcomes));
        signal.throwIfAborted();
      } catch (error) {
        outcome.state = 'failed';
        outcome.message = explain(error, 'ai.multi.bookmarkStart');
        return finish(t('ai.multi.stopReason', { reason: outcome.message }));
      }
      try {
        const createdRealId = await bmIo.execute(step.bookmark!, signal);
        outcome.state = 'completed';
        outcome.message = t('ai.multi.bookmarkVerified');
        if (template.createdId && createdRealId)
          outputs.set(template.createdId, createdRealId);
      } catch (error) {
        outcome.state = 'failed';
        outcome.message = explain(error, 'ai.multi.bookmarkFailed');
      }
      try {
        await io.checkpoint(structuredClone(outcomes));
      } catch {
        return finish(t('ai.multi.history'));
      }
      if (outcome.state !== 'completed') return finish(t('ai.multi.stopped'));
      continue;
    }
    let before: NavigationPreferences,
      after: NavigationPreferences,
      step: ReturnType<typeof materializeAiMultiStep>;
    try {
      signal.throwIfAborted();
      if (
        !io.writable() ||
        multiNavigationVersion(read()) !== multiNavigationVersion(expected)
      )
        throw new ExecutionError(t('ai.multi.changed'));
      before = read();
      step = materializeAiMultiStep(template, before, outputs);
      after = applyAiPlan(step, before);
      outcome.state = 'running';
      outcome.at = Date.now();
      await io.checkpoint(structuredClone(outcomes));
      signal.throwIfAborted();
      // History persistence yields; recheck after it, immediately before writing.
      if (
        !io.writable() ||
        multiNavigationVersion(read()) !== multiNavigationVersion(before)
      )
        throw new ExecutionError(t('ai.multi.conflict'));
    } catch (error) {
      outcome.state = 'failed';
      outcome.message = explain(error, 'ai.multi.start');
      return finish(t('ai.multi.stopReason', { reason: outcome.message }));
    }
    let saved = false;
    try {
      saved = io.write(step);
    } catch {
      /* The actual bytes below determine the result. */
    }
    try {
      const actual = read();
      if (multiNavigationVersion(actual) === multiNavigationVersion(after)) {
        outcome.state = 'completed';
        outcome.message = t('ai.multi.verified');
        expected = actual;
        if (template.createdId && step.createdId)
          outputs.set(template.createdId, step.createdId);
      } else if (
        multiNavigationVersion(actual) === multiNavigationVersion(before)
      ) {
        outcome.state = 'failed';
        outcome.message = t('ai.multi.notSaved');
      } else {
        outcome.state = 'unknown';
        outcome.message = t('ai.multi.mismatch');
      }
    } catch {
      outcome.state = 'unknown';
      outcome.message = t('ai.multi.readFailed');
    }
    try {
      await io.checkpoint(structuredClone(outcomes));
    } catch {
      return finish(t('ai.multi.history'));
    }
    if (outcome.state !== 'completed') return finish(t('ai.multi.stopped'));
    try {
      if (!saved || !io.writable()) return finish(t('ai.multi.saveIssue'));
    } catch {
      return finish(t('ai.multi.status'));
    }
  }
  return finish(t('ai.multi.complete'));
}
