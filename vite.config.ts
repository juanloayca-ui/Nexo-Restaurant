import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// =====================================================================
// PUNTO CRITICO: el navegador de la smart TV de la cocina va varias
// versiones atras de Chromium. Si el paquete que le mandamos usa
// sintaxis moderna (?. ?? campos privados de clase, etc.) la tele no
// muestra un error: muestra una PANTALLA EN BLANCO, y en la cocina
// nadie va a poder diagnosticarlo.
//
// Por eso todo se transpila a es2018 (Chrome 63+) y el CSS se minifica
// apuntando a chrome61, para que Vite no comprima los colores a
// sintaxis nueva del tipo rgb(0 0 0 / 50%) o #RRGGBBAA.
//
// Si algun dia se sube este objetivo, hay que probar en la tele REAL
// antes de desplegar.
// =====================================================================
const OBJETIVO_NAVEGADOR = 'es2018';
const OBJETIVO_CSS = 'chrome61';

export default defineConfig({
	plugins: [sveltekit()],

	build: {
		target: OBJETIVO_NAVEGADOR,
		cssTarget: OBJETIVO_CSS,
		// La tele se queda abierta horas: sin sourcemaps el paquete pesa menos
		// y no se filtra el codigo fuente en la URL publica.
		sourcemap: false
	},

	// Mismo objetivo para el pre-empaquetado de dependencias del servidor de
	// desarrollo. Vite 8 usa Rolldown, no esbuild: la opcion antigua
	// optimizeDeps.esbuildOptions esta deprecada y avisa por consola.
	optimizeDeps: {
		rolldownOptions: {
			transform: {
				target: OBJETIVO_NAVEGADOR
			}
		}
	},

	server: {
		// Permite abrir el servidor de desarrollo desde el celular en la
		// misma red wifi: npm run dev -- --host
		port: 5173,
		strictPort: false
	}
});
