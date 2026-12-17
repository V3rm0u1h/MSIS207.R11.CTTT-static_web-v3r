import { assertDossier } from "../data/dossiers.js";
import InputField from "../form/InputField.jsx";
import SimpleForm from "../form/SimpleForm.jsx";
import { useFormContext } from "../form/FormContext.js";
import { all, equalsValue, httpsUrl, isEmail, matches, maxLength, minLength } from "../form/validators.js";

/** Validation schema for one dossier's appeal (the match id must be the case's). */
export function appealSchema(player) {
    return {
        appellant: { label: "Your name or handle", required: true, validate: all(minLength(2), maxLength(40)) },
        email: { label: "Contact email", required: true, validate: isEmail() },
        matchId: {
            label: "Match ID",
            required: true,
            validate: all(
                matches(/^PVS-R\d+-M\d{2}$/, "Use the format PVS-R3-M07"),
                equalsValue(player.matchId, `This case concerns match ${player.matchId}`)
            )
        },
        evidenceUrl: { label: "Evidence link", validate: httpsUrl() },
        statement: { label: "Appeal statement", required: true, validate: all(minLength(30), maxLength(1000)) }
    };
}

export const EMPTY_APPEAL = Object.freeze({ appellant: "", email: "", matchId: "", evidenceUrl: "", statement: "" });

/**
 * The appeal form for one dossier. `onSubmit(snapshot)` gets the validated
 * values (a frozen copy); it may be async.
 */
export default function AppealForm({ player, onSubmit }) {
    const dossier = assertDossier(player);
    return (
        <SimpleForm
            schema={appealSchema(dossier)}
            initialValues={EMPTY_APPEAL}
            onSubmit={onSubmit}
            className="appeal-form"
            aria-labelledby="appeal-form-heading"
        >
            <h3 id="appeal-form-heading">File an appeal for {dossier.handle}</h3>
            <InputField name="appellant" label="Your name or handle" required autoComplete="nickname" maxLength={40} />
            <InputField name="email" label="Contact email" type="email" required autoComplete="email" />
            <InputField name="matchId" label="Match ID" required hint={`Case ${dossier.caseNumber} concerns ${dossier.matchId}.`} />
            <InputField name="evidenceUrl" label="Evidence link" type="url" inputMode="url" hint="Optional: an https:// link to a replay or clip." />
            <InputField name="statement" label="Appeal statement" as="textarea" rows={5} required hint="30 to 1000 characters." />
            <SubmitButton />
        </SimpleForm>
    );
}

function SubmitButton() {
    const { submitting } = useFormContext();
    return (
        <p className="appeal-form__actions">
            <button type="submit" aria-disabled={submitting ? "true" : undefined}>
                {submitting ? "Submitting…" : "Submit appeal"}
            </button>
        </p>
    );
}
