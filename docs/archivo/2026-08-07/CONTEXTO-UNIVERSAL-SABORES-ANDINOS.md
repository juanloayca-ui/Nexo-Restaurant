# CONTEXTO UNIVERSAL DEL PROYECTO — SABORES ANDINOS

> Documento maestro para retomar el proyecto en nuevos chats, herramientas o sesiones de trabajo con agentes de IA.

**Proyecto:** Sabores Andinos  
**Ubicación operativa:** Perú  
**Responsable:** el administrador  
**Última consolidación de este contexto:** 7 de agosto de 2026  
**Naturaleza del documento:** contexto histórico, funcional, técnico y estratégico

## Cómo debe usar este documento un agente nuevo

Este archivo explica qué se está construyendo, por qué existe, qué decisiones se tomaron y cómo evolucionó el proyecto. No sustituye la inspección del sistema real.

Antes de modificar el proyecto:

1. Inspeccionar el código, la base de datos y el estado del despliegue.
2. Leer `docs/CONTRATO.md`, que es la fuente normativa técnica.
3. Leer el estado actual consolidado y el documento específico de la tarea.
4. Usar este archivo para comprender el contexto, las razones y las restricciones humanas.
5. Consultar documentos históricos solo cuando sea necesario reconstruir una decisión.

Este documento distingue entre:

- **Implementado o documentado:** existe evidencia en los documentos del proyecto.
- **Decidido:** forma parte de la dirección acordada, aunque debe verificarse su despliegue.
- **Idea futura:** fue conversada, pero no debe asumirse como especificación ni implementación actual.

> Regla de precedencia: el código y la base reales describen lo que existe; `docs/CONTRATO.md` define cómo debe funcionar; el estado consolidado más reciente prevalece sobre órdenes antiguas. Ante una contradicción, verificar antes de cambiar.

---

## 1. Quién está detrás del proyecto

el administrador está desarrollando un sistema digital para el restaurante **Sabores Andinos**, ubicado en **Perú**.

El proyecto comenzó como una solución relativamente pequeña para reemplazar el flujo tradicional de comandas entre meseros y cocina, pero rápidamente evolucionó hacia varios módulos de gestión del restaurante.

La filosofía que el administrador ha ido adoptando es:

> Resolver problemas operativos reales mediante módulos pequeños, independientes y fáciles de entender, en lugar de intentar construir de golpe un ERP gigantesco.

Un principio que se repitió varias veces durante la conversación fue:

> **Ingresos y egresos deben mantenerse separados.**

Pueden convivir técnicamente dentro del mismo proyecto/base, pero cada módulo debe poder entenderse y mantenerse de forma independiente.

---

## 2. El origen: sistema de pedidos

El sistema principal permite que:

**Mesero → toma pedido desde celular → pedido llega a cocina → cocina trabaja → mesero entrega → cliente paga → mesa se cierra.**

La aplicación ya existía cuando comenzaron varias de las ideas discutidas posteriormente.

La arquitectura documentada actualmente es:

- SvelteKit
- Svelte 5
- TypeScript
- Cloudflare Pages
- Cloudflare D1
- polling mediante `fetch`
- sin WebSockets
- build compatible con ES2018

La compatibilidad ES2018 es importante porque la pantalla de cocina funciona sobre una Smart TV cuyo navegador puede ser un Chromium antiguo. 

El sistema se utiliza mediante navegador; no requiere instalar aplicaciones.

---

## 3. Filosofía operativa

Desde el principio se buscó que el sistema funcionara para personas trabajando bajo presión.

No estamos diseñando una aplicación de escritorio convencional.

Los meseros:

- utilizan celulares;
- están caminando;
- atienden clientes;
- necesitan pocos toques;
- no deberían navegar por menús administrativos durante el servicio.

La regla de uso principal terminó siendo:

> **Mesa → plato → Enviar a cocina.**

La documentación del proyecto conserva precisamente ese flujo de tres acciones. 

---

## 4. Cocina

Los pedidos enviados aparecen en una Smart TV.

La cocina no necesita conocer:

- precios;
- totales;
- bebidas que no requieren preparación.

La pantalla está diseñada específicamente como herramienta operativa de cocina.

Un detalle humano importantísimo apareció durante el desarrollo:

**una de las personas de cocina puede no leer con fluidez.**

Por eso se decidió incorporar fotografías de los platos.

