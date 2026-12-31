import { useState, useRef, useEffect, useLayoutEffect } from 'react';

type FormStatus = 'idle' | 'submitting' | 'success' | 'error';

interface FieldErrors {
    name?: string;
    email?: string;
    message?: string;
}

// Shared by validate() and handleFieldChange so live-correction can't drift
// from submit-time rules (email has an empty vs. malformed distinction).
function validateField(
    field: keyof FieldErrors,
    rawValue: string,
): string | undefined {
    const value = rawValue.trim();
    switch (field) {
        case 'name':
            return value ? undefined : 'Name is required.';
        case 'email':
            if (!value) return 'Email is required.';
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                return 'Please enter a valid email address.';
            }
            return undefined;
        case 'message':
            return value ? undefined : 'Message is required.';
    }
}

// focus() alone won't scroll a partly visible field in Firefox/WebKit, which
// can leave it under the sticky header (WCAG 2.4.11).
function focusIntoView(el: HTMLElement | null) {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
    });
}

const FIELDS = ['name', 'email', 'message'] as const;

function validate(data: FormData): FieldErrors {
    const errors: FieldErrors = {};
    for (const field of FIELDS) {
        const error = validateField(
            field,
            (data.get(field) as string | null) ?? '',
        );
        if (error) errors[field] = error;
    }
    return errors;
}

// Module scope survives ClientRouter soft navigations (the island module loads
// once per document), so a Back to /contact/ restores the draft. Not storage:
// /privacy/ promises a single stored preference.
let draft: Partial<Record<keyof FieldErrors, string>> = {};

function readDraft(form: HTMLFormElement): typeof draft {
    const data = new FormData(form);
    return Object.fromEntries(
        FIELDS.map((field) => [field, String(data.get(field) ?? '')]),
    );
}

