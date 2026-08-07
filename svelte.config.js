import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	// vitePreprocess habilita <script lang="ts"> dentro de los .svelte.
	preprocess: vitePreprocess(),

	kit: {
		// Despliegue en Cloudflare Pages con base D1.
		adapter: adapter({
			routes: {
				include: ['/*'],
				// Los archivos de /static se sirven como estaticos, no pasan por el worker.
				exclude: ['<all>']
			}
		}),

		// El alias $lib apunta a src/lib (ver mapa de archivos del CONTRATO, seccion 6).
		alias: {
			$lib: 'src/lib'
		},

		version: {
			// La tele de la cocina se queda encendida meses sin que nadie la
			// toque. Sin esta comprobacion se quedaria con el paquete viejo
			// para siempre despues de un despliegue, y la unica forma de
			// actualizarla seria subir a apagarla y encenderla.
			//
			// Con esto, SvelteKit consulta /_app/version.json cada 15 minutos
			// y marca `updated`; /cocina lo mira y se recarga sola. Las
			// pantallas del mesero NO se recargan: se navega entre ellas todo
			// el tiempo y ahi el paquete nuevo entra solo.
			pollInterval: 900_000
		}
	}
};

export default config;
