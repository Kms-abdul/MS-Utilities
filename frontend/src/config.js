// The API is served by the same computer as the Vite frontend. Using the
// browser hostname keeps localhost and LAN access working without edits.
export const API_BASE_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`
