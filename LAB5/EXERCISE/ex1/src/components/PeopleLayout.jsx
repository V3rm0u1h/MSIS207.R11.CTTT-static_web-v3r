import { useAppState } from "../context/AppProvider";

// Shared dashboard shell. The theme root reads centralized state and renders
// data-theme declaratively; nothing writes to document/body.
// `immersive` lets full-viewport content (Reels) sit under an overlaid header.
export default function PeopleLayout({ title, subtitle, actions, immersive = false, children }) {
    const { theme } = useAppState();
    const shellClass = immersive ? "app-shell app-shell--immersive" : "app-shell";

    return (
        <div className={shellClass} data-theme={theme}>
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
