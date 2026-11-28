import type { ReactNode } from "react";

export function PhoneFrame({
  children,
  dark = false,
  className = "",
}: {
  children: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={`phone ${dark ? "phone-dark" : ""} ${className}`.trim()}>
      <div className="phone-screen">
        <div className="notch" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}

export function Waveform({
  active,
  level = 0,
  bars = 5,
  className = "",
}: {
  active: boolean;
  level?: number;
  bars?: number;
  className?: string;
}) {
  return (
    <span
      className={`wave ${active ? "wave-on" : ""} ${className}`.trim()}
      style={{ "--level": Math.max(0.18, level) } as React.CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} style={{ animationDelay: `${i * 110}ms` }} />
      ))}
    </span>
  );
}

export function SignalIcon() {
  return (
    <svg width="13" height="10" viewBox="0 0 13 10" fill="none" aria-hidden="true">
      <rect x="0" y="6" width="2" height="4" rx="0.6" fill="currentColor" />
      <rect x="3.6" y="4" width="2" height="6" rx="0.6" fill="currentColor" />
      <rect x="7.2" y="2" width="2" height="8" rx="0.6" fill="currentColor" />
      <rect x="10.8" y="0" width="2" height="10" rx="0.6" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

export function PhoneGlyph({ size = 26, down = false }: { size?: number; down?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={down ? { transform: "rotate(135deg)" } : undefined}
    >
      <path
        d="M6.6 3.2c.9-.3 1.8.1 2.2.9l1.2 2.4c.3.7.1 1.5-.5 2l-1 .8c-.3.3-.4.7-.2 1.1a12.4 12.4 0 0 0 5.3 5.3c.4.2.8.1 1.1-.2l.8-1c.5-.6 1.3-.8 2-.5l2.4 1.2c.8.4 1.2 1.3.9 2.2l-.6 1.8c-.3.9-1.1 1.5-2 1.5C10.4 20.7 3.3 13.6 3.3 5.8c0-.9.6-1.7 1.5-2l1.8-.6Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function LockGlyph({ size = 10 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <rect x="1.5" y="5.2" width="9" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.2" />
      <path d="M3.6 5.2V3.9a2.4 2.4 0 0 1 4.8 0v1.3" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
