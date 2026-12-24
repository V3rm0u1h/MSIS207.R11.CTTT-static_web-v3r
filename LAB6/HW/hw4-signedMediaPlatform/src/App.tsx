import { useState } from "react";
import { AuthDialog, type AuthMode } from "./auth/AuthDialog";
import { useAuth } from "./auth/AuthProvider";
import { signOutUser } from "./lib/firebase";
import { EvidenceUploadForm } from "./feed/EvidenceUploadForm";
import { PostStream } from "./feed/PostStream";
import { useEvidenceFeed } from "./feed/useEvidenceFeed";
import { StoriesStrip } from "./stories/StoriesStrip";

export function App() {
    const { status, user } = useAuth();
    const [dialogMode, setDialogMode] = useState<AuthMode>("sign-in");
    const [dialogOpen, setDialogOpen] = useState(false);
    const feed = useEvidenceFeed();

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
                <StoriesStrip />
                <section aria-labelledby="feed-title">
                    <h2 id="feed-title">Evidence feed</h2>
                    {user ? (
                        <EvidenceUploadForm
                            authorName={user.displayName}
                            onPending={feed.addPending}
                            onPosted={feed.applyDelta}
                            onRollback={feed.rollbackPending}
                        />
                    ) : (
                        <p>Sign in to post and verify evidence.</p>
                    )}
                    <PostStream
                        posts={feed.posts}
                        pending={feed.pending}
                        status={feed.status}
                        viewerUid={user?.uid ?? null}
                        onUpdated={feed.applyDelta}
                        onRequireSignIn={() => openDialog("sign-in")}
                    />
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
