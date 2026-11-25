import { applyAiPlan } from '@oripel/core/ai';
import {
  materializeAiMultiStep,
  multiNavigationVersion,
  validateAiMultiPlan,
  type AiMultiExecutionPlan,
  type MultiStepOutcome,
} from '@oripel/core/ai-multi';
import type { NavigationPreferences } from '@oripel/core/navigation';

export interface MultiExecutionIo {
  read(): NavigationPreferences;
  writable(): boolean;
  write(plan: ReturnType<typeof materializeAiMultiStep>): boolean;
  checkpoint(outcomes: MultiStepOutcome[]): Promise<void>;
}
export interface MultiExecutionResult {
  outcomes: MultiStepOutcome[];
  message: string;
  complete: boolean;
}
const attempted = new WeakSet<AiMultiExecutionPlan>();
/** Caller holds the existing AI navigation lock for the entire run. */
export async function runAiMulti(
  plan: AiMultiExecutionPlan,
  signal: AbortSignal,
  io: MultiExecutionIo,
): Promise<MultiExecutionResult> {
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
      message: `已完成 ${done()}/${outcomes.length} 项。${message}`,
      complete: done() === outcomes.length,
    };
  };
  if (attempted.has(plan)) return finish('该计划已处理，不会重复执行。');
  attempted.add(plan);
  let expected: NavigationPreferences;
  try {
    signal.throwIfAborted();
    if (!io.writable())
      throw new Error('当前偏好存在未保存或读取异常，请先处理后重新生成计划。');
    expected = read();
    validateAiMultiPlan(plan, expected);
  } catch (error) {
    return finish(
      error instanceof Error ? error.message : '执行前校验失败，未执行。',
    );
  }
  const outputs = new Map<string, string>();

  for (const [index, template] of plan.steps.entries()) {
    const outcome = outcomes[index]!;
    let before: NavigationPreferences,
      after: NavigationPreferences,
      step: ReturnType<typeof materializeAiMultiStep>;
    try {
      signal.throwIfAborted();
      if (
        !io.writable() ||
        multiNavigationVersion(read()) !== multiNavigationVersion(expected)
      )
        throw new Error('数据或保存状态已变化，停止后续步骤。');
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
        throw new Error('数据已变化，当前步骤未写入。');
    } catch (error) {
      outcome.state = 'failed';
      outcome.message =
        error instanceof Error ? error.message : '步骤未能开始。';
      return finish(
        '已停止。' + outcome.message + ' 已完成修改保留，不会回滚或重试。',
      );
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
        outcome.message = '已读取并核验实际保存结果。';
        expected = actual;
        if (template.createdId && step.createdId)
          outputs.set(template.createdId, step.createdId);
      } else if (
        multiNavigationVersion(actual) === multiNavigationVersion(before)
      ) {
        outcome.state = 'failed';
        outcome.message =
          '当前步骤未保存；本页可能保留未保存修改，请核查，余下步骤未执行。';
      } else {
        outcome.state = 'unknown';
        outcome.message = '持久化结果与前后状态均不一致，请核查；不会重试。';
      }
    } catch {
      outcome.state = 'unknown';
      outcome.message = '写入后无法重新读取，结果未确认，请核查；不会重试。';
    }
    try {
      await io.checkpoint(structuredClone(outcomes));
    } catch {
      return finish(
        '实际结果如各步骤所示；历史未保存，余下步骤停止。重试历史不会重做业务修改。',
      );
    }
    if (outcome.state !== 'completed')
      return finish('已停止。已完成修改保留，不会回滚或重试。');
    try {
      if (!saved || !io.writable())
        return finish(
          '当前步骤已核验保存，但本页保存状态异常，停止后续步骤；请核查。',
        );
    } catch {
      return finish('无法读取保存状态，停止后续步骤，请核查。');
    }
  }
  return finish('全部步骤已保存并逐项核验。');
}
