import { z } from "zod";

export const CreatePostSchema = z.strictObject({
    caption: z.string().trim().min(1, { error: "Caption is required" }).max(500, { error: "Caption is too long" }),
    sourceUrl: z
        .string()
        .trim()
        .max(500)
        .optional()
        .transform((v) => (v ? v : undefined))
        .pipe(z.url({ protocol: /^https?$/, error: "Source must be an http(s) URL" }).optional()),
    mediaPublicId: z.string().max(200).optional(),
    // Client-generated idempotency key: a retried or optimistic submit with the
    // same key returns the post already created instead of a duplicate.
    clientId: z.uuid({ error: "clientId must be a UUID" }).optional()
});

export const ListQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    author: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional()
});

export class HttpError extends Error {
    constructor(status, message, details) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

export function parseOrThrow(schema, input) {
    const result = schema.safeParse(input);
    if (result.success) return result.data;
    const details = Object.fromEntries(result.error.issues.map((i) => [String(i.path[0] ?? "body"), i.message]));
    throw new HttpError(400, "Validation failed", details);
}
