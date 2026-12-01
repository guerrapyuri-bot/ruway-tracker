import {
  COLUMNAS_CSV,
  SEMAFORO_SLA,
  SERVICIOS,
  calcularKpis,
  calcularSla,
  detectarDelimitadorCsv,
  filtrarSolicitudes,
  generarCsvExportacion,
  limpiarBom,
  obtenerFechaHoyLima,
  obtenerSolicitudesAtenderHoy,
  validarArchivoCsvBasico,
  validarCabecerasCsv,
  validarFilasCsv,
  validarSolicitud,
} from '/logic.js';

const state = {
  config: null,
  supabase: null,
  session: null,
  perfil: null,
  solicitudes: [],
  editingId: null,
  turnstileWidgetId: null,
  turnstileToken: '',
  chart: null,
  csvFile: null,
  touchedFields: new Set(),
};

const el = {
  loadingView: document.getElementById('loading-view'),
  loginView: document.getElementById('login-view'),
  appView: document.getElementById('app-view'),
  loginForm: document.getElementById('login-form'),
  loginEmail: document.getElementById('login-email'),
  loginPassword: document.getElementById('login-password'),
  loginError: document.getElementById('login-error'),
  loginSubmit: document.getElementById('login-submit'),
  turnstileContainer: document.getElementById('turnstile-container'),
  turnstileStatus: document.getElementById('turnstile-status'),
  userSummary: document.getElementById('user-summary'),
  roleBadge: document.getElementById('role-badge'),
  scopeBadge: document.getElementById('scope-badge'),
  btnLogout: document.getElementById('btn-logout'),
  globalFeedback: document.getElementById('global-feedback'),
  formTitle: document.getElementById('form-title'),
  btnCancelEdit: document.getElementById('btn-cancel-edit'),
  solicitudForm: document.getElementById('solicitud-form'),
  inputCodigo: document.getElementById('input-codigo'),
  inputFecha: document.getElementById('input-fecha'),
  inputCliente: document.getElementById('input-cliente'),
  inputEmail: document.getElementById('input-email'),
  inputServicio: document.getElementById('input-servicio'),
  inputMonto: document.getElementById('input-monto'),
  inputEstado: document.getElementById('input-estado'),
  btnGuardar: document.getElementById('btn-guardar'),
  csvFileInput: document.getElementById('csv-file'),
  btnImportarCsv: document.getElementById('btn-importar-csv'),
  csvSummary: document.getElementById('csv-summary'),
  csvErrorsWrapper: document.getElementById('csv-errors-wrapper'),
  csvErrorsBody: document.getElementById('csv-errors-body'),
  btnAnalizar: document.getElementById('btn-analizar'),
  analysisScope: document.getElementById('analysis-scope'),
  analysisResults: document.getElementById('analysis-results'),
  kpiTotal: document.getElementById('kpi-total'),
  kpiTasaCierre: document.getElementById('kpi-tasa-cierre'),
  kpiMontoCartera: document.getElementById('kpi-monto-cartera'),
  kpiEstadosActivos: document.getElementById('kpi-estados-activos'),
  kpiEstadosCerrados: document.getElementById('kpi-estados-cerrados'),
  chartCanvas: document.getElementById('chart-servicios'),
  filtroEstado: document.getElementById('filtro-estado'),
  filtroServicio: document.getElementById('filtro-servicio'),
  btnExportarCsv: document.getElementById('btn-exportar-csv'),
  tableCount: document.getElementById('table-count'),
  solicitudesBody: document.getElementById('solicitudes-body'),
  atenderBody: document.getElementById('atender-body'),
  atenderEmpty: document.getElementById('atender-empty'),
  atenderTable: document.getElementById('atender-table'),
  btnExportarAtender: document.getElementById('btn-exportar-atender'),
};

const fieldInputs = {
  codigo: el.inputCodigo,
  fecha_solicitud: el.inputFecha,
  cliente: el.inputCliente,
  email: el.inputEmail,
  servicio: el.inputServicio,
  monto_estimado: el.inputMonto,
  estado: el.inputEstado,
};

function setHidden(element, hidden) {
  if (!element) return;
  element.classList.toggle('is-hidden', hidden);
}

