export const AUTH_PROVIDER = import.meta.env.VITE_AUTH_PROVIDER;

// only works with supabase currently for public instance
export const PUBLIC_ACCOUNT_EMAIL = import.meta.env.VITE_PUBLIC_ACCOUNT_EMAIL;
export const PUBLIC_ACCOUNT_PW = import.meta.env.VITE_PUBLIC_ACCOUNT_PW;

export const HIDE_DNA_BUILDER =
  import.meta.env.VITE_HIDE_DNA_BUILDER === "true";

export const NO_UNIPROT_QUERY =
  import.meta.env.VITE_NO_UNIPROT_QUERY === "true";

export const HIDE_BALANCE = import.meta.env.VITE_HIDE_BALANCE === "true";
export const SUBMISSION_NOTE = import.meta.env.VITE_SUBMISSION_NOTE;