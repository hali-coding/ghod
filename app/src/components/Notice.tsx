import type { ReactNode } from 'react';

interface NoticeProps {
  tone: 'info' | 'warn' | 'sample';
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export const Notice = ({ tone, title, children, action }: NoticeProps) => (
  <div className={`notice ${tone}`} role={tone === 'warn' ? 'alert' : 'status'}>
    <div>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
    {action}
  </div>
);

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export const Loading = ({ rows = 6, label }: { rows?: number; label: string }) => (
  <div className="skeleton" role="status" aria-label={label}>
    {Array.from({ length: rows }, (_, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows never change order.
      <span key={index} />
    ))}
  </div>
);
