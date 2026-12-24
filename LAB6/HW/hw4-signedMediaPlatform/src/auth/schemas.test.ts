import { describe, expect, it } from "vitest";
import { CredentialsSchema, RegistrationSchema, parseForm } from "./schemas";

describe("Zod credential schemas", () => {
    it("accepts and normalizes valid credentials", () => {
        expect(CredentialsSchema.parse({ email: " A@B.CO ", password: "x" })).toEqual({ email: "a@b.co", password: "x" });
    });

    it("rejects unknown keys (strict payloads)", () => {
        expect(CredentialsSchema.safeParse({ email: "a@b.co", password: "x", role: "admin" }).success).toBe(false);
    });

    it("rejects non-string payloads instead of coercing them", () => {
        expect(CredentialsSchema.safeParse({ email: 42, password: null }).success).toBe(false);
        expect(CredentialsSchema.safeParse(null).success).toBe(false);
    });

    it("enforces registration password strength and confirmation", () => {
        const base = { displayName: "Ana", email: "a@b.co", password: "abc12345", confirmPassword: "abc12345" };
        expect(RegistrationSchema.safeParse(base).success).toBe(true);
        expect(RegistrationSchema.safeParse({ ...base, password: "12345678", confirmPassword: "12345678" }).success).toBe(false);
        expect(RegistrationSchema.safeParse({ ...base, password: "abc1", confirmPassword: "abc1" }).success).toBe(false);
        expect(RegistrationSchema.safeParse({ ...base, confirmPassword: "abc12346" }).success).toBe(false);
        expect(RegistrationSchema.safeParse({ ...base, displayName: " " }).success).toBe(false);
    });

    it("parseForm reports the first message per field", () => {
        const result = parseForm(RegistrationSchema, { displayName: "", email: "x", password: "", confirmPassword: "" });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.errors.displayName).toBe("Use at least 2 characters");
            expect(result.errors.email).toBe("Enter a valid email address");
            expect(result.errors.password).toBe("Use at least 8 characters");
        }
    });
});