Las fotografías no son decoración ni una característica estética: funcionan como mecanismo de reconocimiento del pedido.

---

## 5. Fotografías de platos

Inicialmente las fotografías tenían que colocarse manualmente dentro del proyecto y volver a desplegar la aplicación.

Eso era poco práctico.

Se diseñó entonces un sistema donde el dueño puede:

**Editar carta → elegir plato → tomar/elegir fotografía → subir.**

La imagen aparece posteriormente en cocina.

La documentación confirma que:

- las fotografías se comprimen desde el celular;
- se almacenan como JPEG;
- cocina mantiene fallback a texto;
- cambiar una foto no requiere republicar toda la aplicación;
- las fotografías se actualizan automáticamente;
- bebidas no utilizan fotografía. 

---

## 6. Carta editable

Otro problema original era que la carta estaba definida en código.

Modificar:

- producto;
- nombre;
- precio;
- disponibilidad;

implicaba modificar código.

Se decidió mover la carta a D1.

Actualmente los productos pueden administrarse desde la aplicación.

Los productos tienen un **código estable**, mientras que nombre y precio pueden cambiar.

Esto protege el histórico.

Por ejemplo:

un producto vendido ayer a S/ 22 debe continuar apareciendo en esa venta a S/ 22 aunque hoy su precio sea S/ 25.

La documentación confirma que cambiar o eliminar productos del catálogo no modifica ventas históricas. 

---

## 7. Disponible vs. “Se acabó”

Durante las pruebas apareció una distinción importante.

Existen dos conceptos diferentes.

### No disponible

Es una decisión administrativa.

Ejemplo:

> “Este plato ya no estará en la carta durante varias semanas.”

Puede permanecer apagado indefinidamente.

### Se acabó

Es temporal.

Ejemplo:

> “Hoy se terminó el cuy.”

No debe permanecer apagado al día siguiente.

---

## 8. Restauración automática después de tres horas

Durante nuestra conversación se discutió específicamente cuánto debía durar el estado “Se acabó”.

La decisión final de el administrador fue:

> **Exactamente tres horas desde el momento en que se marca agotado.**

No depende del turno.

No depende de la hora de apertura.

No depende de que alguien recuerde reactivarlo.

Ejemplo:

**1:30 p. m.**

Producto marcado como agotado.

↓

**4:30 p. m.**

Disponible automáticamente.

La razón operacional fue evitar llegar a una nueva jornada y encontrar productos todavía marcados como agotados por el día anterior.

---

## 9. Decisión técnica importante del agotado

Posteriormente apareció una solución mejor que ejecutar un temporizador.

Se guardan:

- `agotado_desde`
- `agotado_hasta`

El servidor calcula:

> ¿Ya pasó `agotado_hasta`?

Si sí, el producto se considera disponible.

No existe cron.

No existe `setTimeout` de tres horas.

No existe un proceso que tenga que “despertar” para reactivarlo.

La documentación actual confirma esta arquitectura. 

---

## 10. Marcar agotado desde la pantalla del mesero

Las pruebas reales descubrieron otro problema.

Cuando se terminaba algo, el mesero tenía que abandonar la mesa y entrar a administración de carta.

Eso era demasiado lento.

Se decidió permitir hacerlo directamente desde la pantalla donde toma pedidos.

Pero tampoco convenía colocar un botón enorme de “AGOTADO” al lado de cada producto porque un mesero apurado podría tocarlo accidentalmente.

La solución elegida fue:

> **Mantener presionado aproximadamente 600 ms.**

Un toque normal continúa agregando el producto.

Mantener presionado permite marcarlo como agotado.

Puede utilizar vibración corta como confirmación cuando el teléfono lo permita.

El producto agotado no desaparece: permanece visible, tachado/atenuado, indicando que existe pero se acabó.

Esto también está documentado como implementado. 

---

## 11. Descubrimiento durante pruebas: “Porciones”

Cuando el sistema comenzó a probarse en condiciones reales apareció otro problema.

Originalmente existían:

- Platos
- Bebidas

Pero en el restaurante también existen:

- papas;
- ensalada;
- arroz adicional;
- huevo;
- salsas;
- guarniciones;
- otras porciones.

Crear simplemente una tercera constante habría solucionado el problema inmediato, pero habría creado otro posteriormente.

Por eso se tomó una decisión más general:

> **Las categorías deben ser configurables.**

Actualmente existen inicialmente:

- Platos
- Bebidas
- Porciones

