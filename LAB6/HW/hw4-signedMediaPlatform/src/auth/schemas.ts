import { z } from "zod";

/**
 * Strict TypeScript interfaces paired with Zod runtime schemas (0.1).
 * The interfaces are written out (not only inferred) so the public contract is
 * readable; the `satisfies` checks below make the compiler prove that each
 * schema's output matches its interface exactly.
 */
export interface Credentials {
    email: string;
    password: string;
}

export interface Registration extends Credentials {
    displayName: string;
    confirmPassword: string;
}

const email = z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid email address" }));
const password = z.string().min(8, { error: "Use at least 8 characters" }).max(128, { error: "Use at most 128 characters" });

export const CredentialsSchema = z.strictObject({
    email,
    password: z.string().min(1, { error: "Enter your password" })
});

export const RegistrationSchema = z
    .strictObject({
        displayName: z.string().trim().min(2, { error: "Use at least 2 characters" }).max(40, { error: "Use at most 40 characters" }),
        email,
        password: password.regex(/[A-Za-z]/, { error: "Include at least one letter" }).regex(/\d/, { error: "Include at least one number" }),
        confirmPassword: z.string()
    })
    .refine((v) => v.password === v.confirmPassword, { error: "Passwords do not match", path: ["confirmPassword"] });

// Compile-time proof that schema output and interface agree (both directions).
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const credentialsMatch: Exact<z.output<typeof CredentialsSchema>, Credentials> = true;
export const registrationMatch: Exact<z.output<typeof RegistrationSchema>, Registration> = true;

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** Validates raw form input; returns typed data or the first error per field. */
export function parseForm<T>(schema: z.ZodType<T>, input: unknown): { ok: true; data: T } | { ok: false; errors: FieldErrors<T> } {
    const result = schema.safeParse(input);
    if (result.success) return { ok: true, data: result.data };
    const errors: FieldErrors<T> = {};
    for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof T | undefined;
        if (key !== undefined && errors[key] === undefined) errors[key] = issue.message;
    }
    return { ok: false, errors };
}
