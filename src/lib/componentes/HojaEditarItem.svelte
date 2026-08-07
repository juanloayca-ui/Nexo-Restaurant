<script lang="ts" module>
	let contador = 0;
</script>

<script lang="ts">
	// =================================================================
	// HojaEditarItem — la hoja que sube desde abajo para tocar UN item.
	//
	// CONTRATO seccion 8.1: la cantidad, la nota, la edicion y la
	// anulacion viven "un nivel mas abajo" y son opcionales. El flujo
	// principal (mesa -> plato -> enviar) nunca pasa por aqui.
	//
	// Reglas que respeta:
	//  - BORRADOR: se puede quitar (seccion 3.5). No se puede anular.
	//  - PEDIDO: se puede anular y desanular (seccion 3.8).
	//  - ENTREGADO: ya se sirvio; ni se anula ni se borra (seccion 1.4).
	//  - ANULADO: no se edita hasta quitarle la anulacion (seccion 3.4).
	//  - Guardar sobre un item ya enviado lo marca "(editado)", pero NO
	//    reinicia el contador de la tarjeta ni la reordena: eso lo
	//    garantiza el servidor; aqui solo se mandan cantidad y nota.
	//
	// Quien la usa la envuelve en un {#if}, asi que "item" nunca es null.
	// El formulario se inicializa al montar: si entre medio llega un
	// sondeo con datos frescos, NO se pisa lo que el mesero ya escribio.
	//
	// El movimiento de subida se apaga solo con prefers-reduced-motion,
	// porque es una animation y tokens.css la anula globalmente.
	// =================================================================
	import { untrack } from 'svelte';

	import { CANTIDAD_MAXIMA } from '$lib/constantes';
	import {
		ETIQUETA_ANULAR,
		ETIQUETA_DESCRIPCION,
		MARCA_ANULADO,
		formatearSoles
	} from '$lib/formato';
	import type { CuerpoEditarItem, ItemDTO } from '$lib/tipos';
	import Boton from './Boton.svelte';
	import BotonesNotas from './BotonesNotas.svelte';
	import SelectorCantidad from './SelectorCantidad.svelte';

	interface Props {
		item: ItemDTO;
		guardando?: boolean;
		onguardar: (cambios: CuerpoEditarItem) => void;
		oncerrar: () => void;
		/** Solo tiene sentido con un BORRADOR. */
		onquitar?: () => void;
		/** Solo tiene sentido con un item ya enviado. */
		onanular?: (anulado: boolean) => void;
	}

	let { item, guardando = false, onguardar, oncerrar, onquitar, onanular }: Props = $props();

	const idTitulo = `hoja-item-${++contador}`;
	const TOPE_NOTA = 120;

	// Foto del item al ABRIR la hoja: es contra esto que se compara si hubo
	// cambios, y con esto se inicializa el formulario.
	//
	// untrack() es deliberado, no un descuido: mientras la hoja está abierta,
	// el sondeo sigue trayendo la mesa cada 5 segundos. Si estos tres valores
	// siguieran al `item` de props, cada sondeo le borraría al mesero la
	// cantidad y la descripción que está escribiendo. Se toma el valor del
	// momento de abrir y no se vuelve a mirar; quien usa la hoja la envuelve
	// en un {#if}, así que al abrir otro item se monta una instancia nueva
	// con su propia foto.
	const original = untrack(() => ({ cantidad: item.cantidad, nota: item.nota }));

	let cantidad = $state(untrack(() => item.cantidad));
	let nota = $state(untrack(() => item.nota));
	let panel = $state<HTMLDivElement | null>(null);

	// El foco entra a la hoja; el fondo deja de desplazarse detras.
	$effect(() => {
		panel?.focus();
		const previo = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = previo;
		};
	});

	let esBorrador = $derived(item.estado === 'BORRADOR');
	let esPedido = $derived(item.estado === 'PEDIDO');
	let bloqueado = $derived(item.anulado || guardando);

	let notaLimpia = $derived(nota.trim().replace(/\s+/g, ' ').slice(0, TOPE_NOTA));

	let hayCambios = $derived(cantidad !== original.cantidad || notaLimpia !== original.nota);

	function guardar(): void {
		if (!hayCambios || bloqueado) return;
		const cambios: CuerpoEditarItem = {};
		if (cantidad !== original.cantidad) cambios.cantidad = cantidad;
		if (notaLimpia !== original.nota) cambios.nota = notaLimpia;
		onguardar(cambios);
	}

	function alTeclear(evento: KeyboardEvent): void {
		if (evento.key === 'Escape') oncerrar();
	}
</script>

<svelte:window onkeydown={alTeclear} />