pero el sistema permite incorporar otras categorías posteriormente sin modificar código. 

---

## 12. “Categoría” y “va a cocina” no son lo mismo

Esta fue una decisión arquitectónica importante.

Antes:

> PLATO = va a cocina.

Pero una porción también puede ir a cocina.

Y eventualmente podría existir:

> Postres → algunos preparados en cocina.

Por ello cada categoría define:

`va_a_cocina`

y cuando se crea un item, esa propiedad queda congelada en el item.

Esto evita que modificar una categoría en el futuro reescriba conceptualmente pedidos históricos.

La revisión actual del contrato establece explícitamente que cocina, estados de mesa y cierre de comandas utilizan `va_a_cocina`, no `tipo = PLATO`. 

---

## 13. Dashboard de INGRESOS / ventas

Una de las grandes ideas posteriores fue aprovechar toda la información que ya generaba el sistema.

Cuando el mesero:

> cobra y cierra una mesa,

la información no debería desaparecer.

Debe convertirse en información de negocio.

Así nació el dashboard de ventas.

---

## 14. Concepto inicial del dashboard

el administrador imaginó aproximadamente:

parte superior izquierda:

- registro;
- fecha;
- hora;

zona derecha:

- gráficas;
- total vendido durante el día;

registro de pedidos:

- mesa;
- platos;
- cantidad;
- total vendido;

además:

> **ranking de platos.**

La idea fue evolucionando posteriormente.

---

## 15. Dashboard de ventas actual

La documentación confirma que actualmente `/ventas` muestra:

- fecha;
- hora;
- turno;
- total vendido;
- cantidad de pedidos;
- ticket promedio;
- platos/bebidas vendidos;
- ventas por hora;
- ventas por turno;
- ventas por categoría;
- registro de ventas;
- detalle de cada pedido;
- productos más vendidos;
- tiempo promedio de cocina;
- rotación promedio;
- rotación por mesa. 

También existen filtros.

Y exportación a Excel.

El Excel contiene varias hojas para análisis.

---

## 16. El tiempo de los pedidos

Claude observó que el sistema ya medía cuánto tardaba un pedido.

el administrador preguntó:

> “¿De qué manera me sirve saber el tiempo de los pedidos?”

La respuesta conceptual fue que esos tiempos permiten transformar la aplicación de una simple comandera en una herramienta de gestión.

Por ejemplo:

- tiempo promedio de preparación;
- platos que suelen tardar más;
- horas donde cocina se congestiona;
- diferencias entre turnos;
- detectar pedidos anormalmente lentos;
- rotación de mesas.

Finalmente parte de esas métricas terminó integrada al dashboard de ventas. 

---

## 17. Idea del sistema de EGRESOS

Después apareció un problema mucho más interesante.

Si el dashboard permite conocer ingresos:

> ¿qué pasa con los egresos?

En el restaurante existen compras cotidianas realizadas por diferentes trabajadores.

Ejemplos:

- aceite;
- atún;
- pollo;
- verduras;
- gas;
- arroz;
- etc.

No las realiza una única persona.

Cualquier trabajador puede recibir:

> “Ve a comprar aceite.”

Actualmente esa información puede perderse.

---

## 18. Idea original de la aplicación de gastos

el administrador imaginó:

Trabajador abre celular.

↓

Selecciona producto.

↓

Introduce cantidad.

↓

Introduce monto.

↓

Envía.

↓

El gasto aparece automáticamente en un dashboard.

---

## 19. Restricción humana fundamental

Una de las personas importantes dentro de la operación:

> **puede no leer con fluidez ni escribir.**

Pero sí:

- reconoce productos;
- cuenta;
- suma;
- entiende números.

Eso cambió completamente la interfaz propuesta.

Por eso el sistema de gastos se diseñó alrededor de:

- emojis;
- botones grandes;
- poco texto;
- teclado numérico;
- productos predefinidos.

La especificación del módulo conserva esta filosofía y exige que registrar un gasto pueda hacerse en menos de 15 segundos. 

---

## 20. Flujo de gastos

El flujo terminó simplificado a:

> **Producto → Cantidad → Monto → Enviar**

La unidad normalmente ya pertenece al producto.

Ejemplo:

Aceite → litros.

Pollo → kg.

Gas → balón.

Así el trabajador no tiene que elegirla cada vez.

---

## 21. Identificación del trabajador

No se implementó autenticación compleja.

