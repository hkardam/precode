import { maxQuestionLength, type Assistant, type ChatMessage } from '@cadence/contracts';
import { Button, EmptyState, Icon } from '@cadence/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router';
import { api, queries } from '../../lib/api.ts';
import { AutoTextarea } from '../../lib/AutoTextarea.tsx';
import { FormDialog } from '../../lib/FormDialog.tsx';
import { timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { MarkdownText } from '../../lib/markdown/index.tsx';
import { useAnswer } from './useAnswer.ts';

export function AssistantPage() {
  const { id } = useParams();
  const location = useLocation();
  const assistant = useQuery(queries.assistant());
  return (
    <>
      <title>Assistant · Cadence</title>
      <Loaded query={assistant}>
        {({ model, conversations }) => (
          <div className="assistant">
            <aside className="assistant__list" aria-label="Conversations">
              <Link className="pc-btn" to="/assistant">
                <Icon name="plus" />
                New conversation
              </Link>
              <ul>
                {conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <NavLink className="assistant__item" to={`/assistant/${conversation.id}`} title={conversation.title}>
                      <div>{conversation.title}</div>
                      <div className="small pc-muted">{timeAgo(conversation.updatedAt)}</div>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </aside>
            {id ? (
              <SavedChat key={id} id={id} model={model} />
            ) : (
              // The location's key, so New conversation also starts over from an unsaved one.
              <Chat key={location.key} id={null} title="New conversation" messages={[]} model={model} />
            )}
          </div>
        )}
      </Loaded>
    </>
  );
}

function SavedChat({ id, model }: { id: string; model: Assistant['model'] }) {
  const conversation = useQuery(queries.conversation(id));
  return (
    <Loaded query={conversation}>
      {({ title, messages }) => <Chat id={id} title={title} messages={messages} model={model} />}
    </Loaded>
  );
}

interface ChatProps {
  id: string | null;
  title: string;
  messages: ChatMessage[];
  model: Assistant['model'];
}

function Chat({ id, title, messages, model }: ChatProps) {
  const { pending, error, ask, stop } = useAnswer(id, messages);
  const [draft, setDraft] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const { log, content, onScroll, toEnd } = useStickToEnd();

  async function send() {
    const question = draft.trim();
    if (!question || pending) return;
    setDraft('');
    toEnd();
    // Whatever was typed in the meantime stays.
    if (!(await ask(question))) setDraft((typed) => typed || question);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  function onKeyDown(event: KeyboardEvent) {
    // While composing, for example in Japanese, Enter picks a word.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  return (
    <section className="pc-card chat" aria-labelledby="chat-title">
      <div className="pc-card__head">
        <h1 className="pc-card__title chat__title" id="chat-title">
          {title}
        </h1>
        <span className="pc-spacer" />
        {model && <span className="small pc-muted">{model.name}</span>}
        {id && (
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            aria-label="Delete conversation"
            title="Delete conversation"
            onClick={() => setIsDeleting(true)}
          />
        )}
      </div>
      <div className="chat__log" ref={log} onScroll={onScroll}>
        <div className="chat__messages" ref={content} role="log" aria-busy={pending !== null}>
          {!messages.length && !pending && (
            <EmptyState title={model ? 'Ask Cadence something' : 'The assistant isn’t set up yet'}>
              {model
                ? 'It can help you think and write. It can’t see your projects yet, so paste in what it needs to know.'
                : 'Whoever runs this server has to add LLM_API_KEY to its settings and restart it. The README explains how.'}
            </EmptyState>
          )}
          {messages.map((message, index) => (
            <Message key={index} {...message} />
          ))}
          {pending && (
            <>
              <Message role="user" text={pending.question} />
              {pending.answer ? <Message role="assistant" text={pending.answer} /> : <p className="pc-muted">Thinking…</p>}
            </>
          )}
        </div>
      </div>
      {model && (
        <form className="chat__form" onSubmit={onSubmit}>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <AutoTextarea
            className="pc-textarea"
            aria-label="Message"
            placeholder="Message Cadence"
            autoFocus
            maxLength={maxQuestionLength}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          {pending ? (
            <Button icon="stop" onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" variant="primary" icon="send" disabled={!draft.trim()}>
              Send
            </Button>
          )}
          <span className="hint">Enter sends, Shift+Enter starts a new line. Answers can be wrong.</span>
        </form>
      )}
      {id && isDeleting && <DeleteDialog id={id} title={title} onClose={() => setIsDeleting(false)} />}
    </section>
  );
}

function Message({ role, text }: ChatMessage) {
  return (
    <div className={`chat__message chat__message--${role}`}>
      <span className="visually-hidden">{role === 'user' ? 'You: ' : 'Cadence: '}</span>
      {role === 'user' ? text : <MarkdownText text={text} />}
    </div>
  );
}

/** Follows the newest text, unless the reader has scrolled up. */
function useStickToEnd() {
  const log = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const isAtEnd = useRef(true);
  useEffect(() => {
    // Formatted text grows after it is first shown, so its size is watched rather than the messages.
    const observer = new ResizeObserver(() => {
      if (isAtEnd.current && log.current) log.current.scrollTop = log.current.scrollHeight;
    });
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, []);
  return {
    log,
    content,
    onScroll() {
      const { scrollHeight, scrollTop, clientHeight } = log.current!;
      isAtEnd.current = scrollHeight - scrollTop - clientHeight < 40;
    },
    toEnd() {
      isAtEnd.current = true;
    },
  };
}

function DeleteDialog({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  return (
    <FormDialog
      title="Delete this conversation?"
      action="Delete"
      isDangerous
      onClose={onClose}
      onSubmit={async () => {
        await api.deleteConversation(id);
        await navigate('/assistant', { replace: true });
        client.removeQueries({ queryKey: queries.conversation(id).queryKey });
        await client.invalidateQueries({ queryKey: queries.assistant().queryKey });
      }}
    >
      <p>“{title}” will be gone for good.</p>
    </FormDialog>
  );
}
