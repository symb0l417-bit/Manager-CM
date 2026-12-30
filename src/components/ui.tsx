import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Box, Clapperboard, Code2, Image, Layers } from "lucide-react";
import { cn } from "@/lib/cn";
import { initials, toneBg } from "@/lib/format";
import type { AppId, Person } from "@/lib/types";

export const fieldClass =
  "h-11 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none placeholder:text-muted";

export const selectClass =
  "h-10 shrink-0 rounded-full border border-line bg-surface px-3 text-sm text-ink";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "soft" | "ghost" | "danger";
  size?: "md" | "sm";
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "ui-press inline-flex items-center justify-center gap-2 rounded-full font-semibold disabled:opacity-50",
        size === "md" ? "h-11 px-4 text-sm" : "h-9 px-3 text-sm",
        variant === "primary" && "bg-ink text-bg",
        variant === "soft" && "bg-surface-2 text-ink",
        variant === "ghost" && "bg-transparent text-ink",
        variant === "danger" && "bg-peach-soft text-danger",
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "ui-press grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

export function FolderShape({
  tone,
  className,
  children,
}: {
  tone: "sky" | "lilac" | "peach" | "mint";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("folder-shape relative flex h-full flex-col pt-3", className)}>
      <span className={cn("folder-tab", `tone-${tone}`)} />
      <div className={cn("folder-body relative flex-1", `tone-${tone}`)}>{children}</div>
    </div>
  );
}

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 422.08 422.4" className={cn("size-11", className)} aria-label="Менеджер ЦМ">
      <path
        fill="var(--mark-line)"
        d="M421.17,99.19c-.98-25.22-5.32-48.31-22.2-67.82-19.82-22.89-42.12-28.11-71.26-29.7-79.35-4.34-161.95,1.28-241.63.01C31.34,6.49.64,44.2.83,98.51c2.06,74.45-2.63,150.29,0,224.58,1.97,55.85,27.82,92.67,85.95,97.5,43.04,3.58,90.83.79,134.16.69,36.83-.08,77.88,2.52,114.3-.69,55.27-4.87,85.97-41.73,85.94-96.82-2.25-74.37,2.89-150.4,0-224.58ZM342.42,311.42c0,8.76-13.41,22.24-22.25,22.24h-178.99v-148.53h113.63v66.05c0,.4,2.41,6.56,2.86,7.41,3.33,6.35,13.51,14.16,20.75,14.16h64v38.68ZM280.82,246.05v-54.76l55.44,54.75h-55.44ZM342.41,215.24c-19.47-18.14-37.79-37.44-56.62-56.1l-150.09-.03c-11.52,2.83-21.22,12.49-21.22,24.99v149.56h-13.35c-9.19,0-21.27-13.77-21.57-22.92V111.53c2.12-12.16,10.9-21.95,23.6-22.95,22.6-1.79,47.59,1.31,70.44.11,5.33.58,9.48,3.01,13.43,6.42l21.01,28.28,110.1.1c8.84.89,16.97,5.93,21.1,13.81,3.99,7.61,3.01,12.92,3.17,21.12.37,18.92-.27,37.9,0,56.81Z"
      />
      <path
        fill="var(--mark-light)"
        d="M254.81,185.12v66.05c0,.4,2.42,6.56,2.86,7.41,3.33,6.35,13.51,14.15,20.76,14.15h64v38.67c0,8.76-13.41,22.25-22.25,22.25h-179v-148.54h113.63Z"
      />
      <path
        fill="var(--mark-mid)"
        d="M135.7,159.11c-11.52,2.83-21.22,12.49-21.22,24.98v149.56h-13.35c-9.19,0-21.27-13.77-21.57-22.93V111.54c2.12-12.16,10.9-21.95,23.6-22.95,22.6-1.78,47.59,1.31,70.44.11,5.33.57,9.48,3.01,13.43,6.42l21.01,28.27,110.1.1c8.84.89,16.97,5.93,21.1,13.81s3.01,12.91,3.18,21.12c-18.37-.08-36.76.09-55.13.03-19.11-.06-38.31.1-57.5,0-27.99-.14-57.33-2.35-85.57-.75-2.9.16-5.72.71-8.52,1.4Z"
      />
      <path
        fill="var(--mark-deep)"
        d="M342.42,158.43c.37,18.91-.27,37.9,0,56.81-19.47-18.14-37.8-37.44-56.62-56.1l-150.09-.03c2.81-.69,5.63-1.24,8.52-1.4,28.24-1.61,57.58.6,85.57.75,19.19.1,38.39-.06,57.5,0,18.38.06,36.76-.1,55.13-.03Z"
      />
      <polygon fill="var(--mark-mid)" points="280.82 191.29 336.26 246.04 280.82 246.05 280.82 191.29" />
    </svg>
  );
}

