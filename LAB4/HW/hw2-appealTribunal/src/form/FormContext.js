import { createContext, useContext } from "react";

// 1. Context initialization (slide 24, FormContext.js)
export const FormContext = createContext(null);

// 3. Custom hook abstraction — with a guard: a field rendered outside
// <SimpleForm> fails loudly instead of reading `values` of null.
export function useFormContext() {
    const context = useContext(FormContext);
    if (context === null) {
        throw new Error("useFormContext must be used inside <SimpleForm>");
    }
    return context;
}
