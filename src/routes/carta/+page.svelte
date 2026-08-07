<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { formatearSoles } from '$lib/dinero';
	import { formatearHoraCriollaLima } from '$lib/formato';
	import { HORAS_AGOTADO } from '$lib/constantes';
	import Boton from '$lib/componentes/Boton.svelte';
	import { prepararFoto } from '$lib/cliente/prepararFoto';
	import type {
		CartaId,
		CategoriaProductoConConteo,
		CuerpoCategoriaProducto,
		CuerpoProductoCarta,
		DatosCarta,
		DatosCategoria,
		DatosFotoEliminada,
		DatosFotoProducto,
		DatosProductoCarta,
		Producto,
		Respuesta,
		TipoItem
	} from '$lib/tipos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let carta = $state<DatosCarta | null>(untrack(() => data.carta));
	let fallo = $state<string | null>(untrack(() => data.fallo));
	let cartaId = $state<CartaId>('TARDE');
	let editando = $state<Producto | null>(null);
	let formularioVisible = $state(false);
	let guardando = $state(false);
	let cambiandoCodigo = $state<string | null>(null);
	let codigosConFoto = $state<string[]>(untrack(() => data.codigos_foto));
	let cambiandoFoto = $state(false);
	let estadoFoto = $state<string | null>(null);
	let estadoFotoEsError = $state(false);
	let vistaPreviaFoto = $state<string | null>(null);
	let nombreCategoriaNueva = $state('');
	let categoriaNuevaVaCocina = $state(true);
	let guardandoCategoria = $state<string | null>(null);

	let nombre = $state('');
	let precio = $state('');
	let tipo = $state<TipoItem>('PLATO');
	let destino = $state<CartaId>('TARDE');
	let activo = $state(true);

	const lista = $derived(carta ? carta.cartas[cartaId] : null);
	const grupos = $derived(lista ? lista.categorias.map((categoria) => ({
		codigo: categoria.codigo,
		titulo: categoria.nombre,
		productos: categoria.productos
	})) : []);

	function tieneFoto(codigo: string): boolean {
		return codigosConFoto.includes(codigo);
	}

	function marcarFoto(codigo: string, existe: boolean): void {
		if (existe && !tieneFoto(codigo)) codigosConFoto = [...codigosConFoto, codigo];
		if (!existe && tieneFoto(codigo)) {
			codigosConFoto = codigosConFoto.filter((actual) => actual !== codigo);
		}
	}

	function soltarVistaPrevia(): void {
		if (vistaPreviaFoto) URL.revokeObjectURL(vistaPreviaFoto);
		vistaPreviaFoto = null;
	}

	function reiniciarControlFoto(): void {
		soltarVistaPrevia();
		estadoFoto = data.fallo_fotos;
		estadoFotoEsError = data.fallo_fotos !== null;
	}

	onDestroy(soltarVistaPrevia);

	function abrirNuevo(): void {
		reiniciarControlFoto();
		editando = null;
		nombre = '';
		precio = '';
		tipo = carta?.categorias[0]?.codigo ?? 'PLATO';
		destino = cartaId;
		activo = true;
		fallo = null;
		formularioVisible = true;
	}

	function abrirEdicion(producto: Producto): void {
		reiniciarControlFoto();
		editando = producto;
		nombre = producto.nombre;
		precio = (producto.precio_centavos / 100).toFixed(2);
		tipo = producto.tipo;
		destino = producto.carta_id;
		activo = producto.activo;
		fallo = null;
		formularioVisible = true;
	}

	function cerrarFormulario(): void {
		soltarVistaPrevia();
		estadoFoto = null;
		estadoFotoEsError = false;
		formularioVisible = false;
		editando = null;
	}

	function precioACentavos(texto: string): number | null {
		const limpio = texto.trim().replace(',', '.');
		if (!/^\d+(?:\.\d{1,2})?$/.test(limpio)) return null;
		const valor = Number(limpio);
		if (!Number.isFinite(valor) || valor < 0) return null;
		return Math.round(valor * 100);
	}

	async function recargar(): Promise<void> {
		const respuesta = await fetch('/api/carta?incluir_inactivos=1', {
			headers: { accept: 'application/json' },
			cache: 'no-store'
		});
		const sobre = (await respuesta.json()) as Respuesta<DatosCarta>;
		if (!sobre.ok) throw new Error(sobre.error.mensaje);
		carta = sobre.datos;
	}

	async function subirFoto(evento: Event): Promise<void> {
		const entrada = evento.currentTarget as HTMLInputElement;
		const archivo = entrada.files?.[0];
		entrada.value = '';
		if (!archivo || !editando || tipo !== 'PLATO' || cambiandoFoto) return;

		const codigo = editando.codigo;
		cambiandoFoto = true;
		estadoFotoEsError = false;
		estadoFoto = 'Achicando la foto en tu celular…';
		try {
			const foto = await prepararFoto(archivo);
			estadoFoto = 'Subiendo la foto…';
			const respuesta = await fetch(`/api/productos/${encodeURIComponent(codigo)}/foto`, {
				method: 'PUT',
				headers: { 'content-type': 'image/jpeg', accept: 'application/json' },
				body: foto
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosFotoProducto>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);

			marcarFoto(codigo, true);
			await recargar();
			if (editando?.codigo === codigo) {
				soltarVistaPrevia();
				vistaPreviaFoto = URL.createObjectURL(foto);
				estadoFoto = 'Foto lista.';
			}
		} catch (error) {
			estadoFotoEsError = true;
			estadoFoto = error instanceof Error ? error.message : 'No pude subir la foto.';
		} finally {
			cambiandoFoto = false;
		}
	}

	async function quitarFoto(): Promise<void> {
		if (!editando || cambiandoFoto) return;
		const codigo = editando.codigo;
		cambiandoFoto = true;
		estadoFotoEsError = false;
		estadoFoto = 'Quitando la foto…';
		try {
			const respuesta = await fetch(`/api/productos/${encodeURIComponent(codigo)}/foto`, {
				method: 'DELETE',
				headers: { accept: 'application/json' }
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosFotoEliminada>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			marcarFoto(codigo, false);
			await recargar();
			soltarVistaPrevia();
			estadoFoto = 'Foto quitada.';
		} catch (error) {
			estadoFotoEsError = true;
			estadoFoto = error instanceof Error ? error.message : 'No pude quitar la foto.';
		} finally {
			cambiandoFoto = false;
		}
	}

	async function guardar(): Promise<void> {
		if (guardando || cambiandoFoto) return;
		const precioCentavos = precioACentavos(precio);
		if (nombre.trim() === '') {
			fallo = 'Escribe el nombre del producto.';
			return;
		}
		if (precioCentavos === null) {
			fallo = 'Escribe el precio en soles, por ejemplo 18.50.';
			return;
		}

		const cuerpo: CuerpoProductoCarta = {
			nombre: nombre.trim(),
			precio_centavos: precioCentavos,
			carta_id: destino,
			tipo,
			activo
		};
		const url = editando
			? `/api/productos/${encodeURIComponent(editando.codigo)}`
			: '/api/productos';

		guardando = true;
		fallo = null;
		try {
			const respuesta = await fetch(url, {
				method: editando ? 'PATCH' : 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(cuerpo)
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosProductoCarta>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			cartaId = sobre.datos.producto.carta_id;
			await recargar();
			cerrarFormulario();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude guardar el producto.';
		} finally {
			guardando = false;
		}
	}

	async function cambiarDisponibilidad(producto: Producto): Promise<void> {
		if (cambiandoCodigo !== null) return;
		cambiandoCodigo = producto.codigo;
		fallo = null;
		try {
			const respuesta = await fetch(
				`/api/productos/${encodeURIComponent(producto.codigo)}/activo`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json', accept: 'application/json' },
					body: JSON.stringify({ activo: !producto.activo })
				}
			);
			const sobre = (await respuesta.json()) as Respuesta<DatosProductoCarta>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude cambiar la disponibilidad.';
		} finally {
			cambiandoCodigo = null;
		}
	}

	async function cambiarAgotado(producto: Producto): Promise<void> {
		if (cambiandoCodigo !== null || !producto.activo) return;
		cambiandoCodigo = producto.codigo;
		fallo = null;
		try {
			const respuesta = await fetch(
				`/api/productos/${encodeURIComponent(producto.codigo)}/agotado`,
				{
					method: producto.agotado ? 'DELETE' : 'POST',
					headers: { accept: 'application/json' }
				}
			);
			const sobre = (await respuesta.json()) as Respuesta<DatosProductoCarta>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			if (editando?.codigo === producto.codigo) editando = sobre.datos.producto;
			await recargar();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude cambiar el estado de agotado.';
		} finally {
			cambiandoCodigo = null;
		}
	}

	async function borrarProducto(): Promise<void> {
		if (!editando || guardando || cambiandoFoto) return;
		guardando = true;
		fallo = null;
		try {
			const respuesta = await fetch(`/api/productos/${encodeURIComponent(editando.codigo)}`, {
				method: 'DELETE',
				headers: { accept: 'application/json' }
			});
			const sobre = (await respuesta.json()) as Respuesta<{ codigo: string }>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar();
			cerrarFormulario();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude borrar el producto.';
		} finally {
			guardando = false;
		}
	}

	async function crearCategoria(evento: SubmitEvent): Promise<void> {
		evento.preventDefault();
		if (guardandoCategoria !== null) return;
		guardandoCategoria = 'NUEVA';
		fallo = null;
		try {
			const cuerpo: CuerpoCategoriaProducto = {
				nombre: nombreCategoriaNueva,
				va_a_cocina: categoriaNuevaVaCocina
			};
			const respuesta = await fetch('/api/categorias', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(cuerpo)
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosCategoria>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			nombreCategoriaNueva = '';
			categoriaNuevaVaCocina = true;
			await recargar();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude crear la categoría.';
		} finally {
			guardandoCategoria = null;
		}
	}

	async function guardarCategoria(
		evento: SubmitEvent,
		categoria: CategoriaProductoConConteo
	): Promise<void> {
		evento.preventDefault();
		if (guardandoCategoria !== null) return;
		const formulario = evento.currentTarget as HTMLFormElement;
		const campos = new FormData(formulario);
		guardandoCategoria = categoria.codigo;
		fallo = null;
		try {
			const cuerpo: CuerpoCategoriaProducto = {
				nombre: String(campos.get('nombre') ?? ''),
				va_a_cocina: campos.get('va_a_cocina') === 'on',
				orden: Number(campos.get('orden'))
			};
			const respuesta = await fetch(`/api/categorias/${encodeURIComponent(categoria.codigo)}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(cuerpo)
			});
			const sobre = (await respuesta.json()) as Respuesta<DatosCategoria>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude guardar la categoría.';
		} finally {
			guardandoCategoria = null;
		}
	}

	async function borrarCategoria(categoria: CategoriaProductoConConteo): Promise<void> {
		if (guardandoCategoria !== null) return;
		guardandoCategoria = categoria.codigo;
		fallo = null;
		try {
			const respuesta = await fetch(`/api/categorias/${encodeURIComponent(categoria.codigo)}`, {
				method: 'DELETE',
				headers: { accept: 'application/json' }
			});
			const sobre = (await respuesta.json()) as Respuesta<{ codigo: string }>;
			if (!sobre.ok) throw new Error(sobre.error.mensaje);
			await recargar();
		} catch (error) {
			fallo = error instanceof Error ? error.message : 'No pude borrar la categoría.';
		} finally {
			guardandoCategoria = null;
		}
	}
</script>

<svelte:head>
	<title>Editar carta — Nexo Restaurant</title>
</svelte:head>

<main class="pagina">
	<header class="cabecera">
		<a class="volver" href="/">← Salón</a>
		<div>
			<h1>Editar carta</h1>
			<p>Los cambios aparecen en los celulares al actualizar la carta.</p>
		</div>
	</header>

	{#if fallo}
		<p class="fallo" role="alert">{fallo}</p>
	{/if}

	<nav class="cartas" aria-label="Cartas del restaurante">
		{#each ['TARDE', 'NOCHE', 'DOMINGOS'] as id}
			<button
				type="button"
				class:activa={cartaId === id}
				aria-pressed={cartaId === id}
				onclick={() => {
					cartaId = id as CartaId;
					cerrarFormulario();
				}}
			>
				{id === 'TARDE' ? 'Tarde' : id === 'NOCHE' ? 'Noche' : 'Domingos'}
			</button>
		{/each}
	</nav>

	{#if carta}
		<details class="categorias-admin">
			<summary>Administrar categorías</summary>
			<p class="nota-categorias">
				Cambiar si una categoría va a cocina solo afecta a lo que se pida de ahí en adelante.
			</p>
			<div class="lista-categorias">
				{#each carta.categorias as categoria (categoria.codigo)}
					<form class="fila-categoria" onsubmit={(evento) => void guardarCategoria(evento, categoria)}>
						<label>
							<span>Nombre</span>
							<input name="nombre" value={categoria.nombre} maxlength="40" />
						</label>
						<label class="orden-categoria">
							<span>Orden</span>
							<input name="orden" type="number" min="1" max="999" value={categoria.orden} />
						</label>
						<label class="marca-cocina">
							<input name="va_a_cocina" type="checkbox" checked={categoria.va_a_cocina} />
							<span>Va a cocina</span>
						</label>
						<div class="acciones-categoria">
							<button type="submit" disabled={guardandoCategoria !== null}>
								{guardandoCategoria === categoria.codigo ? 'Guardando…' : 'Guardar'}
							</button>
							{#if !categoria.protegida}
								<button
									type="button"
									class="borrar-categoria"
									disabled={guardandoCategoria !== null}
									onclick={() => void borrarCategoria(categoria)}
								>
									Borrar
								</button>
							{/if}
						</div>
						<small>{categoria.productos} {categoria.productos === 1 ? 'producto' : 'productos'} · código {categoria.codigo}</small>
					</form>
				{/each}
			</div>
			<form class="nueva-categoria" onsubmit={(evento) => void crearCategoria(evento)}>
				<label>
					<span>Nueva categoría</span>
					<input bind:value={nombreCategoriaNueva} maxlength="40" placeholder="Postres" />
				</label>
				<label class="marca-cocina">
					<input type="checkbox" bind:checked={categoriaNuevaVaCocina} />
					<span>Va a cocina</span>
				</label>
				<button type="submit" disabled={guardandoCategoria !== null || nombreCategoriaNueva.trim() === ''}>
					{guardandoCategoria === 'NUEVA' ? 'Creando…' : 'Crear categoría'}
				</button>
			</form>
		</details>
	{/if}

	{#if formularioVisible}
		<section class="formulario" aria-labelledby="titulo-formulario">
			<div class="titulo-formulario">
				<h2 id="titulo-formulario">{editando ? 'Editar producto' : 'Agregar producto'}</h2>
				<button type="button" class="cerrar" onclick={cerrarFormulario} aria-label="Cerrar">×</button>
			</div>

			<label>
				<span>Nombre</span>
				<input bind:value={nombre} maxlength="80" autocomplete="off" />
			</label>
			<label>
				<span>Precio en soles</span>
				<input bind:value={precio} inputmode="decimal" placeholder="18.50" autocomplete="off" />
			</label>

			<div class="dos-columnas">
				<label>
					<span>Carta</span>
					<select bind:value={destino}>
						<option value="TARDE">Turno Tarde</option>
						<option value="NOCHE">Turno Noche</option>
						<option value="DOMINGOS">Domingos Criollos</option>
					</select>
				</label>
				<label>
					<span>Categoría</span>
					<select bind:value={tipo}>
						{#each carta?.categorias ?? [] as categoria (categoria.codigo)}
							<option value={categoria.codigo}>{categoria.nombre}</option>
						{/each}
					</select>
				</label>
			</div>

			{#if editando && tipo === 'PLATO'}
				<section class="control-foto" aria-labelledby="titulo-foto">
					<h3 id="titulo-foto">Foto para la tele</h3>
					<div class="miniatura-foto">
						{#if vistaPreviaFoto}
							<img src={vistaPreviaFoto} alt={`Foto de ${editando.nombre}`} />
						{:else if tieneFoto(editando.codigo)}
							<img
								src={`/api/fotos/${encodeURIComponent(editando.codigo)}?v=${editando.foto_actualizada_en === null ? 0 : editando.foto_actualizada_en}`}
								alt={`Foto de ${editando.nombre}`}
								onerror={() => marcarFoto(editando!.codigo, false)}
							/>
						{:else}
							<span>Este plato todavía no tiene foto.</span>
						{/if}
					</div>

					<label class="elegir-foto" class:deshabilitado={cambiandoFoto}>
						<input
							class="entrada-foto"
							type="file"
							accept="image/*"
							capture="environment"
							disabled={cambiandoFoto}
							onchange={(evento) => void subirFoto(evento)}
						/>
						<span>{cambiandoFoto ? 'Procesando…' : 'Tomar o elegir foto'}</span>
					</label>

					{#if tieneFoto(editando.codigo)}
						<Boton
							variante="peligro"
							ancho
							deshabilitado={cambiandoFoto}
							confirmar="Se quitará de la tele. Toca otra vez"
							ontocar={() => void quitarFoto()}
						>
							Quitar foto
						</Boton>
					{/if}

					{#if estadoFoto}
						<p class="estado-foto" class:error={estadoFotoEsError} aria-live="polite">
							{estadoFoto}
						</p>
					{/if}
				</section>
			{/if}

			{#if editando && editando.activo}
				<section class="control-agotado" aria-labelledby="titulo-agotado">
					<div>
						<h3 id="titulo-agotado">Disponibilidad de hoy</h3>
						{#if editando.agotado && editando.agotado_hasta !== null}
							<p>Se acabó · vuelve a las {formatearHoraCriollaLima(editando.agotado_hasta)}</p>
						{:else}
							<p>Úsalo si se terminó el insumo. Volverá solo en {HORAS_AGOTADO} horas.</p>
						{/if}
					</div>
					<button
						type="button"
						class="boton-agotado"
						class:restaurar={editando.agotado}
						disabled={cambiandoCodigo !== null}
						onclick={() => void cambiarAgotado(editando!)}
					>
						{cambiandoCodigo === editando.codigo
							? 'Guardando…'
							: editando.agotado ? 'Ya llegó' : 'Se acabó'}
					</button>
				</section>
			{/if}

			<button type="button" class="guardar" disabled={guardando || cambiandoFoto} onclick={() => void guardar()}>
				{guardando ? 'Guardando…' : 'Guardar cambios'}
			</button>
			{#if editando}
				<div class="borrar">
					<Boton
						variante="peligro"
						ancho
						deshabilitado={guardando || cambiandoFoto}
						confirmar="Se borrará de la carta. Toca otra vez"
						ontocar={() => void borrarProducto()}
					>
						Borrar producto
					</Boton>
				</div>
			{/if}
		</section>
	{/if}

	<div class="barra-lista">
		<h2>{lista ? lista.nombre : 'Carta'}</h2>
		<button type="button" class="agregar" onclick={abrirNuevo}>+ Agregar</button>
	</div>

	{#each grupos as grupo (grupo.codigo)}
		<section class="grupo">
			<h3>{grupo.titulo}</h3>
			{#if grupo.productos.length > 0}
				<ul class="productos">
					{#each grupo.productos as producto (producto.codigo)}
						<li class="fila-producto">
							<button type="button" class="producto" onclick={() => abrirEdicion(producto)}>
								<span class="datos">
									<strong>{producto.nombre}</strong>
									{#if producto.tipo === 'PLATO' && tieneFoto(producto.codigo)}
										<small class="marca-foto">📷 Con foto</small>
									{/if}
									{#if producto.activo && producto.agotado && producto.agotado_hasta !== null}
										<small class="marca-agotado">
											Se acabó · vuelve a las {formatearHoraCriollaLima(producto.agotado_hasta)}
										</small>
									{/if}
								</span>
								<span class="precio">{formatearSoles(producto.precio_centavos)}</span>
							</button>
							<div class="controles-producto">
								<button
									type="button"
									class="interruptor"
									class:inactivo={!producto.activo}
									disabled={cambiandoCodigo !== null}
									aria-label={`${producto.activo ? 'Desactivar' : 'Activar'} ${producto.nombre}`}
									onclick={() => void cambiarDisponibilidad(producto)}
								>
									{cambiandoCodigo === producto.codigo
										? 'Guardando…'
										: producto.activo ? 'Disponible' : 'No disponible'}
								</button>
								{#if producto.activo}
									<button
										type="button"
										class="boton-agotado"
										class:restaurar={producto.agotado}
										disabled={cambiandoCodigo !== null}
										onclick={() => void cambiarAgotado(producto)}
									>
										{cambiandoCodigo === producto.codigo
											? 'Guardando…'
											: producto.agotado ? 'Ya llegó' : 'Se acabó'}
									</button>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="vacio">No hay {grupo.titulo.toLowerCase()} en esta carta.</p>
			{/if}
		</section>
	{/each}
</main>

<style>
	.pagina {
		max-width: 760px;
		margin: 0 auto;
		padding: var(--esp-3) var(--esp-3) var(--esp-7);
	}
	.cabecera {
		display: flex;
		align-items: flex-start;
		gap: var(--esp-3);
		margin-bottom: var(--esp-4);
	}
	.cabecera > div { min-width: 0; }
	h1 { font-size: var(--txt-2xl); }
	h2 { font-size: var(--txt-xl); }
	.cabecera p, .vacio {
		color: var(--color-texto-suave);
	}
	.volver, .cerrar {
		min-height: var(--toque-minimo);
		min-width: var(--toque-minimo);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
	.cartas {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--esp-2);
		margin-bottom: var(--esp-4);
	}
	.cartas button, .agregar, .guardar {
		min-width: 0;
		min-height: var(--alto-boton);
		border: 2px solid var(--color-borde);
		border-radius: var(--radio-md);
		background: var(--color-superficie);
		font-weight: var(--peso-fuerte);
	}
	.cartas button, .guardar { width: 100%; }
	.cartas button.activa, .guardar {
		background: var(--color-primario);
		border-color: var(--color-primario);
		color: var(--color-texto-inverso);
	}
	.fallo {
		margin-bottom: var(--esp-3);
		padding: var(--esp-3);
		border: 2px solid var(--color-peligro);
		border-radius: var(--radio-md);
		background: var(--color-peligro-suave);
		color: var(--color-peligro);
		font-weight: var(--peso-fuerte);
	}
	.categorias-admin {
		margin-bottom: var(--esp-4);
		padding: var(--esp-3);
		border: 1px solid var(--color-borde);
		border-radius: var(--radio-md);
		background: var(--color-superficie);
	}
	.categorias-admin summary {
		min-height: var(--toque-minimo);
		display: flex;
		align-items: center;
		font-weight: var(--peso-fuerte);
		cursor: pointer;
	}
	.nota-categorias {
		margin: 0 0 var(--esp-3);
		color: var(--color-texto-suave);
		font-size: var(--txt-sm);
	}
	.lista-categorias { display: flex; flex-direction: column; gap: var(--esp-3); }
	.fila-categoria {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 90px;
		gap: var(--esp-2);
		padding-bottom: var(--esp-3);
		border-bottom: 1px solid var(--color-borde);
	}
	.fila-categoria label, .nueva-categoria label {
		display: flex;
		flex-direction: column;
		gap: var(--esp-1);
		font-weight: var(--peso-medio);
	}
	.fila-categoria .marca-cocina, .nueva-categoria .marca-cocina {
		flex-direction: row;
		align-items: center;
		min-height: var(--toque-minimo);
	}
	.marca-cocina input { min-height: 24px; width: 24px; }
	.acciones-categoria { display: flex; gap: var(--esp-2); align-items: center; }
	.acciones-categoria button, .nueva-categoria > button {
		min-height: var(--toque-minimo);
		padding: 0 var(--esp-3);
		border: 1px solid var(--color-primario);
		border-radius: var(--radio-sm);
		background: var(--color-primario-suave);
		color: var(--color-primario-fuerte);
		font-weight: var(--peso-fuerte);
	}
	.acciones-categoria .borrar-categoria {
		border-color: var(--color-peligro);
		background: var(--color-peligro-suave);
		color: var(--color-peligro);
	}
	.fila-categoria small { grid-column: 1 / -1; color: var(--color-texto-suave); }
	.nueva-categoria {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		gap: var(--esp-2);
		align-items: end;
		margin-top: var(--esp-4);
	}
	.formulario {
		margin-bottom: var(--esp-5);
		padding: var(--esp-4);
		border: 2px solid var(--color-primario);
		border-radius: var(--radio-lg);
		background: var(--color-superficie);
		box-shadow: var(--sombra-2);
	}
	.titulo-formulario, .barra-lista {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--esp-3);
	}
	.formulario label {
		display: flex;
		flex-direction: column;
		gap: var(--esp-1);
		margin-top: var(--esp-3);
		font-weight: var(--peso-medio);
	}
	input, select {
		min-height: var(--toque-minimo);
		padding: var(--esp-2) var(--esp-3);
		border: 2px solid var(--color-borde);
		border-radius: var(--radio-sm);
		background: var(--color-superficie);
		color: var(--color-texto);
		font: inherit;
	}
	.dos-columnas {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--esp-3);
	}
	.control-foto {
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
		margin-top: var(--esp-4);
		padding: var(--esp-3);
		border: 2px solid var(--color-borde);
		border-radius: var(--radio-md);
		background: var(--color-superficie-2);
	}
	.control-foto h3 { font-size: var(--txt-lg); }
	.control-agotado {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--esp-3);
		margin-top: var(--esp-4);
		padding: var(--esp-3);
		border: 2px solid var(--color-aviso);
		border-radius: var(--radio-md);
		background: var(--edad-ambar-fondo);
		color: var(--color-aviso);
	}
	.control-agotado h3 { font-size: var(--txt-lg); }
	.control-agotado p { margin-top: var(--esp-1); font-size: var(--txt-sm); font-weight: var(--peso-medio); }
	.miniatura-foto {
		min-height: 132px;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 2px dashed var(--color-borde);
		border-radius: var(--radio-md);
		background: var(--color-superficie);
		color: var(--color-texto-suave);
		text-align: center;
		overflow: hidden;
	}
	.miniatura-foto img {
		display: block;
		width: 100%;
		height: 180px;
		object-fit: cover;
	}
	.elegir-foto {
		position: relative;
		min-height: var(--alto-boton);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 var(--esp-3);
		border: 2px solid var(--color-primario);
		border-radius: var(--radio-md);
		background: var(--color-primario);
		color: var(--color-texto-inverso);
		font-weight: var(--peso-fuerte);
		text-align: center;
		overflow: hidden;
	}
	.elegir-foto:focus-within { outline: var(--borde-grueso) solid var(--color-texto); }
	.elegir-foto.deshabilitado { opacity: .55; }
	.entrada-foto {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		cursor: pointer;
	}
	.estado-foto {
		color: var(--color-exito);
		font-weight: var(--peso-medio);
	}
	.estado-foto.error { color: var(--color-peligro); }
	.guardar { width: 100%; margin-top: var(--esp-3); }
	.guardar:disabled { opacity: .65; }
	.borrar { margin-top: var(--esp-3); }
	.barra-lista { margin-bottom: var(--esp-2); }
	.agregar { padding: 0 var(--esp-3); color: var(--color-primario-fuerte); }
	.grupo { margin-top: var(--esp-4); }
	.grupo h3 { margin-bottom: var(--esp-2); color: var(--color-texto-suave); }
	.productos { display: flex; flex-direction: column; gap: var(--esp-2); }
	.fila-producto {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 124px;
		gap: var(--esp-2);
		align-items: stretch;
	}
	.producto {
		width: 100%;
		min-height: var(--alto-fila-plato);
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: 'datos precio';
		align-items: center;
		gap: var(--esp-1) var(--esp-3);
		padding: var(--esp-3);
		border: 1px solid var(--color-borde);
		border-radius: var(--radio-md);
		background: var(--color-superficie);
		text-align: left;
		box-shadow: var(--sombra-1);
	}
	.datos { grid-area: datos; min-width: 0; display: flex; flex-direction: column; gap: var(--esp-1); }
	.datos strong { font-size: var(--txt-lg); }
	.marca-foto { color: var(--color-exito); font-weight: var(--peso-medio); }
	.marca-agotado { color: var(--color-aviso); font-weight: var(--peso-fuerte); }
	.precio { grid-area: precio; font-weight: var(--peso-fuerte); white-space: nowrap; }
	.controles-producto { display: flex; flex-direction: column; gap: var(--esp-1); }
	.interruptor {
		min-height: var(--toque-minimo);
		padding: var(--esp-1) var(--esp-2);
		border: 2px solid var(--color-exito);
		border-radius: var(--radio-md);
		background: var(--mesa-comiendo-fondo);
		color: var(--color-exito);
		font-size: var(--txt-sm);
		font-weight: var(--peso-fuerte);
	}
	.interruptor.inactivo {
		border-color: var(--color-peligro);
		background: var(--color-peligro-suave);
		color: var(--color-peligro);
	}
	.interruptor:disabled { opacity: .6; }
	.boton-agotado {
		min-height: var(--toque-minimo);
		padding: var(--esp-1) var(--esp-2);
		border: 2px solid var(--color-aviso);
		border-radius: var(--radio-md);
		background: var(--edad-ambar-fondo);
		color: var(--color-aviso);
		font-size: var(--txt-sm);
		font-weight: var(--peso-fuerte);
	}
	.boton-agotado.restaurar {
		border-color: var(--color-exito);
		background: var(--mesa-comiendo-fondo);
		color: var(--color-exito);
	}
	.boton-agotado:disabled { opacity: .6; }
	.vacio { margin: var(--esp-6) 0; text-align: center; }
	@media (max-width: 430px) {
		.cabecera {
			flex-direction: column;
			gap: var(--esp-1);
		}
		.volver {
			min-height: var(--toque-minimo);
			justify-content: flex-start;
		}
		.dos-columnas { grid-template-columns: 1fr; }
		.cartas button { padding: 0 var(--esp-1); font-size: var(--txt-sm); }
		.fila-producto { grid-template-columns: minmax(0, 1fr) 105px; }
		.producto { grid-template-columns: minmax(0, 1fr) auto; }
		.precio { font-size: var(--txt-sm); text-align: right; }
		.interruptor, .boton-agotado { padding: var(--esp-1); font-size: var(--txt-xs); }
		.control-agotado { grid-template-columns: 1fr; }
		.fila-categoria, .nueva-categoria { grid-template-columns: 1fr; }
	}
</style>
