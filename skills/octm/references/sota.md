# Estado del arte del testing con LLMs

Fuentes con fecha. Todo lo que el metodo afirma sobre el mundo exterior sale de aqui o
de la documentacion de un proyecto; una nota de prensa no es una fuente.

Regla de tiers, aplicada en todo el metodo:

- **Tier 1** — fuente primaria: un paper (revisado o en preprint), la documentacion
  tecnica oficial de un proyecto, la pagina oficial del proyecto sobre su propio
  metodo, un advisory o un registro. Se puede citar como hecho.
- **Tier 2** — fuente secundaria de autor identificable: un articulo editorial o de
  opinion (de un vendor o de un experto), un agregador o un motor de busqueda. Se abre
  la pagina y se cita solo lo que el propio texto afirma; nunca sostiene por si sola
  una afirmacion sobre version, fecha, CVE o fix.
- **Tier 3** — ruido (noticias, resumenes). Solo color; nunca sostiene una afirmacion
  sobre version, fecha, CVE o fix.

---

## 1. Que es una evaluacion y como se estructura

**Anthropic, "Demystifying evals for AI agents", 9 de enero de 2026.**
Fuente: https://www.anthropic.com/research/demystifying-evals-for-ai-agents (tier 1: pagina oficial del vendor sobre su propio metodo) — consultado el 2026-11-23.
- Una evaluacion es *un test para un sistema de IA*: se le da una entrada y se aplica
  **logica de calificacion** sobre la salida para medir el exito.
- El caso simple es de un turno; con agentes, lo normal es **multi-turn**: el agente
  recibe herramientas, una tarea y un entorno, ejecuta un loop (llamadas a herramientas y
  razonamiento) y actualiza el entorno; la calificacion comprueba el resultado con tests.
- **"Las salidas del modelo varian entre corridas, asi que corremos varias pruebas para
  producir resultados mas consistentes."** De aqui sale la regla de OCTM: n repeticiones
  y una tasa, no una muestra.
- Vocabulario que OCTM adopta: un **grader** puntua un aspecto; una tarea puede tener
  varios graders, cada uno con varias aserciones; la **transcripcion** (traza) es el
  registro completo de una prueba, con salidas, llamadas a herramientas, razonamiento y
  resultados intermedios; el **outcome** es el estado final del entorno; el
  **evaluation harness** es la infraestructura que corre las evals de punta a punta.

## 2. El harness es la variable, no solo el modelo

**Harness-Bench, "Evaluating Agent Harnesses across Models and Realistic Workflows",
arXiv 2605.27922 (v1 27 mayo 2026, rev. 15 octubre 2026).**
Fuente: https://arxiv.org/abs/2605.27922 (tier 1) — consultado el 2026-11-23.
- El rendimiento depende no solo del modelo base sino del **harness**: la capa que
  gestiona contexto, herramientas, estado, restricciones, permisos, trazas y recuperacion.
- Los benchmarks existentes o abstraen la ejecucion, comparan sistemas completos, o
  mantienen el harness fijo, lo que dificulta estudiar la variacion de la capa de ejecucion.
- El benchmark contiene **106 tareas sandbox offline** revisadas manualmente para
  realismo, resolubilidad, **verificabilidad por oraculo** e integridad.
- Cada corrida registra artefactos finales, trazas de ejecucion, estadisticas de uso y
  **salidas de validador**, lo que permite analizar mas alla de la finalizacion.
- Sobre **5.194 trayectorias** hay variacion sustancial en finalizacion, calidad de
  proceso, eficiencia y fallos entre combinaciones modelo-harness.
- Conclusion que OCTM adopta: la capacidad hay que reportarla **a nivel de configuracion
  de harness**, no atribuida al modelo base.

**FrontierHarness Eval, benchmark abierto de harnesses de coding agents.**
Fuente: https://frontierharness.org/ (tier 1) — consultado el 2026-11-23.
- Corre **21 configuraciones de harness**, entre ellas **Claude Code, Codex CLI y
  opencode**, sobre **5 modelos** y **62 tareas** de ingenieria de software, ciencia,
  datos, sistemas, ML y seguridad; compara tasa de acierto, coste y velocidad.
- Cada harness corre las mismas 62 tareas fijadas con cada modelo, **4 intentos
  puntuados por tarea**.
- **Los trials que pegan el limite de tiempo se califican igual** y el resultado del
  calificador cuenta.
