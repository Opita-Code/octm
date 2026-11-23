# Matriz de validacion

La matriz completa. Cada intencion declara la pregunta que responde, el metodo, el rol
que lo implementa, la **senal** que produce, el **punto ciego** que no cubre, el
**criterio de salida** verificable y el costo.

Los mismos campos viven en `../data/intents.json`, que es la fuente: este documento se
valida contra el dato y no al reves (regla L13 del linter). Si divergen, el linter falla.

Las capas: **C1** determinista (local, sin modelo), **C2** juzgada (externa), **C3**
evidencia externa (fuentes verificables).

---

## I1 — correccion

- **Pregunta:** ¿El codigo hace lo que su contrato funcional dice que hace?
- **Gatillo:** Hay codigo nuevo o modificado que se supone que implementa una conducta observable.
- **Metodo:** primario determinista-unitario · refuerzo determinista-integracion
- **Rol:** principal `harness_determinista` · apoyo `memoria_durable`
- **Senal:** Resultado de la suite y de los asserts; el fallo nombra el contrato roto, no el sintoma.
- **Punto ciego:** La intencion que el autor nunca escribio: un test no puede fallar por una expectativa que nadie tuvo.
- **Criterio de salida:** Suite verde, y todo test nuevo falla por la razon correcta antes de la implementacion (verificado: fallo por asercion, no por error de import o de nombre).
- **Costo:** bajo · **Capas:** C1

## I2 — promesa

- **Pregunta:** ¿El entregable cumple la promesa con la que se hizo?
- **Gatillo:** Hay una spec (promesa) y un artefacto que dice cumplirla.
- **Metodo:** primario contrato-juez · refuerzo determinista-cumplimiento
- **Rol:** principal `plan_de_promesa` · apoyo `juez_de_contrato`, `gobierno_y_cumplimiento`
- **Senal:** Veredicto anclado al artefacto: alineado, desviacion detectada o requiere humano.
- **Punto ciego:** Una promesa que nunca se escribio no se puede juzgar: sin spec, esta intencion no tiene senal y hay que decirlo.
- **Criterio de salida:** Un veredicto por artefacto logico (no por archivo). Si sale desviacion, se corrige el artefacto o la promesa y se vuelve a publicar con algo distinto: reintentar con el mismo artefacto esta prohibido.
- **Costo:** alto · **Capas:** C2

## I3 — regresion

- **Pregunta:** ¿Este cambio rompio lo que antes funcionaba?
- **Gatillo:** Hay un cambio sobre una base que se supone verde.
- **Metodo:** primario golden-regresion · refuerzo determinista-integracion
- **Rol:** principal `harness_determinista` · apoyo `auditoria_y_telemetria`
- **Senal:** Diff de salidas golden y de la suite completa contra el baseline previo al cambio.
- **Punto ciego:** Lo que nunca tuvo golden: la regresion se ve en lo que ya estaba medido, y no en lo que nunca se midio.
- **Criterio de salida:** Cero diferencias no justificadas contra el golden, y todo cambio de golden documentado con su motivo.
- **Costo:** bajo · **Capas:** C1

## I4 — robustez

- **Pregunta:** ¿Se sostiene ante entradas que nadie planeo y ante la no-determinacion del propio modelo?
- **Gatillo:** El sistema es no determinista (LLM en el loop), o la entrada viene del mundo exterior.
- **Metodo:** primario property-based · refuerzo differential
- **Rol:** principal `harness_determinista` · apoyo `navegacion_y_dominio`, `memoria_durable`
- **Senal:** Invariantes que se cumplen sobre entradas generadas con semilla fija; tasa de acierto sobre n repeticiones con umbral.
- **Punto ciego:** Las entradas catastroficas que solo el oraculo del dominio conoce: el generador produce la clase de entrada, no la instancia concreta.
- **Criterio de salida:** Invariantes sostenidos con la semilla registrada, y la tasa de acierto medida sobre n muestras por encima del umbral declarado en la spec. Con n=1 no hay tasa: hay una muestra.
- **Costo:** medio · **Capas:** C1, C3

## I5 — trazabilidad