La primera vez:

> “¿Quién eres?”

El trabajador selecciona su nombre.

El teléfono lo recuerda mediante almacenamiento local.

Existe también la posibilidad de utilizar un nombre nuevo.

No pretende ser seguridad ni auditoría fuerte.

Es identificación operativa. 

---

## 22. Comprobante

Durante nuestra conversación apareció la posibilidad de adjuntar una fotografía del comprobante.

La idea inicial fue:

después de introducir el monto:

> “¿Quieres agregar comprobante?”

NO → enviar inmediatamente.

SÍ → subir fotografía.

La intención era utilizar comprobantes principalmente para compras grandes, porque en pequeñas compras cotidianas muchas veces ni siquiera existe boleta.

Posteriormente, sin embargo, la especificación técnica terminó dejando fotografías de comprobantes **fuera del alcance actual**.

Por tanto:

> fue una idea discutida, pero NO forma parte del módulo implementado actualmente. 

---

## 23. Dashboard de EGRESOS

el administrador fue muy insistente en algo:

> **NO mezclar ingresos y egresos todavía.**

El dashboard de gastos debe mostrar solamente gastos.

La razón:

un proyecto enorme es más difícil de construir y mantener.

Mejor:

- módulo pequeño de ingresos;
- módulo pequeño de egresos;

aunque posteriormente puedan existir conexiones.

---

## 24. Estado actual del módulo de gastos

Actualmente existen:

`/gastos`

Registro desde celular.

`/gastos/panel`

Dashboard del dueño.

`/gastos/productos`

Administración de productos.

El dashboard permite analizar:

- totales;
- promedios;
- categorías;
- trabajadores;
- horas;
- evolución;
- ranking;
- detalle;
- fechas/rangos;
- exportación Excel. 

---

## 25. Gastos fijos y variables

Durante la conversación el administrador recordó que existen:

- gastos fijos;
- gastos variables.

Esto posteriormente se incorporó.

Cada producto puede clasificarse.

La clasificación queda **congelada al registrar el gasto**.

Esto es importante.

Si en marzo se reclasifica un producto:

> los gastos de enero no deben cambiar retroactivamente.

El histórico conserva la clasificación original. 

---

## 26. Ranking de gastos

Originalmente podía ordenarse por cantidad.

Se detectó que eso era engañoso.

Ejemplo:

10 compras pequeñas no necesariamente representan más dinero que una compra de gas.

Por eso el ranking terminó ordenándose por:

> **dinero gastado.**

Su nombre actual es:

> **“En qué se va la plata”.** 

---

## 27. Visión futura: ingresos + egresos

Conceptualmente, el administrador se dio cuenta de que ya estaba construyendo algo parecido a:

> sistema de ingresos + sistema de egresos + operación.

Eso permitiría eventualmente conocer:

**Ingresos − egresos = panorama económico del negocio.**

Pero se decidió explícitamente **no construir todavía un dashboard gigante mezclándolo todo**.

---

## 28. ERP

En esta conversación el administrador preguntó:

> “¿Qué es ERP?”

La relación con el proyecto apareció porque el sistema está comenzando a tocar diferentes áreas del negocio:

- pedidos;
- cocina;
- ventas;
- gastos;
- catálogo;
- análisis.

Se explicó que un ERP integra distintas operaciones de una empresa.

Sabores Andinos todavía no necesita convertirse en uno monolítico, pero conceptualmente está empezando a adquirir algunas de esas características.

---

## 29. Idea futura: delivery

Posteriormente el administrador planteó una idea completamente independiente.

En su zona prácticamente no existe servicio de delivery de restaurantes hacia casas.

La observación fue:

> si ningún restaurante ofrece delivery, Sabores Andinos podría convertirse en el primero.

Comenzó a imaginar la experiencia desde el cliente:

> “Tengo hambre → quiero pedir → Sabores Andinos tiene delivery.”

Pero la idea se detuvo antes de especificarla completamente porque el administrador decidió volver primero al módulo de egresos.

Por tanto:

**delivery es una idea futura, no una especificación cerrada ni una implementación actual.**

---

## 30. Diseño visual

Una vez que la lógica empezó a funcionar, el administrador planteó:

> falta poner marca, colores y diseño profesional.

La decisión fue dejar esa etapa relativamente para el final.

Primero:

> funcionalidad.

Después:

> identidad visual.

---

## 31. Apple / Liquid Glass