function showAlert(element, type, message) {
  if (!element) return;
  element.className = `alert alert-${type}`;
  element.textContent = message;
  setHidden(element, false);
}

function clearAlert(element) {
  if (!element) return;
  element.textContent = '';
  setHidden(element, true);
}

function formatCurrency(amount) {
  const numeric = Number(amount) || 0;
  return `S/ ${numeric.toLocaleString('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function showView(view) {
  setHidden(el.loadingView, view !== 'loading');
  setHidden(el.loginView, view !== 'login');
  setHidden(el.appView, view !== 'app');
}

function clearAppState() {
  state.session = null;
  state.perfil = null;
  state.solicitudes = [];
  state.editingId = null;
  state.touchedFields.clear();
  el.solicitudesBody.replaceChildren();
  el.atenderBody.replaceChildren();
  el.btnExportarAtender.disabled = true;
  setHidden(el.atenderTable, true);
  setHidden(el.atenderEmpty, false);
  el.csvErrorsBody.replaceChildren();
  setHidden(el.csvErrorsWrapper, true);
  setHidden(el.analysisResults, true);
  clearAlert(el.globalFeedback);
  clearAlert(el.csvSummary);
  if (state.chart) {
    state.chart.destroy();
    state.chart = null;
  }
}

function renderTurnstile() {
  if (!state.config?.turnstileSiteKey) return;

  if (!window.turnstile) {
    el.turnstileStatus.textContent = 'Cargando verificación de seguridad...';
    setTimeout(renderTurnstile, 200);
    return;
  }

  el.turnstileStatus.textContent = '';
  if (state.turnstileWidgetId !== null) {
    window.turnstile.reset(state.turnstileWidgetId);
    state.turnstileToken = '';
    return;
  }

  state.turnstileWidgetId = window.turnstile.render(el.turnstileContainer, {
    sitekey: state.config.turnstileSiteKey,
    callback: (token) => {
      state.turnstileToken = token;
      el.turnstileStatus.textContent = 'Verificación completada.';
    },
    'expired-callback': () => {
      state.turnstileToken = '';
      el.turnstileStatus.textContent = 'La verificación expiró. Vuelve a completarla.';
    },
    'error-callback': () => {
      state.turnstileToken = '';
      el.turnstileStatus.textContent = 'Error en la verificación de seguridad. Intenta recargar.';
    },
  });
}

function resetTurnstile() {
  state.turnstileToken = '';
  if (window.turnstile && state.turnstileWidgetId !== null) {
    window.turnstile.reset(state.turnstileWidgetId);
    el.turnstileStatus.textContent = '';
  }
}

function getFormValues() {
  return {
    codigo: el.inputCodigo.value,
    fecha_solicitud: el.inputFecha.value,
    cliente: el.inputCliente.value,
    email: el.inputEmail.value,
    servicio: el.inputServicio.value,
    monto_estimado: el.inputMonto.value,
    estado: el.inputEstado.value,
  };
}

function validateForm({ showAllErrors = false } = {}) {
  const hoy = obtenerFechaHoyLima();
  const values = getFormValues();
  const result = validarSolicitud(values, hoy);
  const errorsByField = new Map();

  result.errores.forEach((err) => {
    if (!errorsByField.has(err.campo)) {
      errorsByField.set(err.campo, err.motivo);
    }
  });

  const codigoLimpio = values.codigo.trim();
  if (codigoLimpio && !errorsByField.has('codigo')) {
    const duplicate = state.solicitudes.some(
      (item) => item.codigo.trim() === codigoLimpio && item.id !== state.editingId
    );
    if (duplicate) {
      errorsByField.set('codigo', 'Ya existe una solicitud con ese código.');
    }
  }

  Object.entries(fieldInputs).forEach(([campo, input]) => {
    const errorEl = document.getElementById(`err-${campo}`);
    const motivo = errorsByField.get(campo) || '';
    const shouldShow = Boolean(motivo) && (showAllErrors || state.touchedFields.has(campo));

    if (errorEl) {
      errorEl.textContent = shouldShow ? motivo : '';
    }
    input.setAttribute('aria-invalid', shouldShow ? 'true' : 'false');
  });

  const isValid = errorsByField.size === 0;
  el.btnGuardar.disabled = !isValid;
  return { isValid, datos: result.datos };
}

function resetSolicitudForm() {
  state.editingId = null;
  state.touchedFields.clear();
  el.solicitudForm.reset();
  el.formTitle.textContent = 'Registrar solicitud';
  el.btnGuardar.textContent = 'Guardar';
  setHidden(el.btnCancelEdit, true);

  Object.entries(fieldInputs).forEach(([campo, input]) => {
    const errorEl = document.getElementById(`err-${campo}`);
    if (errorEl) errorEl.textContent = '';
    input.setAttribute('aria-invalid', 'false');
  });

  el.btnGuardar.disabled = true;
}

function startEditSolicitud(item) {
  state.editingId = item.id;
  state.touchedFields.clear();
  el.formTitle.textContent = `Editar solicitud ${item.codigo}`;
  el.btnGuardar.textContent = 'Actualizar';
  setHidden(el.btnCancelEdit, false);

  el.inputCodigo.value = item.codigo;
  el.inputFecha.value = item.fecha_solicitud;
  el.inputCliente.value = item.cliente;
  el.inputEmail.value = item.email;
  el.inputServicio.value = item.servicio;
  el.inputMonto.value = String(item.monto_estimado);
  el.inputEstado.value = item.estado;

  Object.keys(fieldInputs).forEach((campo) => state.touchedFields.add(campo));
  validateForm({ showAllErrors: true });
  el.inputCodigo.focus();
}

function appendTextCells(row, texts) {
  texts.forEach((text) => {
    const td = document.createElement('td');
    td.textContent = text;
    row.appendChild(td);
  });
}

function appendSlaCell(row, sla) {
  const td = document.createElement('td');
  if (sla) {
    const badge = document.createElement('span');
    badge.className = `badge sla-${sla.semaforo}`;
    badge.textContent = SEMAFORO_SLA[sla.semaforo];
    td.appendChild(badge);
  } else {
    td.textContent = '—';
  }
  row.appendChild(td);
}

function renderAtenderHoy(pendientes) {
  el.atenderBody.replaceChildren();
  el.btnExportarAtender.disabled = pendientes.length === 0;
  setHidden(el.atenderTable, pendientes.length === 0);
  setHidden(el.atenderEmpty, pendientes.length > 0);

  pendientes.forEach(({ solicitud, sla }) => {
    const row = document.createElement('tr');
    appendTextCells(row, [
      solicitud.codigo,
      solicitud.cliente,
      solicitud.estado,
      formatCurrency(solicitud.monto_estimado),
      sla.fecha_limite,
    ]);
    appendSlaCell(row, sla);
    el.atenderBody.appendChild(row);
  });
}

function renderSolicitudesTable() {
  const hoy = obtenerFechaHoyLima();
  renderAtenderHoy(obtenerSolicitudesAtenderHoy(state.solicitudes, hoy));
  const filtradas = filtrarSolicitudes(state.solicitudes, {
    estado: el.filtroEstado.value,
    servicio: el.filtroServicio.value,
  });

  el.tableCount.textContent = `Mostrando ${filtradas.length} de ${state.solicitudes.length} solicitudes.`;
  el.solicitudesBody.replaceChildren();

  if (filtradas.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 9;
    cell.className = 'muted';
    cell.textContent = 'No hay solicitudes que coincidan con los filtros actuales.';
    row.appendChild(cell);
    el.solicitudesBody.appendChild(row);
    return;
  }

  const isAdmin = state.perfil?.rol === 'admin';

  filtradas.forEach((item) => {
    const row = document.createElement('tr');

    const cells = [
      item.codigo,
      item.fecha_solicitud,
      item.cliente,
      item.email,
      item.servicio,
      formatCurrency(item.monto_estimado),
      item.estado,
    ];

    appendTextCells(row, cells);
    appendSlaCell(row, calcularSla(item, hoy));

    const actionsTd = document.createElement('td');
    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'table-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-small';
    editBtn.textContent = 'Editar';
    editBtn.addEventListener('click', () => startEditSolicitud(item));
    actionsWrap.appendChild(editBtn);

    if (isAdmin) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger';
      delBtn.textContent = 'Eliminar';
      delBtn.addEventListener('click', () => handleDeleteSolicitud(item));
      actionsWrap.appendChild(delBtn);
    }

    actionsTd.appendChild(actionsWrap);
    row.appendChild(actionsTd);
    el.solicitudesBody.appendChild(row);
  });
}

function renderAnalysis() {
  const kpis = calcularKpis(state.solicitudes);
  const isAdmin = state.perfil?.rol === 'admin';

  el.analysisScope.textContent = isAdmin
    ? 'Indicadores globales calculados sobre todas las solicitudes.'
    : 'Indicadores personales calculados únicamente sobre tus solicitudes.';

  el.kpiTotal.textContent = String(kpis.total);
  el.kpiTasaCierre.textContent = `${(kpis.tasaCierre * 100).toFixed(1)}%`;
  el.kpiMontoCartera.textContent = formatCurrency(kpis.montoCartera);
  el.kpiEstadosActivos.textContent = `${kpis.porEstado.Nueva} / ${kpis.porEstado['En proceso']} / ${kpis.porEstado.Cotizada}`;
  el.kpiEstadosCerrados.textContent = `${kpis.porEstado.Ganada} / ${kpis.porEstado.Perdida}`;

  setHidden(el.analysisResults, false);

  if (typeof window.Chart !== 'function') {
    showAlert(el.globalFeedback, 'warning', 'No se pudo cargar Chart.js para mostrar el gráfico.');
    return;
  }

  const labels = [...SERVICIOS];
  const counts = labels.map((srv) => kpis.porServicio[srv]?.cantidad ?? 0);

  if (state.chart) {
    state.chart.destroy();
  }

  state.chart = new window.Chart(el.chartCanvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Solicitudes por servicio',
          data: counts,
          backgroundColor: ['#14539a', '#2563eb', '#0284c7', '#0d9488'],
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: { precision: 0 },
        },
      },
    },
  });
}

async function fetchPerfilAndSolicitudes() {
  const userId = state.session?.user?.id;
  if (!userId) return;

  const { data: perfil, error: perfilError } = await state.supabase
    .from('perfiles')
    .select('id, nombre, rol')
    .eq('id', userId)
    .single();

  if (perfilError || !perfil) {
    showAlert(
      el.loginError,
      'error',
      'No se encontró un perfil válido para esta cuenta. Contacta al administrador.'
    );
    await state.supabase.auth.signOut();
    return;
  }

  state.perfil = perfil;
  const isAdmin = perfil.rol === 'admin';

  el.userSummary.textContent = `${perfil.nombre || state.session.user.email} (${state.session.user.email})`;
  el.roleBadge.textContent = isAdmin ? 'Rol: Admin' : 'Rol: Vendedor';
  el.scopeBadge.textContent = isAdmin ? 'KPIs globales' : 'Solo tus solicitudes';

  await loadSolicitudes();
  showView('app');
}

async function loadSolicitudes() {
  const { data, error } = await state.supabase
    .from('solicitudes')
    .select('id, codigo, fecha_solicitud, cliente, email, servicio, monto_estimado, estado, owner_id, created_at')
    .order('fecha_solicitud', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    showAlert(el.globalFeedback, 'error', 'No se pudieron cargar las solicitudes.');
    return;
  }

  state.solicitudes = data || [];
  renderSolicitudesTable();
  if (!el.analysisResults.classList.contains('is-hidden')) {
    renderAnalysis();
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  clearAlert(el.loginError);

  const email = el.loginEmail.value.trim();
  const password = el.loginPassword.value;

  if (!email || !password) {
    showAlert(el.loginError, 'error', 'Ingresa tu correo y contraseña.');
    return;
  }

  if (!state.turnstileToken) {
    showAlert(
      el.loginError,
      'error',
      'Completa la verificación de seguridad Turnstile antes de continuar.'
    );
    return;
  }

  el.loginSubmit.disabled = true;

  try {
    const { data, error } = await state.supabase.auth.signInWithPassword({
      email,
      password,
      options: {
        captchaToken: state.turnstileToken,
      },
    });

    if (error || !data.session) {
      showAlert(
        el.loginError,
        'error',
        'No se pudo iniciar sesión. Verifica tus credenciales e inténtalo nuevamente.'
      );
      resetTurnstile();
      return;
    }

    el.loginForm.reset();
    resetTurnstile();
  } catch {
    showAlert(
      el.loginError,
      'error',
      'No se pudo iniciar sesión. Verifica tus credenciales e inténtalo nuevamente.'
    );
    resetTurnstile();
  } finally {
    el.loginSubmit.disabled = false;
  }
}

async function handleSaveSolicitud(event) {
  event.preventDefault();
  clearAlert(el.globalFeedback);

  Object.keys(fieldInputs).forEach((campo) => state.touchedFields.add(campo));
  const { isValid, datos } = validateForm({ showAllErrors: true });
  if (!isValid || !datos || !state.session?.user?.id) return;

  el.btnGuardar.disabled = true;

  try {
    if (state.editingId) {
      const { error } = await state.supabase
        .from('solicitudes')
        .update({
          codigo: datos.codigo,
          fecha_solicitud: datos.fecha_solicitud,
          cliente: datos.cliente,
          email: datos.email,
          servicio: datos.servicio,
          monto_estimado: datos.monto_estimado,
          estado: datos.estado,
        })
        .eq('id', state.editingId);

      if (error) {
        if (error.code === '23505') {
          const errCodigo = document.getElementById('err-codigo');
          if (errCodigo) errCodigo.textContent = 'Código ya registrado en el sistema.';
          el.inputCodigo.setAttribute('aria-invalid', 'true');
        } else {
          showAlert(el.globalFeedback, 'error', 'No se pudo actualizar la solicitud.');
        }
        return;
      }

      showAlert(el.globalFeedback, 'success', `Solicitud ${datos.codigo} actualizada.`);
    } else {
      const { error } = await state.supabase.from('solicitudes').insert({
        codigo: datos.codigo,
        fecha_solicitud: datos.fecha_solicitud,
        cliente: datos.cliente,
        email: datos.email,
        servicio: datos.servicio,
        monto_estimado: datos.monto_estimado,
        estado: datos.estado,
        owner_id: state.session.user.id,
      });

      if (error) {
        if (error.code === '23505') {
          const errCodigo = document.getElementById('err-codigo');
          if (errCodigo) errCodigo.textContent = 'Código ya registrado en el sistema.';
          el.inputCodigo.setAttribute('aria-invalid', 'true');
        } else {
          showAlert(el.globalFeedback, 'error', 'No se pudo guardar la solicitud.');
        }
        return;
      }

      showAlert(el.globalFeedback, 'success', `Solicitud ${datos.codigo} registrada.`);
    }

    resetSolicitudForm();
    await loadSolicitudes();
  } finally {
    validateForm();
  }
}

async function handleDeleteSolicitud(item) {
  if (state.perfil?.rol !== 'admin') return;
  clearAlert(el.globalFeedback);

  const { error } = await state.supabase.from('solicitudes').delete().eq('id', item.id);
  if (error) {
    showAlert(el.globalFeedback, 'error', 'No se pudo eliminar la solicitud.');
    return;
  }

  if (state.editingId === item.id) {
    resetSolicitudForm();
  }
  showAlert(el.globalFeedback, 'success', `Solicitud ${item.codigo} eliminada.`);
  await loadSolicitudes();
}

function renderCsvErrorReport(errores) {
  el.csvErrorsBody.replaceChildren();
  if (!errores.length) {
    setHidden(el.csvErrorsWrapper, true);
    return;
  }

  errores.forEach((err) => {
    const tr = document.createElement('tr');
    [String(err.fila), err.codigo, err.campo, err.motivo].forEach((val) => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });
    el.csvErrorsBody.appendChild(tr);
  });

  setHidden(el.csvErrorsWrapper, false);
}

async function insertValidCsvRows(validas) {
  const ownerId = state.session.user.id;
  const rowsToInsert = validas.map((item) => ({
    ...item.datos,
    owner_id: ownerId,
  }));

  const { error: batchError } = await state.supabase.from('solicitudes').insert(rowsToInsert);
  if (!batchError) {
    return { insertedCount: rowsToInsert.length, dbErrors: [] };
  }

  let insertedCount = 0;
  const dbErrors = [];

  for (const item of validas) {
    const { error: rowError } = await state.supabase.from('solicitudes').insert({
      ...item.datos,
      owner_id: ownerId,
    });

    if (!rowError) {
      insertedCount += 1;
    } else if (rowError.code === '23505') {
      dbErrors.push({
        fila: item.fila,
        codigo: item.datos.codigo,
        campo: 'codigo',
        motivo: 'Código ya registrado en la base de datos.',
      });
    } else {
      dbErrors.push({
        fila: item.fila,
        codigo: item.datos.codigo,
        campo: 'general',
        motivo: 'No se pudo guardar esta fila por restricción de la base de datos.',
      });
    }
  }

  return { insertedCount, dbErrors };
}

async function handleImportCsv() {
  clearAlert(el.csvSummary);
  renderCsvErrorReport([]);

  const file = state.csvFile;
  if (!file) {
    showAlert(el.csvSummary, 'error', 'Selecciona un archivo CSV primero.');
    return;
  }

  if (typeof window.Papa?.parse !== 'function') {
    showAlert(el.csvSummary, 'error', 'No se pudo cargar PapaParse para leer el CSV.');
    return;
  }

  el.btnImportarCsv.disabled = true;

  try {
    const textoRaw = await file.text();
    const basico = validarArchivoCsvBasico({ sizeBytes: file.size, texto: textoRaw });
    if (!basico.ok) {
      showAlert(el.csvSummary, 'error', basico.motivo);
      return;
    }

    const textoLimpio = limpiarBom(textoRaw);
    const delimiter = detectarDelimitadorCsv(textoLimpio);

    const parsed = window.Papa.parse(textoLimpio, {
      header: true,
      delimiter,
      skipEmptyLines: 'greedy',
      transformHeader: (header) => limpiarBom(String(header ?? '')).trim(),
    });

    const cabeceras = validarCabecerasCsv(parsed.meta?.fields || []);
    if (!cabeceras.ok) {
      showAlert(
        el.csvSummary,
        'error',
        `Faltan columnas obligatorias: ${cabeceras.faltantes.join(', ')}.`
      );
      return;
    }

    const hoy = obtenerFechaHoyLima();
    const codigosExistentes = state.solicitudes.map((s) => s.codigo);
    const validacion = validarFilasCsv(parsed.data || [], { codigosExistentes, hoy });

    if (!validacion.ok) {
      showAlert(el.csvSummary, 'error', validacion.motivoGeneral);
      return;
    }

    let insertedCount = 0;
    let dbErrors = [];

    if (validacion.validas.length > 0) {
      const insertResult = await insertValidCsvRows(validacion.validas);
      insertedCount = insertResult.insertedCount;
      dbErrors = insertResult.dbErrors;
    }

    const allErrors = [...validacion.errores, ...dbErrors].sort((a, b) => a.fila - b.fila);
    renderCsvErrorReport(allErrors);

    if (insertedCount > 0 && allErrors.length === 0) {
      showAlert(el.csvSummary, 'success', `Se importaron ${insertedCount} solicitudes correctamente.`);
    } else if (insertedCount > 0) {
      showAlert(
        el.csvSummary,
        'warning',
        `Se importaron ${insertedCount} solicitudes válidas y se rechazaron ${allErrors.length} observaciones.`
      );
    } else {
      showAlert(
        el.csvSummary,
        'error',
        `No se importó ninguna solicitud. Se detectaron ${allErrors.length} errores.`
      );
    }

    await loadSolicitudes();
  } catch {
    showAlert(el.csvSummary, 'error', 'Ocurrió un error al procesar el archivo CSV.');
  } finally {
    el.btnImportarCsv.disabled = !state.csvFile;
  }
}

function handleExportCsv() {
  const filtradas = filtrarSolicitudes(state.solicitudes, {
    estado: el.filtroEstado.value,
    servicio: el.filtroServicio.value,
  });

  descargarCsv(generarCsvExportacion(filtradas), `ruway-solicitudes-${obtenerFechaHoyLima()}.csv`);
}

function handleExportAtenderHoy() {
  const hoy = obtenerFechaHoyLima();
  const pendientes = obtenerSolicitudesAtenderHoy(state.solicitudes, hoy);
  renderAtenderHoy(pendientes);
  if (pendientes.length === 0) return;

  const filas = pendientes.map(({ solicitud, sla }) => ({
    ...solicitud,
    fecha_limite: sla.fecha_limite,
    semaforo: SEMAFORO_SLA[sla.semaforo],
  }));
  const csv = generarCsvExportacion(filas, ',', [...COLUMNAS_CSV, 'fecha_limite', 'semaforo']);
  descargarCsv(csv, `ruway-atender-hoy-${hoy}.csv`);
}

function descargarCsv(csvContent, nombre) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nombre;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function bindEvents() {
  el.loginForm.addEventListener('submit', handleLoginSubmit);

  el.btnLogout.addEventListener('click', async () => {
    await state.supabase.auth.signOut();
    clearAppState();
    showView('login');
    renderTurnstile();
  });

  Object.entries(fieldInputs).forEach(([campo, input]) => {
    const handler = () => {
      state.touchedFields.add(campo);
      validateForm();
    };
    input.addEventListener('input', handler);
    input.addEventListener('change', handler);
  });

  el.solicitudForm.addEventListener('submit', handleSaveSolicitud);
  el.btnCancelEdit.addEventListener('click', resetSolicitudForm);

  el.csvFileInput.addEventListener('change', () => {
    state.csvFile = el.csvFileInput.files?.[0] || null;
    el.btnImportarCsv.disabled = !state.csvFile;
    clearAlert(el.csvSummary);
    renderCsvErrorReport([]);
  });

  el.btnImportarCsv.addEventListener('click', handleImportCsv);
  el.btnAnalizar.addEventListener('click', renderAnalysis);
  el.filtroEstado.addEventListener('change', renderSolicitudesTable);
  el.filtroServicio.addEventListener('change', renderSolicitudesTable);
  el.btnExportarCsv.addEventListener('click', handleExportCsv);
  el.btnExportarAtender.addEventListener('click', handleExportAtenderHoy);
  let fechaPanel = obtenerFechaHoyLima();
  const actualizarFechaPanel = () => {
    const hoy = obtenerFechaHoyLima();
    if (!state.session || hoy === fechaPanel) return;
    fechaPanel = hoy;
    renderSolicitudesTable();
  };
  window.addEventListener('focus', actualizarFechaPanel);
  window.setInterval(actualizarFechaPanel, 60_000);
}

async function init() {
  bindEvents();
  el.inputFecha.max = obtenerFechaHoyLima();

  try {
    const resp = await fetch('/api/config', { cache: 'no-store' });
    if (!resp.ok) {
      throw new Error('Error al obtener configuración');
    }
    state.config = await resp.json();

    if (!window.supabase?.createClient) {
      throw new Error('Cliente Supabase no disponible');
    }

    state.supabase = window.supabase.createClient(
      state.config.supabaseUrl,
      state.config.supabasePublishableKey
    );

    state.supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') {
        return;
      }

      if (event === 'SIGNED_OUT' || !session) {
        clearAppState();
        showView('login');
        renderTurnstile();
        return;
      }

      if (event === 'TOKEN_REFRESHED') {
        state.session = session;
        return;
      }

      if (event === 'SIGNED_IN') {
        const alreadyLoaded = state.perfil?.id === session.user?.id && !el.appView.classList.contains('is-hidden');
        state.session = session;
        if (!alreadyLoaded) {
          fetchPerfilAndSolicitudes();
        }
      }
    });

    const { data } = await state.supabase.auth.getSession();
    if (data?.session) {
      state.session = data.session;
      await fetchPerfilAndSolicitudes();
    } else {
      showView('login');
      renderTurnstile();
    }
  } catch {
    showView('login');
    showAlert(
      el.loginError,
      'error',
      'No se pudo inicializar la configuración de la aplicación. Intenta recargar.'
    );
    el.loginSubmit.disabled = true;
  }
}

init();