- **Los fallos de infraestructura se excluyen del score y se registran aparte.**

Las dos reglas de puntuacion (calificar los trials agotados; excluir del score lo que
fallo por infraestructura, pero registrarlo) son las que OCTM adopta para sus reportes.

## 3. Evaluar el camino, no solo el final

**IBM, "AI Agent Testing", 25 de junio de 2026.**
Fuente: https://www.ibm.com/think/topics/ai-agent-testing (tier 2: articulo editorial del vendor, no documentacion tecnica; se cita solo lo que el propio texto afirma) — consultado el 2026-11-23.
- Probar un agente no es solo comprobar si la respuesta final es correcta, sino si **los
  caminos de razonamiento y las salidas intermedias** fueron apropiados.
- "El testing no es solo que un agente coincida con una salida esperada, sino asegurarse de
  que las salidas estan consistentemente bien razonadas, precisas y seguras, sea cual sea
  la entrada." De ahi: **validar el comportamiento ademas de los tests unitarios**.
- Los errores se **acumulan**: los agentes ejecutan cadenas de razonamiento y accion, y un
  error en cualquier punto se amplifica.
- Con el tiempo aparecen **regresion y drift**: el testing tiene que ser un bucle de
  feedback, no un benchmark estatico.

**LiteTrajEval, "Lightweight, Rubric-Guided Trajectory Evaluation for Production AI Agents",
arXiv 2610.03315.**
Fuente: https://arxiv.org/pdf/2610.03315 (tier 1) — consultado el 2026-11-23.
- Arquitectura de evaluacion de trayectorias **acotada en presupuesto** para agentes en
  produccion: combina evaluacion offline con rubrica explicita.

**LangSmith, "How to evaluate your agent with trajectory evaluations".**
Fuente: https://docs.langchain.com/langsmith/trajectory-evals (tier 1) — consultado el 2026-11-23.
- Un juez LLM revisa las decisiones del agente contra una rubrica: es el patron de
  puntuacion por pasos que OCTM usa para la intencion `trazabilidad`.

## 4. El juez tiene sesgos: hay que calibrarlo

**"A survey on LLM-as-a-judge", The Innovation, 2025.**
Fuente: https://www.sciencedirect.com/science/article/pii/S2666675825004564 (tier 1) — consultado el 2026-11-23.
- "Asegurar la fiabilidad de los sistemas LLM-as-a-judge sigue siendo un reto importante
  que requiere diseno cuidadoso y estandarizacion." La fiabilidad no es gratis: hay que
  medirla contra anotadores humanos **en la tarea objetivo**, no heredarla de otro
  benchmark.

**"LLMs-as-Judges: A Comprehensive Survey on LLM-based Evaluation Methods", arXiv 2412.05579.**
Fuente: https://arxiv.org/html/2412.05579v2 (tier 1) — consultado el 2026-11-23.
- Taxonomia del paradigma: funcionalidad, metodologia, aplicaciones, meta-evaluacion y
  limitaciones. La meta-evaluacion (validar al validador) es una seccion central, no un
  extra.

**"The Alternative Annotator Test", ACL 2025.**
Fuente: https://aclanthology.org/2025.acl-long.782/ (tier 1) — consultado el 2026-11-23.
- Propone un procedimiento estadistico para decidir si un LLM puede sustituir al anotador
  humano, que **solo necesita un subconjunto modesto de ejemplos anotados**. Util para
  OCTM: no hace falta etiquetar a mano todo para saber si el juez sirve.

**"Beyond Agreement: Human-Grounded Reliability Evaluation for LLM Judges" (HERA).**
Fuente: https://openreview.net/forum?id=UxyY82aPia (tier 1) — consultado el 2026-11-23.
- Evaluar al juez **mas alla del acuerdo de la puntuacion final**: construyen respuestas
  en niveles de calidad predefinidos, con rubricas y justificaciones, y miden si el juez
  discrimina los niveles. Es el modelo para la rubrica por dimension de OCTM.

**"Judging the Judges: A Systematic Evaluation of Bias Mitigation", arXiv 2604.23178.**
Fuente: https://arxiv.org/html/2604.23178v1 (tier 1) — consultado el 2026-11-23.
- Conjunto de datos para **seleccionar jueces**: screening rapido y controlado de sesgos de
  formato, posicion y longitud. Sirve como filtro antes de usar un juez en una decision cara.

