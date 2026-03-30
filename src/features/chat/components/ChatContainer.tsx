import {
  useState,
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import type { ChatMessage } from '@/features/chat/hooks/useChat';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { SignalIndicator } from '@/features/chat/components/SignalIndicator';

interface ChatContainerProps {
  messages: ChatMessage[];
  loading: boolean;
  sendMessage: (content: string) => Promise<void>;
}

export function ChatContainer({ messages, loading, sendMessage }: ChatContainerProps) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = () => {
    if (!input.trim() || loading) return;
    const text = input;
    setInput('');
    sendMessage(text);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div style={styles.wrapper}>
      {/* Mirror indicator bar */}
      <div style={styles.mirrorBar}>
        <div style={styles.mirrorLine} />
        <span style={styles.mirrorLabel}>
          {'\u25C8'} EL ESPEJO {'\u25C8'}
        </span>
        <div style={styles.mirrorLine} />
        <SignalIndicator pendingCount={0} processing={loading} />
      </div>

      {/* Messages area */}
      <div style={styles.messagesArea}>
        {messages.length === 0 && (
          <div style={styles.emptyState}>
            <div style={styles.emptyGlyph}>{'\u25CE'}</div>
            <div style={styles.emptyTitle}>ARIA INICIALIZADA</div>
            <div style={styles.emptySubtitle}>
              brujula sin calibrar · primera conversacion
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}

        {/* Processing indicator */}
        {loading && (
          <div style={styles.processingRow}>
            <div style={styles.processingAvatar}>{'\u25C9'}</div>
            <div style={styles.processingDots}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{
                    ...styles.dot,
                    animation: `ariabeat ${0.8 + i * 0.2}s ease-in-out ${i * 0.15}s infinite`,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div style={styles.inputArea}>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Habla con ARIA... (Enter para enviar)"
          rows={2}
          style={styles.textarea}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--aria-border-subtle)';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'var(--aria-border)';
          }}
        />
        <button
          onClick={handleSend}
          disabled={loading || !input.trim()}
          style={{
            ...styles.sendButton,
            background: loading ? '#0a0618' : '#1e0045',
            borderColor: loading
              ? 'var(--aria-border-subtle)'
              : 'var(--aria-violet-darker)',
            color: loading
              ? '#2d1b69'
              : 'var(--aria-purple-light)',
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? '\u25CC' : '\u2192'}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  wrapper: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    minHeight: 0,
    minWidth: 0,
    height: '100%',
  },
  mirrorBar: {
    padding: '6px 20px',
    borderBottom: '1px solid #0a0f1e',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'var(--aria-bg-deep)',
  },
  mirrorLine: {
    flex: 1,
    height: '1px',
    background: 'linear-gradient(90deg, transparent, var(--aria-border-subtle))',
  },
  mirrorLabel: {
    fontSize: '8px',
    color: 'var(--aria-border-subtle)',
    letterSpacing: '0.3em',
  },
  messagesArea: {
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
    padding: '24px 28px',
    minHeight: 0,
  },
  emptyState: {
    textAlign: 'center' as const,
    marginTop: '60px',
    animation: 'fadein 1s ease',
  },
  emptyGlyph: {
    fontSize: '40px',
    color: 'var(--aria-border)',
    marginBottom: '20px',
    letterSpacing: '0.3em',
  },
  emptyTitle: {
    fontSize: '11px',
    color: 'var(--aria-text-ghost)',
    letterSpacing: '0.3em',
    marginBottom: '8px',
  },
  emptySubtitle: {
    fontSize: '10px',
    color: 'var(--aria-border)',
    letterSpacing: '0.2em',
  },
  processingRow: {
    display: 'flex',
    gap: '12px',
    alignItems: 'center',
    animation: 'fadein 0.3s ease',
  },
  processingAvatar: {
    width: '26px',
    height: '26px',
    borderRadius: '50%',
    border: '1px solid var(--aria-border-deep)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '10px',
    color: 'var(--aria-violet-deep)',
    background: '#0a0618',
  },
  processingDots: {
    display: 'flex',
    gap: '5px',
    alignItems: 'center',
  },
  dot: {
    width: '5px',
    height: '5px',
    borderRadius: '50%',
    background: 'var(--aria-violet-darkest)',
  },
  inputArea: {
    borderTop: '1px solid #0a0f1e',
    padding: '14px 20px',
    background: 'var(--aria-bg-deep)',
    display: 'flex',
    gap: '10px',
    alignItems: 'flex-end',
  },
  textarea: {
    flex: 1,
    background: 'var(--aria-bg-deepest)',
    border: '1px solid var(--aria-border)',
    borderRadius: '6px',
    padding: '10px 14px',
    color: 'var(--aria-text-secondary)',
    fontSize: '13px',
    outline: 'none',
    fontFamily: 'var(--aria-font-mono)',
    lineHeight: '1.6',
    transition: 'border-color 0.2s',
    resize: 'none' as const,
  },
  sendButton: {
    padding: '10px 18px',
    border: '1px solid',
    borderRadius: '6px',
    fontSize: '14px',
    fontFamily: 'var(--aria-font-mono)',
    transition: 'all 0.2s',
    height: '52px',
  },
};