el administrador recordó haber visto en TikTok un desarrollador que había recreado el estilo visual de Apple y publicado código en GitHub.

Investigamos alternativas relacionadas con:

- Liquid Glass;
- componentes React;
- sistemas de diseño modernos.

La conclusión conceptual fue:

> no copiar literalmente Apple.

Especialmente porque las pantallas operativas necesitan claridad y rendimiento.

---

## 32. shadcn/ui y alternativas

También investigamos sistemas modernos de componentes.

Entre las opciones discutidas aparecieron:

- shadcn/ui;
- Origin UI;
- Magic UI;
- Aceternity;
- HeroUI;
- repositorios de componentes como 21st.dev y otros ecosistemas similares.

La idea interesante fue:

> **usar un sistema de diseño para evitar diseñar cada pantalla desde cero.**

Sin embargo, existe una consideración fundamental:

**Sabores Andinos actualmente utiliza SvelteKit.**

Por tanto, cualquier biblioteca específica de React no puede introducirse mecánicamente en el proyecto actual.

Los principios visuales sí pueden reutilizarse; la implementación debe respetar el stack existente.

---

## 33. Filosofía del diseño futuro

La interfaz debería diferenciar entre pantallas operativas y analíticas.

### Meseros

Prioridad:

- velocidad;
- botones grandes;
- legibilidad;
- pocas animaciones.

### Cocina

Prioridad absoluta:

- contraste;
- reconocimiento;
- estabilidad;
- cero decoración innecesaria.

### Dashboards

Aquí sí puede existir:

- mejor tipografía;
- tarjetas;
- gráficas;
- animaciones discretas;
- glassmorphism/Liquid Glass moderado;
- identidad visual.

---

## 34. Posibilidad de vender el producto

En algún momento apareció la idea:

> “¿Y si esto se pudiera vender?”

Se discutió que una buena arquitectura sería separar:

- lógica del producto;
- identidad del restaurante.

Así elementos como:

- nombre;
- logo;
- colores;
- branding;

podrían convertirse en configuración.

Conceptualmente eso permitiría reutilizar el sistema en otros restaurantes.

No significa que actualmente sea un SaaS ni que esa comercialización esté implementada.

Es una posible dirección futura.

---

## 35. Crecimiento extremadamente rápido

El proyecto creció muchísimo en pocos días.

Una captura mostró la carpeta:

`C:\dev\nexo-restaurant`

con aproximadamente:

- 280 MB;
- 4,163 archivos;
- 785 carpetas.

La carpeta había sido creada el 4 de agosto de 2026. 

Buena parte de ese tamaño seguramente corresponde a dependencias y archivos generados, no a miles de archivos escritos manualmente.

---

## 36. Claude y los límites de contexto

Gran parte del desarrollo se realizó trabajando intensamente con Claude.

Llegaste a aproximadamente:

- 89%;
- después 95%;

de la ventana de contexto.

También agotaste una gran parte de los límites del plan en apenas unos días.

Eso generó una preocupación:

> todo el conocimiento del proyecto estaba viviendo dentro de una conversación.

---

## 37. Nacimiento de la estrategia de documentación

Por eso apareció una de las decisiones más importantes de toda esta conversación:

> **El proyecto no debe vivir dentro de la memoria de una IA.**

Debe vivir dentro del repositorio.

Comenzamos a proponer documentos Markdown como:

- `PROJECT_HANDOFF.md`
- `ARCHITECTURE.md`
- `DATABASE.md`
- `ROADMAP.md`
- `CURRENT_STATE.md`

La filosofía terminó siendo:

> cualquier agente nuevo debería poder leer documentación y continuar el proyecto sin necesitar la conversación anterior.

---

## 38. Cómo evolucionó realmente la documentación

El proyecto terminó creando muchos documentos.

En la captura actual existen aproximadamente 19 documentos dentro de `/docs`.

Entre ellos:

- `BRIEFING-PARA-OTRO-AGENTE.md`
- `COMO-SE-USA.md`
- `CONTRATO.md`
- diferentes `ESTADO-*`
- diferentes `TAREA-CODEX-*`
- prompts específicos.

La consecuencia fue el problema contrario:

> ahora hay demasiada documentación.

Por eso nuestra tarea actual inmediatamente anterior a esta petición era **consolidarla sin perder conocimiento**.

---

## 39. CONTRATO.md

Actualmente existe un documento particularmente importante:

