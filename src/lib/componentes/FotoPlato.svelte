<script lang="ts">
	let {
		codigo,
		nombre,
		foto_actualizada_en,
		oncambio
	}: {
		codigo: string;
		nombre: string;
		foto_actualizada_en: number | null;
		oncambio?: () => void;
	} = $props();

	const ruta = $derived(
		`/api/fotos/${encodeURIComponent(codigo)}?v=${foto_actualizada_en === null ? 0 : foto_actualizada_en}`
	);
	let disponible = $state(true);

	$effect(() => {
		if (ruta) disponible = true;
	});

	function cargada(): void {
		oncambio?.();
	}

	function fallida(): void {
		disponible = false;
		setTimeout(() => oncambio?.(), 0);
	}
</script>

{#if disponible}
	<span class="marco">
		<span class="proporcion">
			<img src={ruta} alt={`Foto de ${nombre}`} onload={cargada} onerror={fallida} />
		</span>
	</span>
{/if}

<style>
	.marco {
		flex: 0 0 34%;
		min-width: 0;
		margin-right: var(--esp-2);
		border: 2px solid var(--color-borde);
		border-radius: var(--radio-md);
		overflow: hidden;
		background: var(--color-superficie-2);
	}

	/*
	 * Marco 4:3 compatible con el Chromium viejo de la tele. No se usa
	 * aspect-ratio: el relleno vertical es el 75 % del ancho de este bloque.
	 * Va en un hijo porque el porcentaje de padding de un item flex se puede
	 * resolver contra el ancho de la fila, no contra el ancho del propio item.
	 */
	.proporcion {
		display: block;
		position: relative;
		width: 100%;
		padding-top: 75%;
	}

	img {
		display: block;
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
