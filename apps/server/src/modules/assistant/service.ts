import type { Assistant, askAssistantSchema, ChatMessage, Conversation } from '@cadence/contracts';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { conversationMessages, conversations } from '../../db/schema.ts';
import { notFound } from '../../lib/errors.ts';
import type { Actor } from '../tasks/policy.ts';
import type { Llm } from './llm.ts';

export const systemPrompt = `You are Cadence, the assistant in Cadence, an app where teams plan before they code: \
someone opens a task, the assignee writes a solution, and a reviewer approves it before it is built.

Answer in Markdown, briefly and to the point. You can't see or change anything in the app yet: no projects, tasks, \
documents or whiteboards. When a question needs them, say so and ask the person to paste what matters.`;

/** Older messages are left out, so a long chat still fits in the model and does not cost ever more. */
const maxHistory = { messages: 40, characters: 200_000 };

const ownedBy = (actor: Actor, id: string) => and(eq(conversations.id, id), eq(conversations.userId, actor.id));

export async function getAssistant(db: Db, actor: Actor, llm: Llm | null): Promise<Assistant> {
  const rows = await db
    .select()
    .from(conversations)
    .where(eq(conversations.userId, actor.id))
    .orderBy(desc(conversations.updatedAt))
    .limit(100);
  return {
    model: llm && { provider: llm.provider, name: llm.model },
    conversations: rows.map(({ id, title, updatedAt }) => ({ id, title, updatedAt: updatedAt.toISOString() })),
  };
}

export async function getConversation(db: Db, actor: Actor, id: string): Promise<Conversation> {
  const [found] = await db.select().from(conversations).where(ownedBy(actor, id));
  if (!found) throw notFound('Conversation');
  const messages = await db
    .select({ role: conversationMessages.role, text: conversationMessages.text })
    .from(conversationMessages)
    .where(eq(conversationMessages.conversationId, id))
    .orderBy(asc(conversationMessages.id));
  return { id, title: found.title, updatedAt: found.updatedAt.toISOString(), messages };
}

export async function deleteConversation(db: Db, actor: Actor, id: string): Promise<void> {
  const removed = await db.delete(conversations).where(ownedBy(actor, id)).returning({ id: conversations.id });
  if (!removed.length) throw notFound('Conversation');
}

export interface Question {
  conversation: { id: string; title: string };
  isNew: boolean;
  text: string;
  /** What the model gets to read, this question included. */
  messages: ChatMessage[];
}

/** Saves nothing yet, so a question that never got an answer can simply be asked again. */
export async function prepareQuestion(
  db: Db,
  actor: Actor,
  { conversationId, text }: z.output<typeof askAssistantSchema>,
): Promise<Question> {
  const asked: ChatMessage = { role: 'user', text };
  if (!conversationId) {
    const conversation = { id: crypto.randomUUID(), title: titleFrom(text) };
    return { conversation, isNew: true, text, messages: [asked] };
  }
  const { id, title, messages } = await getConversation(db, actor, conversationId);
  return { conversation: { id, title }, isNew: false, text, messages: [...recent(messages), asked] };
}

function titleFrom(text: string): string {
  const letters = Array.from(text.split('\n')[0]!.trim());
  return letters.length > 80 ? `${letters.slice(0, 79).join('').trimEnd()}…` : letters.join('');
}

/** Whole questions with their answers, because models expect to start with a question. */
export function recent(messages: ChatMessage[]): ChatMessage[] {
  let start = messages.length;
  let characters = 0;
  while (start >= 2 && messages.length - start < maxHistory.messages) {
    characters += messages[start - 1]!.text.length + messages[start - 2]!.text.length;
    if (characters > maxHistory.characters) break;
    start -= 2;
  }
  return messages.slice(start);
}

export function saveAnswer(db: Db, actor: Actor, question: Question, answer: string): Promise<void> {
  const { id, title } = question.conversation;
  return db.transaction(async (tx) => {
    if (question.isNew) {
      await tx.insert(conversations).values({ id, title, userId: actor.id });
    } else {
      // Also holds the conversation, so two answers at once don't mix.
      const held = await tx.update(conversations).set({ updatedAt: new Date() }).where(ownedBy(actor, id)).returning();
      if (!held.length) throw notFound('Conversation');
    }
    await tx.insert(conversationMessages).values([
      { conversationId: id, role: 'user', text: question.text },
      // Postgres can't store this one character.
      { conversationId: id, role: 'assistant', text: answer.replaceAll('\0', '') },
    ]);
  });
}