> `docs/CONTRATO.md`

Tiene aproximadamente 90 KB según la captura.

Es el documento normativo.

Los agentes deben tratarlo como:

> **fuente de verdad técnica.**

Entre otras cosas establece reglas sobre:

- arquitectura;
- API;
- nombres;
- dinero;
- timestamps;
- zonas horarias;
- cocina;
- categorías;
- comportamiento de productos;
- restricciones del sistema. 

---

## 40. Algunas reglas técnicas fundamentales

Entre las reglas actuales:

### Dinero

Siempre enteros en céntimos.

Nunca `float`.

Ejemplo:

S/ 18.50 → `1850`.

### Tiempo

Epoch UTC en milisegundos.

### Zona horaria

Lógica operativa:

`America/Lima`.

Esto es especialmente importante porque Cloudflare corre en UTC. 

### Cliente

El navegador nunca decide:

- precios;
- destino de cocina.

Eso lo decide el servidor.

---

## 41. Ausencia de contraseñas

Otra decisión que aparece repetidamente:

actualmente el sistema no utiliza autenticación real.

Eso significa que ciertas pantallas administrativas pueden abrirse mediante su URL.

Es una decisión consciente de alcance actual, no algo que deba “arreglar” automáticamente un agente.

---

## 42. Testing real

Algo muy importante cambió recientemente:

**el sistema empezó a probarse en operación real.**

Eso produjo inmediatamente descubrimientos que no habían aparecido durante desarrollo:

- necesidad de Porciones;
- necesidad de marcar agotado directamente desde mesa;
- necesidad de restauración temporal;
- detalles reales de interacción.

Este cambio es importante filosóficamente:

> a partir de ahora, observaciones del restaurante tienen más valor que especulación desde escritorio.

---

## 43. Estado de producción

Los documentos actuales indican que varias funcionalidades ya están publicadas, mientras otras recientes todavía aparecen como no desplegadas.

Por ejemplo:

el dashboard de ventas figura publicado. 

El módulo de egresos figura terminado y publicado. 

La carta editable figura publicada. 

Pero documentos recientes de categorías y agotado todavía indican **No desplegado** en sus respectivas entregas.  

Por eso cualquier agente nuevo debe **comprobar el servidor antes de asumir qué está desplegado**, algo que el propio briefing actual ya advierte explícitamente. 

---

## 44. Claude → Codex

Cuando Claude comenzó a quedarse sin contexto, apareció la idea de pasar el proyecto a Codex.

La estrategia fue:

1. preservar conocimiento en `.md`;
2. abrir sesión nueva;
3. hacer que Codex lea primero briefing;
4. después leer documento específico de tarea;
5. ejecutar únicamente esa tarea.

Esto evita llenar el contexto con toda la historia.

---

## 45. Prompts cortos, documentos largos

El proyecto terminó desarrollando una metodología bastante buena:

**Prompt del agente: corto.**

**Especificación: archivo Markdown.**

Ejemplo documentado para fotografías:

Codex recibe instrucciones de leer:

1. briefing;
2. tarea específica;
3. contrato como fuente normativa.

Después empieza a trabajar. 

Esto reduce muchísimo el consumo de contexto.

---

## 46. Antigravity

Posteriormente el administrador incorporó Google Antigravity al conjunto de herramientas.

Investigamos la diferencia entre:

- Antigravity;
- Antigravity IDE.

Conceptualmente:

Antigravity está más orientado a dirigir agentes y tareas.

Antigravity IDE mantiene la experiencia tradicional de programación con mayor control directo sobre archivos/código.

La idea de tener varios agentes encajó muy bien con la metodología que ya estaba apareciendo.

---

## 47. Equipo actual de modelos

el administrador mencionó tener disponibles:

- Gemini 3.6 Flash;
- GPT-5.6 Sol;
- Opus 5.

En ese momento los tokens de GPT-5.6 y Opus estaban temporalmente agotados, pero se repondrían.

Eso llevó a otra decisión:

> **No desperdiciar modelos caros en tareas fáciles.**

---

## 48. División propuesta del trabajo

La estrategia discutida fue aproximadamente:

### Gemini Flash

Trabajo rápido/mecánico:

- leer archivos;
- resumir;
- documentación;
- cambios repetitivos;
- CRUD sencillo;
- estilos simples;
- exploración inicial.

### GPT-5.6 Sol

Trabajo técnico importante:

