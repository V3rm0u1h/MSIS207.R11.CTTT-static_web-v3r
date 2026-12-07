import { AppProvider, useAppState } from "./context/AppProvider";
import ThemeToggle from "./components/ThemeToggle";

function Dashboard() {
    const { theme, activeTab } = useAppState();

    // Theme is derived from centralized state and rendered declaratively.
    return (
        <main className="app-shell" data-theme={theme}>
            <header>
                <h1>#JusticeForHimassTanVuu</h1>
                <p>Evidence Dashboard</p>
                <ThemeToggle />
            </header>
            <section aria-label="Application state">
                <p>Theme: {theme}</p>
                <p>Active tab: {activeTab}</p>
            </section>
        </main>
    );
}

export default function App() {
    return (
        <AppProvider>
            <Dashboard />
        </AppProvider>
    );
}
