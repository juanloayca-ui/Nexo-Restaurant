<script lang="ts">
	// =================================================================
	// Disposicion raiz de toda la aplicacion.
	//
	// Lo unico que hace es cargar los estilos globales, una sola vez,
	// en el orden que manda el CONTRATO (seccion 5 y seccion 6):
	// primero las variables, despues el reset que las usa.
	//
	// La escala (celular o tele) NO se decide aqui: la pone el servidor
	// en src/hooks.server.ts como data-escala en la etiqueta <html>
	// (CONTRATO 6.2). Si se decidiera aqui, la cocina veria medio
	// segundo de letra de celular en cada carga.
	//
	// Esta disposicion la comparten la vista del mesero y la de cocina,
	// asi que no lleva ni cabecera, ni menu, ni nada visible.
	// =================================================================
	import '$lib/estilos/tokens.css';
	import '$lib/estilos/base.css';

	let { children } = $props();
</script>

{@render children()}