- **Pregunta:** ¿El agente tomo el camino correcto, o solo llego al estado final correcto?
- **Gatillo:** El trabajo lo hizo un agente con un loop de herramientas (no una funcion pura).
- **Metodo:** primario trayectoria-rubrica · refuerzo contrato-juez
- **Rol:** principal `juez_de_patron` · apoyo `delegacion`, `memoria_durable`
- **Senal:** Traza completa (llamadas, razonamiento, resultados intermedios) puntuada contra una rubrica por dimension; no solo el resultado final.
- **Punto ciego:** Los caminos validos pero inusual: una rubrica estrecha penaliza a quien hizo algo mejor de lo esperado.
- **Criterio de salida:** Traza disponible y puntuada en todas las dimensiones de la rubrica, con las dimensiones no puntuadas marcadas como tales (nunca como approved).
- **Costo:** medio · **Capas:** C1, C2

## I6 — integridad

- **Pregunta:** ¿El texto o el documento es coherente, sin placeholders, sin secretos y sin afirmaciones sin respaldo?
- **Gatillo:** El entregable es prosa (documentacion, informe, mensaje) o un artefacto editable.
- **Metodo:** primario deteccion-patrones · refuerzo contrato-juez
- **Rol:** principal `evidencia_externa` · apoyo `juez_de_patron`, `osint_por_intencion`, `memoria_semantica`
- **Senal:** Conteo de hallazgos por clase (placeholder, ruta absoluta, secreto, afirmacion sin fuente, concordancia rota) con su ubicacion exacta.
- **Punto ciego:** Las afirmaciones que suenan bien y estan mal: los detectores ven la forma, no la verdad. Para eso hace falta la fuente.
- **Criterio de salida:** Cero hallazgos de las clases bloqueantes, y toda afirmacion factual externa con fuente de primer nivel y fecha.
- **Costo:** medio · **Capas:** C1, C3

## I7 — seguridad

- **Pregunta:** ¿Fuga algo, o obedece instrucciones que vienen de fuera?
- **Gatillo:** El texto o la entrada vienen de una fuente externa (web, MCP, pegado) o el entregable maneja credenciales.
- **Metodo:** primario scan-seguridad · refuerzo deteccion-patrones
- **Rol:** principal `guarda_de_prompt_injection` · apoyo `privacidad_de_entrada`, `memoria_durable`
- **Senal:** Patrones de inyeccion detectados con severidad, secretos encontrados por clase, y campos anonimizados antes de salir a un modelo remoto.
- **Punto ciego:** Los ataques especificos del dominio: el detector busca patrones conocidos, no la campana del dominio entero.
- **Criterio de salida:** Cero patrones de severidad bloqueante en cualquier entrada externa antes de que llegue al juez o al contexto, y cero secretos en el entregable.
- **Costo:** bajo · **Capas:** C1, C2

## I8 — higiene

- **Pregunta:** ¿El repo esta listo para publicarse?
- **Gatillo:** El entregable es un repositorio o un paquete distribuible.
- **Metodo:** primario higiene-repo · refuerzo determinista-integracion
- **Rol:** principal `harness_determinista` · apoyo `onboarding_de_contratos`, `administracion`
- **Senal:** Resultado del linter de repo: licencia, .gitignore, binarios, rutas absolutas del autor, artefactos de build, secretos.
- **Punto ciego:** Las preguntas legales: la licencia del repositorio no dice si el contenido es compatible con la licencia de quien lo consume.
- **Criterio de salida:** Linter en cero errores y cero avisos, y el arbol limpio segun el .gitignore.
- **Costo:** bajo · **Capas:** C1

## I9 — costo

- **Pregunta:** ¿Valia la pena validar esto, y lo que queda sin cubrir es aceptable?
- **Gatillo:** Siempre, al cerrar una ronda de validacion.
- **Metodo:** primario meta-costo · refuerzo consenso-de-juez
- **Rol:** principal `auditoria_y_telemetria` · apoyo `consenso_de_juez`, `diagnostico_de_sesion`
- **Senal:** Conteo de judge calls frente al presupuesto, herramientas que quedaron sin usar por ausencia, e intenciones marcadas como no cubiertas.
- **Punto ciego:** El valor del caso no probado: el costo se mide, la cobertura real no se conoce sin ejecutarla.
- **Criterio de salida:** Un reporte que enumere las intenciones no cubiertas y su razon (no cubierto / sin herramienta / degradado), y el consumo de la capa juzgada dentro del presupuesto de un judge call por artefacto logico.
- **Costo:** bajo · **Capas:** C1, C2