export function Avatar({ person, size = "md" }: { person: Person; size?: "sm" | "md" }) {
  return (
    <span
      title={person.name}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full font-semibold text-ink ring-2 ring-surface",
        size === "sm" ? "size-7 text-xs" : "size-9 text-sm",
        toneBg[person.tone],
      )}
    >
      {initials(person.name)}
    </span>
  );
}

export function AvatarStack({ people }: { people: Person[] }) {
  const shown = people.slice(0, 3);
  const extra = people.length - shown.length;
  return (
    <span className="flex items-center">
      {shown.map((person) => (
        <span key={person.id} className="-ml-2 first:ml-0">
          <Avatar person={person} size="sm" />
        </span>
      ))}
      {extra > 0 && (
        <span className="-ml-2 grid size-7 place-items-center rounded-full bg-surface-2 text-xs font-semibold text-ink ring-2 ring-surface">
          +{extra}
        </span>
      )}
    </span>
  );
}

export function AppGlyph({ id, className }: { id: AppId; className?: string }) {
  const Icon =
    id === "photoshop"
      ? Image
      : id === "premiere"
        ? Clapperboard
        : id === "aftereffects"
          ? Layers
          : id === "blender"
            ? Box
            : Code2;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}

export function Mountains({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 90" preserveAspectRatio="none" className={cn("block h-full w-full text-ink/25", className)} aria-hidden="true">
      <rect width="160" height="90" fill="currentColor" opacity="0.08" />
      <path d="M0 72 28 40l22 18 26-34 34 36 18-16 32 28v18H0z" fill="currentColor" opacity="0.45" />
      <path d="M0 80 36 58l20 12 30-22 28 20 16-10 30 22v10H0z" fill="currentColor" opacity="0.28" />
    </svg>
  );
}

export function SvgMark({ svg, className }: { svg: string; className?: string }) {
  const sized = svg.replace("<svg ", '<svg width="100%" height="100%" ');
  return <span className={cn("inline-flex", className)} dangerouslySetInnerHTML={{ __html: sized }} />;
}

export function Toggle({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cn("relative h-7 w-12 rounded-full transition-colors", on ? "bg-sky" : "bg-muted")}
    >
      <span
        className={cn(
          "toggle-knob absolute top-0.5 left-0.5 size-6 rounded-full bg-paper",
          on && "translate-x-5",
        )}
      />
    </button>
  );
}

export function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
  wide,
  roomy,
  action,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  roomy?: boolean;
  action?: ReactNode;
}) {
  return (
    <div className="z-modal fixed inset-0 flex items-end justify-center sm:items-center sm:p-6">
      <button type="button" className="scrim absolute inset-0" aria-label="Закрыть" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative flex max-h-dvh w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-soft anim-modal sm:rounded-3xl",
          roomy ? "sm:max-w-6xl" : wide ? "sm:max-w-3xl" : "sm:max-w-lg",
        )}
      >
        <header className="flex items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-pretty text-muted">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-1">
            {action}
            <IconButton label="Закрыть" onClick={onClose}>
            <span aria-hidden="true" className="text-lg leading-none">
              ×
            </span>
            </IconButton>
          </div>
        </header>
        <div className="min-w-0 overflow-x-hidden overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="anim-rise rounded-3xl border border-dashed border-line px-6 py-14 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-pretty text-muted">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
