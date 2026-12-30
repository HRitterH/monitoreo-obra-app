/* Sistema de Monitoreo de Obra — Motor v2
   Configuración de proyecto · Tipos de contrato · Flujos de aprobación por estructura organizacional
   Itemizado manual / kit de planilla · Bodega con fotos comprimidas · Alertas por responsabilidad */

(function () {
  'use strict';

  const STORAGE_KEY = 'ritter_monitoreo_obra_state_v2';
  const PHOTO_MAX_DIM = 960;     // px lado mayor (calidad mínima de control)
  const PHOTO_TARGET_KB = 80;    // peso objetivo por foto

  const ROLE_ORDER = ['terreno', 'bodega', 'ot', 'admin', 'mandante'];
  const ROLE_SELECT_ORDER = ['admin', 'ot', 'terreno', 'bodega', 'mandante'];
  const ROLE_LABEL = {
    admin: 'Director PMO / Admin',
    ot: 'Oficina Técnica / Control',
    terreno: 'Terreno / Supervisor',
    bodega: 'Bodega / Logística',
    mandante: 'Mandante / ITO'
  };
  const ROLE_SHORT = { admin: 'Director PMO', ot: 'Of. Técnica', terreno: 'Terreno', bodega: 'Bodega', mandante: 'Mandante' };

  const VIEWS = {
    dashboard: { icon: '📊', label: 'Tablero PMO' },
    validacion: { icon: '✅', label: 'Aprobaciones' },
    terreno: { icon: '📱', label: 'Parte Terreno' },
    itemizado: { icon: '🧮', label: 'Itemizado' },
    edp: { icon: '🧾', label: 'Estado de Pago' },
    bodega: { icon: '📦', label: 'Bodega & QA' },
    galeria: { icon: '📷', label: 'Fotos' },
    alertas: { icon: '🔔', label: 'Alertas' },
    config: { icon: '🛠️', label: 'Configuración' },
    admin: { icon: '⚙️', label: 'Roles & Bitácora' }
  };

  const ROLES = {
    admin: {
      views: ['dashboard', 'validacion', 'terreno', 'itemizado', 'edp', 'bodega', 'galeria', 'alertas', 'config', 'admin'],
      defaultView: 'dashboard', canSeeCosts: true, canSeeEdp: true, canEditStock: true, canEditItemizado: true, canIssueEdp: true,
      hint: 'Acceso total: configuración del proyecto, estructura organizacional, flujos de aprobación, EVM, EDP, bodega y bitácora. Ve todas las alertas (supervisión).'
    },
    ot: {
      views: ['validacion', 'dashboard', 'itemizado', 'edp', 'bodega', 'galeria', 'alertas'],
      defaultView: 'validacion', canSeeCosts: true, canSeeEdp: true, canEditStock: true, canEditItemizado: true, canIssueEdp: true,
      hint: 'Gobernanza Human-in-the-Loop: aprueba partes y movimientos de bodega según flujo, mantiene el itemizado, controla QA/QC y emite el EDP.'
    },
    terreno: {
      views: ['terreno', 'bodega', 'galeria', 'alertas'],
      defaultView: 'terreno', canSeeCosts: false, canSeeEdp: false, canEditStock: true,
      hint: 'Vista móvil: partes diarios con foto/GPS, cola offline e ingresos/egresos de bodega con respaldo fotográfico. Costos ocultos.'
    },
    bodega: {
      views: ['bodega', 'alertas', 'galeria'],
      defaultView: 'bodega', canSeeCosts: false, canSeeEdp: false, canEditStock: true,
      hint: 'Bodega: ingresos con factura/guía y foto del material, egresos con vale y foto, kardex y alertas de stock crítico.'
    },
    mandante: {
      views: ['dashboard', 'validacion', 'galeria', 'alertas'],
      defaultView: 'dashboard', canSeeCosts: false, canSeeEdp: true, canEditStock: false,
      hint: 'Portal transparente: avance físico aprobado, Curva S, respaldo fotográfico y aprobación del Estado de Pago. Sin costos internos.'
    }
  };

  const CONTRACT_TYPES = {
    serie: {
      label: 'Serie de Precios Unitarios', short: 'Precios Unitarios', icon: '📐',
      desc: 'Se paga la cantidad realmente ejecutada y medida × precio unitario contractual.',
      rules: ['EDP = Σ (cantidad aprobada del período × precio unitario)', 'Admite mayores/menores obras: alerta si una partida supera lo contratado', 'Control clave: cubicación y medición en terreno']
    },
    suma: {
      label: 'Suma Alzada', short: 'Suma Alzada', icon: '🔒',
      desc: 'Precio global fijo; se paga el % de avance físico de cada partida con tope del 100 %.',
      rules: ['EDP = Σ (% avance aprobado del período × monto de la partida)', 'No se pagan mayores cantidades (avance topado al 100 %)', 'Control clave: Σ partidas debe cuadrar con el monto contratado']
    },
    hitos: {
      label: 'Por Hitos / Entregables', short: 'Por Hitos', icon: '🏁',
      desc: 'Se paga únicamente cada hito 100 % cumplido y aprobado, según su peso porcentual.',
      rules: ['EDP = Σ (peso % de hitos aprobados en el período × monto contrato)', 'Sin pagos parciales: el hito se paga solo completo', 'Control clave: pesos suman 100 % y cada hito tiene criterio de aceptación']
    },
    admin: {
      label: 'Administración / Costo + Honorario', short: 'Costo + Fee', icon: '🧾',
      desc: 'Se reembolsa el costo real validado más un porcentaje de honorario (fee).',
      rules: ['EDP = costo real validado del período × (1 + % honorario)', 'Presupuesto referencial por partida para medir CPI y desvíos', 'Control clave: respaldo documental de cada costo (facturas, vales)']
    }
  };

  const ALERT_TYPES = [
    { type: 'parte_pendiente', label: 'Parte diario pendiente de aprobación', dyn: true, roles: [] },
    { type: 'parte_observado', label: 'Parte diario observado / devuelto', roles: ['terreno'] },
    { type: 'cola_offline', label: 'Partes en cola offline sin sincronizar', roles: ['terreno'] },
    { type: 'spi_bajo', label: 'SPI bajo umbral (atraso de plazo)', roles: ['admin', 'ot'] },
    { type: 'cpi_bajo', label: 'CPI bajo umbral (sobrecosto)', roles: ['admin'] },
    { type: 'partida_atrasada', label: 'Partida atrasada (< 90 % del plan)', roles: ['ot', 'terreno'] },
    { type: 'mayor_obra', label: 'Mayor obra sobre cantidad contratada', roles: ['ot', 'admin'] },
    { type: 'descuadre', label: 'Descuadre itemizado vs. contrato', roles: ['ot', 'admin'] },
    { type: 'stock_critico', label: 'Stock bajo mínimo / crítico', roles: ['bodega', 'admin'] },
    { type: 'mov_pendiente', label: 'Movimiento de bodega pendiente', dyn: true, roles: [] },
    { type: 'egreso_sin_respaldo', label: 'Egreso de bodega sin respaldo documental', roles: ['ot', 'bodega'] },
    { type: 'edp_pendiente', label: 'Estado de Pago pendiente de aprobación', dyn: true, roles: [] },
    { type: 'qa_observado', label: 'Checklist QA/QC observado', roles: ['ot', 'terreno'] }
  ];

  const FLOW_DOCS = [
    { key: 'reports', label: 'Partes diarios de terreno' },
    { key: 'ingresos', label: 'Ingresos a bodega' },
    { key: 'egresos', label: 'Egresos de bodega' },
    { key: 'edp', label: 'Estado de Pago (EDP)' }
  ];

  const RITTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 460" style="width:100%;height:100%;"><defs><linearGradient id="gG" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#F0D7B0"/><stop offset="100%" stop-color="#A68A64"/></linearGradient><linearGradient id="gS" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#243B53"/><stop offset="100%" stop-color="#152435"/></linearGradient><linearGradient id="gSl" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#4A6D8E"/><stop offset="100%" stop-color="#2D4863"/></linearGradient></defs><g transform="translate(4,4)"><path d="M 10 6 H 402 V 234 C 402 340, 310 410, 206 446 C 102 410, 10 340, 10 234 Z" fill="url(#gS)" stroke="#C8A878" stroke-width="10"/><path d="M 156 54 L 80 108 L 66 168 L 138 116 Z" fill="url(#gG)"/><path d="M 136 130 L 62 184 L 54 244 L 124 192 Z" fill="#B5966B"/><path d="M 120 206 L 52 258 L 68 308 L 124 266 Z" fill="#8C6D46"/><path d="M 162 64 L 124 266 L 142 360 L 206 388 L 188 244 L 214 140 Z" fill="url(#gSl)"/><path d="M 178 48 L 238 36 L 236 78 L 350 144 L 322 200 L 242 174 C 210 190, 208 228, 234 266 L 308 344 C 278 366, 242 382, 206 394 L 172 268 C 158 196, 182 132, 236 106 L 178 74 Z" fill="#F6F8FA"/></g></svg>`;
  const HSC_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" style="width:100%;height:100%;"><rect x="6" y="6" width="108" height="108" rx="22" fill="#1B365D" stroke="#4CAF50" stroke-width="5"/><path d="M60 22 C44 44, 30 58, 30 74 C30 90, 43 100, 60 100 C77 100, 90 90, 90 74 C90 58, 76 44, 60 22 Z" fill="#4CAF50"/><path d="M60 38 C53 54, 46 66, 52 84 C58 76, 67 64, 60 38 Z" fill="#FFFFFF" opacity="0.9"/></svg>`;

  // ---------- Utilidades ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtCLP = (v) => '$ ' + Math.round(v || 0).toLocaleString('es-CL');
  const fmtNum = (v, d = 1) => Number(v || 0).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtInt = (v) => Math.round(v || 0).toLocaleString('es-CL');
  const fmtQty = (v, w) => (w && (w.unit === 'gl' || w.unit === 'hito')) ? fmtNum(v, 2) : (Number.isInteger(Number(v)) ? fmtInt(v) : fmtNum(v, 1));
  const todayStr = () => new Date().toLocaleDateString('sv-SE');
  const nowTime = () => new Date().toTimeString().slice(0, 5);
  const nowStamp = () => `${todayStr()} ${nowTime()}`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function addDays(str, d) { const dt = new Date((str || todayStr()) + 'T12:00:00'); dt.setDate(dt.getDate() + d); return dt.toLocaleDateString('sv-SE'); }
  function parseNum(v) {
    if (typeof v === 'number') return v;
    let s = String(v == null ? '' : v).trim().replace(/\$|\s|%/g, '');
    if (!s) return NaN;
    if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = s.replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return Number(s);
  }
  function sCurve(n) {
    const k = 9, L = (x) => 1 / (1 + Math.exp(-k * (x - 0.5))), a = L(0), b = L(1);
    return Array.from({ length: n }, (_, i) => Number((((L((i + 1) / n) - a) / (b - a)) * 100).toFixed(1)));
  }
  const weeksLabels = (n) => Array.from({ length: n }, (_, i) => `Sem ${i + 1}`);

  // ---------- Estado ----------
  let state = loadState();
  let sCurveChart = null;
  const ui = { valTab: null, valFilter: 'pend', bodegaTab: 'stock', configStep: 1, pendingImport: null, alertScope: 'mine' };
  const buf = { report: null, ingMat: [], ingDoc: [], egMat: [], egDoc: [] };

  function defaultOrg(p) {
    if (p.id === 'ritter') return [
      { name: 'Helmut Ritter H.', cargo: 'Director de Proyecto / PMO', role: 'admin', email: 'hritterhromic@gmail.com' },
      { name: 'María Soto', cargo: 'Jefa Oficina Técnica', role: 'ot', email: 'ot@ejemplo.cl' },
      { name: 'Carlos Méndez', cargo: 'Supervisor de Terreno', role: 'terreno', email: 'terreno@ejemplo.cl' },
      { name: 'Luis Paredes', cargo: 'Capataz de Montaje', role: 'terreno', email: '' },
      { name: 'Pedro Rojas', cargo: 'Bodeguero', role: 'bodega', email: 'bodega@ejemplo.cl' },
      { name: 'ITO Inversiones Energía Sur', cargo: 'Inspección Técnica Mandante', role: 'mandante', email: 'ito@ejemplo.cl' }
    ];
    if (p.id === 'hsc') return [
      { name: 'Helmut Ritter H.', cargo: 'Gerente de Proyecto HSC', role: 'admin', email: 'hritterhromic@gmail.com' },
      { name: 'Jefe Oficina Técnica HSC', cargo: 'Control de Proyecto', role: 'ot', email: '' },
      { name: 'Supervisor Faena HSC', cargo: 'Supervisor de Terreno', role: 'terreno', email: '' },
      { name: 'Encargado Bodega HSC', cargo: 'Bodega de Insumos', role: 'bodega', email: '' },
      { name: 'ITO MONTEC', cargo: 'Inspección Técnica Mandante', role: 'mandante', email: '' }
    ];
    return [{ name: 'Administrador del Proyecto', cargo: 'Director de Proyecto', role: 'admin', email: '' }];
  }

  function demoMovements(p) {
    if (!p.inventory.length) return [];
    const inv = p.inventory[0];
    const w = p.wbs[3] || p.wbs[0];
    return [
      { id: 'ING-001', type: 'Ingreso', date: addDays(p.cutoffDate, -3), time: '09:20', itemId: inv.id, qty: 300, provider: 'Proveedor demo', receiver: '', wbsId: '', docType: 'Guía de despacho', docNumber: 'GD-4581', photos: [], docPhotos: [], notes: 'Recepción conforme (registro demo sin fotos).', by: personFor(p, 'bodega'), role: 'bodega', flow: [], step: 0, approvals: [], status: 'Aprobado' },
      { id: 'EGR-001', type: 'Egreso', date: addDays(p.cutoffDate, -1), time: '08:05', itemId: inv.id, qty: 120, provider: '', receiver: 'Cuadrilla frente activo', wbsId: w ? w.id : '', docType: 'Vale de salida', docNumber: 'VS-0112', photos: [], docPhotos: [], notes: 'Retiro para frente activo (demo sin respaldo fotográfico).', by: personFor(p, 'bodega'), role: 'bodega', flow: ['ot'], step: 0, approvals: [], status: 'Pendiente' }
    ];
  }

  function normalizeProject(p) {
    p.contractType = p.contractType || 'serie';
    p.frentes = (p.frentes && p.frentes.length) ? p.frentes : ['General'];
    ['wbs', 'reports', 'inventory', 'qaChecks'].forEach((k) => { p[k] = p[k] || []; });
    p.plannedWeeks = p.plannedWeeks || [];
    if (!p.durationWeeks) p.durationWeeks = p.plannedWeeks.length || 12;
    if (!p.plannedWeeks.length) p.plannedWeeks = weeksLabels(p.durationWeeks);
    if (!p.plannedCurvePct || p.plannedCurvePct.length !== p.plannedWeeks.length) p.plannedCurvePct = sCurve(p.plannedWeeks.length);
    p.actualHistoryPct = p.actualHistoryPct || [];
    p.costHistoryRatio = p.costHistoryRatio || [];
    if (p.currentWeekIndex == null) p.currentWeekIndex = 0;
    p.cutoffDate = p.cutoffDate || todayStr();
    if (!p.startDate) p.startDate = addDays(p.cutoffDate, -(p.currentWeekIndex * 7 + 3));
    p.retentionRate = p.retentionRate ?? 0.05;
    p.ivaRate = p.ivaRate ?? 0.19;
    p.feeRate = p.feeRate ?? 0.12;
    p.edpNumber = p.edpNumber || 1;
    if (!p.contractAmount) p.contractAmount = p.wbs.reduce((s, w) => s + w.qtyContract * w.unitPrice, 0);
    if (!p.org) p.org = defaultOrg(p);
    if (!p.approvalFlow) {
      p.approvalFlow = p.id === 'ritter'
        ? { reports: ['ot', 'admin'], ingresos: [], egresos: ['ot'], edp: ['ot', 'admin', 'mandante'] }
        : { reports: ['ot'], ingresos: [], egresos: ['ot'], edp: ['ot', 'admin', 'mandante'] };
    }
    FLOW_DOCS.forEach((d) => { if (!p.approvalFlow[d.key]) p.approvalFlow[d.key] = []; });
    if (!p.alertRules) p.alertRules = ALERT_TYPES.map((a) => ({ type: a.type, enabled: true, roles: [...a.roles] }));
    ALERT_TYPES.forEach((a) => { if (!p.alertRules.find((r) => r.type === a.type)) p.alertRules.push({ type: a.type, enabled: true, roles: [...a.roles] }); });
    p.thresholds = p.thresholds || { spiMin: 0.9, cpiMin: 0.95 };
    p.reports.forEach((r) => {
      if (!r.flow) r.flow = r.status === 'Aprobado' ? [] : [...p.approvalFlow.reports];
      if (r.step == null) r.step = r.status === 'Aprobado' ? r.flow.length : 0;
      r.approvals = r.approvals || [];
    });
    if (!p.movements) p.movements = demoMovements(p);
    p.movements.forEach((mv) => {
      mv.photos = mv.photos || []; mv.docPhotos = mv.docPhotos || []; mv.flow = mv.flow || []; mv.approvals = mv.approvals || [];
      if (mv.step == null) mv.step = mv.status === 'Pendiente' ? 0 : mv.flow.length;
    });
    p.log = p.log || [];
    p.edpHistory = p.edpHistory || [];
    if (p.edpFlow === undefined) p.edpFlow = null;
    if (p.setupDone === undefined) p.setupDone = true;
    p.wbs.forEach((w) => {
      w.prevEdpQty = w.prevEdpQty || 0; w.approvedQty = w.approvedQty || 0; w.costRatio = w.costRatio || 1; w.plannedQty = w.plannedQty || 0;
    });
    return p;
  }

  function cloneInitialData() {
    const projects = JSON.parse(JSON.stringify(window.DEMO_PROJECTS));
    Object.values(projects).forEach(normalizeProject);
    return { projectId: 'ritter', role: 'admin', activeView: 'dashboard', isOnline: true, projects };
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && saved.projects && Object.keys(saved.projects).length) {
        Object.values(saved.projects).forEach(normalizeProject);
        if (!saved.projects[saved.projectId]) saved.projectId = Object.keys(saved.projects)[0];
        return saved;
      }
    } catch (e) { /* datos iniciales */ }
    return cloneInitialData();
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { showToast('⚠ Almacenamiento local lleno: exporte un respaldo JSON o elimine fotos antiguas.'); }
  }

  const getProject = () => state.projects[state.projectId];
  const getRoleCfg = () => ROLES[state.role];
  function personFor(p, role) { const o = (p.org || []).find((x) => x.role === role); return o ? o.name : ROLE_LABEL[role]; }
  function logAction(p, action) {
    p.log.unshift({ ts: nowStamp(), role: state.role, user: personFor(p, state.role), action });
    if (p.log.length > 300) p.log.length = 300;
  }

  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._timer); t._timer = setTimeout(() => t.classList.remove('show'), 3400);
  }

  // ---------- Programa y plan ----------
  function recomputeSchedule(p) {
    const n = clamp(parseInt(p.durationWeeks, 10) || 12, 1, 260);
    p.durationWeeks = n;
    if (p.plannedWeeks.length !== n) { p.plannedWeeks = weeksLabels(n); p.plannedCurvePct = sCurve(n); }
    const days = (new Date(p.cutoffDate + 'T12:00:00') - new Date(p.startDate + 'T12:00:00')) / 864e5;
    p.currentWeekIndex = clamp(Math.floor(days / 7), 0, n - 1);
    recomputePlan(p);
  }
  function recomputePlan(p) {
    const pct = (p.plannedCurvePct[p.currentWeekIndex] || 0) / 100;
    p.wbs.forEach((w) => {
      if (p.contractType === 'hitos') {
        w.unitPrice = (p.contractAmount || 0) * (w.weightPct || 0) / 100;
        w.qtyContract = 1; w.unit = 'hito';
        w.plannedQty = (w.plannedWeek || 999) <= p.currentWeekIndex + 1 ? 1 : 0;
      } else if (w.planAuto) {
        w.plannedQty = Number((w.qtyContract * pct).toFixed(2));
      }
    });
  }

  // ---------- Motor EVM / EDP por tipo de contrato ----------
  function itemEarned(w, t, qty) {
    if (t === 'hitos') return qty >= w.qtyContract ? w.qtyContract * w.unitPrice : 0;
    if (t === 'suma') return Math.min(qty, w.qtyContract) * w.unitPrice;
    return qty * w.unitPrice;
  }

  function computeMetrics(p) {
    const t = p.contractType;
    let bac = 0, pv = 0, ev = 0, ac = 0, prevEv = 0, prevAc = 0;
    const mayorObra = [];
    const frenteMap = {};
    p.frentes.forEach((f) => { frenteMap[f] = { name: f, bac: 0, pv: 0, ev: 0 }; });
    p.wbs.forEach((w) => {
      const cr = w.costRatio || 1;
      const b = w.qtyContract * w.unitPrice;
      const pvi = Math.min(w.plannedQty, w.qtyContract) * w.unitPrice;
      const physical = Math.min(w.approvedQty, w.qtyContract) * w.unitPrice;
      bac += b; pv += pvi;
      ev += itemEarned(w, t, w.approvedQty);
      prevEv += itemEarned(w, t, w.prevEdpQty);
      ac += w.approvedQty * w.unitPrice * cr;
      prevAc += w.prevEdpQty * w.unitPrice * cr;
      if (t === 'serie' && w.approvedQty > w.qtyContract) mayorObra.push(w);
      if (!frenteMap[w.frente]) frenteMap[w.frente] = { name: w.frente, bac: 0, pv: 0, ev: 0 };
      frenteMap[w.frente].bac += b; frenteMap[w.frente].pv += pvi; frenteMap[w.frente].ev += physical;
    });
    const pctPlan = bac > 0 ? (pv / bac) * 100 : 0;
    const pctReal = bac > 0 ? (Math.min(ev, bac) / bac) * 100 : 0;
    const spi = pv > 0 ? ev / pv : 1;
    const cpi = ac > 0 ? ev / ac : 1;
    const eac = cpi > 0 ? bac / cpi : bac;
    const fee = t === 'admin' ? p.feeRate : 0;
    const edpPeriodNet = t === 'admin' ? Math.max(0, (ac - prevAc) * (1 + fee)) : Math.max(0, ev - prevEv);
    const retention = edpPeriodNet * p.retentionRate;
    const taxableBase = edpPeriodNet - retention;
    const iva = taxableBase * p.ivaRate;
    const frentes = Object.values(frenteMap).filter((f) => f.bac > 0).map((f) => ({
      ...f, pctPlan: f.bac ? (f.pv / f.bac) * 100 : 0, pctReal: f.bac ? (f.ev / f.bac) * 100 : 0
    }));
    let descuadre = '';
    if (t === 'suma' && p.wbs.length && Math.abs(bac - p.contractAmount) > 1) descuadre = `Σ partidas ${fmtCLP(bac)} ≠ monto contrato ${fmtCLP(p.contractAmount)} (diferencia ${fmtCLP(bac - p.contractAmount)}).`;
    if (t === 'hitos' && p.wbs.length) {
      const sw = p.wbs.reduce((s, w) => s + (w.weightPct || 0), 0);
      if (Math.abs(sw - 100) > 0.01) descuadre = `Los pesos de hitos suman ${fmtNum(sw, 1)} % (deben sumar 100 %).`;
    }
    return {
      t, bac, pv, ev, ac, prevEv, prevAc, pctPlan, pctReal, spi, cpi, eac, vac: bac - eac, svPct: pctReal - pctPlan,
      fee, edpPeriodNet, retention, taxableBase, iva, edpTotal: taxableBase + iva, frentes, mayorObra, descuadre,
      pendingReports: p.reports.filter((r) => r.synced && r.status === 'Pendiente').length,
      offlineReports: p.reports.filter((r) => !r.synced).length,
      criticalStock: p.inventory.filter((i) => i.stock < i.minStock).length,
      delayedWbs: p.wbs.filter((w) => w.plannedQty > 0 && w.approvedQty / w.plannedQty < 0.9),
      hitosDone: t === 'hitos' ? p.wbs.filter((w) => w.approvedQty >= w.qtyContract).length : 0
    };
  }

  // ---------- Alertas por responsabilidad ----------
  function buildAlerts(p, m) {
    const A = [];
    const add = (type, sev, title, desc, dyn, view) => {
      const r = p.alertRules.find((x) => x.type === type);
      if (r && r.enabled === false) return;
      const roles = [...new Set([...(dyn || []), ...((r && r.roles) || [])])];
      A.push({ type, sev, title, desc, roles, view });
    };
    const group = (list) => { const g = {}; list.forEach((x) => { const role = x.flow[x.step]; if (role) (g[role] = g[role] || []).push(x.id); }); return g; };

    Object.entries(group(p.reports.filter((r) => r.synced && r.status === 'Pendiente'))).forEach(([role, ids]) =>
      add('parte_pendiente', 'warn', `${ids.length} parte(s) diario(s) esperan aprobación de ${ROLE_SHORT[role]}`, `Etapa actual: ${ROLE_LABEL[role]} · ${ids.join(', ')}`, [role], 'validacion'));
    const obs = p.reports.filter((r) => r.status === 'Observado');
    if (obs.length) add('parte_observado', 'crit', `${obs.length} parte(s) observado(s) por revisión`, `Corregir y reenviar: ${obs.map((r) => r.id).join(', ')}`, [], 'terreno');
    if (m.offlineReports) add('cola_offline', 'warn', `${m.offlineReports} parte(s) en cola offline`, 'Registros guardados en el celular esperando señal para sincronizar.', [], 'terreno');
    if (p.wbs.length && m.pv > 0 && m.spi < p.thresholds.spiMin) add('spi_bajo', 'crit', `SPI ${fmtNum(m.spi, 2)} bajo umbral (${fmtNum(p.thresholds.spiMin, 2)})`, `Avance real ${fmtNum(m.pctReal, 1)} % vs. planificado ${fmtNum(m.pctPlan, 1)} %. Activar plan de recuperación.`, [], 'dashboard');
    if (m.ac > 0 && m.cpi < p.thresholds.cpiMin) add('cpi_bajo', 'crit', `CPI ${fmtNum(m.cpi, 2)} bajo umbral (${fmtNum(p.thresholds.cpiMin, 2)})`, `Costo real ${fmtCLP(m.ac)} vs. valor ganado ${fmtCLP(m.ev)}.`, [], 'dashboard');
    m.delayedWbs.forEach((w) => add('partida_atrasada', 'warn', `Partida ${w.id} atrasada (${fmtNum((w.approvedQty / w.plannedQty) * 100, 0)} % del plan)`, `${w.name}: ejecutado ${fmtQty(w.approvedQty, w)} vs. plan ${fmtQty(w.plannedQty, w)} ${w.unit}.`, [], 'dashboard'));
    m.mayorObra.forEach((w) => add('mayor_obra', 'warn', `Mayor obra en partida ${w.id}`, `${w.name}: aprobado ${fmtQty(w.approvedQty, w)} vs. contrato ${fmtQty(w.qtyContract, w)} ${w.unit}. Gestionar aumento de obra.`, [], 'itemizado'));
    if (m.descuadre) add('descuadre', 'warn', 'Descuadre del itemizado', m.descuadre, [], 'itemizado');
    p.inventory.filter((i) => i.stock < i.minStock).forEach((i) => add('stock_critico', i.stock < i.minStock * 0.75 ? 'crit' : 'warn', `Stock bajo mínimo: ${i.name}`, `Stock ${fmtInt(i.stock)} ${i.unit} vs. mínimo ${fmtInt(i.minStock)} ${i.unit}. Gestionar reposición.`, [], 'bodega'));
    Object.entries(group(p.movements.filter((x) => x.status === 'Pendiente'))).forEach(([role, ids]) =>
      add('mov_pendiente', 'warn', `${ids.length} movimiento(s) de bodega esperan aprobación de ${ROLE_SHORT[role]}`, ids.join(', '), [role], 'validacion'));
    const sinResp = p.movements.filter((x) => x.type === 'Egreso' && !x.docPhotos.length && x.status !== 'Rechazado');
    if (sinResp.length) add('egreso_sin_respaldo', 'warn', `${sinResp.length} egreso(s) sin foto de vale/factura`, `Adjuntar respaldo documental: ${sinResp.map((x) => x.id).join(', ')}`, [], 'bodega');
    if (p.edpFlow && p.edpFlow.status === 'En aprobación') {
      const role = p.edpFlow.flow[p.edpFlow.step];
      add('edp_pendiente', 'warn', `EDP N° ${p.edpFlow.number} espera aprobación de ${ROLE_SHORT[role]}`, `Neto ${fmtCLP(p.edpFlow.net)} · Total a facturar ${fmtCLP(p.edpFlow.total)}`, [role], 'validacion');
    }
    p.qaChecks.filter((q) => q.status === 'Observado').forEach((q) => add('qa_observado', 'warn', `QA/QC observado: ${q.id}`, `${q.item} (${q.frente})`, [], 'bodega'));
    return A;
  }
  const alertsForRole = (A, role) => role === 'admin' ? A : A.filter((a) => a.roles.includes(role));

  // ---------- Flujos de aprobación ----------
  const canAct = (flow, step, role) => !!flow[step] && (flow[step] === role || (role === 'admin' && flow[step] !== 'mandante'));
  function flowChips(x) {
    if (!x.flow.length) return '<span class="chip chip-done">Sin flujo · aprobación directa</span>';
    return x.flow.map((r, i) => {
      const blocked = ['Observado', 'Rechazado'].includes(x.status);
      const cls = i < x.step ? 'chip-done' : (i === x.step && !blocked) ? 'chip-now' : '';
      const ap = x.approvals[i];
      return `<span class="chip ${cls}" title="${ap ? esc(ap.name + ' · ' + ap.ts) : ''}">${i < x.step ? '✓' : i === x.step && !blocked ? '⏳' : '○'} ${ROLE_SHORT[r]}</span>`;
    }).join('<span class="chip-arrow">→</span>');
  }
  const orderFlow = (roles) => ROLE_ORDER.filter((r) => roles.includes(r));

  // ---------- Fotos: compresión automática + sello ----------
  function drawStamp(c, s) {
    const ctx = c.getContext('2d');
    const barH = Math.max(40, Math.round(c.height * 0.12));
    ctx.fillStyle = 'rgba(21, 36, 53, 0.84)'; ctx.fillRect(0, c.height - barH, c.width, barH);
    ctx.fillStyle = '#A68A64'; ctx.fillRect(0, c.height - barH, c.width, 3);
    ctx.fillStyle = '#FFFFFF'; ctx.font = `bold ${Math.max(12, Math.round(barH * 0.32))}px sans-serif`;
    ctx.fillText(s.l1, 12, c.height - barH + Math.round(barH * 0.44));
    ctx.fillStyle = '#E2E8F0'; ctx.font = `${Math.max(10, Math.round(barH * 0.25))}px sans-serif`;
    ctx.fillText(s.l2, 12, c.height - barH + Math.round(barH * 0.8));
  }
  function compressImage(img, origKB, stamp) {
    let maxDim = PHOTO_MAX_DIM, q = 0.62, out = '', kb = 0;
    for (let i = 0; i < 12; i++) {
      const sc = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      if (stamp) drawStamp(c, stamp);
      out = c.toDataURL('image/jpeg', q);
      kb = Math.round((out.length * 0.75) / 1024);
      if (kb <= PHOTO_TARGET_KB) break;
      if (q > 0.42) q = Number((q - 0.08).toFixed(2)); else maxDim = Math.round(maxDim * 0.85);
    }
    return { dataUrl: out, origKB: Math.max(1, Math.round(origKB)), finalKB: kb };
  }
  function fileToImage(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = (e) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = e.target.result; };
      fr.onerror = rej; fr.readAsDataURL(file);
    });
  }
  function simImage(kind, title, sub) {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
    const x = c.getContext('2d'); const p = getProject(); const hsc = p.brand === 'marca_HSC';
    if (kind === 'doc') {
      x.fillStyle = '#D9D4CB'; x.fillRect(0, 0, 1600, 1200);
      x.fillStyle = '#FFFFFF'; x.fillRect(260, 70, 1080, 1060);
      x.fillStyle = '#1E293B'; x.font = 'bold 54px sans-serif'; x.fillText(title, 320, 170);
      x.font = '32px sans-serif'; x.fillStyle = '#475569'; x.fillText(sub, 320, 225);
      x.strokeStyle = '#CBD5E1'; x.lineWidth = 3;
      for (let i = 0; i < 12; i++) { x.beginPath(); x.moveTo(320, 300 + i * 60); x.lineTo(1280, 300 + i * 60); x.stroke(); }
      x.fillStyle = '#94A3B8'; x.font = '28px sans-serif'; x.fillText('Detalle · Cantidad · Valor (documento demostrativo)', 320, 290);
      x.strokeStyle = '#1D4ED8'; x.lineWidth = 5; x.beginPath(); x.arc(1120, 1010, 80, 0, Math.PI * 2); x.stroke();
      x.fillStyle = '#1D4ED8'; x.font = 'bold 26px sans-serif'; x.fillText('RECIBIDO', 1060, 1020);
    } else if (kind === 'mat') {
      const g = x.createLinearGradient(0, 0, 0, 1200); g.addColorStop(0, '#5B6B7C'); g.addColorStop(1, '#2F3B48');
      x.fillStyle = g; x.fillRect(0, 0, 1600, 1200);
      x.fillStyle = '#7A5C3A'; x.fillRect(150, 880, 1300, 60);
      const col = hsc ? ['#8DBF5A', '#C9B27C', '#6E9E43'] : ['#E2E8F0', '#F59E0B', '#94A3B8'];
      for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { x.fillStyle = col[(r + i) % 3]; x.fillRect(200 + i * 200, 700 - r * 170, 170, 160); x.strokeStyle = '#1E293B'; x.lineWidth = 4; x.strokeRect(200 + i * 200, 700 - r * 170, 170, 160); }
      x.fillStyle = '#FFFFFF'; x.font = 'bold 56px sans-serif'; x.fillText(title, 80, 120);
      x.font = '34px sans-serif'; x.fillText(sub, 80, 175);
    } else {
      const sky = x.createLinearGradient(0, 0, 0, 600); sky.addColorStop(0, hsc ? '#1B365D' : '#243B53'); sky.addColorStop(1, '#6B8CAE');
      x.fillStyle = sky; x.fillRect(0, 0, 1600, 600);
      x.fillStyle = hsc ? '#4F774B' : '#8C7A65';
      x.beginPath(); x.moveTo(0, 600); x.lineTo(650, 380); x.lineTo(1600, 520); x.lineTo(1600, 1200); x.lineTo(0, 1200); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 6;
      for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(170 + i * 290, 900); x.lineTo(400 + i * 240, 560); x.stroke(); }
      x.fillStyle = '#FFFFFF'; x.font = 'bold 50px sans-serif'; x.fillText(title, 60, 100);
      x.font = '32px sans-serif'; x.fillText(sub, 60, 150);
    }
    return new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.src = c.toDataURL('image/png'); });
  }
  function stampFor(key) {
    const p = getProject(); const v = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
    const stamp = nowStamp();
    if (key === 'report') return { l1: `${p.contractCode} · ${v('fPk') || 'Frente de obra'}`, l2: `${v('fDate') || todayStr()} ${nowTime()} · GPS ${v('fGps')} · Parte diario` };
    const isIng = key.startsWith('ing');
    const itemId = v(isIng ? 'ingItem' : 'egItem');
    const it = p.inventory.find((i) => i.id === itemId);
    const doc = key.endsWith('Doc');
    const docTxt = `${v(isIng ? 'ingDocType' : 'egDocType')} ${v(isIng ? 'ingDocNum' : 'egDocNum')}`.trim();
    return {
      l1: `${p.contractCode} · ${isIng ? 'INGRESO' : 'EGRESO'} BODEGA · ${doc ? 'RESPALDO ' + docTxt : (it ? it.name : 'Material')}`.slice(0, 80),
      l2: `${stamp} · ${it ? it.id : ''} · Registrado por ${personFor(p, state.role)}`.slice(0, 90)
    };
  }
  function renderThumbs(key) {
    const box = document.getElementById('thumbs-' + key);
    if (!box) return;
    const list = key === 'report' ? (buf.report ? [buf.report] : []) : buf[key];
    if (!list.length) { box.innerHTML = '<span class="hint">Sin imágenes adjuntas.</span>'; return; }
    box.innerHTML = list.map((ph, i) => `
      <div class="thumb">
        <img class="zoomable" src="${ph.dataUrl}" alt="Respaldo ${i + 1}" />
        <button type="button" class="rm" data-act="rmPhoto" data-key="${key}" data-i="${i}" title="Quitar">✕</button>
        <div class="meta">${fmtInt(ph.origKB)} KB → ${fmtInt(ph.finalKB)} KB</div>
      </div>`).join('');
  }
  async function addPhotoFromImage(key, img, origKB) {
    const res = compressImage(img, origKB, stampFor(key));
    if (key === 'report') buf.report = res; else buf[key].push(res);
    renderThumbs(key);
    const red = res.origKB > 0 ? Math.max(0, 100 - (res.finalKB / res.origKB) * 100) : 0;
    showToast(`Imagen optimizada: ${fmtInt(res.origKB)} KB → ${fmtInt(res.finalKB)} KB (-${fmtNum(red, 0)} %)`);
  }
  async function onPhotoInput(input) {
    const key = input.dataset.photo; const files = [...input.files];
    for (const f of files) {
      try { const img = await fileToImage(f); await addPhotoFromImage(key, img, f.size / 1024); }
      catch (e) { showToast('No se pudo procesar la imagen seleccionada.'); }
    }
    input.value = '';
  }
  async function simulatePhoto(key) {
    const p = getProject();
    let kind = 'field', title = 'RESPALDO DE FAENA (DEMO)', sub = p.projectName;
    if (key.endsWith('Doc')) { kind = 'doc'; title = key.startsWith('ing') ? 'FACTURA / GUÍA DE DESPACHO' : 'VALE DE SALIDA DE BODEGA'; sub = `${p.contractCode} · Documento demostrativo`; }
    else if (key !== 'report') { kind = 'mat'; title = key.startsWith('ing') ? 'RECEPCIÓN DE MATERIAL' : 'RETIRO DE MATERIAL'; sub = 'Fotografía demostrativa de bodega'; }
    const img = await simImage(kind, title, sub);
    await addPhotoFromImage(key, img, 1850 + Math.random() * 1600);
  }

  // ---------- Render global ----------
  function renderAll(opts = {}) {
    const p = getProject(); const rc = getRoleCfg(); const m = computeMetrics(p);
    const A = alertsForRole(buildAlerts(p, m), state.role);

    document.body.classList.toggle('theme-hsc', p.brand === 'marca_HSC');
    document.getElementById('brandLogoWrap').innerHTML = p.brand === 'marca_HSC' ? HSC_SVG : RITTER_SVG;
    document.getElementById('brandTitle').textContent = p.brandName;
    document.getElementById('brandSub').textContent = p.brandTag;

    const ps = document.getElementById('projectSelector');
    ps.innerHTML = Object.values(state.projects).map((x) => `<option value="${esc(x.id)}">${esc(x.brand === 'marca_HSC' ? 'HSC · ' : 'RITTER · ')}${esc(x.projectName)}</option>`).join('');
    ps.value = state.projectId;
    const rs = document.getElementById('roleSelector');
    rs.innerHTML = ROLE_SELECT_ORDER.map((r, i) => `<option value="${r}">${i + 1}. ${ROLE_LABEL[r]}</option>`).join('');
    rs.value = state.role;
    document.getElementById('roleHint').textContent = rc.hint;

    if (!rc.views.includes(state.activeView)) state.activeView = rc.defaultView;

    const netBtn = document.getElementById('btnNetToggle');
    netBtn.className = 'net-pill ' + (state.isOnline ? 'online' : 'offline');
    document.getElementById('netLabel').textContent = state.isOnline ? 'En línea · Sync activo' : 'Sin señal · Modo Offline';
    const fnb = document.getElementById('formNetBadge');
    fnb.className = 'badge ' + (state.isOnline ? 'badge-green' : 'badge-amber');
    fnb.textContent = state.isOnline ? 'En línea' : 'Sin señal (cola local)';
    const sb = document.getElementById('btnSyncOffline');
    sb.style.display = m.offlineReports > 0 ? 'inline-flex' : 'none';
    document.getElementById('offlineCount').textContent = m.offlineReports;

    const bc = document.getElementById('bellCount');
    bc.textContent = A.length; bc.classList.toggle('zero', A.length === 0);

    renderNavigation(rc, m, A);

    document.getElementById('projectEyebrow').textContent = `${p.contractCode} · ${p.client}`;
    const v = VIEWS[state.activeView];
    document.getElementById('pageTitle').textContent = `${v.label} — ${p.projectName}`;
    document.getElementById('projectMeta').innerHTML = `
      <span>📍 ${esc(p.location)}</span><span>📅 Corte: ${esc(p.cutoffDate)} (${esc(p.plannedWeeks[p.currentWeekIndex] || '')})</span>
      <span>${CONTRACT_TYPES[p.contractType].icon} ${CONTRACT_TYPES[p.contractType].label}</span>
      <span>👤 ${esc(personFor(p, state.role))} · <strong>${ROLE_LABEL[state.role]}</strong></span>`;
    document.getElementById('btnTopSummary').style.display = ['terreno', 'bodega'].includes(state.role) ? 'none' : 'inline-flex';

    document.getElementById('setupNotice').innerHTML = !p.setupDone
      ? `<div class="notice warn"><span>🛠️ <strong>Proyecto en configuración.</strong> Complete los 5 pasos (estructura, contrato, flujos, alertas e itemizado) antes de operar en terreno.</span>${state.role === 'admin' ? '<button class="btn btn-accent btn-sm" data-act="go" data-view="config">Ir a configuración</button>' : ''}</div>`
      : '';

    document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-' + state.activeView));

    if (!opts.skipView) {
      const views = {
        dashboard: () => renderDashboard(p, rc, m, A), terreno: () => renderTerreno(p), validacion: () => renderValidacion(p, rc, m),
        itemizado: () => renderItemizado(p, rc, m), edp: () => renderEdp(p, rc, m), bodega: () => renderBodega(p, rc),
        galeria: () => renderGaleria(p), alertas: () => renderAlertas(p, m), config: () => renderConfig(p, m), admin: () => renderAdmin(p)
      };
      views[state.activeView]();
    }
    saveState();
  }

  function renderNavigation(rc, m, A) {
    const pendMine = (() => {
      const p = getProject(); let n = 0;
      p.reports.forEach((r) => { if (r.synced && r.status === 'Pendiente' && canAct(r.flow, r.step, state.role)) n++; });
      p.movements.forEach((x) => { if (x.status === 'Pendiente' && canAct(x.flow, x.step, state.role)) n++; });
      if (p.edpFlow && p.edpFlow.status === 'En aprobación' && canAct(p.edpFlow.flow, p.edpFlow.step, state.role)) n++;
      return n;
    })();
    const badge = (id) => {
      if (id === 'validacion' && pendMine) return `<span class="nav-badge alert">${pendMine}</span>`;
      if (id === 'alertas' && A.length) return `<span class="nav-badge alert">${A.length}</span>`;
      if (id === 'bodega' && m.criticalStock) return `<span class="nav-badge">${m.criticalStock}</span>`;
      return '';
    };
    document.getElementById('desktopNav').innerHTML = rc.views.map((id) => `
      <button class="nav-btn ${state.activeView === id ? 'active' : ''}" data-act="go" data-view="${id}">
        <span class="nav-btn-left"><span>${VIEWS[id].icon}</span><span>${VIEWS[id].label}</span></span>${badge(id)}
      </button>`).join('');
    document.getElementById('mobileNav').innerHTML = rc.views.slice(0, 5).map((id) => `
      <button class="${state.activeView === id ? 'active' : ''}" data-act="go" data-view="${id}">
        <span style="font-size:16px;">${VIEWS[id].icon}</span><span>${VIEWS[id].label.split(' ')[0]}</span>
      </button>`).join('');
  }

  function alertItemHtml(a, p, showRecipients) {
    const recips = showRecipients ? `<div class="recips">${a.roles.map((r) => `<span class="chip chip-role">→ ${ROLE_SHORT[r]}: ${esc(personFor(p, r))}</span>`).join('')}</div>` : '';
    return `<div class="alert-item ${a.sev}"><div style="flex:1;"><div class="alert-title">${esc(a.title)}</div><div class="alert-desc">${esc(a.desc)}</div>${recips}</div>
      ${a.view && getRoleCfg().views.includes(a.view) ? `<button class="btn btn-outline btn-sm no-print" data-act="go" data-view="${a.view}">Ir</button>` : ''}</div>`;
  }

  // ---------- Vista: Dashboard ----------
  function renderDashboard(p, rc, m, A) {
    const sb = document.getElementById('statusBadge');
    if (!p.wbs.length) { sb.className = 'badge badge-blue'; sb.textContent = 'Sin itemizado'; }
    else if (m.spi >= 0.97) { sb.className = 'badge badge-green'; sb.textContent = '🟢 En programa'; }
    else if (m.spi >= p.thresholds.spiMin) { sb.className = 'badge badge-amber'; sb.textContent = '🟡 Desviación controlable'; }
    else { sb.className = 'badge badge-red'; sb.textContent = '🔴 Alerta crítica de plazo'; }

    const spiCls = m.spi >= 0.97 ? 'success' : m.spi >= p.thresholds.spiMin ? 'warning' : 'danger';
    const cpiCls = m.cpi >= 0.98 ? 'success' : m.cpi >= p.thresholds.cpiMin ? 'warning' : 'danger';
    const cards = [
      { l: 'Avance físico real', v: `${fmtNum(m.pctReal, 1)} %`, a: `Plan: ${fmtNum(m.pctPlan, 1)} %`, b: `${m.svPct >= 0 ? '+' : ''}${fmtNum(m.svPct, 1)} pp`, c: spiCls },
      { l: 'Índice de plazo (SPI)', v: fmtNum(m.spi, 2), a: `Umbral ${fmtNum(p.thresholds.spiMin, 2)}`, b: 'Meta ≥ 1,00', c: spiCls }
    ];
    if (m.t === 'hitos') cards.push({ l: 'Hitos aprobados', v: `${m.hitosDone} / ${p.wbs.length}`, a: 'Pago solo hitos 100 %', b: CONTRACT_TYPES.hitos.short, c: 'accent' });
    if (rc.canSeeCosts) {
      cards.push(
        { l: 'Índice de costo (CPI)', v: fmtNum(m.cpi, 2), a: `EV ${fmtCLP(m.ev)}`, b: `AC ${fmtCLP(m.ac)}`, c: cpiCls },
        { l: `EDP N° ${p.edpNumber} · ${CONTRACT_TYPES[m.t].short}`, v: fmtCLP(m.edpPeriodNet), a: `Total c/IVA ${fmtCLP(m.edpTotal)}`, b: `BAC ${fmtCLP(m.bac)}`, c: 'accent' },
        { l: 'Proyección cierre (EAC)', v: fmtCLP(m.eac), a: `VAC ${m.vac >= 0 ? '+' : ''}${fmtCLP(m.vac)}`, b: m.vac < 0 ? 'Sobrecosto' : 'Bajo presupuesto', c: m.vac < 0 ? 'warning' : 'success' }
      );
    } else if (rc.canSeeEdp) {
      const f = p.edpFlow;
      cards.push({ l: f ? `EDP N° ${f.number} en aprobación` : `EDP N° ${p.edpNumber} (en preparación)`, v: f ? fmtCLP(f.net) : '—', a: f ? `Total ${fmtCLP(f.total)}` : 'Aún no emitido por OT', b: f ? f.status : '', c: 'accent' });
      cards.push({ l: 'Partes validados', v: `${p.reports.filter((r) => r.status === 'Aprobado').length}`, a: 'Trazabilidad fotográfica', b: '100 % auditado', c: '' });
    } else {
      cards.push({ l: 'Partes validados', v: `${p.reports.filter((r) => r.status === 'Aprobado').length}`, a: 'Trazabilidad', b: '', c: '' });
    }
    document.getElementById('kpiGrid').innerHTML = cards.map((c) => `
      <div class="card kpi-card ${c.c}"><div class="kpi-label">${esc(c.l)}</div><div class="kpi-value">${c.v}</div>
      <div class="kpi-sub"><span>${c.a}</span><strong>${esc(c.b)}</strong></div></div>`).join('');

    renderSCurve(p, rc, m);
    const weeksLeft = p.plannedWeeks.length - 1 - p.currentWeekIndex;
    const extraDays = m.spi < 1 && m.spi > 0 ? Math.round(((1 - m.spi) / Math.max(m.spi, 0.5)) * Math.max(weeksLeft, 1) * 7) : 0;
    document.getElementById('scenarioContainer').innerHTML = `
      <div class="scenario-card"><h4>📉 Escenario pesimista (sin refuerzo)</h4>
        <p>Con el ritmo actual (SPI ${fmtNum(m.spi, 2)}) el cierre proyecta <strong>+${extraDays} días</strong>${rc.canSeeCosts ? ` y EAC de <strong>${fmtCLP(m.eac)}</strong>` : ''}.</p></div>
      <div class="scenario-card opt"><h4>📈 Escenario recuperación</h4>
        <p>Cerrando <strong>${m.pendingReports} aprobación(es) pendiente(s)</strong> y reforzando ${m.delayedWbs[0] ? `<strong>${esc(m.delayedWbs[0].id)}</strong>` : 'frentes clave'}, se recupera el hito contractual.</p></div>`;

    document.getElementById('dashAlertsSub').textContent = state.role === 'admin' ? 'Supervisión total (todas las alertas del proyecto)' : `Filtradas para ${ROLE_LABEL[state.role]}`;
    document.getElementById('alertsList').innerHTML = A.length
      ? A.slice(0, 6).map((a) => alertItemHtml(a, p, false)).join('') + (A.length > 6 ? `<div class="hint">+${A.length - 6} alerta(s) adicional(es) en el centro de alertas.</div>` : '')
      : '<div class="alert-item info"><div><div class="alert-title">Sin alertas para su rol</div><div class="alert-desc">Todo opera dentro de los umbrales configurados.</div></div></div>';

    document.getElementById('frentesList').innerHTML = m.frentes.length ? m.frentes.map((f) => {
      const d = f.pctReal - f.pctPlan; const cls = d >= -2 ? 'badge-green' : d >= -10 ? 'badge-amber' : 'badge-red';
      return `<div style="padding:12px 14px; border:1px solid var(--border); border-radius:12px; background:#F8FAFC;">
        <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:8px;"><strong style="font-size:13px; color:var(--primary-dark);">${esc(f.name)}</strong><span class="badge ${cls}">${fmtNum(f.pctReal, 1)} % real</span></div>
        <div class="progress-wrap"><div class="progress-fill" style="width:${clamp(f.pctReal, 0, 100).toFixed(1)}%;"></div><div class="progress-marker" style="left:${clamp(f.pctPlan, 0, 100).toFixed(1)}%;"></div></div>
        <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted); margin-top:6px;"><span>Plan: ${fmtNum(f.pctPlan, 1)} %</span><span>Desvío: ${d >= 0 ? '+' : ''}${fmtNum(d, 1)} pp</span></div></div>`;
    }).join('') : '<p class="hint">Cargue el itemizado para ver el avance por frente.</p>';
  }

  function renderSCurve(p, rc, m) {
    const labels = p.plannedWeeks, idx = p.currentWeekIndex;
    const plan = p.plannedCurvePct.map((v, i) => (i === idx && p.wbs.length ? Number(m.pctPlan.toFixed(1)) : v));
    const real = labels.map((_, i) => (i < idx ? (p.actualHistoryPct[i] ?? null) : i === idx ? Number(m.pctReal.toFixed(1)) : null));
    const acS = labels.map((_, i) => {
      if (!rc.canSeeCosts || !m.bac) return null;
      if (i < idx) return p.actualHistoryPct[i] != null ? Number((p.actualHistoryPct[i] * (p.costHistoryRatio[i] || 1)).toFixed(1)) : null;
      return i === idx ? Number(((m.ac / m.bac) * 100).toFixed(1)) : null;
    });
    const steps = labels.length - 1 - idx;
    const rec = labels.map((_, i) => (i < idx ? null : Number(Math.min(100, m.pctReal + ((100 - m.pctReal) * (i - idx)) / Math.max(steps, 1)).toFixed(1))));
    const canvas = document.getElementById('sCurveCanvas'), fb = document.getElementById('sCurveSvgFallback');
    if (typeof Chart === 'undefined') {
      canvas.style.display = 'none'; fb.style.display = 'block';
      fb.innerHTML = '<p class="hint" style="padding:20px;">Gráfico no disponible sin conexión a la librería de gráficos. Los KPIs siguen operativos.</p>';
      return;
    }
    canvas.style.display = 'block'; fb.style.display = 'none';
    const pc = p.brand === 'marca_HSC' ? '#1B365D' : '#243B53', acc = p.brand === 'marca_HSC' ? '#4CAF50' : '#A68A64';
    const ds = [
      { label: 'Planificado (PV %)', data: plan, borderColor: pc, borderWidth: 2.5, tension: 0.3, pointRadius: 3 },
      { label: 'Real aprobado (EV %)', data: real, borderColor: acc, backgroundColor: 'rgba(166,138,100,0.16)', borderWidth: 3, fill: true, tension: 0.3, pointRadius: 4, spanGaps: true },
      { label: 'Proyección recuperación', data: rec, borderColor: '#15803D', borderDash: [6, 5], borderWidth: 2, tension: 0.25, pointRadius: 2 }
    ];
    if (rc.canSeeCosts) ds.push({ label: 'Costo real (AC % BAC)', data: acS, borderColor: '#B91C1C', borderDash: [3, 3], borderWidth: 2, tension: 0.3, pointRadius: 3, spanGaps: true });
    if (sCurveChart) sCurveChart.destroy();
    sCurveChart = new Chart(canvas.getContext('2d'), {
      type: 'line', data: { labels, datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11.5 } } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtNum(c.parsed.y, 1)} %` } } },
        scales: { y: { min: 0, max: 105, ticks: { callback: (v) => v + ' %' }, grid: { color: '#E2E8F0' } }, x: { grid: { display: false } } }
      }
    });
  }

  // ---------- Vista: Terreno ----------
  function renderTerreno(p) {
    const fDate = document.getElementById('fDate'); if (!fDate.value) fDate.value = p.cutoffDate;
    const fF = document.getElementById('fFrente'), fW = document.getElementById('fWbs');
    const pf = fF.value, pw = fW.value;
    fF.innerHTML = p.frentes.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
    fW.innerHTML = p.wbs.length ? p.wbs.map((w) => `<option value="${esc(w.id)}">${esc(w.id)} — ${esc(w.name)} (${esc(w.unit)})</option>`).join('') : '<option value="">(Itemizado sin cargar)</option>';
    if (p.frentes.includes(pf)) fF.value = pf;
    if (p.wbs.find((w) => w.id === pw)) fW.value = pw;
    document.getElementById('fWbsLabel').textContent = p.contractType === 'hitos' ? 'Hito / Entregable a declarar cumplido' : 'Partida WBS / Itemizado';
    document.getElementById('terrenoSub').textContent = `Flujo de aprobación configurado: ${p.approvalFlow.reports.length ? p.approvalFlow.reports.map((r) => ROLE_SHORT[r]).join(' → ') : 'aprobación directa'}`;
    updateWbsHint();
    renderThumbs('report');
    const list = document.getElementById('terrenoHistoryList');
    list.innerHTML = p.reports.length ? p.reports.slice(0, 8).map((r) => {
      const w = p.wbs.find((x) => x.id === r.wbsId);
      const st = !r.synced ? '<span class="badge badge-amber">☁️ En cola offline</span>' : r.status === 'Aprobado' ? '<span class="badge badge-green">✓ Aprobado</span>' : r.status === 'Observado' ? '<span class="badge badge-red">⚠ Observado</span>' : '<span class="badge badge-blue">⏳ En aprobación</span>';
      return `<div class="report-card"><div class="report-head"><strong>${esc(r.id)} · ${w ? esc(w.id + ' ' + w.name) : esc(r.wbsId)}</strong>${st}</div>
        <div class="report-meta"><span>📅 ${esc(r.date)} ${esc(r.time)}</span><span>📐 <strong>${fmtQty(r.qty, w)} ${w ? esc(w.unit) : ''}</strong></span><span>📍 ${esc(r.pk)}</span><span>👷 ${esc(r.workers)} pers.</span></div>
        <div style="font-size:12.5px;">${esc(r.notes)}</div>${r.synced ? `<div class="flow-line">${flowChips(r)}</div>` : ''}
        ${r.photoDataUrl ? `<div style="margin-top:8px;"><img class="zoomable" src="${r.photoDataUrl}" alt="Foto ${esc(r.id)}" style="max-height:100px; border-radius:8px; border:1px solid var(--border);"/></div>` : ''}</div>`;
    }).join('') : '<p class="hint">Sin partes diarios registrados.</p>';
  }
  function updateWbsHint() {
    const p = getProject(); const w = p.wbs.find((x) => x.id === document.getElementById('fWbs').value);
    const q = document.getElementById('fQty');
    if (!w) { document.getElementById('fWbsHint').textContent = 'Cargue el itemizado en Configuración / Itemizado.'; return; }
    document.getElementById('fUnitLabel').textContent = w.unit;
    if (p.contractType === 'hitos') { q.value = 1; q.max = 1; q.step = 1; } else { q.removeAttribute('max'); q.step = '0.01'; }
    const saldo = Math.max(0, w.qtyContract - w.approvedQty);
    document.getElementById('fWbsHint').textContent = p.contractType === 'hitos'
      ? `Peso ${fmtNum(w.weightPct, 1)} % · Semana plan ${w.plannedWeek} · Criterio: ${w.criteria || 'por definir'}`
      : `Frente: ${w.frente} · Aprobado: ${fmtQty(w.approvedQty, w)} / ${fmtQty(w.qtyContract, w)} ${w.unit} (saldo ${fmtQty(saldo, w)})${p.contractType === 'suma' ? ' · Suma alzada: tope 100 %' : ''}`;
    if (p.frentes.includes(w.frente)) document.getElementById('fFrente').value = w.frente;
  }

  // ---------- Vista: Aprobaciones ----------
  function renderValidacion(p, rc, m) {
    const tabs = state.role === 'mandante' ? ['edp'] : ['reportes', 'bodega', 'edp'];
    if (!tabs.includes(ui.valTab)) ui.valTab = tabs[0];
    const mine = (list) => list.filter((x) => x.status === 'Pendiente' && canAct(x.flow, x.step, state.role)).length;
    const cnt = { reportes: mine(p.reports.filter((r) => r.synced)), bodega: mine(p.movements), edp: p.edpFlow && p.edpFlow.status === 'En aprobación' && canAct(p.edpFlow.flow, p.edpFlow.step, state.role) ? 1 : 0 };
    const lbl = { reportes: '📱 Partes diarios', bodega: '📦 Movimientos bodega', edp: '🧾 Estados de pago' };
    let html = `<div class="card"><div class="card-header"><div><h2 class="card-title">Bandeja de Aprobaciones (Human-in-the-Loop)</h2>
      <div class="card-subtitle">Cada documento sigue el flujo definido por la estructura organizacional. Nada impacta Curva S, stock validado ni EDP sin aprobación final.</div></div></div>
      <div class="tabs">${tabs.map((t) => `<button class="tab-btn ${ui.valTab === t ? 'active' : ''}" data-act="valTab" data-tab="${t}">${lbl[t]}${cnt[t] ? `<span class="nav-badge">${cnt[t]}</span>` : ''}</button>`).join('')}</div>`;

    if (ui.valTab !== 'edp') {
      html += `<div style="display:flex; gap:6px; margin-bottom:12px; flex-wrap:wrap;">${[['pend', 'Pendientes'], ['all', 'Todos'], ['done', 'Aprobados']].map(([k, l]) => `<button class="btn btn-sm ${ui.valFilter === k ? 'btn-primary' : 'btn-outline'}" data-act="valFilter" data-f="${k}">${l}</button>`).join('')}</div>`;
    }
    const filt = (x) => ui.valFilter === 'all' || (ui.valFilter === 'pend' ? x.status === 'Pendiente' : x.status === 'Aprobado');

    if (ui.valTab === 'reportes') {
      const list = p.reports.filter((r) => r.synced && filt(r));
      html += list.length ? list.map((r) => {
        const w = p.wbs.find((x) => x.id === r.wbsId);
        const impact = w ? itemEarned(w, p.contractType, w.approvedQty + r.qty) - itemEarned(w, p.contractType, w.approvedQty) : 0;
        const act = r.status === 'Pendiente' && canAct(r.flow, r.step, state.role);
        return `<div class="report-card"><div class="report-head"><div><strong>${esc(r.id)}</strong> — ${w ? esc(w.id + ' · ' + w.name) : esc(r.wbsId)}</div>${statusBadge(r.status)}</div>
          <div class="report-meta"><span>📅 ${esc(r.date)} ${esc(r.time)}</span><span>👷 ${esc(r.author)}</span><span>📍 ${esc(r.frente)} (${esc(r.pk)})</span>
          <span>📐 <strong>${fmtQty(r.qty, w)} ${w ? esc(w.unit) : ''}</strong></span>${rc.canSeeCosts ? `<span>💰 Impacto EDP: <strong>${fmtCLP(impact)}</strong>${p.contractType === 'hitos' && !impact ? ' (hito incompleto)' : ''}</span>` : ''}</div>
          <div style="font-size:12.5px;"><strong>Avance:</strong> ${esc(r.notes)}</div>
          <div class="hint"><strong>Incidencias:</strong> ${esc(r.incident)} · <strong>Equipos:</strong> ${esc(r.equipment || 'N/A')} · <strong>Clima:</strong> ${esc(r.weather || '')}</div>
          <div class="flow-line">${flowChips(r)}</div>
          ${r.photoDataUrl ? `<div style="margin-top:8px;"><img class="zoomable" src="${r.photoDataUrl}" alt="Evidencia" style="max-height:140px; border-radius:8px; border:1px solid var(--border);"/></div>` : ''}
          ${act ? `<div class="report-actions"><button class="btn btn-success btn-sm" data-act="approveReport" data-id="${esc(r.id)}">✓ Aprobar etapa ${ROLE_SHORT[r.flow[r.step]]}${r.step === r.flow.length - 1 ? ' (final: impacta Curva S / EDP)' : ''}</button>
            <button class="btn btn-danger btn-sm" data-act="observeReport" data-id="${esc(r.id)}">⚠ Observar / devolver</button></div>`
            : r.status === 'Pendiente' ? `<div class="hint" style="margin-top:6px;">Espera a: <strong>${ROLE_LABEL[r.flow[r.step]]}</strong> (${esc(personFor(p, r.flow[r.step]))})</div>` : ''}</div>`;
      }).join('') : '<p class="hint">No hay partes en este filtro.</p>';
    }

    if (ui.valTab === 'bodega') {
      const list = p.movements.filter(filt);
      html += list.length ? list.map((x) => movementCard(p, x, true)).join('') : '<p class="hint">No hay movimientos en este filtro.</p>';
    }

    if (ui.valTab === 'edp') html += edpFlowCard(p, rc, m);
    html += '</div>';
    document.getElementById('validacionBody').innerHTML = html;
  }
  function statusBadge(s) {
    const map = { Aprobado: 'badge-green', Pendiente: 'badge-amber', Observado: 'badge-red', Rechazado: 'badge-red', 'En aprobación': 'badge-amber' };
    return `<span class="badge ${map[s] || 'badge-blue'}">${esc(s === 'Pendiente' ? 'Pendiente de aprobación' : s)}</span>`;
  }
  function movementCard(p, x, withActions) {
    const it = p.inventory.find((i) => i.id === x.itemId);
    const w = p.wbs.find((i) => i.id === x.wbsId);
    const act = withActions && x.status === 'Pendiente' && canAct(x.flow, x.step, state.role);
    const thumbs = (arr) => arr.map((ph) => `<img class="zoomable" src="${ph.dataUrl || ph}" alt="respaldo"/>`).join('');
    return `<div class="report-card"><div class="report-head"><div><strong>${esc(x.id)}</strong> · ${x.type === 'Ingreso' ? '📥 Ingreso' : '📤 Egreso'} · ${esc(it ? it.name : x.itemId)} · <strong>${fmtNum(x.qty, 1)} ${esc(it ? it.unit : '')}</strong></div>${statusBadge(x.status)}</div>
      <div class="report-meta"><span>📅 ${esc(x.date)} ${esc(x.time)}</span><span>🧾 ${esc(x.docType)} ${esc(x.docNumber || 's/n')}</span>
      ${x.type === 'Ingreso' ? `<span>🏭 ${esc(x.provider || '—')}</span>` : `<span>👷 Recibe: ${esc(x.receiver || '—')}</span><span>🧮 Imputa a: ${w ? esc(w.id + ' ' + w.name) : '—'}</span>`}
      <span>✍️ ${esc(x.by)}</span></div>
      ${x.notes ? `<div style="font-size:12.5px;">${esc(x.notes)}</div>` : ''}
      <div style="display:flex; gap:16px; flex-wrap:wrap; margin-top:6px; font-size:11.5px;">
        <div><div class="hint">Material (${x.photos.length})</div><div class="mini-thumbs">${thumbs(x.photos) || '<span class="hint">—</span>'}</div></div>
        <div><div class="hint">Documento (${x.docPhotos.length})</div><div class="mini-thumbs">${thumbs(x.docPhotos) || `<span class="badge ${x.type === 'Egreso' ? 'badge-red' : 'badge-amber'}">Sin respaldo</span>`}</div></div>
      </div>
      <div class="flow-line">${flowChips(x)}</div>
      ${act ? `<div class="report-actions"><button class="btn btn-success btn-sm" data-act="approveMov" data-id="${esc(x.id)}">✓ Aprobar etapa ${ROLE_SHORT[x.flow[x.step]]}</button><button class="btn btn-danger btn-sm" data-act="rejectMov" data-id="${esc(x.id)}">✕ Rechazar (revierte stock)</button></div>` : ''}</div>`;
  }

  // ---------- Vista: Itemizado (manual + kit planilla) ----------
  function getTemplate(type, p) {
    const f1 = p.frentes[0] || 'Frente 1', f2 = p.frentes[1] || f1;
    const T = {
      serie: [
        { key: 'id', header: 'Item', req: true, ex: ['1.1', '1.2', '2.1'] },
        { key: 'name', header: 'Partida', req: true, ex: ['Excavación masiva', 'Relleno compactado', 'Hormigón G25 fundaciones'] },
        { key: 'frente', header: 'Frente', ex: [f1, f1, f2] },
        { key: 'unit', header: 'Unidad', req: true, ex: ['m³', 'm³', 'm³'] },
        { key: 'qty', header: 'Cantidad Contrato', req: true, ex: [1200, 800, 85] },
        { key: 'price', header: 'Precio Unitario CLP', req: true, ex: [8500, 6200, 145000] },
        { key: 'plan', header: 'Cantidad Planificada a Fecha', ex: ['', '', ''], opt: 'Opcional: si se deja vacío se calcula con la Curva S' }
      ],
      suma: [
        { key: 'id', header: 'Item', req: true, ex: ['1', '2', '3'] },
        { key: 'name', header: 'Partida', req: true, ex: ['Obras preliminares', 'Obra gruesa', 'Terminaciones'] },
        { key: 'frente', header: 'Frente', ex: [f1, f1, f2] },
        { key: 'unit', header: 'Unidad', ex: ['gl', 'gl', 'gl'] },
        { key: 'qty', header: 'Cantidad Referencial', ex: [1, 1, 1] },
        { key: 'amount', header: 'Monto Partida CLP', req: true, ex: [12000000, 58000000, 30000000] },
        { key: 'planPct', header: 'Avance Planificado %', ex: ['', '', ''], opt: 'Opcional: si se deja vacío se calcula con la Curva S' }
      ],
      hitos: [
        { key: 'id', header: 'Item', req: true, ex: ['H1', 'H2', 'H3'] },
        { key: 'name', header: 'Hito o Entregable', req: true, ex: ['Ingeniería aprobada', 'Montaje estructural terminado', 'Puesta en marcha y recepción'] },
        { key: 'frente', header: 'Frente', ex: [f1, f2, f2] },
        { key: 'weight', header: 'Peso %', req: true, ex: [20, 50, 30] },
        { key: 'week', header: 'Semana Planificada', req: true, ex: [3, 8, 12] },
        { key: 'criteria', header: 'Criterio de Aceptación', ex: ['Planos Rev.0 aprobados', 'Protocolo de montaje firmado', 'Acta de recepción provisoria'] }
      ],
      admin: [
        { key: 'id', header: 'Item', req: true, ex: ['MO', 'MAT', 'EQ'] },
        { key: 'name', header: 'Partida o Centro de Costo', req: true, ex: ['Mano de obra directa', 'Materiales', 'Arriendo de equipos'] },
        { key: 'frente', header: 'Frente', ex: [f1, f1, f2] },
        { key: 'unit', header: 'Unidad', req: true, ex: ['HH', 'gl', 'día'] },
        { key: 'qty', header: 'Cantidad Presupuesto', req: true, ex: [4000, 1, 120] },
        { key: 'price', header: 'Costo Unitario Presupuesto CLP', req: true, ex: [9500, 25000000, 180000] },
        { key: 'plan', header: 'Cantidad Planificada a Fecha', ex: ['', '', ''], opt: 'Opcional: si se deja vacío se calcula con la Curva S' }
      ]
    };
    return T[type];
  }
  function recordToItem(type, r, p) {
    const errs = [];
    const id = String(r.id ?? '').trim(), name = String(r.name ?? '').trim();
    if (!id) errs.push('Item vacío'); if (!name) errs.push('Partida vacía');
    const frente = String(r.frente ?? '').trim() || p.frentes[0] || 'General';
    const it = { id, name, frente, prevEdpQty: 0, approvedQty: 0, costRatio: 1, qaStatus: 'Pendiente' };
    if (type === 'hitos') {
      const wg = parseNum(r.weight), wk = parseNum(r.week);
      if (!(wg > 0)) errs.push('Peso % inválido'); if (!(wk >= 1)) errs.push('Semana inválida');
      Object.assign(it, { unit: 'hito', qtyContract: 1, weightPct: wg, plannedWeek: Math.round(wk), criteria: String(r.criteria ?? ''), unitPrice: (p.contractAmount || 0) * wg / 100 });
    } else if (type === 'suma') {
      const q = parseNum(r.qty) > 0 ? parseNum(r.qty) : 1, amt = parseNum(r.amount), pct = parseNum(r.planPct);
      if (!(amt > 0)) errs.push('Monto inválido');
      Object.assign(it, { unit: String(r.unit ?? '').trim() || 'gl', qtyContract: q, unitPrice: amt / q, planAuto: isNaN(pct), plannedQty: isNaN(pct) ? 0 : q * pct / 100 });
    } else {
      const q = parseNum(r.qty), pr = parseNum(r.price), pl = parseNum(r.plan), u = String(r.unit ?? '').trim();
      if (!(q > 0)) errs.push('Cantidad inválida'); if (!(pr > 0)) errs.push('Precio inválido'); if (!u) errs.push('Unidad vacía');
      Object.assign(it, { unit: u || 'un', qtyContract: q, unitPrice: pr, planAuto: isNaN(pl), plannedQty: isNaN(pl) ? 0 : pl });
    }
    return { item: it, errs };
  }
  function downloadKit(format) {
    const p = getProject(); const cols = getTemplate(p.contractType, p); const ct = CONTRACT_TYPES[p.contractType];
    const fileBase = `Kit_Itemizado_${p.contractCode}_${p.contractType}`.replace(/[^\w-]/g, '_');
    if (format === 'xlsx' && window.XLSX) {
      const wb = XLSX.utils.book_new();
      const instr = [
        ['KIT DE PARTIDA — ITEMIZADO DEL PROYECTO'], [], ['Proyecto', p.projectName], ['Contrato', p.contractCode], ['Mandante', p.client],
        ['Tipo de contrato', ct.label], ['Forma de control', ct.desc], ...ct.rules.map((r) => ['Regla', r]), [],
        ['INSTRUCCIONES'], ['1', 'Complete la hoja "Itemizado" desde la fila siguiente al encabezado (no modifique los encabezados).'],
        ['2', 'Use la hoja "Ejemplo" como referencia y la hoja "Listas" para frentes válidos.'],
        ['3', 'Números sin símbolos; decimales con coma o punto. Montos en CLP netos (sin IVA).'],
        ['4', 'Guarde el archivo y cárguelo en Itemizado → "Cargar planilla completada". El sistema valida cada fila antes de aplicar.'], [],
        ['COLUMNAS', 'Obligatoria', 'Descripción'], ...cols.map((c) => [c.header, c.req ? 'Sí' : 'No', c.opt || ''])
      ];
      if (p.contractType === 'hitos') instr.push([], ['Nota', `El monto de cada hito = Peso % × monto contrato (${fmtCLP(p.contractAmount)}). Los pesos deben sumar 100 %.`]);
      const s1 = XLSX.utils.aoa_to_sheet(instr); s1['!cols'] = [{ wch: 26 }, { wch: 70 }, { wch: 50 }];
      const s2 = XLSX.utils.aoa_to_sheet([[`Itemizado · ${p.projectName} · ${ct.label}`], [], cols.map((c) => c.header)]);
      s2['!cols'] = cols.map((c) => ({ wch: Math.max(14, c.header.length + 4) }));
      const s3 = XLSX.utils.aoa_to_sheet([cols.map((c) => c.header), ...[0, 1, 2].map((i) => cols.map((c) => c.ex[i]))]);
      s3['!cols'] = s2['!cols'];
      const s4 = XLSX.utils.aoa_to_sheet([['Frentes válidos', 'Unidades sugeridas'], ...Array.from({ length: Math.max(p.frentes.length, 10) }, (_, i) => [p.frentes[i] || '', ['m²', 'm³', 'ml', 'un', 'kg', 'gl', 'HH', 'día', 'ton', 'ha'][i] || ''])]);
      s4['!cols'] = [{ wch: 40 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, s1, 'Instrucciones');
      XLSX.utils.book_append_sheet(wb, s2, 'Itemizado');
      XLSX.utils.book_append_sheet(wb, s3, 'Ejemplo');
      XLSX.utils.book_append_sheet(wb, s4, 'Listas');
      XLSX.writeFile(wb, fileBase + '.xlsx');
    } else {
      const csv = '\uFEFF' + [cols.map((c) => c.header).join(';'), ...[0, 1, 2].map((i) => cols.map((c) => c.ex[i]).join(';'))].join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      a.download = fileBase + '.csv'; a.click(); URL.revokeObjectURL(a.href);
    }
    logAction(p, `Descargó kit de partida (${format.toUpperCase()}) para ${ct.label}`);
    showToast(`Kit de partida descargado (${format.toUpperCase()}).`);
  }
  async function readSheetRows(file) {
    if (window.XLSX) {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const name = wb.SheetNames.find((n) => /itemizado/i.test(n)) || wb.SheetNames[0];
      return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
    }
    const text = await file.text();
    const d = text.includes(';') ? ';' : ',';
    return text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.split(d));
  }
  async function onItemFile(input) {
    const file = input.files[0]; input.value = ''; if (!file) return;
    const p = getProject(); const cols = getTemplate(p.contractType, p);
    let rows; try { rows = await readSheetRows(file); } catch (e) { ui.pendingImport = { error: 'No se pudo leer el archivo. Use el kit de partida (.xlsx o .csv).' }; renderAll(); return; }
    const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]/g, '');
    const hIdx = rows.findIndex((r) => r && r.some((c) => norm(c) === norm(cols[0].header)) && r.some((c) => norm(c) === norm(cols[1].header)));
    if (hIdx < 0) { ui.pendingImport = { error: `No se encontró el encabezado de la plantilla "${CONTRACT_TYPES[p.contractType].label}". Descargue el kit vigente para este tipo de contrato.` }; renderAll(); return; }
    const header = rows[hIdx].map(norm); const map = cols.map((c) => header.indexOf(norm(c.header)));
    const missing = cols.filter((c, i) => c.req && map[i] < 0).map((c) => c.header);
    const items = [], errors = [], seen = new Set();
    rows.slice(hIdx + 1).forEach((r, ri) => {
      if (!r || r.every((c) => String(c ?? '').trim() === '')) return;
      const rec = {}; cols.forEach((c, i) => { rec[c.key] = map[i] >= 0 ? r[map[i]] : ''; });
      const { item, errs } = recordToItem(p.contractType, rec, p);
      if (item.id && seen.has(item.id)) errs.push('Item duplicado');
      if (item.frente && !p.frentes.includes(item.frente)) errs.push(`Frente "${item.frente}" no existe (se agregará)`);
      seen.add(item.id);
      const blocking = errs.filter((e) => !e.includes('se agregará'));
      if (blocking.length) errors.push(`Fila ${hIdx + ri + 2}: ${blocking.join(', ')}`); else items.push(item);
      const warn = errs.filter((e) => e.includes('se agregará')); if (warn.length && !blocking.length) errors.push(`Fila ${hIdx + ri + 2} (aviso): ${warn.join(', ')}`);
    });
    ui.pendingImport = { fileName: file.name, items, errors, missing };
    renderAll();
  }
  function renderItemizado(p, rc, m) {
    const t = p.contractType, ct = CONTRACT_TYPES[t], ed = !!rc.canEditItemizado;
    const imp = ui.pendingImport;
    let impHtml = '';
    if (imp) {
      if (imp.error) impHtml = `<div class="notice warn">⚠ ${esc(imp.error)} <button class="btn btn-outline btn-sm" data-act="cancelImport">Cerrar</button></div>`;
      else {
        const tot = imp.items.reduce((s, w) => s + w.qtyContract * w.unitPrice, 0);
        impHtml = `<div class="card" style="margin-bottom:14px; border:2px solid var(--accent);"><div class="card-header"><div><h3 class="card-title">Validación de planilla: ${esc(imp.fileName)}</h3>
          <div class="card-subtitle">${imp.items.length} fila(s) válida(s) · ${imp.errors.length} observación(es)${t !== 'hitos' ? ` · Total ${fmtCLP(tot)}` : ''}</div></div></div>
          ${imp.missing.length ? `<div class="notice warn">Faltan columnas obligatorias: ${esc(imp.missing.join(', '))}</div>` : ''}
          ${imp.errors.length ? `<div class="check-list" style="max-height:150px; overflow:auto; margin-bottom:10px;">${imp.errors.map((e) => `<div class="check-row">⚠ ${esc(e)}</div>`).join('')}</div>` : '<div class="notice info">✓ Todas las filas cumplen los parámetros del tipo de contrato.</div>'}
          <div class="table-wrap" style="max-height:220px; overflow:auto;"><table><thead><tr><th>Item</th><th>Partida</th><th>Frente</th><th>Und.</th><th class="num">Cantidad</th><th class="num">${t === 'hitos' ? 'Peso %' : 'Monto'}</th></tr></thead><tbody>
          ${imp.items.map((w) => `<tr><td>${esc(w.id)}</td><td>${esc(w.name)}</td><td>${esc(w.frente)}</td><td>${esc(w.unit)}</td><td class="num">${fmtQty(w.qtyContract, w)}</td><td class="num">${t === 'hitos' ? fmtNum(w.weightPct, 1) + ' %' : fmtCLP(w.qtyContract * w.unitPrice)}</td></tr>`).join('')}</tbody></table></div>
          <div class="report-actions">${imp.items.length && !imp.missing.length ? `<button class="btn btn-primary btn-sm" data-act="applyImport" data-mode="replace">Reemplazar itemizado (${imp.items.length})</button><button class="btn btn-outline btn-sm" data-act="applyImport" data-mode="append">Agregar al itemizado</button>` : ''}<button class="btn btn-outline btn-sm" data-act="cancelImport">Descartar</button></div></div>`;
      }
    }
    const head = t === 'hitos' ? ['Item', 'Hito / Entregable', 'Frente', 'Peso %', 'Sem. plan', 'Criterio de aceptación', 'Monto']
      : t === 'suma' ? ['Item', 'Partida', 'Frente', 'Und.', 'Cant. ref.', 'Monto partida', 'Plan %']
        : ['Item', t === 'admin' ? 'Partida / Centro de costo' : 'Partida', 'Frente', 'Und.', t === 'admin' ? 'Cant. presup.' : 'Cant. contrato', t === 'admin' ? 'Costo unit.' : 'P. unitario', 'Plan a fecha'];
    const inp = (i, f, val, num, extra = '') => `<input class="tbl-input ${num ? 'num' : ''}" data-bind="wbs:${i}:${f}" value="${esc(val)}" ${ed ? '' : 'disabled'} ${extra}/>`;
    const frSel = (i, val) => `<select class="tbl-input" data-bind="wbs:${i}:frente" ${ed ? '' : 'disabled'}>${p.frentes.map((f) => `<option ${f === val ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select>`;
    const rows = p.wbs.map((w, i) => {
      const cells = t === 'hitos'
        ? [inp(i, 'id', w.id), inp(i, 'name', w.name), frSel(i, w.frente), inp(i, 'weightPct', w.weightPct, true), inp(i, 'plannedWeek', w.plannedWeek, true), inp(i, 'criteria', w.criteria || ''), `<span id="amt-${i}">${fmtCLP(w.unitPrice)}</span>`]
        : t === 'suma'
          ? [inp(i, 'id', w.id), inp(i, 'name', w.name), frSel(i, w.frente), inp(i, 'unit', w.unit), inp(i, 'qtyContract', w.qtyContract, true), inp(i, 'amount', Math.round(w.qtyContract * w.unitPrice), true), inp(i, 'planPct', w.planAuto ? '' : Number(((w.plannedQty / w.qtyContract) * 100).toFixed(1)), true, `placeholder="auto ${fmtNum(w.qtyContract ? (w.plannedQty / w.qtyContract) * 100 : 0, 0)}"`)]
          : [inp(i, 'id', w.id), inp(i, 'name', w.name), frSel(i, w.frente), inp(i, 'unit', w.unit), inp(i, 'qtyContract', w.qtyContract, true), inp(i, 'unitPrice', w.unitPrice, true), inp(i, 'plannedQty', w.planAuto ? '' : w.plannedQty, true, `placeholder="auto ${fmtNum(w.plannedQty, 1)}"`)];
      return `<tr>${cells.map((c, ci) => `<td class="tight" style="${ci === 1 ? 'min-width:220px;' : ''}">${c}</td>`).join('')}<td class="tight center">${w.approvedQty > 0 ? `<span class="badge badge-blue" title="Avance aprobado">${fmtQty(w.approvedQty, w)}</span>` : ''}${ed ? `<button class="btn btn-outline btn-sm" data-act="delRow" data-i="${i}" title="Eliminar">🗑</button>` : ''}</td></tr>`;
    }).join('');

    document.getElementById('itemizadoBody').innerHTML = `
      <div class="card" style="margin-bottom:14px;"><div class="card-header"><div><h2 class="card-title">${ct.icon} Itemizado · ${ct.label}</h2><div class="card-subtitle">${ct.desc}</div></div>
        <span class="badge badge-earth">Forma de control definida en Configuración</span></div>
        <div class="bento-2" style="margin-bottom:0;">
          <div class="kit-box"><strong>📦 Opción A — Kit de partida (planilla)</strong>
            <p class="hint" style="margin:6px 0 10px;">Descargue la planilla con las columnas exigidas por su tipo de contrato (incluye instrucciones, ejemplo y listas de frentes), complétela y cárguela. El sistema valida fila por fila antes de aplicar.</p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button class="btn btn-accent btn-sm" data-act="kit" data-f="xlsx">⬇ Planilla Excel (.xlsx)</button>
              <button class="btn btn-outline btn-sm" data-act="kit" data-f="csv">⬇ Plantilla CSV</button>
              ${ed ? `<label class="btn btn-primary btn-sm" style="cursor:pointer;">⬆ Cargar planilla completada<input type="file" id="itemFile" accept=".xlsx,.xls,.csv" style="display:none;"/></label>` : ''}
            </div></div>
          <div class="kit-box" style="border-color:var(--primary-mid); background:var(--primary-soft);"><strong>✍️ Opción B — Ingreso manual</strong>
            <p class="hint" style="margin:6px 0 10px;">Agregue y edite partidas directamente en la tabla inferior. Los campos se ajustan al tipo de contrato (${ct.short}). Los cambios se guardan automáticamente y quedan en bitácora.</p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">${ed ? `<button class="btn btn-primary btn-sm" data-act="addRow">＋ Agregar ${t === 'hitos' ? 'hito' : 'partida'}</button>${p.wbs.length ? '<button class="btn btn-outline btn-sm" data-act="clearWbs">Vaciar itemizado</button>' : ''}` : '<span class="hint">Solo lectura para su rol.</span>'}</div></div>
        </div></div>
      ${impHtml}
      <div class="card"><div class="card-header"><div><h3 class="card-title">Itemizado vigente (${p.wbs.length} ${t === 'hitos' ? 'hitos' : 'partidas'})</h3><div class="card-subtitle">Plan a fecha vacío = cálculo automático según Curva S (${fmtNum(p.plannedCurvePct[p.currentWeekIndex] || 0, 1)} % en ${esc(p.plannedWeeks[p.currentWeekIndex] || '')})</div></div></div>
        <div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}<th class="center">Avance / Acción</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="${head.length + 1}" class="center hint" style="padding:22px;">Sin partidas. Use el kit de partida o el ingreso manual.</td></tr>`}</tbody></table></div>
        <div id="itemTotals">${itemTotalsHtml(p, m)}</div></div>`;
  }
  function itemTotalsHtml(p, m) {
    const sw = p.wbs.reduce((s, w) => s + (w.weightPct || 0), 0);
    return `<div class="edp-totals" style="max-width:460px;">
      <div class="edp-row"><span>Total itemizado (BAC)</span><strong>${fmtCLP(m.bac)}</strong></div>
      ${['suma', 'hitos'].includes(p.contractType) ? `<div class="edp-row"><span>Monto contrato configurado</span><span>${fmtCLP(p.contractAmount)}</span></div>` : ''}
      ${p.contractType === 'hitos' ? `<div class="edp-row"><span>Σ pesos de hitos</span><strong style="color:${Math.abs(sw - 100) < 0.01 ? 'var(--success)' : 'var(--danger)'}">${fmtNum(sw, 1)} %</strong></div>` : ''}
      <div class="edp-row total"><span>Cuadratura</span><span>${m.descuadre ? '⚠ Revisar' : '✓ OK'}</span></div></div>
      ${m.descuadre ? `<div class="notice warn" style="margin-top:10px;">${esc(m.descuadre)}</div>` : ''}`;
  }

  // ---------- Vista: EDP ----------
  function edpFlowCard(p, rc, m) {
    const f = p.edpFlow;
    let h = `<div class="report-card" style="background:#F8FAFC;"><div class="report-head"><strong>🧾 Flujo de aprobación del Estado de Pago</strong>${f ? statusBadge(f.status) : '<span class="badge badge-blue">Sin emitir</span>'}</div>`;
    if (f) {
      h += `<div class="report-meta"><span>EDP N° <strong>${f.number}</strong></span><span>Emitido: ${esc(f.ts)} por ${esc(f.by)}</span><span>Neto: <strong>${fmtCLP(f.net)}</strong></span><span>Total a facturar: <strong>${fmtCLP(f.total)}</strong></span></div>
        <div class="flow-line">${flowChips(f)}</div>`;
      if (f.status === 'En aprobación' && canAct(f.flow, f.step, state.role)) {
        h += `<div class="report-actions"><button class="btn btn-success btn-sm" data-act="approveEdp">✓ Aprobar EDP (${ROLE_SHORT[f.flow[f.step]]})${f.step === f.flow.length - 1 ? ' · cierra período' : ''}</button><button class="btn btn-danger btn-sm" data-act="observeEdp">⚠ Observar EDP</button></div>`;
      } else if (f.status === 'En aprobación') h += `<div class="hint" style="margin-top:6px;">Espera a: <strong>${ROLE_LABEL[f.flow[f.step]]}</strong> (${esc(personFor(p, f.flow[f.step]))})</div>`;
      if (f.status === 'Observado' && rc.canIssueEdp) h += `<div class="report-actions"><button class="btn btn-accent btn-sm" data-act="issueEdp">↻ Reemitir EDP corregido</button></div>`;
    } else if (rc.canIssueEdp) {
      h += `<div class="hint">Flujo configurado: ${p.approvalFlow.edp.map((r) => ROLE_SHORT[r]).join(' → ') || 'aprobación directa'}. Neto actual del período: <strong>${fmtCLP(m.edpPeriodNet)}</strong>.</div>
        <div class="report-actions"><button class="btn btn-primary btn-sm" data-act="issueEdp" ${m.edpPeriodNet > 0 ? '' : 'disabled'}>📤 Emitir EDP N° ${p.edpNumber} para aprobación</button></div>`;
    } else h += '<div class="hint">La Oficina Técnica aún no emite el EDP del período.</div>';
    if (p.edpHistory.length) {
      h += `<div class="table-wrap" style="margin-top:10px;"><table><thead><tr><th>EDP</th><th>Fecha cierre</th><th class="num">Neto</th><th class="num">Total</th><th class="num">Avance acum.</th></tr></thead><tbody>
        ${p.edpHistory.map((e) => `<tr><td>N° ${e.number}</td><td>${esc(e.closed)}</td><td class="num">${fmtCLP(e.net)}</td><td class="num">${fmtCLP(e.total)}</td><td class="num">${fmtNum(e.pct, 1)} %</td></tr>`).join('')}</tbody></table></div>`;
    }
    return h + '</div>';
  }
  function renderEdp(p, rc, m) {
    const t = p.contractType;
    const head = t === 'hitos'
      ? ['Item', 'Hito', 'Peso %', 'Sem. plan', 'Estado', 'Monto hito', 'Pagado ant.', 'Período']
      : ['Ítem', 'Partida', 'Und.', 'Contrato', t === 'admin' ? 'Costo unit.' : 'P. unit.', 'EDP ant.', 'Período', 'Acum.', '% físico', t === 'admin' ? 'Costo período' : 'Monto período', 'Acumulado'];
    const rows = p.wbs.map((w) => {
      if (t === 'hitos') {
        const done = w.approvedQty >= 1, prev = w.prevEdpQty >= 1;
        return `<tr><td><strong>${esc(w.id)}</strong></td><td>${esc(w.name)}</td><td class="num">${fmtNum(w.weightPct, 1)} %</td><td class="center">${esc(w.plannedWeek)}</td>
          <td class="center">${done ? '<span class="badge badge-green">Cumplido</span>' : '<span class="badge badge-amber">Pendiente</span>'}</td><td class="num">${fmtCLP(w.unitPrice)}</td>
          <td class="num">${prev ? fmtCLP(w.unitPrice) : '—'}</td><td class="num"><strong>${done && !prev ? fmtCLP(w.unitPrice) : '—'}</strong></td></tr>`;
      }
      const per = Math.max(0, w.approvedQty - w.prevEdpQty);
      const perAmt = t === 'admin' ? per * w.unitPrice * (w.costRatio || 1) : itemEarned(w, t, w.approvedQty) - itemEarned(w, t, w.prevEdpQty);
      const acc = t === 'admin' ? w.approvedQty * w.unitPrice * (w.costRatio || 1) : itemEarned(w, t, w.approvedQty);
      const pct = w.qtyContract ? (w.approvedQty / w.qtyContract) * 100 : 0;
      return `<tr><td><strong>${esc(w.id)}</strong></td><td>${esc(w.name)}</td><td class="center">${esc(w.unit)}</td><td class="num">${fmtQty(w.qtyContract, w)}</td><td class="num">${fmtCLP(w.unitPrice)}</td>
        <td class="num">${fmtQty(w.prevEdpQty, w)}</td><td class="num" style="font-weight:700; color:var(--primary);">${fmtQty(per, w)}</td><td class="num">${fmtQty(w.approvedQty, w)}</td>
        <td class="num"><span class="badge ${pct > 100 ? 'badge-red' : pct >= 90 ? 'badge-green' : pct >= 50 ? 'badge-blue' : 'badge-amber'}">${fmtNum(pct, 1)} %</span></td><td class="num"><strong>${fmtCLP(perAmt)}</strong></td><td class="num">${fmtCLP(acc)}</td></tr>`;
    }).join('');
    const totals = t === 'admin'
      ? `<div class="edp-row"><span>Costo real validado acumulado</span><strong>${fmtCLP(m.ac)}</strong></div><div class="edp-row"><span>Costo validado período</span><span>${fmtCLP(m.ac - m.prevAc)}</span></div><div class="edp-row"><span>Honorario (${fmtNum(p.feeRate * 100, 1)} %)</span><span>${fmtCLP((m.ac - m.prevAc) * p.feeRate)}</span></div>`
      : `<div class="edp-row"><span>Contrato base (BAC)</span><strong>${fmtCLP(m.bac)}</strong></div><div class="edp-row"><span>Acumulado anterior</span><span>${fmtCLP(m.prevEv)}</span></div><div class="edp-row"><span>Acumulado a la fecha (EV)</span><strong>${fmtCLP(m.ev)}</strong></div>`;
    document.getElementById('edpBody').innerHTML = `
      <div class="card" style="margin-bottom:16px;"><div class="card-header"><div><h2 class="card-title">Estado de Pago N° ${p.edpNumber} — ${CONTRACT_TYPES[t].label}</h2>
        <div class="card-subtitle">${esc(CONTRACT_TYPES[t].rules[0])} · Retención ${fmtNum(p.retentionRate * 100, 1)} % · IVA ${fmtNum(p.ivaRate * 100, 0)} %</div></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;" class="no-print"><button class="btn btn-outline btn-sm" data-act="exportCsv">⬇ CSV</button><button class="btn btn-primary btn-sm" data-act="print">🖨️ PDF EDP</button></div></div>
        <div class="table-wrap"><table><thead><tr>${head.map((h, i) => `<th class="${i > 2 ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="center hint">Sin itemizado.</td></tr>`}</tbody></table></div>
        <div class="edp-totals">${totals}
          <div class="edp-row"><span>Subtotal neto período</span><strong>${fmtCLP(m.edpPeriodNet)}</strong></div>
          <div class="edp-row"><span>Retención (${fmtNum(p.retentionRate * 100, 1)} %)</span><span>- ${fmtCLP(m.retention)}</span></div>
          <div class="edp-row"><span>Base imponible</span><span>${fmtCLP(m.taxableBase)}</span></div>
          <div class="edp-row"><span>IVA (${fmtNum(p.ivaRate * 100, 0)} %)</span><span>${fmtCLP(m.iva)}</span></div>
          <div class="edp-row total"><span>TOTAL A FACTURAR</span><span>${fmtCLP(m.edpTotal)}</span></div></div></div>
      <div class="card no-print">${edpFlowCard(p, rc, m)}</div>`;
  }

  // ---------- Vista: Bodega ----------
  function renderBodega(p, rc) {
    const tabs = [['stock', '📊 Stock'], ['ingreso', '📥 Ingreso'], ['egreso', '📤 Egreso'], ['kardex', '📒 Kardex'], ['qa', '✔️ QA/QC']];
    const canMove = rc.canEditStock;
    let body = '';
    const invOpts = p.inventory.map((i) => `<option value="${esc(i.id)}">${esc(i.id)} · ${esc(i.name)} (stock ${fmtInt(i.stock)} ${esc(i.unit)})</option>`).join('');
    const photoBlock = (key, label, help) => `
      <div class="form-field full"><label>${label}</label><div class="photo-preview-box">
        <div class="photo-actions"><label class="btn btn-outline btn-sm" style="cursor:pointer;">📷 Tomar / subir (varias)<input type="file" data-photo="${key}" accept="image/*" capture="environment" multiple style="display:none;"/></label>
        <button type="button" class="btn btn-accent btn-sm" data-act="simPhoto" data-key="${key}">⚡ Simular</button></div>
        <div class="hint" style="margin-top:6px;">${help} Compresión automática a ≤ ${PHOTO_MAX_DIM} px / ~${PHOTO_TARGET_KB} KB con sello de trazabilidad.</div>
        <div id="thumbs-${key}" class="thumbs"></div></div></div>`;

    if (ui.bodegaTab === 'stock') {
      body = `<div class="table-wrap"><table><thead><tr><th>Insumo / material</th><th class="num">Stock</th><th class="num">Mínimo</th><th class="center">Estado</th><th class="num">Ingresos</th><th class="num">Egresos</th></tr></thead><tbody>
        ${p.inventory.map((i) => {
          const crit = i.stock < i.minStock * 0.75, low = i.stock < i.minStock;
          const inn = p.movements.filter((x) => x.itemId === i.id && x.type === 'Ingreso' && x.status !== 'Rechazado').reduce((s, x) => s + x.qty, 0);
          const out = p.movements.filter((x) => x.itemId === i.id && x.type === 'Egreso' && x.status !== 'Rechazado').reduce((s, x) => s + x.qty, 0);
          return `<tr><td><strong>${esc(i.name)}</strong><div class="hint">${esc(i.id)} · ${esc(i.unit)}</div></td><td class="num"><strong>${fmtInt(i.stock)}</strong></td><td class="num">${fmtInt(i.minStock)}</td>
          <td class="center">${crit ? '<span class="badge badge-red">Crítico · comprar</span>' : low ? '<span class="badge badge-amber">Bajo mínimo</span>' : '<span class="badge badge-green">OK</span>'}</td><td class="num">${fmtInt(inn)}</td><td class="num">${fmtInt(out)}</td></tr>`;
        }).join('') || '<tr><td colspan="6" class="center hint">Sin materiales registrados.</td></tr>'}</tbody></table></div>
        ${canMove ? `<form id="newMatForm" class="form-grid" style="margin-top:14px; grid-template-columns: 2fr 1fr 1fr auto; align-items:end;">
          <div class="form-field"><label>Nuevo material / insumo</label><input id="nmName" required placeholder="Ej. Cemento especial 25 kg"/></div>
          <div class="form-field"><label>Unidad</label><input id="nmUnit" required placeholder="saco"/></div>
          <div class="form-field"><label>Stock mínimo</label><input id="nmMin" type="number" min="0" required value="10"/></div>
          <button class="btn btn-outline" type="submit">＋ Crear</button></form>` : ''}`;
    }
    if (ui.bodegaTab === 'ingreso') {
      body = canMove ? `<form id="ingForm" class="form-grid">
        <div class="form-field full"><label>Material / insumo</label><select id="ingItem" required>${invOpts}</select></div>
        <div class="form-field"><label>Cantidad recibida</label><input id="ingQty" type="number" step="0.01" min="0.01" required/></div>
        <div class="form-field"><label>Fecha</label><input id="ingDate" type="date" value="${esc(p.cutoffDate)}" required/></div>
        <div class="form-field"><label>Proveedor</label><input id="ingProv" placeholder="Razón social" required/></div>
        <div class="form-field"><label>Documento de respaldo</label><select id="ingDocType"><option>Factura</option><option>Guía de despacho</option><option>Boleta</option><option>Orden de compra</option><option>Otro</option></select></div>
        <div class="form-field"><label>N° documento</label><input id="ingDocNum" placeholder="Ej. 104552"/></div>
        <div class="form-field"><label>Observaciones</label><input id="ingNotes" placeholder="Estado de recepción, lote, etc."/></div>
        ${photoBlock('ingMat', '📷 Fotos del material recibido', 'Muestre cantidad, rotulación y estado.')}
        ${photoBlock('ingDoc', '🧾 Fotos de factura / guía de despacho', 'Documento legible con número y fecha.')}
        <div class="form-field full"><button class="btn btn-primary" type="submit">✓ Registrar ingreso a bodega</button>
        <span class="hint">Flujo: ${p.approvalFlow.ingresos.map((r) => ROLE_SHORT[r]).join(' → ') || 'registro directo'}</span></div></form>` : '<p class="hint">Su rol no registra movimientos.</p>';
    }
    if (ui.bodegaTab === 'egreso') {
      body = canMove ? `<form id="egForm" class="form-grid">
        <div class="form-field full"><label>Material / insumo</label><select id="egItem" required>${invOpts}</select></div>
        <div class="form-field"><label>Cantidad entregada</label><input id="egQty" type="number" step="0.01" min="0.01" required/></div>
        <div class="form-field"><label>Fecha</label><input id="egDate" type="date" value="${esc(p.cutoffDate)}" required/></div>
        <div class="form-field"><label>Partida de destino (imputación)</label><select id="egWbs">${p.wbs.map((w) => `<option value="${esc(w.id)}">${esc(w.id)} · ${esc(w.name)}</option>`).join('')}<option value="">Gasto general de faena</option></select></div>
        <div class="form-field"><label>Recibe (nombre / cuadrilla)</label><input id="egRecv" required placeholder="Ej. Cuadrilla zanjas – J. Pérez"/></div>
        <div class="form-field"><label>Documento de respaldo</label><select id="egDocType"><option>Vale de salida</option><option>Guía de despacho interna</option><option>Factura (consumo directo)</option><option>Otro</option></select></div>
        <div class="form-field"><label>N° documento</label><input id="egDocNum" placeholder="Ej. VS-0113"/></div>
        <div class="form-field full"><label>Observaciones</label><input id="egNotes" placeholder="Uso previsto, frente, PK..."/></div>
        ${photoBlock('egMat', '📷 Fotos del material / insumo entregado', 'Registre lo que sale de bodega.')}
        ${photoBlock('egDoc', '🧾 Foto del vale / factura firmada', 'Obligatorio para control: sin respaldo genera alerta.')}
        <div class="form-field full"><button class="btn btn-primary" type="submit">✓ Registrar egreso de bodega</button>
        <span class="hint">Flujo: ${p.approvalFlow.egresos.map((r) => ROLE_SHORT[r]).join(' → ') || 'registro directo'} · Si se rechaza, el stock se revierte.</span></div></form>` : '<p class="hint">Su rol no registra movimientos.</p>';
    }
    if (ui.bodegaTab === 'kardex') {
      body = p.movements.length ? p.movements.map((x) => movementCard(p, x, true)).join('') : '<p class="hint">Sin movimientos registrados.</p>';
    }
    if (ui.bodegaTab === 'qa') {
      body = p.qaChecks.map((q) => `<div class="report-card"><div class="report-head"><strong style="font-size:13px;">${esc(q.id)} · ${esc(q.item)}</strong>${statusBadge(q.status)}</div>
        <div class="report-meta" style="margin-bottom:0;"><span>📍 ${esc(q.frente)}</span><span>👤 ${esc(q.responsible)}</span>
        ${['admin', 'ot'].includes(state.role) ? `<button class="btn btn-outline btn-sm" data-act="qaToggle" data-id="${esc(q.id)}" style="margin-left:auto;">Cambiar estado</button>` : ''}</div></div>`).join('') || '<p class="hint">Sin checklist.</p>';
    }
    document.getElementById('bodegaBody').innerHTML = `<div class="card"><div class="card-header"><div><h2 class="card-title">Bodega, Materiales &amp; Calidad</h2>
      <div class="card-subtitle">Ingresos con factura/guía y egresos con vale, ambos con respaldo fotográfico optimizado y trazable</div></div></div>
      <div class="tabs">${tabs.map(([k, l]) => `<button class="tab-btn ${ui.bodegaTab === k ? 'active' : ''}" data-act="bodegaTab" data-tab="${k}">${l}</button>`).join('')}</div>${body}</div>`;
    ['ingMat', 'ingDoc', 'egMat', 'egDoc'].forEach(renderThumbs);
  }

  // ---------- Vista: Galería ----------
  function renderGaleria(p) {
    const items = [];
    const reps = state.role === 'mandante' ? p.reports.filter((r) => r.status === 'Aprobado') : p.reports;
    reps.forEach((r) => items.push({ src: r.photoDataUrl, title: `${r.id} · ${r.pk}`, sub: `${r.date} ${r.time} · GPS ${r.gps}`, desc: r.notes, status: r.status, tag: 'Parte diario' }));
    if (state.role !== 'mandante') p.movements.forEach((x) => {
      const it = p.inventory.find((i) => i.id === x.itemId);
      [...x.photos, ...x.docPhotos].forEach((ph, k) => items.push({ src: ph.dataUrl || ph, title: `${x.id} · ${it ? it.name : ''}`, sub: `${x.date} ${x.time} · ${x.docType} ${x.docNumber || ''}`, desc: k < x.photos.length ? 'Material' : 'Documento de respaldo', status: x.status, tag: x.type }));
    });
    document.getElementById('galleryGrid').innerHTML = items.map((g) => `
      <div class="gallery-card"><div class="gallery-thumb">${g.src ? `<img class="zoomable" src="${g.src}" alt="${esc(g.title)}"/>` : `<div style="text-align:center; padding:16px;"><div style="font-size:28px;">📷</div><div style="font-size:11.5px;">${esc(g.title)}</div><div style="font-size:10.5px; opacity:0.7;">Registro sin foto</div></div>`}
        <div class="gallery-stamp">${esc(g.sub)}</div></div>
        <div class="gallery-body"><div style="display:flex; justify-content:space-between; gap:6px; margin-bottom:4px;"><strong>${esc(g.title)}</strong><span class="badge ${g.status === 'Aprobado' ? 'badge-green' : 'badge-amber'}">${esc(g.tag)}</span></div><div class="hint">${esc(g.desc)}</div></div></div>`).join('') || '<p class="hint">Sin registros.</p>';
  }

  // ---------- Vista: Alertas ----------
  function renderAlertas(p, m) {
    const all = buildAlerts(p, m);
    const isAdmin = state.role === 'admin';
    const list = isAdmin && ui.alertScope === 'all' ? all : all.filter((a) => a.roles.includes(state.role)).concat(isAdmin && ui.alertScope === 'mine' ? [] : []);
    const shown = isAdmin ? (ui.alertScope === 'all' ? all : all.filter((a) => a.roles.includes('admin'))) : list;
    const me = p.org.find((o) => o.role === state.role);
    const mailBody = encodeURIComponent(`Alertas ${p.projectName} (${p.contractCode}) · corte ${p.cutoffDate}\n\n` + shown.map((a, i) => `${i + 1}. ${a.title} — ${a.desc}`).join('\n'));
    document.getElementById('alertasBody').innerHTML = `
      <div class="card"><div class="card-header"><div><h2 class="card-title">Centro de Alertas por Responsabilidad</h2>
        <div class="card-subtitle">Cada alerta se enruta al rol responsable según la matriz configurada (y al responsable de la etapa actual en los flujos de aprobación).</div></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${isAdmin ? `<button class="btn btn-sm ${ui.alertScope === 'mine' ? 'btn-primary' : 'btn-outline'}" data-act="alertScope" data-s="mine">Mis alertas</button><button class="btn btn-sm ${ui.alertScope === 'all' ? 'btn-primary' : 'btn-outline'}" data-act="alertScope" data-s="all">Todas (supervisión · ${all.length})</button>` : ''}
          ${shown.length && me && me.email ? `<a class="btn btn-accent btn-sm" href="mailto:${esc(me.email)}?subject=${encodeURIComponent('Alertas ' + p.contractCode)}&body=${mailBody}">✉️ Enviarme resumen por correo</a>` : ''}
        </div></div>
        <div class="notice info">👤 Destinatario: <strong>${esc(me ? me.name : ROLE_LABEL[state.role])}</strong> · ${ROLE_LABEL[state.role]} ${me && me.email ? '· ' + esc(me.email) : '· (sin correo configurado en la estructura organizacional)'}</div>
        <div class="alert-list">${shown.length ? shown.map((a) => alertItemHtml(a, p, true)).join('') : '<div class="alert-item info"><div><div class="alert-title">Sin alertas para su responsabilidad</div><div class="alert-desc">Todo dentro de umbrales.</div></div></div>'}</div></div>`;
  }

  // ---------- Vista: Configuración (asistente 5 pasos) ----------
  function renderConfig(p, m) {
    const steps = ['Datos generales', 'Estructura organizacional', 'Tipo de contrato', 'Flujos y alertas', 'Itemizado y cierre'];
    const s = ui.configStep;
    let body = '';
    const f = (label, bind, val, type = 'text', extra = '') => `<div class="form-field"><label>${label}</label><input type="${type}" data-bind="${bind}" value="${esc(val)}" ${extra}/></div>`;
    if (s === 1) {
      body = `<div class="form-grid">
        ${f('Nombre del proyecto', 'cfg:projectName', p.projectName)}${f('Código de contrato', 'cfg:contractCode', p.contractCode)}
        ${f('Mandante / cliente', 'cfg:client', p.client)}${f('Ubicación', 'cfg:location', p.location)}
        <div class="form-field"><label>Instancia de marca</label><select data-bind="cfg:brand"><option value="marca_Ritter" ${p.brand !== 'marca_HSC' ? 'selected' : ''}>RITTER PMO (consultoría)</option><option value="marca_HSC" ${p.brand === 'marca_HSC' ? 'selected' : ''}>HIDROSIEMBRA CHILE (HSC)</option></select></div>
        ${f('N° de EDP en curso', 'cfg:edpNumber', p.edpNumber, 'number', 'min="1"')}
        ${f('Fecha de inicio', 'cfg:startDate', p.startDate, 'date')}${f('Fecha de corte (control)', 'cfg:cutoffDate', p.cutoffDate, 'date')}
        ${f('Duración del contrato (semanas)', 'cfg:durationWeeks', p.durationWeeks, 'number', 'min="1" max="260"')}
        <div class="form-field"><label>Semana de control calculada</label><input disabled value="${esc(p.plannedWeeks[p.currentWeekIndex])} de ${p.plannedWeeks.length} · plan ${fmtNum(p.plannedCurvePct[p.currentWeekIndex], 1)} %"/></div>
        <div class="form-field full"><label>Frentes / sectores (uno por línea)</label><textarea rows="4" data-bind="cfg:frentes">${esc(p.frentes.join('\n'))}</textarea></div></div>`;
    }
    if (s === 2) {
      const lv = (roles, cls = '') => { const n = p.org.filter((o) => roles.includes(o.role)); return n.length ? `<div class="org-level">${n.map((o) => `<div class="org-node ${cls}"><strong>${esc(o.name)}</strong>${esc(o.cargo)}<div class="hint">${ROLE_SHORT[o.role]}</div></div>`).join('')}</div>` : ''; };
      body = `<p class="hint">Defina las personas del proyecto, su cargo y el <strong>perfil de permisos</strong>. El perfil determina qué ve cada usuario, quién aprueba cada documento y a quién llegan las alertas.</p>
        <div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Cargo</th><th>Perfil (permisos / aprobación)</th><th>Correo (alertas)</th><th></th></tr></thead><tbody>
        ${p.org.map((o, i) => `<tr><td class="tight"><input class="tbl-input" data-bind="org:${i}:name" value="${esc(o.name)}"/></td><td class="tight"><input class="tbl-input" data-bind="org:${i}:cargo" value="${esc(o.cargo)}"/></td>
          <td class="tight"><select class="tbl-input" data-bind="org:${i}:role">${ROLE_SELECT_ORDER.map((r) => `<option value="${r}" ${o.role === r ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select></td>
          <td class="tight"><input class="tbl-input" type="email" data-bind="org:${i}:email" value="${esc(o.email || '')}" placeholder="correo@empresa.cl"/></td>
          <td class="tight center"><button class="btn btn-outline btn-sm" data-act="delOrg" data-i="${i}">🗑</button></td></tr>`).join('')}</tbody></table></div>
        <div style="margin:10px 0 16px;"><button class="btn btn-primary btn-sm" data-act="addOrg">＋ Agregar integrante</button></div>
        <h3 class="card-title" style="margin-bottom:8px;">Organigrama del proyecto</h3>
        <div class="org-chart">${lv(['mandante'], 'mandante')}<div class="org-arrow">▼ supervisa / aprueba</div>${lv(['admin'])}<div class="org-arrow">▼</div>${lv(['ot'])}<div class="org-arrow">▼</div>${lv(['terreno', 'bodega'])}</div>`;
    }
    if (s === 3) {
      const locked = p.wbs.length > 0;
      body = `${locked ? '<div class="notice warn">🔒 El tipo de contrato se bloquea mientras exista itemizado cargado (define la forma de control y la estructura de la planilla). Para cambiarlo, vacíe el itemizado.</div>' : ''}
        <div class="radio-cards">${Object.entries(CONTRACT_TYPES).map(([k, c]) => `<div class="radio-card ${p.contractType === k ? 'selected' : ''} ${locked && p.contractType !== k ? 'disabled' : ''}" data-act="setContract" data-k="${k}">
          <h4>${c.icon} ${c.label}</h4><p>${c.desc}</p><ul>${c.rules.map((r) => `<li>${r}</li>`).join('')}</ul></div>`).join('')}</div>
        <div class="form-grid" style="margin-top:16px;">
          ${f(`Monto del contrato CLP (neto)${['suma', 'hitos'].includes(p.contractType) ? ' — obligatorio' : ' — referencial'}`, 'cfg:contractAmount', Math.round(p.contractAmount), 'number', 'min="0"')}
          ${f('Retención contractual (%)', 'pct:retentionRate', Number((p.retentionRate * 100).toFixed(2)), 'number', 'min="0" max="30" step="0.5"')}
          ${f('IVA (%)', 'pct:ivaRate', Number((p.ivaRate * 100).toFixed(2)), 'number', 'min="0" max="30"')}
          ${p.contractType === 'admin' ? f('Honorario / fee (%)', 'pct:feeRate', Number((p.feeRate * 100).toFixed(2)), 'number', 'min="0" max="50" step="0.5"') : ''}
        </div>`;
    }
    if (s === 4) {
      body = `<h3 class="card-title">Flujos de aprobación de documentos</h3><p class="hint">Marque qué perfiles aprueban cada documento. El orden sigue la jerarquía de la estructura organizacional (Terreno → Bodega → OT → Director → Mandante).</p>
        <div class="table-wrap matrix"><table><thead><tr><th>Documento</th>${ROLE_ORDER.map((r) => `<th>${ROLE_SHORT[r]}</th>`).join('')}<th style="text-align:left;">Secuencia resultante</th></tr></thead><tbody>
        ${FLOW_DOCS.map((d) => `<tr><td><strong>${d.label}</strong></td>${ROLE_ORDER.map((r) => `<td><input type="checkbox" data-bind="flow:${d.key}:${r}" ${p.approvalFlow[d.key].includes(r) ? 'checked' : ''}/></td>`).join('')}
          <td style="text-align:left;">${p.approvalFlow[d.key].length ? p.approvalFlow[d.key].map((r) => `<span class="chip chip-role">${ROLE_SHORT[r]}</span>`).join('<span class="chip-arrow">→</span>') : '<span class="chip">Directo (sin aprobación)</span>'}</td></tr>`).join('')}</tbody></table></div>
        <h3 class="card-title" style="margin-top:18px;">Umbrales de control</h3>
        <div class="form-grid" style="grid-template-columns:repeat(2, 1fr);">${f('SPI mínimo (alerta de plazo)', 'thr:spiMin', p.thresholds.spiMin, 'number', 'step="0.01" min="0.5" max="1.2"')}${f('CPI mínimo (alerta de costo)', 'thr:cpiMin', p.thresholds.cpiMin, 'number', 'step="0.01" min="0.5" max="1.2"')}</div>
        <h3 class="card-title" style="margin-top:18px;">Matriz de alertas por responsabilidad</h3><p class="hint">Defina qué perfiles reciben cada alerta. Las alertas de flujo llegan además, automáticamente, al responsable de la etapa en curso.</p>
        <div class="table-wrap matrix"><table><thead><tr><th>Alerta</th><th>Activa</th>${ROLE_ORDER.map((r) => `<th>${ROLE_SHORT[r]}</th>`).join('')}</tr></thead><tbody>
        ${ALERT_TYPES.map((a) => { const r = p.alertRules.find((x) => x.type === a.type); return `<tr><td>${a.label}${a.dyn ? '<div class="hint">＋ responsable de etapa (automático)</div>' : ''}</td><td><input type="checkbox" data-bind="rule:${a.type}:enabled" ${r.enabled !== false ? 'checked' : ''}/></td>${ROLE_ORDER.map((ro) => `<td><input type="checkbox" data-bind="rule:${a.type}:${ro}" ${r.roles.includes(ro) ? 'checked' : ''}/></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
    }
    if (s === 5) {
      const checks = [];
      const has = (r) => p.org.some((o) => o.role === r);
      checks.push([has('admin'), 'Estructura con Director PMO / Admin asignado']);
      checks.push([has('ot'), 'Estructura con Oficina Técnica asignada']);
      FLOW_DOCS.forEach((d) => p.approvalFlow[d.key].forEach((r) => { if (!has(r)) checks.push([false, `Flujo "${d.label}" incluye ${ROLE_LABEL[r]} sin persona asignada`]); }));
      checks.push([p.org.some((o) => o.email), 'Al menos un integrante con correo para alertas']);
      checks.push([!(['suma', 'hitos'].includes(p.contractType)) || p.contractAmount > 0, 'Monto de contrato definido (obligatorio en suma alzada / hitos)']);
      checks.push([p.wbs.length > 0, `Itemizado cargado (${p.wbs.length} ${p.contractType === 'hitos' ? 'hitos' : 'partidas'})`]);
      checks.push([!m.descuadre, m.descuadre ? `Cuadratura: ${m.descuadre}` : 'Cuadratura del itemizado OK']);
      const ok = checks.every((c) => c[0]);
      body = `<div class="bento-2"><div><h3 class="card-title" style="margin-bottom:8px;">Control de calidad de la configuración</h3><div class="check-list">${checks.map(([v, t]) => `<div class="check-row">${v ? '✅' : '⚠️'} ${esc(t)}</div>`).join('')}</div></div>
        <div><h3 class="card-title" style="margin-bottom:8px;">Resumen</h3><div class="edp-totals" style="max-width:none; margin-top:0;">
          <div class="edp-row"><span>Tipo de contrato</span><strong>${CONTRACT_TYPES[p.contractType].label}</strong></div>
          <div class="edp-row"><span>Integrantes</span><span>${p.org.length}</span></div>
          <div class="edp-row"><span>Frentes</span><span>${p.frentes.length}</span></div>
          <div class="edp-row"><span>Itemizado (BAC)</span><span>${fmtCLP(m.bac)}</span></div>
          <div class="edp-row"><span>Duración</span><span>${p.durationWeeks} semanas</span></div></div>
          <div class="report-actions"><button class="btn btn-outline" data-act="go" data-view="itemizado">🧮 Ir a Itemizado (manual / kit)</button>
          <button class="btn btn-success" data-act="finishSetup" ${ok ? '' : 'title="Hay observaciones pendientes; puede finalizar igualmente"'}>✓ ${p.setupDone ? 'Guardar configuración' : 'Finalizar configuración'}</button></div></div></div>`;
    }
    document.getElementById('configBody').innerHTML = `<div class="card"><div class="card-header"><div><h2 class="card-title">Configuración del Proyecto</h2>
      <div class="card-subtitle">Parámetros que gobiernan la forma de control, aprobaciones, alertas e itemizado. Cambios con guardado automático y registro en bitácora.</div></div>
      ${!['ritter', 'hsc'].includes(p.id) ? '<button class="btn btn-danger btn-sm" data-act="deleteProject">Eliminar proyecto</button>' : ''}</div>
      <div class="stepper">${steps.map((t, i) => `<button class="step-btn ${s === i + 1 ? 'active' : ''}" data-act="cfgStep" data-s="${i + 1}"><span class="n">${i + 1}</span><span class="t">${t}</span></button>`).join('')}</div>
      ${body}
      <div class="report-actions" style="justify-content:space-between;">${s > 1 ? `<button class="btn btn-outline" data-act="cfgStep" data-s="${s - 1}">← Anterior</button>` : '<span></span>'}${s < 5 ? `<button class="btn btn-primary" data-act="cfgStep" data-s="${s + 1}">Siguiente →</button>` : ''}</div></div>`;
  }

  // ---------- Vista: Admin (roles, bitácora, respaldo) ----------
  function renderAdmin(p) {
    let used = 0; try { used = (localStorage.getItem(STORAGE_KEY) || '').length * 2 / 1024; } catch (e) { /* */ }
    const pctUsed = Math.min(100, (used / 5120) * 100);
    const allViews = Object.keys(VIEWS);
    document.getElementById('adminBody').innerHTML = `
      <div class="card" style="margin-bottom:16px;"><div class="card-header"><div><h2 class="card-title">Matriz de permisos por perfil</h2><div class="card-subtitle">Base para la seguridad multiusuario (RLS en el backend definitivo)</div></div></div>
        <div class="table-wrap matrix"><table><thead><tr><th>Módulo</th>${ROLE_SELECT_ORDER.map((r) => `<th>${ROLE_SHORT[r]}</th>`).join('')}</tr></thead><tbody>
        ${allViews.map((v) => `<tr><td>${VIEWS[v].icon} ${VIEWS[v].label}</td>${ROLE_SELECT_ORDER.map((r) => `<td>${ROLES[r].views.includes(v) ? '✅' : '—'}</td>`).join('')}</tr>`).join('')}
        <tr><td>💰 Ver costos internos (AC/CPI/EAC)</td>${ROLE_SELECT_ORDER.map((r) => `<td>${ROLES[r].canSeeCosts ? '✅' : '🔒'}</td>`).join('')}</tr></tbody></table></div></div>
      <div class="bento-2">
        <div class="card"><div class="card-header"><div><h3 class="card-title">Bitácora de auditoría</h3><div class="card-subtitle">Quién hizo qué y cuándo (últimos ${Math.min(p.log.length, 60)})</div></div></div>
          <div class="table-wrap" style="max-height:380px; overflow:auto;"><table><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th></tr></thead><tbody>
          ${p.log.slice(0, 60).map((l) => `<tr><td style="white-space:nowrap;">${esc(l.ts)}</td><td>${esc(l.user)}<div class="hint">${ROLE_SHORT[l.role] || ''}</div></td><td>${esc(l.action)}</td></tr>`).join('') || '<tr><td colspan="3" class="center hint">Sin acciones registradas aún.</td></tr>'}</tbody></table></div></div>
        <div class="card"><div class="card-header"><div><h3 class="card-title">Respaldo y almacenamiento</h3><div class="card-subtitle">Exportación/importación del proyecto (JSON) y uso de memoria local</div></div></div>
          <div class="hint">Uso de almacenamiento local: <strong>${fmtInt(used)} KB</strong> de ~5.120 KB (${fmtNum(pctUsed, 0)} %)</div>
          <div class="storage-bar" style="margin:6px 0 14px;"><div style="width:${pctUsed}%;"></div></div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;"><button class="btn btn-primary btn-sm" data-act="exportJson">⬇ Exportar respaldo del proyecto</button>
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">⬆ Importar respaldo<input type="file" id="importJson" accept=".json" style="display:none;"/></label></div>
          <div class="notice info" style="margin-top:14px;">En producción las fotos y registros se guardarán en el backend multiusuario (Supabase Storage / Google Drive), sin límite local.</div></div>
      </div>`;
  }

  // ---------- Acciones de negocio ----------
  function finalizeReport(p, r) {
    const w = p.wbs.find((x) => x.id === r.wbsId);
    if (w) w.approvedQty = Number(Math.min(p.contractType === 'hitos' ? 1 : Infinity, w.approvedQty + r.qty).toFixed(2));
    r.status = 'Aprobado';
  }
  function approveReport(id) {
    const p = getProject(); const r = p.reports.find((x) => x.id === id);
    if (!r || r.status !== 'Pendiente' || !canAct(r.flow, r.step, state.role)) return;
    r.approvals[r.step] = { role: state.role, name: personFor(p, state.role), ts: nowStamp() };
    r.step++;
    if (r.step >= r.flow.length) { finalizeReport(p, r); showToast(`Parte ${r.id} aprobado (final). Curva S, EVM y EDP actualizados.`); }
    else showToast(`Etapa aprobada. ${r.id} pasa a ${ROLE_LABEL[r.flow[r.step]]}.`);
    logAction(p, `Aprobó parte ${r.id} (${r.step}/${r.flow.length})`);
    renderAll();
  }
  function observeReport(id) {
    const p = getProject(); const r = p.reports.find((x) => x.id === id); if (!r) return;
    const why = prompt('Motivo de la observación (se notificará a Terreno):', 'Verificar respaldo/cubicación en terreno');
    if (why === null) return;
    r.status = 'Observado'; r.notes += ` [Observado por ${ROLE_SHORT[state.role]}: ${why}]`;
    logAction(p, `Observó parte ${r.id}: ${why}`);
    showToast(`Parte ${r.id} observado y devuelto a Terreno.`); renderAll();
  }
  function approveMov(id) {
    const p = getProject(); const x = p.movements.find((m) => m.id === id);
    if (!x || x.status !== 'Pendiente' || !canAct(x.flow, x.step, state.role)) return;
    x.approvals[x.step] = { role: state.role, name: personFor(p, state.role), ts: nowStamp() };
    x.step++; if (x.step >= x.flow.length) x.status = 'Aprobado';
    logAction(p, `Aprobó movimiento ${x.id}`); showToast(`Movimiento ${x.id} ${x.status === 'Aprobado' ? 'aprobado' : 'avanza de etapa'}.`); renderAll();
  }
  function rejectMov(id) {
    const p = getProject(); const x = p.movements.find((m) => m.id === id); if (!x) return;
    if (!confirm(`¿Rechazar ${x.id}? El stock se revertirá.`)) return;
    const it = p.inventory.find((i) => i.id === x.itemId);
    if (it) it.stock = Math.max(0, it.stock + (x.type === 'Egreso' ? x.qty : -x.qty));
    x.status = 'Rechazado'; logAction(p, `Rechazó movimiento ${x.id} (stock revertido)`);
    showToast(`Movimiento ${x.id} rechazado; stock revertido.`); renderAll();
  }
  function issueEdp() {
    const p = getProject(); const m = computeMetrics(p);
    if (m.edpPeriodNet <= 0) { showToast('No hay avance aprobado nuevo para el período.'); return; }
    p.edpFlow = { id: `EDP-${p.edpNumber}`, number: p.edpNumber, net: m.edpPeriodNet, total: m.edpTotal, pct: m.pctReal, flow: [...p.approvalFlow.edp], step: 0, approvals: [], status: 'En aprobación', ts: nowStamp(), by: personFor(p, state.role) };
    logAction(p, `Emitió EDP N° ${p.edpNumber} por ${fmtCLP(m.edpPeriodNet)} neto`);
    if (!p.edpFlow.flow.length) closeEdp(p); else showToast(`EDP N° ${p.edpNumber} emitido. Pasa a ${ROLE_LABEL[p.edpFlow.flow[0]]}.`);
    renderAll();
  }
  function closeEdp(p) {
    const f = p.edpFlow; const m = computeMetrics(p);
    p.edpHistory.push({ number: f.number, net: f.net, total: f.total, pct: m.pctReal, closed: nowStamp() });
    p.actualHistoryPct[p.currentWeekIndex] = Number(m.pctReal.toFixed(1));
    p.wbs.forEach((w) => { w.prevEdpQty = w.approvedQty; });
    p.edpNumber += 1; f.status = 'Aprobado';
    p.edpFlow = null;
    logAction(p, `EDP N° ${f.number} aprobado y período cerrado`);
    showToast(`EDP N° ${f.number} aprobado. Período cerrado; se abre EDP N° ${p.edpNumber}.`);
  }
  function approveEdp() {
    const p = getProject(); const f = p.edpFlow;
    if (!f || f.status !== 'En aprobación' || !canAct(f.flow, f.step, state.role)) return;
    f.approvals[f.step] = { role: state.role, name: personFor(p, state.role), ts: nowStamp() };
    f.step++;
    if (f.step >= f.flow.length) closeEdp(p);
    else { logAction(p, `Aprobó EDP N° ${f.number} (etapa ${f.step}/${f.flow.length})`); showToast(`EDP aprobado por ${ROLE_SHORT[state.role]}. Pasa a ${ROLE_LABEL[f.flow[f.step]]}.`); }
    renderAll();
  }
  function observeEdp() {
    const p = getProject(); const f = p.edpFlow; if (!f) return;
    const why = prompt('Motivo de la observación del EDP:', 'Revisar cubicación de partidas'); if (why === null) return;
    f.status = 'Observado'; logAction(p, `Observó EDP N° ${f.number}: ${why}`); showToast('EDP observado; vuelve a Oficina Técnica.'); renderAll();
  }
  function registerMovement(type) {
    const p = getProject(); const pre = type === 'Ingreso' ? 'ing' : 'eg';
    const v = (id) => document.getElementById(id).value;
    const it = p.inventory.find((i) => i.id === v(pre + 'Item')); const qty = parseFloat(v(pre + 'Qty'));
    if (!it || !(qty > 0)) { showToast('Complete material y cantidad.'); return; }
    if (type === 'Egreso' && qty > it.stock) { showToast(`Stock insuficiente: disponible ${fmtInt(it.stock)} ${it.unit}.`); return; }
    const mat = buf[pre + 'Mat'], doc = buf[pre + 'Doc'];
    if (!mat.length && !doc.length) { showToast('Adjunte al menos una fotografía de respaldo (material o documento).'); return; }
    const n = p.movements.filter((x) => x.type === type).length + 1;
    const flow = [...p.approvalFlow[type === 'Ingreso' ? 'ingresos' : 'egresos']];
    const mv = {
      id: `${type === 'Ingreso' ? 'ING' : 'EGR'}-${String(n).padStart(3, '0')}`, type, date: v(pre + 'Date'), time: nowTime(), itemId: it.id, qty,
      provider: type === 'Ingreso' ? v('ingProv') : '', receiver: type === 'Egreso' ? v('egRecv') : '', wbsId: type === 'Egreso' ? v('egWbs') : '',
      docType: v(pre + 'DocType'), docNumber: v(pre + 'DocNum'), notes: v(pre + 'Notes'),
      photos: mat.map((x) => ({ dataUrl: x.dataUrl, kb: x.finalKB })), docPhotos: doc.map((x) => ({ dataUrl: x.dataUrl, kb: x.finalKB })),
      by: personFor(p, state.role), role: state.role, flow, step: 0, approvals: [], status: flow.length ? 'Pendiente' : 'Aprobado'
    };
    it.stock = Number((it.stock + (type === 'Ingreso' ? qty : -qty)).toFixed(2));
    p.movements.unshift(mv);
    buf[pre + 'Mat'] = []; buf[pre + 'Doc'] = [];
    logAction(p, `Registró ${type.toLowerCase()} ${mv.id}: ${fmtNum(qty, 1)} ${it.unit} de ${it.name} (${mv.photos.length + mv.docPhotos.length} foto/s)`);
    showToast(`${type} ${mv.id} registrado. ${flow.length ? 'Enviado a ' + ROLE_LABEL[flow[0]] + '.' : ''}${type === 'Egreso' && !doc.length ? ' ⚠ Sin respaldo documental: se generó alerta.' : ''}`);
    ui.bodegaTab = 'kardex'; renderAll();
  }

  function onBind(el) {
    const p = getProject(); const parts = el.dataset.bind.split(':'); const scope = parts[0];
    const val = el.type === 'checkbox' ? el.checked : el.value;
    let rerender = false;
    if (scope === 'cfg') {
      const k = parts[1];
      if (k === 'frentes') { p.frentes = String(val).split('\n').map((s) => s.trim()).filter(Boolean); if (!p.frentes.length) p.frentes = ['General']; rerender = true; }
      else if (k === 'brand') { p.brand = val; p.brandName = val === 'marca_HSC' ? 'HIDROSIEMBRA CHILE · HSC' : 'RITTER Obra · PMO'; p.brandTag = val === 'marca_HSC' ? 'Control de Ejecución en Terreno' : 'Control de Avance, EVM & EDP'; }
      else if (['durationWeeks', 'edpNumber', 'contractAmount'].includes(k)) { p[k] = Math.max(0, parseNum(val) || 0); if (k === 'durationWeeks') recomputeSchedule(p); if (k === 'contractAmount') recomputePlan(p); rerender = true; }
      else if (['startDate', 'cutoffDate'].includes(k)) { p[k] = val; recomputeSchedule(p); rerender = true; }
      else p[k] = val;
      logAction(p, `Configuración: ${k} actualizado`);
    } else if (scope === 'pct') { p[parts[1]] = Math.max(0, parseNum(val) || 0) / 100; logAction(p, `Configuración: ${parts[1]} = ${val} %`); }
    else if (scope === 'thr') { p.thresholds[parts[1]] = parseNum(val) || p.thresholds[parts[1]]; }
    else if (scope === 'org') { p.org[+parts[1]][parts[2]] = val; if (parts[2] === 'role') rerender = true; logAction(p, `Estructura: integrante ${+parts[1] + 1} ${parts[2]} actualizado`); }
    else if (scope === 'flow') {
      const cur = new Set(p.approvalFlow[parts[1]]); if (val) cur.add(parts[2]); else cur.delete(parts[2]);
      p.approvalFlow[parts[1]] = orderFlow([...cur]); logAction(p, `Flujo ${parts[1]}: ${p.approvalFlow[parts[1]].join(' → ') || 'directo'}`); rerender = true;
    } else if (scope === 'rule') {
      const r = p.alertRules.find((x) => x.type === parts[1]);
      if (parts[2] === 'enabled') r.enabled = val; else { const s = new Set(r.roles); if (val) s.add(parts[2]); else s.delete(parts[2]); r.roles = [...s]; }
    } else if (scope === 'wbs') {
      const w = p.wbs[+parts[1]], fld = parts[2];
      if (['id', 'name', 'unit', 'frente', 'criteria'].includes(fld)) w[fld] = String(val).trim();
      else {
        const n = parseNum(val);
        if (fld === 'amount') { if (n > 0) w.unitPrice = n / (w.qtyContract || 1); }
        else if (fld === 'planPct') { if (isNaN(n)) w.planAuto = true; else { w.planAuto = false; w.plannedQty = w.qtyContract * n / 100; } }
        else if (fld === 'plannedQty') { if (isNaN(n)) w.planAuto = true; else { w.planAuto = false; w.plannedQty = n; } }
        else if (fld === 'qtyContract' && p.contractType === 'suma') { const amt = w.qtyContract * w.unitPrice; if (n > 0) { w.qtyContract = n; w.unitPrice = amt / n; } }
        else if (!isNaN(n)) w[fld] = n;
      }
      recomputePlan(p);
      const amt = document.getElementById('amt-' + parts[1]); if (amt) amt.textContent = fmtCLP(w.unitPrice);
      const tot = document.getElementById('itemTotals'); if (tot) tot.innerHTML = itemTotalsHtml(p, computeMetrics(p));
      logAction(p, `Itemizado: ${w.id} · ${fld} = ${val}`);
    }
    if (rerender) renderAll(); else renderAll({ skipView: true });
  }

  function exportEdpCsv() {
    const p = getProject(); const t = p.contractType;
    const rows = p.wbs.map((w) => {
      const per = Math.max(0, w.approvedQty - w.prevEdpQty);
      const perAmt = t === 'admin' ? per * w.unitPrice * (w.costRatio || 1) : itemEarned(w, t, w.approvedQty) - itemEarned(w, t, w.prevEdpQty);
      return [w.id, `"${w.name.replace(/"/g, '""')}"`, w.unit, w.qtyContract, Math.round(w.unitPrice), w.prevEdpQty, per, w.approvedQty, Math.round(perAmt)].join(';');
    });
    const csv = '\uFEFF' + [`Item;Partida;Unidad;Contrato;Precio_Unit_CLP;EDP_Anterior;Periodo;Acumulado;Monto_Periodo_CLP (${CONTRACT_TYPES[t].short})`, ...rows].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `EDP_${p.edpNumber}_${p.contractCode}.csv`; a.click(); URL.revokeObjectURL(a.href);
    showToast('CSV del Estado de Pago descargado.');
  }

  function buildExecutiveSummary() {
    const p = getProject(); const rc = getRoleCfg(); const m = computeMetrics(p);
    const A = alertsForRole(buildAlerts(p, m), state.role);
    const sem = m.spi >= 0.97 ? '🟢 EN PROGRAMA' : m.spi >= p.thresholds.spiMin ? '🟡 ATENCIÓN' : '🔴 ALERTA PLAZO';
    const L = [`RESUMEN EJECUTIVO — ${p.projectName.toUpperCase()}`, `Contrato ${p.contractCode} (${CONTRACT_TYPES[p.contractType].label}) | Mandante: ${p.client} | Corte: ${p.cutoffDate}`, `Estado: ${sem}`, '',
      '1) AVANCE Y DESEMPEÑO', `• Avance físico aprobado: ${fmtNum(m.pctReal, 1)} % (plan ${fmtNum(m.pctPlan, 1)} % | desvío ${m.svPct >= 0 ? '+' : ''}${fmtNum(m.svPct, 1)} pp)`, `• SPI: ${fmtNum(m.spi, 2)}`];
    if (rc.canSeeCosts) L.push(`• CPI: ${fmtNum(m.cpi, 2)} | EAC: ${fmtCLP(m.eac)} (VAC ${fmtCLP(m.vac)})`, `• EDP N° ${p.edpNumber} neto: ${fmtCLP(m.edpPeriodNet)} | total c/IVA: ${fmtCLP(m.edpTotal)}`);
    if (p.edpFlow) L.push(`• EDP N° ${p.edpFlow.number} ${p.edpFlow.status}${p.edpFlow.status === 'En aprobación' ? ' (espera ' + ROLE_SHORT[p.edpFlow.flow[p.edpFlow.step]] + ')' : ''}`);
    L.push('', '2) AVANCE POR FRENTE'); m.frentes.forEach((f) => L.push(`• ${f.name}: ${fmtNum(f.pctReal, 1)} % real vs. ${fmtNum(f.pctPlan, 1)} % plan`));
    L.push('', `3) ALERTAS (${A.length})`); A.slice(0, 6).forEach((a) => L.push(`• ${a.title}`));
    L.push('', `Fuente: Sistema de Monitoreo de Obra (${p.brandName}) · datos demostrativos.`);
    return L.join('\n');
  }

  // ---------- Eventos ----------
  const ACTIONS = {
    go: (el) => { state.activeView = el.dataset.view; renderAll(); window.scrollTo(0, 0); },
    valTab: (el) => { ui.valTab = el.dataset.tab; renderAll(); },
    valFilter: (el) => { ui.valFilter = el.dataset.f; renderAll(); },
    bodegaTab: (el) => { ui.bodegaTab = el.dataset.tab; renderAll(); },
    cfgStep: (el) => { ui.configStep = +el.dataset.s; renderAll(); },
    alertScope: (el) => { ui.alertScope = el.dataset.s; renderAll(); },
    approveReport: (el) => approveReport(el.dataset.id),
    observeReport: (el) => observeReport(el.dataset.id),
    approveMov: (el) => approveMov(el.dataset.id),
    rejectMov: (el) => rejectMov(el.dataset.id),
    issueEdp, approveEdp, observeEdp,
    simPhoto: (el) => simulatePhoto(el.dataset.key),
    rmPhoto: (el) => { const k = el.dataset.key; if (k === 'report') buf.report = null; else buf[k].splice(+el.dataset.i, 1); renderThumbs(k); },
    kit: (el) => downloadKit(el.dataset.f),
    cancelImport: () => { ui.pendingImport = null; renderAll(); },
    applyImport: (el) => {
      const p = getProject(); const imp = ui.pendingImport; if (!imp) return;
      if (el.dataset.mode === 'replace' && p.wbs.some((w) => w.approvedQty > 0) && !confirm('El itemizado actual tiene avance aprobado. ¿Reemplazar de todos modos?')) return;
      imp.items.forEach((w) => { if (!p.frentes.includes(w.frente)) p.frentes.push(w.frente); });
      if (el.dataset.mode === 'replace') p.wbs = imp.items;
      else imp.items.forEach((w) => { if (!p.wbs.find((x) => x.id === w.id)) p.wbs.push(w); });
      if (['suma', 'hitos'].includes(p.contractType) && !p.contractAmount && p.contractType === 'suma') p.contractAmount = p.wbs.reduce((s, w) => s + w.qtyContract * w.unitPrice, 0);
      recomputePlan(p);
      logAction(p, `Cargó planilla ${imp.fileName} (${imp.items.length} filas, modo ${el.dataset.mode})`);
      ui.pendingImport = null; showToast(`Itemizado actualizado desde planilla (${imp.items.length} filas).`); renderAll();
    },
    addRow: () => {
      const p = getProject(); const t = p.contractType;
      const n = p.wbs.length + 1;
      p.wbs.push({ id: t === 'hitos' ? `H${n}` : `${n}.0`, name: '', frente: p.frentes[0], unit: t === 'hitos' ? 'hito' : t === 'suma' ? 'gl' : 'un', qtyContract: 1, unitPrice: 0, plannedQty: 0, planAuto: true, weightPct: 0, plannedWeek: p.currentWeekIndex + 2, criteria: '', prevEdpQty: 0, approvedQty: 0, costRatio: 1 });
      recomputePlan(p); logAction(p, 'Itemizado: agregó partida manual'); renderAll();
    },
    delRow: (el) => {
      const p = getProject(); const w = p.wbs[+el.dataset.i];
      if (!confirm(`¿Eliminar ${w.id} ${w.name}?${w.approvedQty > 0 ? ' Tiene avance aprobado.' : ''}`)) return;
      p.wbs.splice(+el.dataset.i, 1); logAction(p, `Itemizado: eliminó ${w.id}`); renderAll();
    },
    clearWbs: () => { const p = getProject(); if (!confirm('¿Vaciar todo el itemizado? Esta acción queda en bitácora.')) return; p.wbs = []; logAction(p, 'Itemizado vaciado'); renderAll(); },
    setContract: (el) => {
      const p = getProject(); const k = el.dataset.k;
      if (p.wbs.length && k !== p.contractType) { showToast('Vacíe el itemizado para cambiar el tipo de contrato.'); return; }
      p.contractType = k; logAction(p, `Tipo de contrato: ${CONTRACT_TYPES[k].label}`); renderAll();
    },
    addOrg: () => { const p = getProject(); p.org.push({ name: '', cargo: '', role: 'terreno', email: '' }); renderAll(); },
    delOrg: (el) => { const p = getProject(); p.org.splice(+el.dataset.i, 1); logAction(p, 'Estructura: integrante eliminado'); renderAll(); },
    finishSetup: () => { const p = getProject(); p.setupDone = true; logAction(p, 'Configuración del proyecto finalizada'); showToast('Configuración guardada. El proyecto queda operativo.'); state.activeView = 'dashboard'; renderAll(); },
    deleteProject: () => {
      const p = getProject(); if (!confirm(`¿Eliminar el proyecto "${p.projectName}"? No se puede deshacer.`)) return;
      delete state.projects[p.id]; state.projectId = Object.keys(state.projects)[0]; renderAll();
    },
    qaToggle: (el) => {
      const p = getProject(); const q = p.qaChecks.find((x) => x.id === el.dataset.id); const cyc = ['Pendiente', 'Aprobado', 'Observado'];
      q.status = cyc[(cyc.indexOf(q.status) + 1) % 3]; logAction(p, `QA ${q.id} → ${q.status}`); renderAll();
    },
    exportCsv: exportEdpCsv,
    print: () => window.print(),
    exportJson: () => {
      const p = getProject(); const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' }));
      a.download = `Respaldo_${p.contractCode}_${todayStr()}.json`.replace(/[^\w.-]/g, '_'); a.click(); URL.revokeObjectURL(a.href);
      logAction(p, 'Exportó respaldo JSON'); saveState();
    },
    closeImg: () => document.getElementById('imgModal').classList.remove('open')
  };

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const img = e.target.closest('img.zoomable');
      if (img) { document.getElementById('imgModalImg').src = img.src; document.getElementById('imgModalCaption').textContent = img.alt || 'Respaldo fotográfico'; document.getElementById('imgModal').classList.add('open'); return; }
      const el = e.target.closest('[data-act]');
      if (el && ACTIONS[el.dataset.act] && !el.disabled) { e.preventDefault(); ACTIONS[el.dataset.act](el, e); }
    });
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset && t.dataset.photo) return onPhotoInput(t);
      if (t.id === 'itemFile') return onItemFile(t);
      if (t.id === 'importJson') {
        const file = t.files[0]; if (!file) return;
        file.text().then((txt) => {
          try {
            const p = normalizeProject(JSON.parse(txt)); if (!p.id) throw new Error();
            if (state.projects[p.id] && !confirm('Ya existe un proyecto con este ID. ¿Sobrescribir?')) return;
            state.projects[p.id] = p; state.projectId = p.id; logAction(p, 'Importó respaldo JSON'); showToast('Respaldo importado.'); renderAll();
          } catch (err) { showToast('Archivo de respaldo no válido.'); }
        });
        return;
      }
      if (t.dataset && t.dataset.bind) onBind(t);
    });
    document.addEventListener('submit', (e) => {
      if (e.target.id === 'ingForm') { e.preventDefault(); registerMovement('Ingreso'); }
      if (e.target.id === 'egForm') { e.preventDefault(); registerMovement('Egreso'); }
      if (e.target.id === 'newMatForm') {
        e.preventDefault(); const p = getProject();
        const id = `MAT-${String(p.inventory.length + 1).padStart(2, '0')}`;
        p.inventory.push({ id, name: document.getElementById('nmName').value.trim(), unit: document.getElementById('nmUnit').value.trim(), stock: 0, minStock: parseFloat(document.getElementById('nmMin').value) || 0 });
        logAction(p, `Creó material ${id}`); showToast(`Material ${id} creado. Registre su ingreso con respaldo.`); renderAll();
      }
    });

    document.getElementById('projectSelector').addEventListener('change', (e) => { state.projectId = e.target.value; ui.pendingImport = null; renderAll(); showToast(`Proyecto: ${getProject().projectName}`); });
    document.getElementById('roleSelector').addEventListener('change', (e) => { state.role = e.target.value; state.activeView = getRoleCfg().defaultView; ui.valTab = null; renderAll(); showToast(`Rol activo: ${ROLE_LABEL[state.role]} (${personFor(getProject(), state.role)})`); });
    document.getElementById('btnNewProject').addEventListener('click', () => {
      const id = 'p' + Date.now().toString(36);
      const p = normalizeProject({ id, brand: 'marca_Ritter', brandName: 'RITTER Obra · PMO', brandTag: 'Control de Avance, EVM & EDP', projectName: 'Nuevo proyecto', contractCode: 'CTR-NUEVO', client: 'Por definir', location: 'Por definir', cutoffDate: todayStr(), startDate: todayStr(), durationWeeks: 12, frentes: ['Frente 1', 'Frente 2'], wbs: [], reports: [], inventory: [], qaChecks: [], movements: [], setupDone: false, contractAmount: 0, approvalFlow: { reports: ['ot'], ingresos: [], egresos: ['ot'], edp: ['ot', 'admin', 'mandante'] } });
      state.projects[id] = p; state.projectId = id; state.role = 'admin'; state.activeView = 'config'; ui.configStep = 1;
      logAction(p, 'Proyecto creado con asistente'); renderAll(); showToast('Nuevo proyecto creado: complete el asistente de configuración.');
    });
    document.getElementById('btnNetToggle').addEventListener('click', () => { state.isOnline = !state.isOnline; renderAll(); showToast(state.isOnline ? 'Señal recuperada: sincronice la cola.' : 'Modo sin señal: los partes quedan en cola local.'); });
    document.getElementById('btnSyncOffline').addEventListener('click', () => {
      if (!state.isOnline) { showToast('Active "En línea" para sincronizar.'); return; }
      const p = getProject(); let c = 0; p.reports.forEach((r) => { if (!r.synced) { r.synced = true; c++; if (!r.flow.length) finalizeReport(p, r); } });
      logAction(p, `Sincronizó ${c} parte(s) offline`); renderAll(); showToast(`${c} parte(s) sincronizado(s) al flujo de aprobación.`);
    });
    document.getElementById('btnResetDemo').addEventListener('click', () => {
      if (!confirm('¿Restablecer la demo? Se borran proyectos creados y cambios locales.')) return;
      localStorage.removeItem(STORAGE_KEY); state = cloneInitialData(); buf.report = null; ['ingMat', 'ingDoc', 'egMat', 'egDoc'].forEach((k) => { buf[k] = []; }); renderAll(); showToast('Demo restablecida.');
    });
    document.getElementById('btnBell').addEventListener('click', () => { state.activeView = 'alertas'; renderAll(); });
    document.getElementById('fWbs').addEventListener('change', updateWbsHint);

    document.getElementById('btnQuickFill').addEventListener('click', async () => {
      const p = getProject(); const w = p.wbs[3] || p.wbs[0]; if (!w) { showToast('Primero cargue el itemizado.'); return; }
      document.getElementById('fWbs').value = w.id; updateWbsHint();
      document.getElementById('fQty').value = p.contractType === 'hitos' ? 1 : (w.unit === 'm²' ? 950 : 65);
      document.getElementById('fPk').value = 'PK 1+120 – PK 1+240'; document.getElementById('fWorkers').value = 7;
      document.getElementById('fEquipment').value = p.brand === 'marca_HSC' ? 'Hidrosembradora 9.000 L' : 'Excavadora + compactadora';
      document.getElementById('fNotes').value = 'Jornada completada según especificaciones técnicas y control de trazado.';
      document.getElementById('fIncident').value = 'Sin incidencias.';
      await simulatePhoto('report');
    });
    document.getElementById('dailyReportForm').addEventListener('submit', (e) => {
      e.preventDefault(); const p = getProject();
      const qty = parseFloat(document.getElementById('fQty').value); const wbsId = document.getElementById('fWbs').value;
      if (!wbsId || !(qty > 0)) { showToast('Seleccione partida y cantidad válida.'); return; }
      const n = p.reports.length + 1; const flow = [...p.approvalFlow.reports];
      const r = {
        id: `${p.brand === 'marca_HSC' ? 'HSC' : 'PD'}-${String(n + 24).padStart(3, '0')}`, date: document.getElementById('fDate').value, time: nowTime(),
        author: personFor(p, state.role), frente: document.getElementById('fFrente').value, pk: document.getElementById('fPk').value.trim(), wbsId, qty,
        workers: parseInt(document.getElementById('fWorkers').value, 10) || 1, equipment: document.getElementById('fEquipment').value.trim(),
        weather: document.getElementById('fWeather').value, notes: document.getElementById('fNotes').value.trim() || 'Avance registrado desde terreno.',
        incident: document.getElementById('fIncident').value.trim() || 'Sin incidencias.', status: 'Pendiente', synced: state.isOnline,
        gps: document.getElementById('fGps').value.trim(), photoDataUrl: buf.report ? buf.report.dataUrl : null, flow, step: 0, approvals: []
      };
      p.reports.unshift(r);
      if (!flow.length && r.synced) finalizeReport(p, r);
      logAction(p, `Registró parte ${r.id} (${fmtNum(qty, 1)} en ${wbsId})${r.synced ? '' : ' en cola offline'}`);
      e.target.reset(); buf.report = null; document.getElementById('fDate').value = p.cutoffDate; document.getElementById('fGps').value = '-36.8201, -73.0444';
      renderAll();
      showToast(r.synced ? `Parte ${r.id} enviado a ${flow.length ? ROLE_LABEL[flow[0]] : 'aprobación directa'}.` : `Parte ${r.id} guardado en cola OFFLINE.`);
    });

    const openModal = () => { document.getElementById('summaryText').textContent = buildExecutiveSummary(); document.getElementById('summaryModal').classList.add('open'); };
    document.getElementById('btnOpenSummary').addEventListener('click', openModal);
    document.getElementById('btnTopSummary').addEventListener('click', openModal);
    document.getElementById('btnCloseModal').addEventListener('click', () => document.getElementById('summaryModal').classList.remove('open'));
    ['summaryModal', 'imgModal'].forEach((id) => document.getElementById(id).addEventListener('click', (e) => { if (e.target.id === id) e.currentTarget.classList.remove('open'); }));
    document.getElementById('btnCopySummary').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(document.getElementById('summaryText').textContent); showToast('Resumen copiado.'); } catch (err) { showToast('Seleccione el texto manualmente.'); }
    });
    document.getElementById('btnPrintView').addEventListener('click', () => window.print());
    document.getElementById('btnPrintFromModal').addEventListener('click', () => { document.getElementById('summaryModal').classList.remove('open'); window.print(); });
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});

  bindEvents();
  renderAll();
})();
