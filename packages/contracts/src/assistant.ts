import { z } from 'zod';

/** What the model's provider is. `openai` also covers every server that speaks its API, such as Ollama and vLLM. */
export const llmProviderSchema = z.enum(['gemini', 'openai', 'anthropic']);
export type LlmProvider = z.infer<typeof llmProviderSchema>;

export const maxQuestionLength = 20_000;

export const askAssistantSchema = z.object({
  /** Null starts a new conversation. */
  conversationId: z.uuid().nullable().default(null),
  text: z
    .string()
    .trim()
    .min(1)
    .max(maxQuestionLength)
    .refine((text) => !text.includes('\0'), 'This is not text'),
});
export type AskAssistantInput = z.input<typeof askAssistantSchema>;

export const chatMessageSchema = z.object({ role: z.enum(['user', 'assistant']), text: z.string() });
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const conversationSummarySchema = z.object({ id: z.uuid(), title: z.string(), updatedAt: z.iso.datetime() });
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const conversationSchema = conversationSummarySchema.extend({ messages: z.array(chatMessageSchema) });
export type Conversation = z.infer<typeof conversationSchema>;

export const assistantSchema = z.object({
  /** Null when the server has no model set up. */
  model: z.object({ provider: llmProviderSchema, name: z.string() }).nullable(),
  /** The person's own, latest first. */
  conversations: z.array(conversationSummarySchema),
});
export type Assistant = z.infer<typeof assistantSchema>;

/** An answer arrives as one JSON object per line. */
export const answerEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), conversation: z.object({ id: z.uuid(), title: z.string() }) }),
  z.object({ type: z.literal('text'), text: z.string() }),
  /** The question and the answer are saved, unless it was stopped before the first text. */
  z.object({ type: z.literal('end') }),
  /** Nothing was saved. */
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type AnswerEvent = z.infer<typeof answerEventSchema>;

// Prompts of a project

const prompt = z
  .string()
  .trim()
  .max(10_000)
  .refine((text) => !text.includes('\0'), 'This is not text');

/** Instructions for Cadence in one project. An empty one is not set. Its agents follow them. */
export const projectPromptsSchema = z.object({
  /** How Cadence comes across. */
  personality: prompt,
  /** How it summarises, writes reports, and answers in the discussion of an issue. */
  replies: prompt,
  /** The rules it has to keep to. */
  protocol: prompt,
});
export type ProjectPrompts = z.infer<typeof projectPromptsSchema>;