export default function ContactForm() {
    const nameInputRef = useRef<HTMLInputElement>(null);
    const emailInputRef = useRef<HTMLInputElement>(null);
    const messageInputRef = useRef<HTMLTextAreaElement>(null);
    const successRef = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState<FormStatus>('idle');
    const [errors, setErrors] = useState<FieldErrors>({});
    // Alert's React key, so a same-count retry still remounts and re-announces.
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const errorCount = Object.keys(errors).length;
    // The count the alert announced. A correction then unmounts the alert
    // (unannounced) rather than rewriting the live region's text.
    const [announcedErrorCount, setAnnouncedErrorCount] = useState(0);
    // Only handleSubmit sets this, so a live correction never steals focus.
    const focusOnNextErrorRef = useRef(false);
    // Sync guard: the button stays enabled while sending, so a second submit
    // can land before the `submitting` render commits.
    const submittingRef = useRef(false);
    const formRef = useRef<HTMLFormElement>(null);

    // Native validation guards the form until React's own takes over. Set
    // before paint (not in JSX) so SSR matches and no tap lands in between.
    useLayoutEffect(() => {
        if (formRef.current) formRef.current.noValidate = true;
    }, []);

    // After hydration, so the server markup still matches; before paint, so
    // the fields don't flash empty. Text typed pre-hydration fired no onChange,
    // so it wins and seeds the draft instead.
    useLayoutEffect(() => {
        const fieldRefs: Record<
            keyof FieldErrors,
            React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
        > = {
            name: nameInputRef,
            email: emailInputRef,
            message: messageInputRef,
        };
        for (const field of FIELDS) {
            const el = fieldRefs[field].current;
            const saved = draft[field];
            if (!el) continue;
            if (el.value) draft[field] = el.value;
            else if (saved) el.value = saved;
        }
    }, []);

    useEffect(() => {
        if (status === 'success') successRef.current?.focus();
    }, [status]);

    // Deferred to an effect so it runs after aria-invalid/-describedby commit.
    useEffect(() => {
        if (!focusOnNextErrorRef.current) return;
        focusOnNextErrorRef.current = false;
        if (errors.name) focusIntoView(nameInputRef.current);
        else if (errors.email) focusIntoView(emailInputRef.current);
        else if (errors.message) focusIntoView(messageInputRef.current);
    }, [errors]);

    // Clears a field's error as soon as it's corrected, not just non-empty.
    const handleFieldChange =
        (field: keyof FieldErrors) =>
        (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            draft[field] = e.target.value;
            if (!errors[field] || validateField(field, e.target.value)) return;
            setErrors((prev) => {
                const next = { ...prev };
                delete next[field];
                return next;
            });
        };

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (submittingRef.current) return;
        const form = e.currentTarget;
        const data = new FormData(form);

        const fieldErrors = validate(data);
        if (Object.keys(fieldErrors).length > 0) {
            focusOnNextErrorRef.current = true;
            setErrors(fieldErrors);
            setAnnouncedErrorCount(Object.keys(fieldErrors).length);
            setSubmitAttempt((n) => n + 1);
            // Drop a previous send's error banner so it can't sit beside these.
            setStatus('idle');
            return;
        }

        setErrors({});
        submittingRef.current = true;
        setStatus('submitting');
        // Not a draft while in flight: a Back mid-send must not refill the form
        // for a duplicate send. A failed send restores it below.
        draft = {};
        let sent = false;

        try {
            const res = await fetch('/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: new URLSearchParams(
                    Array.from(data.entries(), ([key, value]) => [
                        key,
                        String(value),
                    ]),
                ).toString(),
            });
            if (res.ok) {
                sent = true;
                setStatus('success');
                form.reset();
            } else {
                setStatus('error');
            }
        } catch {
            setStatus('error');
        } finally {
            submittingRef.current = false;
            // On failure, edits made while sending (already in draft) win.
            draft = sent ? {} : { ...readDraft(form), ...draft };
        }
    };

    if (status === 'success') {
        return (
            <div
                ref={successRef}
                role="status"
                tabIndex={-1}
                className="rounded-xl border border-border bg-card p-8 md:p-10"
            >
                <p className="mb-2 font-display text-xl text-foreground">
                    Message sent.
                </p>
                <p className="text-sm text-muted">
                    Thank you for reaching out. I’ll get back to you soon.
                </p>
            </div>
        );
    }

    const inputBase =
        'w-full rounded-lg border border-border-strong bg-background px-4 py-3 text-base text-foreground placeholder:text-muted transition-colors duration-150 focus:border-accent focus:ring-1 focus:ring-accent';
    const labelBase = 'mb-1.5 block text-xs font-medium text-muted';
    const errorBase = 'mt-1.5 text-xs text-red-700 dark:text-red-400';
    const requiredMarker = (
        <span className="text-red-700 dark:text-red-400" aria-hidden="true">
            {' '}
            *
        </span>
    );

    return (
        <form
            ref={formRef}
            onSubmit={handleSubmit}
            name="contact"
            method="POST"
            data-netlify="true"
            data-netlify-honeypot="bot-field"
            // Unhydrated, ClientRouter would fetch-and-swap the submit instead
            // of letting the browser validate and post it natively.
            data-astro-reload
            className="rounded-xl border border-border bg-card p-6 md:p-8"
        >
            {/* Required hidden fields for Netlify Forms */}
            <input type="hidden" name="form-name" value="contact" />
            <div hidden aria-hidden="true">
                <input name="bot-field" tabIndex={-1} autoComplete="off" />
            </div>

            {/* One summary alert, not one per field — avoids competing announcements. */}
            {errorCount > 0 && errorCount === announcedErrorCount && (
                <p key={submitAttempt} role="alert" className="sr-only">
                    {errorCount === 1
                        ? '1 field needs attention.'
                        : `${errorCount} fields need attention.`}
                </p>
            )}

            <div className="space-y-5">
                <div>
                    <label htmlFor="contact-name" className={labelBase}>
                        Name
                        {requiredMarker}
                    </label>
                    <input
                        ref={nameInputRef}
                        id="contact-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        onChange={handleFieldChange('name')}
                        required
                        aria-describedby={
                            errors.name ? 'contact-name-error' : undefined
                        }
                        aria-invalid={!!errors.name}
                        className={inputBase}
                        placeholder="Your name"
                    />
                    {errors.name && (
                        <p id="contact-name-error" className={errorBase}>
                            {errors.name}
                        </p>
                    )}
                </div>

                <div>
                    <label htmlFor="contact-email" className={labelBase}>
                        Email
                        {requiredMarker}
                    </label>
                    <input
                        ref={emailInputRef}
                        id="contact-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        onChange={handleFieldChange('email')}
                        required
                        aria-describedby={
                            errors.email ? 'contact-email-error' : undefined
                        }
                        aria-invalid={!!errors.email}
                        className={inputBase}
                        placeholder="your@email.com"
                    />
                    {errors.email && (
                        <p id="contact-email-error" className={errorBase}>
                            {errors.email}
                        </p>
                    )}
                </div>

                <div>
                    <label htmlFor="contact-message" className={labelBase}>
                        Message
                        {requiredMarker}
                    </label>
                    <textarea
                        ref={messageInputRef}
                        id="contact-message"
                        name="message"
                        rows={5}
                        onChange={handleFieldChange('message')}
                        required
                        aria-describedby={
                            errors.message ? 'contact-message-error' : undefined
                        }
                        aria-invalid={!!errors.message}
                        className={`${inputBase} resize-none`}
                        placeholder="What’s on your mind?"
                    />
                    {errors.message && (
                        <p id="contact-message-error" className={errorBase}>
                            {errors.message}
                        </p>
                    )}
                </div>

                {status === 'error' && (
                    <p
                        role="alert"
                        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400"
                    >
                        Something went wrong. Please try again or reach out on
                        LinkedIn.
                    </p>
                )}

                <button
                    type="submit"
                    // Not `disabled`: that drops a focused button's focus to <body>.
                    // submittingRef blocks the resubmit instead.
                    aria-disabled={status === 'submitting'}
                    className="inline-flex w-full items-center justify-center rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity duration-150 hover:opacity-80 aria-disabled:opacity-50 forced-colors:border"
                >
                    {status === 'submitting' ? 'Sending…' : 'Send message'}
                </button>
            </div>
        </form>
    );
}
