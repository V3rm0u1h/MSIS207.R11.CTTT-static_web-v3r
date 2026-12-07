import { AppProvider, useAppState } from "./context/AppProvider";

function Dashboard() {
    const { theme, activeTab } = useAppState();

    return (
        <main data-theme={theme}>
            <header>
                <h1>#JusticeForHimassTanVuu</h1>
                <p>Evidence Dashboard</p>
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
