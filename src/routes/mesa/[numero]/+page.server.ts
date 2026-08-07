// =====================================================================
// Carga inicial de la PANTALLA 2 (mesa abierta) desde el servidor.
//
// Trae dos cosas en paralelo:
//   - /api/mesa/[numero]  (CONTRATO 3.2) -> lo ya pedido y los borradores
//   - /api/carta          (CONTRATO 3.14) -> las tres cartas y la sugerencia
//
// Asi el mesero toca una mesa y ve la carta al toque, sin esperar dos
// viajes desde el celular. Despues el navegador sondea por su cuenta.
//
// Un numero de mesa invalido NO lanza un error de SvelteKit: la pagina
// de error por defecto del framework esta en ingles y el CONTRATO
// (regla 0.4) prohibe ingles visible. Se devuelve valido: false y la
// pantalla muestra un aviso en espanol con la vuelta al salon.
// =====================================================================
import type {
	Carta,
	CartaId,
	DatosCarta,
	DatosMesa,
	MesaDetalleDTO,
	Respuesta,
	SugerenciaCarta
} from '$lib/tipos';
import type { PageServerLoad } from './$types';

const MESA_MINIMA = 1;
const MESA_MAXIMA = 11;

export const load: PageServerLoad = async ({ params, fetch, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });

	const numero = Number(params.numero);
	const valido = Number.isInteger(numero) && numero >= MESA_MINIMA && numero <= MESA_MAXIMA;

	let mesa: MesaDetalleDTO | null = null;
	let cartas: Record<CartaId, Carta> | null = null;
	let sugerencia: SugerenciaCarta | null = null;
	let ahora_ms = Date.now();
	let fallo: string | null = null;

	if (valido) {
		try {
			const [respuestaMesa, respuestaCarta] = await Promise.all([
				fetch(`/api/mesa/${numero}`),
				fetch('/api/carta')
			]);

			const sobreMesa = (await respuestaMesa.json()) as Respuesta<DatosMesa>;
			const sobreCarta = (await respuestaCarta.json()) as Respuesta<DatosCarta>;

			ahora_ms = sobreMesa.ahora_ms;

			if (sobreMesa.ok) {
				mesa = sobreMesa.datos.mesa;
			} else {
				fallo = sobreMesa.error.mensaje;
			}

			if (sobreCarta.ok) {
				cartas = sobreCarta.datos.cartas;
				sugerencia = sobreCarta.datos.sugerencia;
			} else if (fallo === null) {
				fallo = sobreCarta.error.mensaje;
			}
		} catch {
			fallo = 'No pude cargar la mesa. Revisa la señal y vuelve a intentar.';
		}
	}

	return { numero, valido, mesa, cartas, sugerencia, ahora_ms, fallo };
};
