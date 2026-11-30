const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabasePublishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const isProduction = process.env.VERCEL_ENV === 'production';
  const configuredTurnstileKey = (process.env.TURNSTILE_SITE_KEY || '').trim();
  const turnstileSiteKey = configuredTurnstileKey || (isProduction ? '' : TURNSTILE_TEST_SITE_KEY);

  if (!supabaseUrl || !supabasePublishableKey || !turnstileSiteKey) {
    return res.status(500).json({ error: 'Configuración incompleta en el servidor' });
  }

  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    supabaseUrl,
    supabasePublishableKey,
    turnstileSiteKey,
  });
}
