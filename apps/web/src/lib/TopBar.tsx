import type { ReactNode } from "react";

export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar">
      <a href="#/" className="wordmark" aria-label="Breadcrumb home">
        <svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true">
          <circle cx="8" cy="22" r="3.2" fill="currentColor" />
          <circle cx="16" cy="16" r="3.2" fill="currentColor" opacity=".65" />
          <circle cx="24" cy="10" r="3.2" fill="currentColor" opacity=".35" />
        </svg>
        Breadcrumb
      </a>
      <div className="topbar-rest">{children}</div>
    </header>
  );
}
