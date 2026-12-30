# Sistema de Monitoreo de Obra — Muestra Interactiva v2 (PWA multiusuario)

Prototipo funcional del **Pilar 14 — Sistema de Monitoreo de Obra** (evolución de *Mandrilla 1.0* con estándar PMO, EVM y reportabilidad ejecutiva).

**Demo en vivo:** https://hritterh.github.io/monitoreo-obra-app/

## Novedades v2
1. **Asistente de configuración del proyecto (5 pasos):** datos generales y programa, estructura organizacional (personas, cargos, perfiles y correos) con organigrama, tipo de contrato, flujos de aprobación y matriz de alertas, itemizado y control de calidad de la configuración.
2. **Tipos de contrato que definen la forma de control:** Serie de Precios Unitarios, Suma Alzada, Por Hitos y Administración / Costo + Honorario (EVM, EDP y validaciones distintos para cada uno).
3. **Itemizado:** ingreso manual o **kit de partida** (planilla Excel con instrucciones, ejemplo y listas, o CSV) según el tipo de contrato, con validación fila por fila antes de aplicar.
4. **Ingresos a bodega** con fotos del material y de la factura/guía, **comprimidas automáticamente** (≤ 960 px, ~80 KB) y selladas con fecha, contrato y usuario.
5. **Egresos de bodega** con fotos del material y del vale/factura, imputación a partida, flujo de aprobación y reversión de stock si se rechaza.
6. **Alertas por responsabilidad:** se envían al rol responsable según una matriz configurable y al responsable de la etapa en curso de cada flujo; centro de alertas, campana y resumen por correo.
7. **Otras mejoras:** flujo de aprobación del EDP con cierre de período, bitácora de auditoría, respaldo/importación JSON, medidor de almacenamiento y nuevo perfil Bodega.

> Datos demostrativos con persistencia local (`localStorage`). El siguiente paso es conectar el backend multiusuario (Supabase / Google Sheets).