- arquitectura;
- debugging;
- integración;
- refactors;
- APIs;
- revisión de implementación;
- problemas con varias capas.

### Opus 5

Reservarlo para:

- problemas particularmente ambiguos;
- decisiones difíciles;
- bugs complejos;
- arquitectura delicada;
- situaciones donde modelos más baratos se atascan.

La filosofía:

> **Opus no debería estar cambiando veinte botones.**

---

## 49. Pipeline multiagente

También planteamos algo parecido a:

**Flash → explora y prepara.**

↓

**5.6 → revisa el plan.**

↓

**Flash → ejecuta partes mecánicas.**

↓

**5.6 → integra/prueba.**

↓

**Opus → entra solamente si existe un bloqueo serio.**

Esto convierte los modelos en una especie de pequeño equipo técnico.

---

## 50. Principio fundamental para los agentes

Ningún agente debería comenzar desde cero preguntando:

> “¿Qué es Sabores Andinos?”

Debe leer documentación.

Y después de trabajar debe dejar información suficiente para el siguiente.

La conversación deja de ser la memoria.

El repositorio se convierte en la memoria.

---

## 51. Situación actual de `/docs`

Actualmente tienes una carpeta con alrededor de 19 documentos.

Hay bastante duplicación porque para varias funcionalidades existen:

**TAREA → implementación original**

y después:

**ESTADO → resultado final.**

Ejemplos:

- agotado;
- carta editable;
- categorías;
- dashboard;
- egresos;
- fotos.

Eso es útil históricamente, pero caro para un agente nuevo porque consume contexto y puede contener información antigua.

---

## 52. Próximo trabajo que acabábamos de decidir

Justo antes de pedir este contexto completo, me preguntaste:

> “¿Puedes organizarlos y reducirlos sin perder contexto pero para así tener algo más exacto?”

La respuesta fue sí.

La dirección propuesta es reducir los documentos activos a algo parecido a:

```text
docs/

CONTRATO.md
CONTEXTO.md
ESTADO-ACTUAL.md
PENDIENTES.md
COMO-SE-USA.md
```

Y conservar los antiguos documentos de tareas terminadas como:

```text
docs/historico/
```

o equivalente.

**No deberían borrarse inmediatamente**, porque contienen razonamientos y pruebas útiles.

Pero tampoco deberían ser lectura obligatoria para cada nuevo agente.

---

## 53. Principio para consolidar documentación

No simplemente concatenar archivos.

Hay que distinguir:

### Normativa

Cómo DEBE funcionar.

→ `CONTRATO.md`

### Contexto

Qué es el producto y por qué existe.

→ `CONTEXTO.md`

### Estado

Qué está implementado AHORA.

→ `ESTADO-ACTUAL.md`

### Trabajo futuro

Qué falta.

→ `PENDIENTES.md`

### Operación humana

Cómo usarlo.

→ `COMO-SE-USA.md`

### Historia

Cómo llegamos hasta aquí.

→ `/historico`

Eso evitará que un agente confunda una orden vieja con el comportamiento actual.

---

## 54. Algo importantísimo sobre documentos antiguos

Ya detectamos casos donde documentación antigua quedó obsoleta.

Por eso el briefing actual literalmente advierte:

> comprobar contra servidor antes de creerle al documento.

Eso significa que durante la consolidación:

**el estado más reciente debe prevalecer sobre las órdenes antiguas**, excepto cuando entre en conflicto con `CONTRATO.md`, que es normativo. 

---

## 55. Artifact de Claude

Intentaste pasarme un enlace de Claude:

`claude.ai/code/artifact/...`

No podía acceder directamente porque requería la sesión/organización de Claude.

Después proporcionaste una copia HTML del artifact y entonces sí pudimos acceder a su contenido.

Esto confirmó otra cosa práctica:

> cuando un recurso está encerrado dentro de una plataforma, conviene exportarlo al proyecto en lugar de depender del enlace.

---

## 56. Estado conceptual del producto

Sabores Andinos actualmente puede entenderse como varios módulos:

```text
SABORES ANDINOS
│
├── Operación
│   ├── Salón / Meseros
│   ├── Mesas
│   ├── Carta
│   └── Disponibilidad
│
├── Cocina
│   ├── Comandas
│   ├── Fotografías
│   └── Tiempos
│
├── Ingresos
│   ├── Ventas
│   ├── Ranking
│   ├── Métricas
│   └── Excel
│
├── Egresos
│   ├── Registro móvil
│   ├── Productos
│   ├── Fijo / Variable
│   ├── Dashboard
│   └── Excel
│
└── Futuro
    ├── Delivery
    ├── Panel ejecutivo
    ├── Branding profesional
    ├── Posible producto multi-restaurante
    └── Más automatización
```

