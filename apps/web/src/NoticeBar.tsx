import type { ReactNode } from 'react';

/**
 * A grey bar across the top of the main pane, under the tabs on a phone: a plain
 * sentence and its buttons. Two notices stack, each with its own line under it.
 */
export function NoticeBar({ text, children }: { text: ReactNode; children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface-2 px-4 py-2.5 text-[0.8125rem] text-ink md:px-8"
    >
      <p className="min-w-[min(100%,16rem)] flex-1">{text}</p>
      <span className="flex gap-2">{children}</span>
    </div>
  );
}
