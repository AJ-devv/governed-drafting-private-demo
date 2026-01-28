// src/supabaseClient.js
import { createClient } from "@supabase/supabase-js";
import { ENV } from "./env";

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || ENV.SUPABASE_URL;

const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || ENV.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing Supabase configuration");
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
