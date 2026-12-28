// Toggle public pricing tables and cooperative billing UI.
// Set VITE_SHOW_PRICING_PLANS=true in the environment to re-enable later
// without modifying any backend billing logic or Super Admin plan management.
export const SHOW_PUBLIC_PRICING_PLANS = import.meta.env.VITE_SHOW_PRICING_PLANS === 'true';
