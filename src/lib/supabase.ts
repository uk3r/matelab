import { createClient } from '@supabase/supabase-js'

// Public client values: the URL and publishable key are meant to ship in the page.
// What each user can read or write is enforced by Row Level Security (supabase/schema.sql).
const SUPABASE_URL = 'https://carnvnoyujylngtoxduq.supabase.co'
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_7mcVPAV-_KrXuzjnKpo2Gw_ozwg0EEd'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  // Implicit flow: the emailed sign-in link works even when opened in a different browser.
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
})
