import { RotateCcw } from 'lucide-react';

export interface ChatMessage {
  id: number;
  from: 'sign' | 'speech';
  text: string;
  time: string;
}

interface ChatThreadProps {
  messages: ChatMessage[];
  onReplayAvatar: (text: string) => void;
}

/**
 * Spec 4.7: two sides distinguished by alignment AND a text label
 * ('You signed' / 'They said') — never by colour alone. Each message can be
 * replayed on the avatar.
 */
export function ChatThread({ messages, onReplayAvatar }: ChatThreadProps) {
  if (messages.length === 0) {
    return (
      <div className="rounded-card border border-line bg-surface p-4 text-muted">
        Nothing here yet. Sign something, or say something, and it will appear
        in this conversation.
      </div>
    );
  }
  return (
    <ol className="flex flex-col gap-3" aria-label="Conversation history">
      {messages.map((m) => (
        <li
          key={m.id}
          className={`max-w-[92%] rounded-card border border-line bg-surface p-3 ${
            m.from === 'sign' ? 'self-start' : 'self-end'
          }`}
        >
          <p className="text-sm font-bold text-muted">
            {m.from === 'sign' ? 'You signed' : 'They said'} · {m.time}
          </p>
          <p className="mt-1 text-lg">{m.text}</p>
          <button
            onClick={() => onReplayAvatar(m.text)}
            className="transition-state mt-2 inline-flex min-h-[40px] items-center gap-2 rounded-card border border-line px-3 font-bold"
            aria-label={`Show "${m.text}" in sign language again`}
          >
            <RotateCcw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Show in signs
          </button>
        </li>
      ))}
    </ol>
  );
}
