import { useAppState } from "../context/AppProvider";

// Shared dashboard shell. The theme root reads centralized state and renders
// data-theme declaratively; nothing writes to document/body.
export default function PeopleLayout({ title, subtitle, actions, children }) {
    const { theme } = useAppState();

    return (
        <div className="app-shell" data-theme={theme}>
            <header className="app-header">
                <hgroup className="app-header__titles">
                    <h1>{title}</h1>
                    {subtitle && <p>{subtitle}</p>}
                </hgroup>
                {actions}
            </header>
            <main className="app-main">{children}</main>
        </div>
    );
}
