// Production is served by Express on the same origin as the API.
export const authUrl = import.meta.env.PROD
  ? "/api/auth"
  : import.meta.env.VITE_API_URL || "http://localhost:5000/api/auth";
