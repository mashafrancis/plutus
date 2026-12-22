/**
 * Plutus Placeholder Worker
 * 
 * This is a temporary stub for Workers Builds CI integration.
 * The actual API Worker is in apps/api and deployed separately.
 * 
 * Phase 1: Foundation setup
 * Phase 2+: Full API deployment via apps/api/wrangler.toml
 */
export default {
  async fetch(request, _env, _ctx) {
    const url = new URL(request.url);
    
    // Health check
    if (url.pathname === '/health' || url.pathname === '/api/health') {
      return new Response(JSON.stringify({
        status: 'ok',
        message: 'Plutus API stub - Phase 1 Foundation',
        note: 'Full API deployment pending Phase 2 configuration'
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    // Redirect to Vercel-hosted SPA for all other routes
    return Response.redirect('https://plutus.vercel.app' + url.pathname, 302);
  }
};
