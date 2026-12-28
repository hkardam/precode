import type { ChatMessage, Conversation } from '@cadence/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';

/** Asks a question and follows the answer as it is written. Leaving the conversation stops it. */
export function useAnswer(id: string | null, messages: ChatMessage[]) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState<{ question: string; answer: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<{ stop: AbortController; conversationId?: string } | null>(null);
  useEffect(
    () => () => {
      stop();
      running.current = null;
    },
    [],
  );

  function stop() {
    if (!running.current) return;
    running.current.stop.abort();
    const { conversationId } = running.current;
    if (conversationId) api.stopAnswer(conversationId).catch(() => undefined);
  }

  /** Shows what the server saved, without asking for it again. */
  function store(conversation: Conversation) {
    const { messages: _, ...summary } = conversation;
    client.setQueryData(queries.conversation(conversation.id).queryKey, conversation);
    client.setQueryData(
      queries.assistant().queryKey,
      (old) =>
        old && { ...old, conversations: [summary, ...old.conversations.filter((other) => other.id !== summary.id)] },
    );
  }

  /** False when there is no answer, so the question can be asked again. */
  async function ask(question: string): Promise<boolean> {
    const run: NonNullable<typeof running.current> = { stop: new AbortController() };
    const { signal } = run.stop;
    running.current = run;
    let started: { id: string; title: string } | undefined;
    let answer = '';
    setError(null);
    setPending({ question, answer });
    try {
      await api.askAssistant(
        { conversationId: id, text: question },
        (event) => {
          if (event.type === 'start') {
            started = event.conversation;
            run.conversationId = started.id;
          }
          if (event.type === 'text') setPending({ question, answer: (answer += event.text) });
        },
        signal,
      );
    } catch (failure) {
      // What was read before stopping is saved as the answer.
      if (!signal.aborted) {
        setError(messageOf(failure));
        answer = '';
      }
    }
    const isAnswered = started !== undefined && answer.trim() !== '';
    if (started && isAnswered) {
      const asked: ChatMessage[] = [
        { role: 'user', text: question },
        { role: 'assistant', text: answer },
      ];
      store({ ...started, updatedAt: new Date().toISOString(), messages: [...messages, ...asked] });
    }
    // Null once the person has gone elsewhere.
    if (running.current === run) {
      running.current = null;
      setPending(null);
      if (started && isAnswered && !id) await navigate(`/assistant/${started.id}`, { replace: true });
    }
    return isAnswered;
  }

  return { pending, error, ask, stop };
}
