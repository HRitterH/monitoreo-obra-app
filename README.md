# Sistema de Monitoreo de Obra — Muestra Interactiva (PWA Multiusuario)

Prototipo funcional del **Pilar 14 — Sistema de Monitoreo de Obra** (evolución de *Mandrilla 1.0* con estándar PMO, EVM y reportabilidad ejecutiva).

## Qué puedes probar en esta muestra
1. **Selector Dual de Obra / Marca:** alterna al instante entre **RITTER PMO** (obra solar/civil) e **HIDROSIEMBRA CHILE (HSC)** (faena de taludes).
2. **4 Roles Diferenciados:**
   - **Director PMO / Admin:** Curva S, EVM (`PV`, `EV`, `AC`, `SPI`, `CPI`, `EAC`, `VAC`), doble escenario de recuperación, EDP, bodega y administración.
   - **Terreno / Supervisor (Mobile-First):** Parte diario en 30 segundos, simulación **Offline-First** con cola local y fotografía estampada automáticamente con marca de agua (fecha, PK y GPS). Costos internos ocultos.
   - **Oficina Técnica:** Bandeja *Human-in-the-Loop* para aprobar/observar partes (recalcula Curva S, EVM y EDP en vivo), emisión de **Estado de Pago (EDP)** y checklist QA/QC.
   - **Mandante / Cliente (Solo Lectura):** Portal transparente solo con avance físico, Curva S física y galería fotográfica validada.
3. **Reportabilidad Combo Híbrido:** Resumen Ejecutivo listo para copiar a WhatsApp/correo, vista imprimible/PDF y descarga CSV del EDP.

> **Nota:** Esta muestra opera 100 % en navegador con persistencia local (`localStorage`) y datos demostrativos de prueba para evaluar usabilidad y mejoras antes de conectar el backend multiusuario real (Supabase / Google Sheets).
