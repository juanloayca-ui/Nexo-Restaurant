<script lang="ts">
	// =================================================================
	// BotonesNotas — las notas de siempre, en botones, para no tipear.
	//
	// CONTRATO seccion 8.4: la descripcion del plato lleva los botones de
	// NOTAS_FRECUENTES y ademas un campo libre (ese campo vive en
	// HojaEditarItem, no aqui).
	//
	// La nota es UN texto solo, porque asi viaja a la base (items.nota).
	// Los botones prenden y apagan su frase dentro de ese texto,
	// separandolas con coma. Lo que el mesero escribio a mano no se toca.
	// =================================================================
	import { NOTAS_FRECUENTES } from '$lib/constantes';

	interface Props {
		nota: string;
		deshabilitado?: boolean;
		/** Tope de la nota; el servidor tambien recorta a 120 (seccion 3.3). */
		maximo?: number;
	}

	let { nota = $bindable(''), deshabilitado = false, maximo = 120 }: Props = $props();

	const partes = (texto: string): string[] =>
		texto
			.split(',')
			.map((t) => t.trim())
			.filter((t) => t.length > 0);

	let activas = $derived(partes(nota));

	const estaPuesta = (frase: string): boolean =>
		activas.some((t) => t.toLowerCase() === frase.toLowerCase());

	function alternar(frase: string): void {
		if (deshabilitado) return;
		const actuales = partes(nota);
		const indice = actuales.findIndex((t) => t.toLowerCase() === frase.toLowerCase());
		if (indice >= 0) actuales.splice(indice, 1);
		else actuales.push(frase);
		nota = actuales.join(', ').slice(0, maximo);
	}
</script>

<div class="notas" role="group" aria-label="Notas frecuentes">
	{#each NOTAS_FRECUENTES as frase (frase)}
		<button
			type="button"
			class="nota"
			class:puesta={estaPuesta(frase)}
			aria-pressed={estaPuesta(frase)}
			disabled={deshabilitado}
			onclick={() => alternar(frase)}
		>
			{frase}
		</button>
	{/each}
</div>

<style>
	.notas {
		display: flex;
		flex-wrap: wrap;
		gap: var(--esp-2);
	}

	.nota {
		display: inline-flex;
		align-items: center;
		min-height: var(--toque-minimo);
		padding: 0 var(--esp-4);
		border-radius: 999px;
		border: 2px solid var(--color-borde);
		background-color: var(--color-superficie);
		color: var(--color-texto);
		font-size: var(--txt-base);
		font-weight: var(--peso-medio);
		transition:
			background-color var(--transicion),
			border-color var(--transicion);
	}

	.nota.puesta {
		background-color: var(--color-primario-suave);
		border-color: var(--color-primario);
		color: var(--color-primario-fuerte);
	}

	.nota:disabled {
		opacity: 0.45;
	}
</style>
