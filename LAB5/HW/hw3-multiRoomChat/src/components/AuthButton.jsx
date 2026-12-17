import { useAuth } from "../context/AuthProvider";

export default function AuthButton() {
    const { user, status, error, signIn, signOut } = useAuth();
    if (status === "unconfigured") return <p className="auth__note">Sign-in unavailable (Firebase not configured).</p>;
    return (
        <p className="auth">
            {status === "signed-in" ? (
                <>
                    <span className="auth__name">Signed in as {user.name}</span>
                    <button type="button" className="button" onClick={signOut}>Sign out</button>
                </>
            ) : (
                <button type="button" className="button button--primary" onClick={signIn} disabled={status === "loading"}>
                    Sign in with Google
                </button>
            )}
            {error && <span role="alert" className="auth__error">{error}</span>}
        </p>
    );
}
