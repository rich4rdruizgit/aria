import type { CSSProperties } from 'react';
import type { ChatMessage } from '@/features/chat/hooks/useChat';

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  return (
    <div
      style={{
        ...styles.row,
        flexDirection: isUser ? 'row-reverse' : 'row',
      }}
    >
      {/* Avatar */}
      <div
        style={{
          ...styles.avatar,
          borderColor: isUser ? '#1e293b' : 'var(--aria-border-deep)',
          color: isUser ? '#334155' : 'var(--aria-violet-deep)',
          background: isUser ? '#0a0f1e' : '#0a0618',
        }}
      >
        {isUser ? 'H' : '\u25C9'}
      </div>

      {/* Bubble */}
      <div
        style={{
          ...styles.bubble,
          background: isUser
            ? 'var(--aria-card-user-bg)'
            : 'var(--aria-card-aria-bg)',
          borderColor: isUser
            ? 'var(--aria-card-user-border)'
            : 'var(--aria-card-aria-border)',
          borderRadius: isUser
            ? '12px 4px 12px 12px'
            : '4px 12px 12px 12px',
          color: isUser
            ? 'var(--aria-text-muted)'
            : 'var(--aria-text-accent)',
        }}
      >
        {message.content}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  row: {
    marginBottom: '20px',
    display: 'flex',
    gap: '12px',
    alignItems: 'flex-start',
    animation: 'fadein 0.4s ease',
  },
  avatar: {
    width: '26px',
    height: '26px',
    borderRadius: '50%',
    border: '1px solid',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '10px',
    flexShrink: 0,
  },
  bubble: {
    maxWidth: '72%',
    padding: '12px 16px',
    border: '1px solid',
    fontSize: '13px',
    lineHeight: '1.75',
    letterSpacing: '0.01em',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
  },
};