**MLflow, "LLM Judge Calibration: Measure, Correct and Report".**
Fuente: https://mlflow.org/articles/llm-judge-calibration/ (tier 2) — consultado el 2026-11-23.
- Recoge un estudio de ACL que identifica sesgos de **calidad superficial, verbosidad y
  fluencia**, y usa calibracion a nivel de probabilidad y a nivel de prompt.

## 5. El TDD con agentes puede ser teatro

**Birgitta Boeckeler, "TDD inside the agent loop - theater or actual value?", Martin Fowler.**
Fuente: https://martinfowler.com/articles/exploring-gen-ai/tdd-in-the-agent-loop.html (tier 2: articulo de un experto, no paper ni documentacion de un vendor; el estudio citado es exploratorio y propio del autor) — consultado el 2026-11-23.
- Distingue tres formas de usar TDD con IA: la persona escribe los tests y la IA la
  implementacion; la IA escribe un test que falla y la persona lo revisa antes de que la IA
  implemente; y el ciclo completamente dentro del loop del agente.
- En una evaluacion exploratoria propia: **no hubo diferencia significativa en el
  *mutation score* entre las soluciones**, y en mas de una ocasion el modelo de mayor
  calidad **rankeo las soluciones no-TDD ligeramente por encima** en calidad de diseno y de
  test.
- "Cuanto mas especifica hubiera dado, mas se habria sobreajustado el modelo en los
  criterios de calidad que listo" — un recordatorio de que los criterios vagos se puntuan
  con su propia rubrica, y esa rubrica hay que revisarla.

Conclusion que OCTM adopta: **la calidad del test se mide (mutation score, invariantes,
golden), no la adherencia al ritual**. Por eso el criterio de salida de `correccion`
exige que el test nuevo falle **por la razon correcta**.

## 6. La no-determinacion hay que medirla

**"Non-Determinism of 'Deterministic' LLM Settings", arXiv 2408.04667.**
Fuente: https://arxiv.org/abs/2408.04667 (tier 1) — consultado el 2026-11-23.
- Las salidas pueden variar para la misma entrada incluso con ajustes que se esperan
  deterministas. Consecuencia directa: el umbral de "igual" no es valido como criterio de
  salida para nada que pase por un modelo.

**Thinking Machines Lab, "Defeating Nondeterminism in LLM Inference".**
Fuente: https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/ (tier 2) — consultado el 2026-11-23.
- Analiza la causa raiz de la variacion de inferencia y como reducirla.

**Testing non-deterministic AI outputs: practical guide.**
Fuente: https://www.testmuai.com/blog/testing-non-deterministic-ai-outputs/ (tier 3) — consultado el 2026-11-23.
- Resumen practico: tipos de asercion que no son igualdad exacta, **tamanos de muestra para
  la tasa de acierto** y relaciones metamorficas. Se usa como indice; las afirmaciones
  concretas se confirman contra las fuentes primarias de arriba.

## 7. Metodos de testing que el metodo usa

**"Metamorphic Testing of Large Language Models for Natural Language Processing",
arXiv 2511.02108.**
Fuente: https://arxiv.org/abs/2511.02108 (tier 1) — consultado el 2026-11-23.
- Revision sistematica del uso de **metamorphic testing** en LLM: relaciones metamorficas
  que deben sostenerse entre entradas transformadas (por ejemplo, la salida debe ser
  invariante ante una parafrase que preserve el significado). Es el metodo que OCTM
  usa cuando la asercion exacta no es posible.

**Hypothesis, la biblioteca de property-based testing de Python.**
Fuente: https://hypothesis.readthedocs.io/ (tier 1) — consultado el 2026-11-23.
- Modelo de referencia: propiedades que deben cumplirse para **todas** las entradas del
  rango, generacion de casos, y **shrinking** para reducir el contraejemplo a su minima
  forma. OCTM replica el patron (generacion con semilla fija y reproduccion) sin
  dependencias externas, para que el resultado sea reproducible en cualquier maquina.

**LLMORPH, "Automated Metamorphic Testing of Large Language Models", ASE 2025.**
Fuente: https://valerio-terragni.github.io/assets/pdf/cho-ase-2025.pdf (tier 1) — consultado el 2026-11-23.
- Automatiza la generacion y ejecucion de relaciones metamorficas sobre LLMs: la via
  practica para no depender de un corpus fijo.
