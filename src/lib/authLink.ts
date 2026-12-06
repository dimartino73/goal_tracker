// Supabase skickar tillbaka användaren till appen med sessionen i URL-hashen
// (#access_token=...&refresh_token=...&type=recovery|magiclink) eller ett fel
// (#error_description=...). Klienten har detectSessionInUrl av (hashen är appens router),
// så vi läser den själva, en gång, innan routern hinner tolka den.
const params = new URLSearchParams(location.hash.replace(/^#/, ""));

export const authLink = {
  accessToken: params.get("access_token"),
  refreshToken: params.get("refresh_token"),
  type: params.get("type"),
  error: params.get("error_description"),
};

export const hasAuthLink = Boolean(authLink.accessToken || authLink.error);

if (hasAuthLink) history.replaceState(null, "", location.pathname + location.search + "#/");
