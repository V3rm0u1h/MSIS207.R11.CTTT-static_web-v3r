import { useState } from "react";
import { AuthDialog, type AuthMode } from "./auth/AuthDialog";
import { useAuth } from "./auth/AuthProvider";
import { signOutUser } from "./lib/firebase";

export function App() {
    const { status, user } = useAuth();
    const [dialogMode, setDialogMode] = useState<AuthMode>("sign-in");
    const [dialogOpen, setDialogOpen] = useState(false);

    function openDialog(mode: AuthMode) {
        setDialogMode(mode);
        setDialogOpen(true);
    }

    return (
        <>
            <header className="app-header">
                <h1>#JUSTICEFORHIMASSTANVUU</h1>
                <nav aria-label="Account">
                    {status === "loading" ? (
                        <p role="status">Checking session…</p>
                    ) : user ? (
                        <p className="session">
                            Signed in as <strong>{user.displayName}</strong>{" "}
                            <button type="button" onClick={() => void signOutUser()}>Sign out</button>
                        </p>
                    ) : (
                        <p className="session">
                            <button type="button" onClick={() => openDialog("sign-in")}>Sign in</button>{" "}
                            <button type="button" onClick={() => openDialog("register")}>Create account</button>
                        </p>
                    )}
                </nav>
            </header>
            <main id="main">
                <section aria-labelledby="feed-title">
                    <h2 id="feed-title">Evidence feed</h2>
                    <p>{user ? `Welcome back, ${user.displayName}.` : "Sign in to post and verify evidence."}</p>
                </section>
            </main>
            <AuthDialog
                open={dialogOpen}
                mode={dialogMode}
                onModeChange={setDialogMode}
                onClose={() => setDialogOpen(false)}
            />
        </>
    );
}
