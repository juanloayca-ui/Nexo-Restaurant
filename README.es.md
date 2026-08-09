# Nexo Restaurant

[English](README.md) · **Español**

Software open source de operaciones para restaurantes: toma de pedidos, pantalla de cocina, gestión de la carta, reportes de ventas y control de gastos. Nexo Restaurant funciona como aplicación web sobre Cloudflare y está pensado para celulares, tablets y pantallas de cocina.

> **Estado del proyecto:** etapa temprana y en desarrollo activo. La primera validación en el mundo real ocurre en Sabores Andinos, un restaurante en Perú. La versión actual todavía incluye algunas reglas operativas propias del piloto; ver [Estado actual](#estado-actual).

## ¿Qué es Nexo Restaurant?

Nexo Restaurant conecta el trabajo del salón con el de la cocina sin necesidad de instalar una aplicación nativa. El personal abre el sistema en el navegador, envía pedidos a una pantalla de cocina, administra la carta, cierra mesas y revisa ventas y gastos.

Este repositorio contiene el proyecto de software reutilizable. **Sabores Andinos es la primera implementación y el entorno de validación, no el nombre ni el alcance del producto.**

## Por qué existe

Los restaurantes pequeños suelen coordinar los pedidos con papelitos o con herramientas desconectadas entre sí. Nexo Restaurant ofrece una sola vista operativa compartida, manteniendo el despliegue liviano y económico.

## Funciones

- Gestión de mesas y pedidos para el personal de salón.
- Pantalla de cocina en el navegador, con sondeo en vivo e indicadores de antigüedad.
- Cartas editables: categorías, precios, disponibilidad y fotos de los platos.
- Ciclo de vida del pedido: enviar, editar, cancelar, entregar y cerrar.
- Panel de ventas y exportación a hoja de cálculo.
- Registro de gastos, categorización, reportes y exportación a hoja de cálculo.
- Persistencia en Cloudflare D1 y almacenamiento de imágenes en R2.
- Diseño adaptable a dispositivos móviles y a pantallas de cocina.

Todavía **no** están implementados: autenticación, procesamiento de pagos, comprobantes tributarios, inventario, gestión multi-local ni funcionamiento sin conexión.

## Arquitectura

```mermaid
flowchart LR
    M["Salón / administración<br/>Navegador móvil"] --> P["Cloudflare Pages<br/>Interfaz SvelteKit"]
    K["Cocina<br/>Navegador de la pantalla"] --> P
    D["Panel<br/>Navegador web"] --> P
    P --> W["Pages Functions<br/>Entorno Cloudflare Workers"]
    W --> DB["Cloudflare D1<br/>Pedidos, carta, ventas, gastos"]
    W --> R2["Cloudflare R2<br/>Fotos de platos"]
```

Todos los clientes consultan por sondeo la misma aplicación SvelteKit. No hay un servidor de aplicación aparte, ni app móvil nativa, ni servicio de WebSockets, ni componente de IA.

Más detalle en [docs/architecture.md](docs/architecture.md).

## Tecnologías

- SvelteKit 2 y Svelte 5
- TypeScript
- Vite
- Cloudflare Pages y el entorno Workers
- Cloudflare D1 (SQLite)
- Cloudflare R2
- SheetJS para exportar hojas de cálculo

## Estado actual

Los flujos centrales de pedidos, cocina, carta, ventas, gastos y fotos están implementados. Por ahora conviene tratar el proyecto como un **piloto**, no como una plataforma de propósito general lista para producción.

Limitaciones conocidas:

- sin autenticación ni control de acceso por roles;
- el horario, la zona horaria, la moneda y el rango de mesas todavía reflejan el primer piloto;
- aún no hay una batería de pruebas automatizadas;
- sin modo sin conexión;
- un restaurante por despliegue.

**No expongas un despliegue operativo a internet sin agregar antes una capa de control de acceso.** Ver [SECURITY.md](SECURITY.md).

## Validación en el mundo real

Sabores Andinos es el primer restaurante que valida el flujo en un entorno real de operación. De ahí salieron el modelo de interacción móvil, las restricciones de la pantalla de cocina, la estrategia de sondeo y los requisitos de reportes.

La documentación pública excluye deliberadamente información personal, credenciales, identificadores de infraestructura en vivo y datos operativos privados. Ver el [caso de estudio](docs/case-studies/sabores-andinos.md).

## Empezar

### Requisitos

- Node.js 20.19 o superior
- npm
- Una cuenta de Cloudflare solo si quieres desplegar de forma remota

```bash
git clone https://github.com/juanloayca-ui/Nexo-Restaurant.git
cd Nexo-Restaurant
npm install
```

Crea tu configuración local de Wrangler:

```bash
cp wrangler.example.toml wrangler.toml
```

En PowerShell:

```powershell
Copy-Item wrangler.example.toml wrangler.toml
```

Aplica las migraciones locales y levanta el servidor de desarrollo:

```bash
npm run db:migrate:local
npm run dev
```

Abre `http://localhost:5173` (usa `localhost`, **no** `127.0.0.1`).

## Desarrollo

```bash
npm run dev          # servidor de desarrollo
npm run check        # chequeos de Svelte y TypeScript
npm run build        # build de producción
npm run preview      # previsualizar el build de producción
```

Los alias en español siguen funcionando: `npm run revisar`, `npm run base:local`, `npm run base:remota` y `npm run desplegar`.

La interfaz está en español porque la primera validación es en Perú. El código y la documentación pública del proyecto pueden usar inglés donde eso facilite la colaboración internacional.

Lee [docs/configuration.md](docs/configuration.md) antes de adaptar el sistema a otro restaurante.

## Despliegue

1. Copia `wrangler.example.toml` al archivo `wrangler.toml` (que está ignorado por git).
2. Crea una base D1 y un bucket R2 en tu propia cuenta de Cloudflare.
3. Reemplaza los marcadores de `wrangler.toml` por los identificadores de tus recursos.
4. Aplica las migraciones en remoto.
5. Compila y despliega la aplicación.

```bash
npm run db:create
npm run db:migrate:remote
npm run build
npm run deploy
```

> **Orden obligatorio cuando hay migraciones nuevas:** primero las migraciones, después el despliegue. Al revés, el código nuevo busca tablas que no existen.

Instrucciones detalladas y advertencias de control de acceso en [docs/deployment.md](docs/deployment.md).

## Documentación

Empieza por el [índice de documentación](docs/README.md), que mapea los dos conjuntos.

**Guías en inglés**

- [Arquitectura](docs/architecture.md)
- [Configuración](docs/configuration.md)
- [Despliegue](docs/deployment.md)
- [Guía de operación](docs/operations.md)
- [Estado y hoja de ruta](docs/roadmap.md)
- [Caso de validación: Sabores Andinos](docs/case-studies/sabores-andinos.md)
- [Plan de capturas de pantalla](docs/screenshots/README.md)

**Material de ingeniería en profundidad (español)**

- [`docs/ESTADO-ACTUAL.md`](docs/ESTADO-ACTUAL.md) — qué existe hoy y qué está publicado.
- [`docs/PENDIENTES.md`](docs/PENDIENTES.md) — trabajo abierto, en orden de prioridad.
- [`docs/CONTRATO.md`](docs/CONTRATO.md) — contrato técnico normativo: esquema, tipos, contratos de API, reglas de negocio y tokens de diseño. Es la fuente de verdad antes de cambiar comportamiento.
- [`docs/CONTEXTO.md`](docs/CONTEXTO.md) — producto, usuarios, arquitectura y decisiones permanentes.
- [`docs/COMO-SE-USA.md`](docs/COMO-SE-USA.md) — manual del usuario final por rol (meseros, cocina, administración).
- [`docs/archivo/`](docs/archivo/) — especificaciones y reportes antiguos, solo como antecedente histórico.

Empieza por el [índice de documentación](docs/README.md), que mapea los dos conjuntos.

El historial de versiones está en [CHANGELOG.md](CHANGELOG.md).

> Los datos semilla de este repositorio son genéricos (11 mesas de 4 sillas, sin carta precargada). Los documentos que mencionan platos, precios o número de sillas concretos describen la instalación de Sabores Andinos, no un despliegue nuevo.

## Contribuir

Los issues y pull requests son bienvenidos. Lee [CONTRIBUTING.md](CONTRIBUTING.md) para el entorno, el alcance y las expectativas de revisión, y [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) para las normas de convivencia.

Antes de cambiar comportamiento, lee la sección correspondiente de [`docs/CONTRATO.md`](docs/CONTRATO.md).

Los problemas de seguridad **no** deben reportarse como issues públicos. Sigue [SECURITY.md](SECURITY.md).

## Hoja de ruta

Las prioridades cercanas son el control de acceso, la extracción de configuración, las pruebas automatizadas, un entorno de demostración sanitizado y la validación en más restaurantes. La hoja de ruta no implica fechas de entrega. Ver [docs/roadmap.md](docs/roadmap.md).

## Licencia

Publicado bajo la [Licencia Apache 2.0](LICENSE).
