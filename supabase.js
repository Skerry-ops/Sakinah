const SUPABASE_URL = "https://jvuzftxkeqojxnzlpyxk.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fLL5V25WHjIW4IrXUUw-bQ_OKCXPcvM";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);