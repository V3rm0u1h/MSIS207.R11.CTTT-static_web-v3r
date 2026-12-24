/** Maps Firebase Auth error codes to messages that are safe to show. */
const MESSAGES: Record<string, string> = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/user-not-found": "Email or password is incorrect.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/email-already-in-use": "An account with this email already exists.",
    "auth/weak-password": "Choose a stronger password.",
    "auth/too-many-requests": "Too many attempts. Try again in a few minutes.",
    "auth/network-request-failed": "Network error. Check your connection and try again."
};

export function describeAuthError(error: unknown): string {
    if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
        return MESSAGES[error.code] ?? "Sign-in failed. Please try again.";
    }
    if (error instanceof Error && error.message.startsWith("Sign-in is not configured")) return error.message;
    return "Sign-in failed. Please try again.";
}
