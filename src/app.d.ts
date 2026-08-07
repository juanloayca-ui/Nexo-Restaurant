/// <reference types="@cloudflare/workers-types" />

// =====================================================================
// Tipado de la plataforma Cloudflare dentro de SvelteKit.
// El binding se llama DB y esta declarado en wrangler.toml.
// Se accede siempre como platform.env.DB desde +server.ts.
// =====================================================================

declare global {
	namespace App {
	interface Platform {
			env: { DB: D1Database; FOTOS: R2Bucket };
		}
	}
}

export {};
