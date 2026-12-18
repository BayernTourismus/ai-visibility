import { maxOutput, type Usage } from './costs';
import type { Citation, Mode, Provider } from './domain';

const keyNames = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  google: 'GOOGLE_API_KEY',
} as const;
const modelNames = {
  openai: 'OPENAI_MODEL',
  anthropic: 'ANTHROPIC_MODEL',
  google: 'GOOGLE_MODEL',
} as const;
export function providerStatus() {
  return (['openai', 'anthropic', 'google'] as const).map((id) => ({
    id,
    configured: Boolean(process.env[keyNames[id]]),
    model: process.env[modelNames[id]] ?? '',
    keyName: keyNames[id],
    modelName: modelNames[id],
  }));
}
export async function generate(provider: Provider, model: string, text: string, mode: Mode) {
  const start = Date.now();
  let answer = '';
  let citations: Citation[] = [];
  let searched: boolean | null = false;
  let usage: Usage | undefined;
  let raw: unknown;
  let truncated = false;
  let refused = false;
  if (provider === 'openai') {
    const { default: OpenAI } = await import('openai');
    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      maxRetries: 0,
      timeout: 90000,
    });
    const result = await client.responses.create({
      model,
      input: text,
      max_output_tokens: maxOutput,
      store: false,
      ...(mode === 'web' ? { max_tool_calls: 2 } : {}),
      ...(mode === 'web' ? { tools: [{ type: 'web_search' as const }] } : {}),
    });
    raw = result;
    answer = result.output_text;
    const searches = result.output.filter((o) => o.type === 'web_search_call').length;
    searched = searches > 0;
    if (result.usage)
      usage = {
        input: result.usage.input_tokens,
        cached: result.usage.input_tokens_details?.cached_tokens ?? 0,
        output: result.usage.output_tokens,
        searches,
      };
    truncated = result.status === 'incomplete';
    for (const item of result.output)
      if (item.type === 'message')
        for (const content of item.content) {
          if (content.type === 'refusal') refused = true;
          if (content.type === 'output_text')
            for (const a of content.annotations)
              if (a.type === 'url_citation')
                citations.push({ url: a.url, title: a.title, native: true });
        }
  } else if (provider === 'anthropic') {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    const client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      maxRetries: 0,
      timeout: 90000,
    });
    const result = await client.messages.create({
      model,
      max_tokens: maxOutput,
      ...(model === 'claude-haiku-5-5' ? { output_config: { effort: 'low' as const } } : {}),
      messages: [{ role: 'user', content: text }],
      ...(mode === 'web'
        ? {
            tools: [
              { type: 'web_search_20250305' as const, name: 'web_search' as const, max_uses: 2 },
            ],
          }
        : {}),
    });
    raw = result;
    const cached = result.usage.cache_read_input_tokens ?? 0;
    usage = {
      input: result.usage.input_tokens + cached + (result.usage.cache_creation_input_tokens ?? 0),
      cached,
      output: result.usage.output_tokens,
      searches:
        result.usage.server_tool_use?.web_search_requests ??
        result.content.filter((c) => c.type === 'server_tool_use' && c.name === 'web_search')
          .length,
    };
    truncated = result.stop_reason === 'max_tokens';
    searched = !!usage.searches;
    for (const item of result.content)
      if (item.type === 'text') {
        answer += item.text + '\n';
        for (const c of item.citations ?? [])
          if (c.type === 'web_search_result_location')
            citations.push({ url: c.url, title: c.title ?? c.url, native: true });
      }
  } else {
    const { GoogleGenAI, ThinkingLevel } = await import('@google/genai');
    const client = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });
    const result = await client.models.generateContent({
      model,
      contents: text,
      config: {
        maxOutputTokens: maxOutput,
        ...(model === 'gemini-3.8-flash'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        httpOptions: { timeout: 90000, retryOptions: { attempts: 1 } },
        ...(mode === 'web' ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });
    raw = result;
    answer = result.text ?? '';
    const meta = result.usageMetadata;
    const grounding = result.candidates?.[0]?.groundingMetadata;
    searched = mode === 'web' ? (grounding?.webSearchQueries?.length ? true : null) : false;
    if (meta?.promptTokenCount != null && meta.totalTokenCount != null) {
      const input = meta.promptTokenCount + (meta.toolUsePromptTokenCount ?? 0);
      usage = {
        input,
        cached: meta.cachedContentTokenCount ?? 0,
        output: Math.max(
          meta.totalTokenCount - input,
          (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0),
        ),
        searches: mode === 'web' ? (grounding?.webSearchQueries?.length ?? null) : 0,
      };
    }
    citations = (grounding?.groundingChunks ?? [])
      .filter((c) => c.web?.uri)
      .map((c) => ({ url: c.web!.uri!, title: c.web!.title ?? c.web!.uri!, native: true }));
    truncated = result.candidates?.[0]?.finishReason === 'MAX_TOKENS';
    refused = result.candidates?.[0]?.finishReason === 'SAFETY';
  }
  return {
    text: answer.trim(),
    citations: citations.filter((c, i, a) => a.findIndex((x) => x.url === c.url) === i),
    searched,
    usage,
    tokens: usage ? usage.input + usage.output : 0,
    raw,
    latency: Date.now() - start,
    truncated,
    refused,
  };
}
