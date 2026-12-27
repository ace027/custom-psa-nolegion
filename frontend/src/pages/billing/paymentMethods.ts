export const methodLabel = (m: string) => (m === "ach" ? "ACH" : m.charAt(0).toUpperCase() + m.slice(1));
