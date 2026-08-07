<script lang="ts">
	// =================================================================
	// Boton — el unico boton del celular. Cumple el minimo tactil de
	// --toque-minimo (48px) porque el mesero lo toca con el pulgar, de
	// pie y apurado.
	//
	// CONTRATO seccion 8.11: los botones que no se pueden deshacer
	// ("Cobrar y cerrar mesa", "Liberar mesa", "Anular plato") piden una
	// confirmacion de UN toque. Eso vive aqui, no repartido por las
	// paginas: asi ninguna accion irreversible se queda sin red.
	// =================================================================
	import { onDestroy, type Snippet } from 'svelte';

	type Variante = 'primario' | 'secundario' | 'peligro' | 'exito' | 'fantasma';
	type Tamano = 'chico' | 'normal' | 'grande';

	interface Props {
		variante?: Variante;
		tamano?: Tamano;
		/** Ocupa todo el ancho disponible. */
		ancho?: boolean;
		deshabilitado?: boolean;
		/** Texto de aviso para acciones sin vuelta atras. null = sin confirmacion. */
		confirmar?: string | null;
		ontocar?: () => void;
		/** Nombre para lectores de pantalla si el contenido es solo un simbolo. */
		etiqueta?: string;
		children: Snippet;
	}

	let {
		variante = 'secundario',
		tamano = 'normal',
		ancho = false,
		deshabilitado = false,
		confirmar = null,
		ontocar,
		etiqueta,
		children
	}: Props = $props();

	/** Segundos que aguanta la pregunta antes de volver sola a su sitio. */
	const ESPERA_CONFIRMACION_MS = 4000;

	/**
	 * Tiempo MINIMO entre la pregunta y la respuesta.
	 *
	 * Sin esto la confirmacion no confirmaba nada: base.css pone
	 * touch-action: manipulation (quita el retardo de 300 ms de Android), asi
	 * que dos toques rapidos —el reflejo exacto de cuando uno cree que el
	 * boton "no respondio"— cobraban y cerraban la mesa sin vuelta atras.
	 * 400 ms es mas de lo que dura un doble toque reflejo y menos de lo que
	 * tarda en leerse "¿Cobro y cierro?", asi que no estorba a nadie.
	 */
	const MINIMO_ENTRE_TOQUES_MS = 400;

	let esperandoConfirmacion = $state(false);
	let temporizador: ReturnType<typeof setTimeout> | null = null;
	let preguntadoEn = 0;

	function limpiar(): void {
		if (temporizador !== null) {
			clearTimeout(temporizador);
			temporizador = null;
		}
	}

	function manejarToque(): void {
		if (deshabilitado) return;

		if (confirmar && !esperandoConfirmacion) {
			esperandoConfirmacion = true;
			preguntadoEn = Date.now();
			limpiar();
			temporizador = setTimeout(() => {
				temporizador = null;
				esperandoConfirmacion = false;
			}, ESPERA_CONFIRMACION_MS);
			return;
		}

		// Segundo toque demasiado rapido: fue un doble toque, no una lectura.
		// Se ignora y la pregunta sigue en pantalla esperando de verdad.
		if (esperandoConfirmacion && Date.now() - preguntadoEn < MINIMO_ENTRE_TOQUES_MS) return;

		limpiar();
		esperandoConfirmacion = false;
		ontocar?.();
	}

	onDestroy(limpiar);
</script>

<button
	type="button"
	class="boton"
	class:primario={variante === 'primario'}
	class:secundario={variante === 'secundario'}
	class:peligro={variante === 'peligro' || esperandoConfirmacion}
	class:exito={variante === 'exito'}
	class:fantasma={variante === 'fantasma'}
	class:chico={tamano === 'chico'}
	class:grande={tamano === 'grande'}
	class:ancho
	class:preguntando={esperandoConfirmacion}
	aria-label={etiqueta}
	disabled={deshabilitado}
	onclick={manejarToque}
>
	{#if esperandoConfirmacion && confirmar}
		{confirmar}
	{:else}
		{@render children()}
	{/if}
</button>

<style>
	.boton {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--esp-2);
		min-height: var(--toque-minimo);
		min-width: var(--toque-minimo);
		height: var(--alto-boton);
		padding: 0 var(--esp-4);
		border-radius: var(--radio-md);
		border: 2px solid transparent;
		background-color: var(--color-superficie);
		color: var(--color-texto);
		font-size: var(--txt-base);
		font-weight: var(--peso-medio);
		line-height: 1.1;
		text-align: center;
		transition:
			background-color var(--transicion),
			color var(--transicion),
			border-color var(--transicion);
	}

	.chico {
		height: var(--toque-minimo);
		padding: 0 var(--esp-3);
		font-size: var(--txt-sm);
	}

	.grande {
		height: var(--alto-boton-grande);
		font-size: var(--txt-lg);
		font-weight: var(--peso-fuerte);
	}

	.ancho {
		width: 100%;
	}

	.primario {
		background-color: var(--color-primario);
		color: var(--color-texto-inverso);
	}
	.primario:active:not(:disabled) {
		background-color: var(--color-primario-fuerte);
	}

	.secundario {
		background-color: var(--color-superficie);
		border-color: var(--color-borde);
		color: var(--color-texto);
	}
	.secundario:active:not(:disabled) {
		background-color: var(--color-superficie-2);
	}

	.exito {
		background-color: var(--color-exito);
		color: var(--color-texto-inverso);
	}

	.peligro {
		background-color: var(--color-peligro-suave);
		border-color: var(--color-peligro);
		color: var(--color-peligro);
		font-weight: var(--peso-fuerte);
	}

	/* Discreto, pero SE TIENE QUE VER QUE ES UN BOTON. Sin fondo ni borde,
	   a pleno sol "Pidieron la cuenta" y "Liberar mesa" se leían como texto
	   suelto, y las dos cambian el estado de la mesa. */
	.fantasma {
		background-color: var(--color-superficie);
		border-color: var(--color-borde);
		border-style: dashed;
		color: var(--color-texto-suave);
		font-weight: var(--peso-medio);
	}
	.fantasma:active:not(:disabled) {
		background-color: var(--color-superficie-2);
	}

	.preguntando {
		/* La pregunta se lee de un golpe: sin animacion, solo contraste. */
		background-color: var(--color-peligro);
		border-color: var(--color-peligro);
		color: var(--color-texto-inverso);
	}

	.boton:disabled {
		opacity: 0.45;
	}
</style>
