import SwipeDeck from "./components/SwipeDeck.jsx";
import { DEFAULT_CARDS } from "./deck/cards.js";

export default function App() {
    return <SwipeDeck cards={DEFAULT_CARDS} />;
}
