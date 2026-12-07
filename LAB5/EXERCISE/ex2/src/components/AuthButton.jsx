import { useAuth } from "../context/AuthProvider";

export default function AuthButton() {
    const { user, status, error, signIn, signOut } = useAuth();

    if (status === "unconfigured") return null;

    return (
        <section className="auth" aria-label="Account">
            {status === "signed-in" ? (
                <>
                    <span className="auth__name">{user.name}</span>
                    <button type="button" className="auth-button" onClick={signOut}>
                        Sign out
                    </button>
                </>
            ) : (
                <button type="button" className="auth-button" onClick={signIn} disabled={status === "loading"}>
                    Sign in with Google
                </button>
            )}
            {error && <p className="auth__error" role="alert">{error}</p>}
        </section>
    );
}