<div class="capa">
	<button type="button" class="fondo" aria-label="Cerrar" onclick={oncerrar}></button>

	<div
		class="hoja"
		role="dialog"
		aria-modal="true"
		aria-labelledby={idTitulo}
		tabindex="-1"
		bind:this={panel}
	>
		<div class="agarradera" aria-hidden="true"></div>

		<header class="cabecera">
			<h2 class="titulo" id={idTitulo}>{item.nombre}</h2>
			<p class="precio">
				{formatearSoles(item.precio_centavos)} c/u
				{#if item.anulado}
					<span class="es-anulado">· {MARCA_ANULADO}</span>
				{/if}
			</p>
		</header>

		{#if item.anulado}
			<p class="aviso">
				Este producto está anulado: no se
				cobra ni lo prepara la cocina. Quítale la anulación si lo quieres volver a usar.
			</p>
		{/if}

		<section class="bloque">
			<h3 class="rotulo">Cantidad</h3>
			<SelectorCantidad
				bind:cantidad
				maximo={CANTIDAD_MAXIMA}
				deshabilitado={bloqueado}
				etiqueta="Cantidad del producto"
			/>
		</section>

		<section class="bloque">
			<h3 class="rotulo">{ETIQUETA_DESCRIPCION}</h3>
			<BotonesNotas bind:nota deshabilitado={bloqueado} maximo={TOPE_NOTA} />
			<label class="campo-libre">
				<span class="solo-lectores">{ETIQUETA_DESCRIPCION} escrita a mano</span>
				<textarea
					bind:value={nota}
					rows="2"
					maxlength={TOPE_NOTA}
					disabled={bloqueado}
					placeholder="Algo distinto que pidió el cliente…"
				></textarea>
			</label>
		</section>

		<footer class="pie">
			<Boton
				variante="primario"
				tamano="grande"
				ancho
				deshabilitado={!hayCambios || bloqueado}
				ontocar={guardar}
			>
				{guardando ? 'Guardando…' : 'Guardar cambios'}
			</Boton>

			{#if esBorrador && onquitar}
				<Boton
					variante="peligro"
					ancho
					confirmar="¿Lo quito? Toca otra vez"
					deshabilitado={guardando}
					ontocar={() => onquitar?.()}
				>
					Quitar de la cuenta
				</Boton>
			{/if}

			{#if esPedido && !item.anulado && onanular}
				<Boton
					variante="peligro"
					ancho
					confirmar="¿Lo anulo? Toca otra vez"
					deshabilitado={guardando}
					ontocar={() => onanular?.(true)}
				>
					{ETIQUETA_ANULAR}
				</Boton>
			{/if}

			{#if item.anulado && onanular}
				<Boton
					variante="secundario"
					ancho
					deshabilitado={guardando}
					ontocar={() => onanular?.(false)}
				>
					Quitarle la anulación
				</Boton>
			{/if}

			<Boton variante="fantasma" ancho ontocar={oncerrar}>Cerrar</Boton>
		</footer>
	</div>
</div>

<style>
	.capa {
		position: fixed;
		inset: 0;
		z-index: var(--z-hoja);
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
	}

	.fondo {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		background-color: rgba(27, 25, 23, 0.5);
	}

	.hoja {
		position: relative;
		max-height: 88vh;
		overflow-y: auto;
		padding: var(--esp-2) var(--esp-4) var(--esp-4);
		padding-bottom: calc(var(--esp-4) + env(safe-area-inset-bottom, 0px));
		border-radius: var(--radio-lg) var(--radio-lg) 0 0;
		background-color: var(--color-fondo);
		box-shadow: var(--sombra-2);
		animation: subir 160ms ease-out;
	}

	@keyframes subir {
		from {
			transform: translateY(12%);
		}
		to {
			transform: translateY(0);
		}
	}

	.agarradera {
		width: var(--esp-7);
		height: var(--esp-1);
		margin: 0 auto var(--esp-3);
		border-radius: 999px;
		background-color: var(--color-borde);
	}

	.cabecera {
		margin-bottom: var(--esp-4);
	}

	.titulo {
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		color: var(--color-texto);
	}

	.precio {
		margin-top: var(--esp-1);
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.es-anulado {
		color: var(--color-peligro);
		font-weight: var(--peso-fuerte);
	}

	.aviso {
		margin-bottom: var(--esp-4);
		padding: var(--esp-3);
		border-radius: var(--radio-md);
		border: 2px solid var(--color-peligro);
		background-color: var(--color-peligro-suave);
		color: var(--color-peligro);
		font-size: var(--txt-sm);
	}

	.bloque {
		margin-bottom: var(--esp-5);
		display: flex;
		flex-direction: column;
		gap: var(--esp-3);
	}

	.rotulo {
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--color-texto-suave);
	}

	.campo-libre textarea {
		width: 100%;
		min-height: var(--alto-boton);
		padding: var(--esp-3);
		border-radius: var(--radio-md);
		border: 2px solid var(--color-borde);
		background-color: var(--color-superficie);
		font-size: var(--txt-base);
	}

	.campo-libre textarea:disabled {
		opacity: 0.45;
	}

	.pie {
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
	}
</style>