---

## 57. Filosofía que terminó emergiendo

Aunque originalmente no lo planteaste así, durante estos días terminaste trabajando aproximadamente con este ciclo:

> **Problema real → idea sencilla → especificación `.md` → agente implementa → pruebas → observación del restaurante → nueva iteración.**

Y creo que esta es probablemente **la pieza de contexto más importante para cualquier agente que continúe el proyecto**.

No debe sobreingenierizar.

No debe inventar características porque “un ERP debería tenerlas”.

No debe convertir una necesidad pequeña en un sistema gigantesco.

Primero debe resolver el problema operativo concreto.

---

## 58. Prioridad de fuentes para un agente nuevo

Yo establecería este orden:

**1. Código y base reales**

Lo que verdaderamente existe.

↓

**2. `CONTRATO.md`**

Reglas normativas. 

↓

**3. Estado actual consolidado**

Qué está terminado y desplegado.

↓

**4. Briefing/contexto**

Por qué existe cada cosa.

↓

**5. Documento de la tarea actual**

Qué debe implementar.

↓

**6. Documentos históricos**

Solo si necesita comprender por qué se tomó una decisión.

---

## 59. Qué NO debería hacer un agente nuevo

No debería:

- rehacer módulos que ya funcionan;
- cambiar stack sin motivo;
- introducir dependencias porque sí;
- convertir dinero a floats;
- ignorar `America/Lima`;
- romper ES2018;
- enviar precios desde cliente;
- mezclar ingresos y egresos prematuramente;
- cambiar históricos cuando cambia catálogo;
- asumir que categoría = cocina;
- implementar autenticación sin que se solicite;
- introducir sonidos en cocina;
- diseñar pensando únicamente en computadora;
- sacrificar velocidad operativa por estética;
- confiar ciegamente en documentación antigua sin comprobar el estado actual.

Varias de estas restricciones están expresamente recogidas por el contrato técnico. 

---

## 60. Dónde estamos exactamente ahora

El proyecto ya pasó de:

> “Tengo una idea para una aplicación.”

a:

> **“Tenemos un sistema funcional y estamos descubriendo requisitos mediante uso real.”**

Eso es un cambio importante.

La siguiente etapa no debería consistir en agregar veinte funcionalidades.

Debería consistir en:

**consolidar documentación → continuar pruebas reales → corregir fricción → estabilizar → después mejorar diseño/branding.**

Y paralelamente conservar las ideas futuras —como delivery o comercialización— sin mezclarlas todavía con el núcleo operativo.

---

## RESUMEN ULTRACORTO PARA OTRO AGENTE

Si alguna vez no quieres pasarle todo lo anterior, puedes pasarle esto:

> **Sabores Andinos es un sistema web operativo para un restaurante real de Perú. Está construido con SvelteKit/Svelte 5 + TypeScript, Cloudflare Pages y D1, con compatibilidad ES2018 para una Smart TV antigua. El sistema cubre salón/meseros, cocina, carta editable, disponibilidad temporal, categorías dinámicas, fotografías de platos, dashboard de ventas y módulo independiente de egresos. Se diseña para trabajadores reales usando celulares bajo presión y para una cocina donde parte del personal puede no leer con fluidez, por lo que simplicidad, botones grandes, fotografías y mínima escritura son requisitos operativos. Los ingresos y egresos permanecen separados. El histórico se congela al momento de cada operación. `docs/CONTRATO.md` es la fuente normativa. Antes de cambiar código hay que leer el briefing, contrato y documento específico de la tarea, verificar el estado real y no rehacer funcionalidades existentes. El proyecto se desarrolla mediante especificaciones Markdown y múltiples agentes de IA; la documentación del repositorio, no las conversaciones, debe ser la memoria permanente del producto.**

Y sí: **este mensaje ya puede servir como el “contexto histórico maestro” de nuestra conversación**. Lo ideal es que la limpieza de `/docs` que acabamos de iniciar convierta todo esto en documentación mucho más compacta para que nunca más tengas que arrastrar una conversación gigantesca de una IA a otra.
