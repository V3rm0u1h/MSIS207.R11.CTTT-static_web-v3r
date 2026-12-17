import { memo } from "react";
import { PLAYER_TAGS, STAGES } from "../context/appReducer";

// Two groups of toggle buttons. Each group is a <fieldset> with a <legend>,
// and the selected option is announced through aria-pressed.
function FilterGroup({ legend, options, selected, onSelect }) {
    return (
        <fieldset className="filter-bar__group">
            <legend>{legend}</legend>
            <ul className="filter-bar__options">
                {options.map((option) => (
                    <li key={option.value ?? "all"}>
                        <button
                            type="button"
                            className="filter-bar__button"
                            aria-pressed={selected === option.value}
                            onClick={() => onSelect(option.value)}
                        >
                            {option.label}
                        </button>
                    </li>
                ))}
            </ul>
        </fieldset>
    );
}

const PLAYER_OPTIONS = [{ value: null, label: "All players" }, ...PLAYER_TAGS.map((tag) => ({ value: tag, label: tag }))];
const STAGE_OPTIONS = [{ value: null, label: "All days" }, ...STAGES.map((s) => ({ value: s.id, label: s.label }))];

function FilterBar({ filterTag, filterStage, onChange }) {
    if (typeof onChange !== "function") throw new TypeError("FilterBar needs an onChange function");
    return (
        <search className="filter-bar" aria-label="Filter evidence">
            <FilterGroup legend="Player" options={PLAYER_OPTIONS} selected={filterTag} onSelect={(v) => onChange({ filterTag: v })} />
            <FilterGroup legend="Tournament stage" options={STAGE_OPTIONS} selected={filterStage} onSelect={(v) => onChange({ filterStage: v })} />
        </search>
    );
}

export default memo(FilterBar);
