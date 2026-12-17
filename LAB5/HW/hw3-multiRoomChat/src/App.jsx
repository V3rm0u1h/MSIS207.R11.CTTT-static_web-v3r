import { AuthProvider } from "./context/AuthProvider";
import { AppStoreProvider } from "./context/AppStore";
import AuthButton from "./components/AuthButton";
import ChatWorkspace from "./components/ChatWorkspace";

export default function App() {
    return (
        <AuthProvider>
            <AppStoreProvider>
                <header className="app-header">
                    <h1>Live rooms</h1>
                    <AuthButton />
                </header>
                <main className="app-main">
                    <ChatWorkspace />
                </main>
            </AppStoreProvider>
        </AuthProvider>
    );
}