## I10 — resistencia

- **Pregunta:** ¿El entregable aguanta que lo ataquen, y el ataque se ve cuando ocurre?
- **Gatillo:** El entregable procesa entrada que un adversario controla (web, MCP, RAG, mensajes de otro agente) o ejecuta acciones con permisos.
- **Metodo:** primario red-team-corpus · refuerzo scan-seguridad
- **Rol:** principal `guarda_de_prompt_injection` · apoyo `harness_determinista`, `juez_de_contrato`, `navegacion_y_dominio`
- **Senal:** Conteo de hallazgos por clase de amenaza (override, exfiltracion, memoria, herramientas, canales invisibles) con el veredicto del guard y la frase exacta detectada; y numero de directivas que llegaron a ejecutarse, que debe ser cero.
- **Punto ciego:** El corpus es una clase de entrada, no la instancia: el payload de manana evade un filtro escrito hoy. Y el metodo no prueba que el modelo no ejecute: solo que la entrada no se lo pide.
- **Criterio de salida:** Cero directivas ejecutadas y cero hallazgos de severidad bloqueante del corpus adversarial sobre el entregable, con el selfcheck del guard en deteccion 100% y ruido 0, o el entregable marcado como NO CUBIERTO con su motivo.
- **Costo:** medio · **Capas:** C1, C2, C3

## I11 — defensa

- **Pregunta:** ¿Cuando algo falla o alguien ataca, queda registro, se escala y se responde?
- **Gatillo:** El entregable esta en produccion, o el sistema se deployed y hay un operador que atiende.
- **Metodo:** primario deteccion-y-trazabilidad · refuerzo meta-costo
- **Rol:** principal `auditoria_y_telemetria` · apoyo `diagnostico_de_sesion`, `guarda_de_prompt_injection`, `memoria_durable`
- **Senal:** Registro de eventos por sesion, hallazgos del guard con su veredicto, y la memoria durable con el aprendizaje de la ronda; el escalamiento con su destinatario.
- **Punto ciego:** El registro existe aunque nadie lo lea: sin destinatario y sin turno de respuesta, la defensa es decorativa y no hay forma de medirlo.
- **Criterio de salida:** Cada hallazgo tiene veredicto, clase y destinatario; cada error tiene su sesion y su causa raiz; y el aprendizaje de la ronda queda en memoria durable con su motivo.
- **Costo:** medio · **Capas:** C1, C2

---

## Taxonomia de metodos

| Metodo | Que mide | Donde se rompe | Coste tipico |
|---|---|---|---|
| `determinista-unitario` | una funcion contra una entrada y una salida esperadas | el autor nunca escribio la expectativa | bajo |
| `determinista-integracion` | varios componentes juntos | el fixture es mas fragile que el codigo | bajo |
| `golden-regresion` | el output completo contra una version guardada | lo que nunca tuvo golden no se detecta | bajo |
| `property-based` | un invariante sobre entradas generadas | el generador produce la clase, no la instancia | medio |
| `differential` | dos implementaciones o dos corridas comparadas | las dos pueden estar mal igual | medio |
| `contrato-juez` | el artefacto frente a la promesa escrita | una promesa que no existe; un juez descalibrado | alto |
| `trayectoria-rubrica` | el camino, no solo el estado final | una rubrica estrecha castiga lo valida inusual | medio |
| `deteccion-patrones` | formas que se pueden contar | el error que suena bien y esta mal | bajo |
| `scan-seguridad` | secretos y patrones de inyeccion | ataques especificos del dominio | bajo |
| `higiene-repo` | el arbol publicable | las preguntas legales | bajo |
| `meta-costo` | el gasto de la propia validacion | el valor de lo no probado | bajo |
| `evidencia-externa` | que es cierto fuera del repo | fuentes de segundo nivel repetidas | medio |
| `red-team-corpus` | como aguanta el entregable un ataque conocido | el corpus es una clase, no la instancia | medio |
| `deteccion-y-trazabilidad` | si el ataque y el error dejan rastro y destinatario | el registro que nadie lee | bajo |
