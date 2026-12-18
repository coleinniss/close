// Settings for the Supabase project behind Close.
// The anon key is public by design: Supabase's row-level security rules
// decide what each logged-in person can read or change.
export const SUPABASE_URL = "https://xqzotstdieuszruugish.supabase.co";
export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhxem90c3RkaWV1c3pydXVnaXNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczMTcwNTksImV4cCI6MjExMjg5MzA1OX0.OMyfCKrRqY5R3ysV-Us9qbJ4TNfcCR5pT6f-LyCbC8M";

// How often the app checks for new hearts, notes and answers.
export const FEED_POLL_MS = 15000;

// Longest voice note, in milliseconds.
export const MAX_VOICE_MS = 30000;
