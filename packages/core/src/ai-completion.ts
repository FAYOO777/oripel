type ToolCall = {
  type?: string;
  function?: { name?: string; arguments?: string };
};

type CompletionMessage = {
  content?: string | null;
  reasoning_content?: string | null;
  tool_calls?: ToolCall[];
};

export type AiCompletion = {
  model?: unknown;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  choices?: { finish_reason?: string; message?: CompletionMessage }[];
};

export class AiCompletionReadError extends Error {}

export async function readAiCompletion(
  response: Response,
  maxLength: number,
  onProgress?: (reasoning: string, thinking: boolean) => void,
): Promise<AiCompletion> {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const body = await response.text().catch(() => {
      throw new AiCompletionReadError();
    });
    if (body.length > maxLength) throw new Error();
    return JSON.parse(body) as AiCompletion;
  }

  if (!response.body) throw new Error();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const message: CompletionMessage = { content: '', reasoning_content: '' };
  const choice = { message, finish_reason: '' };
  const data: AiCompletion = { choices: [choice] };
  const tools = new Map<number, ToolCall>();
  let buffer = '';
  let eventData: string[] = [];
  let length = 0;
  let thinking = true;
  try {
    while (true) {
      const { value, done } = await reader.read().catch(() => {
        throw new AiCompletionReadError();
      });
      buffer += decoder.decode(value, { stream: !done });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/u, '');
        buffer = buffer.slice(newline + 1);
        if (line.startsWith('data:')) eventData.push(line.slice(5).trimStart());
        if (line || !eventData.length) continue;
        const payload = eventData.join('\n');
        eventData = [];
        if (payload === '[DONE]') {
          message.tool_calls = [...tools.values()];
          return data;
        }
        const chunk = JSON.parse(payload) as Omit<AiCompletion, 'choices'> & {
          choices?: {
            finish_reason?: string | null;
            delta?: Omit<CompletionMessage, 'tool_calls'> & {
              tool_calls?: (ToolCall & { index: number })[];
            };
          }[];
        };
        if (chunk.model !== undefined) data.model = chunk.model;
        if (chunk.usage) data.usage = chunk.usage;
        if (!chunk.choices?.length) continue;
        if (chunk.choices.length !== 1) throw new Error();
        const part = chunk.choices[0]!;
        if (part.finish_reason) choice.finish_reason = part.finish_reason;
        const delta = part.delta;
        if (!delta) continue;
        const reasoning = delta.reasoning_content ?? '';
        const content = delta.content ?? '';
        const wasThinking: boolean = thinking;
        if (content || delta.tool_calls?.length) thinking = false;
        message.reasoning_content += reasoning;
        message.content += content;
        length += reasoning.length + content.length;
        for (const fragment of delta.tool_calls ?? []) {
          const call = tools.get(fragment.index) ?? { function: {} };
          if (fragment.type) call.type = fragment.type;
          const fn = call.function!;
          if (fragment.function?.name) {
            fn.name = (fn.name ?? '') + fragment.function.name;
            length += fragment.function.name.length;
          }
          if (fragment.function?.arguments) {
            fn.arguments = (fn.arguments ?? '') + fragment.function.arguments;
            length += fragment.function.arguments.length;
          }
          tools.set(fragment.index, call);
        }
        if (length > maxLength) throw new Error();
        if (reasoning || thinking !== wasThinking)
          onProgress?.(message.reasoning_content!, thinking);
      }
      if (done) throw new AiCompletionReadError();
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
