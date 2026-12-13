type ToolCall = {
  type?: string;
  function?: { name?: string; arguments?: string };
};

type CompletionMessage = {
  content?: string | null;
  reasoning_content?: string | null;
  reasoning?: string | null;
  tool_calls?: ToolCall[];
};

export type AiCompletion = {
  model?: unknown;
  usage?: unknown;
  choices?: { finish_reason?: string; message?: CompletionMessage }[];
};

export class AiCompletionReadError extends Error {}

export function parseToolArgumentsJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const trimmed = text.trim();
    const body =
      trimmed.startsWith('```') && trimmed.endsWith('```')
        ? trimmed
            .slice(3, -3)
            .replace(/^json\b/iu, '')
            .trim()
        : trimmed;
    let cleaned = '';
    let inString = false;
    let escaped = false;
    let lastToken = '';
    for (let i = 0; i < body.length; i++) {
      const char = body[i]!;
      if (inString) {
        if (!escaped && (char === '\n' || char === '\r' || char === '\t')) {
          cleaned += JSON.stringify(char).slice(1, -1);
          continue;
        }
        if (!escaped && char === '"') {
          inString = false;
          lastToken = char;
        }
        escaped = !escaped && char === '\\';
      } else {
        // A comma after an opening delimiter, colon or another comma is not a trailing one.
        if (char === ',' && lastToken && !'{[:,'.includes(lastToken)) {
          let next = i + 1;
          while (next < body.length && /[ \t\r\n]/u.test(body[next]!)) next++;
          if (body[next] === '}' || body[next] === ']') continue;
        }
        if (char === '"') inString = true;
        if (!/[ \t\r\n]/u.test(char)) lastToken = char;
      }
      cleaned += char;
    }
    try {
      return JSON.parse(cleaned);
    } catch {
      throw error;
    }
  }
}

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
      // Some compatible servers close after their final data line.
      if (done) buffer += '\n\n';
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
        type Chunk = Omit<AiCompletion, 'choices'> & {
          choices?: {
            finish_reason?: string | null;
            delta?: Omit<CompletionMessage, 'tool_calls'> & {
              tool_calls?: (ToolCall & { index?: number })[];
            };
          }[];
        };
        let chunk: Chunk;
        try {
          chunk = JSON.parse(payload) as Chunk;
        } catch {
          throw new AiCompletionReadError();
        }
        if (chunk.model !== undefined) data.model = chunk.model;
        if (chunk.usage) data.usage = chunk.usage;
        if (!chunk.choices?.length) continue;
        if (chunk.choices.length !== 1) throw new Error();
        const part = chunk.choices[0]!;
        if (part.finish_reason) choice.finish_reason = part.finish_reason;
        const delta = part.delta;
        if (!delta) continue;
        const reasoning = delta.reasoning_content || delta.reasoning || '';
        const content = delta.content ?? '';
        const wasThinking: boolean = thinking;
        if (content || delta.tool_calls?.length) thinking = false;
        message.reasoning_content += reasoning;
        message.content += content;
        length += reasoning.length + content.length;
        for (const fragment of delta.tool_calls ?? []) {
          const index = fragment.index ?? 0;
          const call = tools.get(index) ?? { function: {} };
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
          tools.set(index, call);
        }
        if (length > maxLength) throw new Error();
        if (reasoning || thinking !== wasThinking)
          onProgress?.(message.reasoning_content!, thinking);
      }
      if (done) {
        message.tool_calls = [...tools.values()];
        if (
          choice.finish_reason === 'stop' ||
          choice.finish_reason === 'tool_calls'
        )
          return data;
        if (choice.finish_reason) throw new AiCompletionReadError();

        // Without an explicit finish reason, only use a complete tool call or
        // visible text. Reasoning alone can be the start of a truncated reply.
        if (message.tool_calls.length) {
          for (const { function: fn } of message.tool_calls) {
            if (!fn?.name || !fn.arguments) throw new AiCompletionReadError();
            try {
              parseToolArgumentsJson(fn.arguments);
            } catch {
              throw new AiCompletionReadError();
            }
          }
          choice.finish_reason = 'tool_calls';
        } else if (message.content?.trim()) {
          choice.finish_reason = 'stop';
        } else {
          throw new AiCompletionReadError();
        }
        return data;
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
