"use client";

import { createContext, useActionState, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/format";
import type { FormState } from "@/lib/validations";
import { Busy } from "./busy";
import { buttonStyles, type ButtonSize, type ButtonVariant } from "./primitives";
import { FormSelect } from "./select-menu";

type Ctx = { state: FormState; pending: boolean };
const FormCtx = createContext<Ctx>({ state: {}, pending: false });
export const useFormCtx = () => useContext(FormCtx);

export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * Server Action form with field errors, value refill after errors, toasts and
 * optional navigation (`redirectTo` in the returned state).
 */
export function ActionForm({
  action,
  children,
  className,
  onSuccess,
  toastSuccess = true,
  toastError = true,
  id,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  onSuccess?: (state: FormState) => void;
  toastSuccess?: boolean;
  /** Off when the form already shows its error inline (FormMessage) and a toast would repeat it. */
  toastError?: boolean;
  id?: string;
}) {
  const router = useRouter();
  // Toasts and navigation run as soon as the action resolves - not in an effect - so they
  // still happen when the form itself disappears with the update (e.g. a stage's "Done"
  // dialog once that stage is complete).
  const [state, formAction, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    const next = await action(prev, formData);
    if (next.ok) {
      if (next.message && toastSuccess) toast.success(next.message);
      if (next.redirectTo) router.push(next.redirectTo);
    } else if (next.message && toastError) {
      toast.error(next.message);
    }
    return next;
  }, {} as FormState);
  const last = useRef<FormState | null>(null);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });

  useEffect(() => {
    if (state === last.current || !state.ok) return;
    last.current = state;
    onSuccessRef.current?.(state);
  }, [state]);

  return (
    <FormCtx.Provider value={{ state, pending }}>
      <form id={id} action={formAction} className={className} noValidate>
        {children}
      </form>
    </FormCtx.Provider>
  );
}

/* ---------------------------------------------------------------- fields */

const controlBase =
  "w-full rounded-xl border bg-white/90 px-3.5 text-sm text-ink-900 shadow-[inset_0_1px_2px_rgb(16_24_40/0.04)] transition-all duration-200 placeholder:text-ink-400 focus:border-brand/60 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10 disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-400";

export function controlClass(invalid?: boolean, className?: string) {
  return cn(controlBase, invalid ? "border-rose-300 focus:border-rose-400 focus:ring-rose-500/10" : "border-ink-200 hover:border-ink-300", className);
}

function useField(name: string, defaultValue?: string | number | null) {
  const { state } = useFormCtx();
  const error = state.errors?.[name]?.[0];
  const refill = state.values?.[name];
  return { error, value: refill ?? (defaultValue === null || defaultValue === undefined ? undefined : String(defaultValue)) };
}

export function Field({
  label,
  name,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  name: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={name} className="mb-1.5 flex items-center gap-1 text-[13px] font-semibold text-ink-700">
        {label}
        {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="animate-fade-in mt-1.5 text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-400">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<ComponentProps<"input">, "name" | "defaultValue"> & {
  name: string;
  label: string;
  hint?: ReactNode;
  defaultValue?: string | number | null;
  fieldClassName?: string;
};

export function TextField({ name, label, hint, defaultValue, required, className, fieldClassName, ...props }: InputProps) {
  const { error, value } = useField(name, defaultValue);
  return (
    <Field label={label} name={name} hint={hint} error={error} required={required} className={fieldClassName}>
      <input
        id={name}
        name={name}
        defaultValue={value}
        aria-invalid={!!error}
        aria-describedby={error ? `${name}-error` : undefined}
        className={controlClass(!!error, cn("h-10", className))}
        {...props}
      />
    </Field>
  );
}

type SelectProps = {
  name: string;
  label: string;
  hint?: ReactNode;
  defaultValue?: string | null;
  options: Array<{ value: string; label: string; hint?: string }>;
  /** Text while nothing is picked. Optional fields also get it as a "none" row. */
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  fieldClassName?: string;
};

/** Dropdown field (custom list, posts through a hidden input like a <select>). */
export function SelectField({ name, label, hint, defaultValue, options, placeholder, required, disabled, className, fieldClassName }: SelectProps) {
  const { error, value } = useField(name, defaultValue);
  const initial = value ?? (placeholder === undefined ? (options[0]?.value ?? "") : "");
  return (
    <Field label={label} name={name} hint={hint} error={error} required={required} className={fieldClassName}>
      <FormSelect
        key={initial}
        id={name}
        name={name}
        label={label}
        defaultValue={initial}
        options={options}
        placeholder={placeholder ?? "Choose…"}
        clearable={placeholder !== undefined && !required}
        invalid={!!error}
        disabled={disabled}
        describedBy={error ? `${name}-error` : undefined}
        className={className}
      />
    </Field>
  );
}

type TextareaProps = Omit<ComponentProps<"textarea">, "name" | "defaultValue"> & {
  name: string;
  label: string;
  hint?: ReactNode;
  defaultValue?: string | null;
  fieldClassName?: string;
};

export function TextareaField({ name, label, hint, defaultValue, required, className, fieldClassName, rows = 3, ...props }: TextareaProps) {
  const { error, value } = useField(name, defaultValue);
  return (
    <Field label={label} name={name} hint={hint} error={error} required={required} className={fieldClassName}>
      <textarea id={name} name={name} rows={rows} defaultValue={value} aria-invalid={!!error} className={controlClass(!!error, cn("py-2.5", className))} {...props} />
    </Field>
  );
}

export function CheckboxField({ name, label, hint, defaultChecked, value = "on" }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean; value?: string }) {
  const { state } = useFormCtx();
  const refill = state.values ? state.values[name] !== undefined : undefined;
  return (
    <label className="group flex cursor-pointer items-start gap-3 rounded-xl border border-ink-200 bg-white/80 p-3 transition-colors hover:border-brand/40 has-[:checked]:border-brand/50 has-[:checked]:bg-brand/[0.04]">
      <input type="checkbox" name={name} value={value} defaultChecked={refill ?? defaultChecked} className="mt-0.5 size-4 shrink-0 cursor-pointer rounded accent-[#155eef]" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink-800">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-ink-500">{hint}</span>}
      </span>
    </label>
  );
}

/** Form-level error banner (for messages that are not about one field). */
export function FormMessage() {
  const { state } = useFormCtx();
  if (!state.message || state.ok) return null;
  return <p className="animate-fade-in rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">{state.message}</p>;
}

/* --------------------------------------------------------------- buttons */

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className,
  pendingLabel,
  name,
  value,
  formAction,
  disabled,
  eta = 3,
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  pendingLabel?: string;
  /** Expected seconds of work, for the countdown shown while it runs. */
  eta?: number;
  name?: string;
  value?: string;
  formAction?: (formData: FormData) => void | Promise<void>;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} formAction={formAction} disabled={pending || disabled} className={buttonStyles(variant, size, className)}>
      {pending ? <Busy eta={eta} label={pendingLabel ?? "Working…"} /> : children}
    </button>
  );
}
