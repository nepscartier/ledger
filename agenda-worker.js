/**
 * Agenda backend worker.
 * Deploy this on Cloudflare Workers (free tier).
 * It holds your Google refresh token server-side and hands your
 * webpage a fresh list of calendar events on request — no login
 * popups, no expiring sessions on the frontend.
 *
 * Required environment variables (set in Cloudflare dashboard,
 * Worker -> Settings -> Variables and Secrets):
 *   CLIENT_ID       - your Google OAuth Client ID
 *   CLIENT_SECRET   - your Google OAuth Client Secret
 *   REFRESH_TOKEN   - obtained once via OAuth Playground (see setup guide)
 *   SHARED_KEY      - any random string you make up; protects this endpoint
 *   ALLOWED_ORIGIN  - your GitHub Pages URL, e.g. https://yourname.github.io
 *   CALENDAR_IDS    - optional. Comma-separated list of calendar IDs to sync.
 *                      Defaults to "primary" (your main calendar) if unset.
 *                      Find other IDs by visiting /calendars?key=YOUR_KEY,
 *                      or in Google Calendar -> Settings -> [calendar name]
 *                      -> "Integrate calendar" -> Calendar ID.
 */

async function getAccessToken(env) {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.CLIENT_ID,
      client_secret: env.CLIENT_SECRET,
      refresh_token: env.REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  return tokenRes.json();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const key = url.searchParams.get('key');
    if (!env.SHARED_KEY || key !== env.SHARED_KEY) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Lists your calendars and their IDs, so you can fill in CALENDAR_IDS.
    if (url.pathname === '/calendars') {
      try {
        const tokenData = await getAccessToken(env);
        if (!tokenData.access_token) {
          return new Response(
            JSON.stringify({ error: 'token_refresh_failed', detail: tokenData }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        const listRes = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        const listData = await listRes.json();
        const simplified = (listData.items || []).map(c => ({ id: c.id, summary: c.summary, primary: !!c.primary }));
        return new Response(JSON.stringify({ calendars: simplified }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: 'server_error', detail: String(err) }), {
          status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    if (url.pathname !== '/events') {
      return new Response('Not found', { status: 404, headers: corsHeaders });
    }

    try {
      const tokenData = await getAccessToken(env);

      if (!tokenData.access_token) {
        return new Response(
          JSON.stringify({ error: 'token_refresh_failed', detail: tokenData }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const now = new Date();
      const timeMin = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
      const timeMax = new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString();

      const calendarIds = (env.CALENDAR_IDS || 'primary')
        .split(',')
        .map(id => id.trim())
        .filter(Boolean);

      const results = await Promise.all(calendarIds.map(async (calId) => {
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events?singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&maxResults=250`,
          { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
        );
        const data = await res.json();
        if (data.error) return { calendarId: calId, error: data.error, items: [] };
        return { calendarId: calId, items: (data.items || []).map(ev => ({ ...ev, calendarId: calId })) };
      }));

      const items = results.flatMap(r => r.items);
      const errors = results.filter(r => r.error).map(r => ({ calendarId: r.calendarId, error: r.error }));

      return new Response(JSON.stringify({ items, errors, _debug_calendarIds: calendarIds }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: 'server_error', detail: String(err) }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  },
};

