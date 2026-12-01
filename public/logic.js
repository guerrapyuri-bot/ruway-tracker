export const SERVICIOS = Object.freeze([
  'Consultoría IA',
  'Automatización',
  'Datos',
  'Agentes IA',
]);

export const ESTADOS = Object.freeze([
  'Nueva',
  'En proceso',
  'Cotizada',
  'Ganada',
  'Perdida',
]);

export const ESTADOS_CARTERA = Object.freeze(['Nueva', 'En proceso', 'Cotizada']);

export const FERIADOS_SLA = Object.freeze([]);

export const SEMAFORO_SLA = Object.freeze({
  vencida: 'Vencida',
  pronto: 'Vence pronto',
  enPlazo: 'En plazo',
});

export const COLUMNAS_CSV = Object.freeze([
  'codigo',
  'fecha_solicitud',
  'cliente',
  'email',
  'servicio',
  'monto_estimado',
  'estado',
]);

export const MAX_CSV_BYTES = 1024 * 1024;
export const MAX_CSV_FILAS = 1000;
export const MAX_CODIGO_LEN = 50;
export const MAX_CLIENTE_LEN = 150;
export const MAX_EMAIL_LEN = 254;

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const FECHA_DMY_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const FECHA_ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMULA_INJECTION_REGEX = /^[=+\-@]/;

export function limpiarBom(texto) {
  if (typeof texto !== 'string') return '';
  return texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
}

export function obtenerFechaHoyLima(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export function parsearFecha(valor) {
  if (typeof valor !== 'string') return null;
  const limpio = valor.trim();
  if (!limpio) return null;

  let anio;
  let mes;
  let dia;

  const matchDmy = FECHA_DMY_REGEX.exec(limpio);
  if (matchDmy) {
    dia = Number(matchDmy[1]);
    mes = Number(matchDmy[2]);
    anio = Number(matchDmy[3]);
  } else {
    const matchIso = FECHA_ISO_REGEX.exec(limpio);
    if (!matchIso) return null;
    anio = Number(matchIso[1]);
    mes = Number(matchIso[2]);
    dia = Number(matchIso[3]);
  }

  if (anio < 1900 || anio > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return null;
  }

  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fechaUtc.getUTCFullYear() !== anio ||
    fechaUtc.getUTCMonth() !== mes - 1 ||
    fechaUtc.getUTCDate() !== dia
  ) {
    return null;
  }

  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function esFechaNoFutura(fechaIso, hoyIso) {
  const fechaNormalizada = parsearFecha(fechaIso);
  const hoyNormalizado = parsearFecha(hoyIso);
  if (!fechaNormalizada || !hoyNormalizado) return false;
  return fechaNormalizada <= hoyNormalizado;
}

function sumarDiasHabiles(fechaIso, dias, feriados) {
  const fecha = new Date(`${fechaIso}T00:00:00Z`);
  let fechaActual = fechaIso;
  while (dias > 0) {
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    fechaActual = fecha.toISOString().slice(0, 10);
    const diaSemana = fecha.getUTCDay();
    if (diaSemana !== 0 && diaSemana !== 6 && !feriados.includes(fechaActual)) {
      dias -= 1;
    }
  }
  return fechaActual;
}

export function calcularSla(solicitud, hoy, feriados = FERIADOS_SLA) {
  if (solicitud.estado !== 'Nueva' && solicitud.estado !== 'En proceso') return null;

  const fechaSolicitud = parsearFecha(solicitud.fecha_solicitud);
  const hoyIso = parsearFecha(hoy);
  if (!fechaSolicitud || !hoyIso) return null;

  const fecha_limite = sumarDiasHabiles(fechaSolicitud, 2, feriados);
  let semaforo = 'enPlazo';
  if (fecha_limite < hoyIso) {
    semaforo = 'vencida';
  } else if (fecha_limite <= sumarDiasHabiles(hoyIso, 1, feriados)) {
    semaforo = 'pronto';
  }

  return { fecha_limite, semaforo };
}

export function obtenerSolicitudesAtenderHoy(solicitudes, hoy, feriados = FERIADOS_SLA) {
  return solicitudes
    .map((solicitud) => ({ solicitud, sla: calcularSla(solicitud, hoy, feriados) }))
    .filter(({ sla }) => sla && sla.semaforo !== 'enPlazo')
    .sort((a, b) =>
      a.sla.fecha_limite.localeCompare(b.sla.fecha_limite) ||
      Number(b.solicitud.monto_estimado) - Number(a.solicitud.monto_estimado)
    );
}

export function parsearMonto(valor) {
  if (valor === null || valor === undefined) {
    return { ok: false, motivo: 'El monto estimado es obligatorio.' };
  }

  const textoOriginal = String(valor).trim();
  if (!textoOriginal) {
    return { ok: false, motivo: 'El monto estimado es obligatorio.' };
  }

  const sinMonedaNiEspacios = textoOriginal.replace(/S\//gi, '').replace(/\s+/g, '');
  if (!sinMonedaNiEspacios) {
    return { ok: false, motivo: 'El monto estimado es obligatorio.' };
  }

  if (sinMonedaNiEspacios.includes(',')) {
    return {
      ok: false,
      motivo: 'El monto no debe contener comas; use punto decimal (ejemplo: 1500.50).',
    };
  }

  if (!/^-?\d+(\.\d+)?$/.test(sinMonedaNiEspacios)) {
    return {
      ok: false,
      motivo: 'El monto debe ser un número válido usando punto decimal.',
    };
  }

  const numero = Number(sinMonedaNiEspacios);
  if (!Number.isFinite(numero)) {
    return { ok: false, motivo: 'El monto estimado no es un número válido.' };
  }

  if (numero < 0) {
    return { ok: false, motivo: 'El monto estimado no puede ser negativo.' };
  }

  return { ok: true, valor: numero };
}

export function validarEmail(valor) {
  if (typeof valor !== 'string') return false;
  const limpio = valor.trim();
  if (limpio.length < 3 || limpio.length > MAX_EMAIL_LEN) return false;
  return EMAIL_REGEX.test(limpio);
}

export function validarSolicitud(registro, hoy) {
  const errores = [];
  const entrada = registro && typeof registro === 'object' ? registro : {};
  const hoyIso = parsearFecha(hoy);

  if (!hoyIso) {
    throw new Error('El parámetro "hoy" debe ser una fecha válida (AAAA-MM-DD o DD/MM/AAAA).');
  }

  const codigo = typeof entrada.codigo === 'string' ? entrada.codigo.trim() : String(entrada.codigo ?? '').trim();
  if (!codigo) {
    errores.push({ campo: 'codigo', motivo: 'El código es obligatorio.' });
  } else if (codigo.length > MAX_CODIGO_LEN) {
    errores.push({ campo: 'codigo', motivo: `El código no puede superar ${MAX_CODIGO_LEN} caracteres.` });
  }

  const fechaRaw = typeof entrada.fecha_solicitud === 'string' ? entrada.fecha_solicitud.trim() : '';
  const fechaIso = parsearFecha(fechaRaw);
  if (!fechaRaw) {
    errores.push({ campo: 'fecha_solicitud', motivo: 'La fecha de solicitud es obligatoria.' });
  } else if (!fechaIso) {
    errores.push({
      campo: 'fecha_solicitud',
      motivo: 'Fecha inválida. Use DD/MM/AAAA o AAAA-MM-DD.',
    });
  } else if (!esFechaNoFutura(fechaIso, hoyIso)) {
    errores.push({
      campo: 'fecha_solicitud',
      motivo: `La fecha no puede ser posterior a hoy (${hoyIso}, hora de Lima).`,
    });
  }

  const cliente = typeof entrada.cliente === 'string' ? entrada.cliente.trim() : String(entrada.cliente ?? '').trim();
  if (!cliente) {
    errores.push({ campo: 'cliente', motivo: 'El cliente es obligatorio.' });
  } else if (cliente.length > MAX_CLIENTE_LEN) {
    errores.push({ campo: 'cliente', motivo: `El cliente no puede superar ${MAX_CLIENTE_LEN} caracteres.` });
  }

  const email = typeof entrada.email === 'string' ? entrada.email.trim() : String(entrada.email ?? '').trim();
  if (!email) {
    errores.push({ campo: 'email', motivo: 'El correo electrónico es obligatorio.' });
  } else if (email.length > MAX_EMAIL_LEN) {
    errores.push({ campo: 'email', motivo: `El correo no puede superar ${MAX_EMAIL_LEN} caracteres.` });
  } else if (!EMAIL_REGEX.test(email)) {
    errores.push({ campo: 'email', motivo: 'El formato del correo electrónico es inválido.' });
  }

  const servicio = typeof entrada.servicio === 'string' ? entrada.servicio.trim() : '';
  if (!SERVICIOS.includes(servicio)) {
    errores.push({
      campo: 'servicio',
      motivo: `Servicio inválido. Valores permitidos: ${SERVICIOS.join(', ')}.`,
    });
  }

  const montoRes = parsearMonto(entrada.monto_estimado);
  if (!montoRes.ok) {
    errores.push({ campo: 'monto_estimado', motivo: montoRes.motivo });
  }

  const estado = typeof entrada.estado === 'string' ? entrada.estado.trim() : '';
  if (!ESTADOS.includes(estado)) {
    errores.push({
      campo: 'estado',
      motivo: `Estado inválido. Valores permitidos: ${ESTADOS.join(', ')}.`,
    });
  }

  return {
    valido: errores.length === 0,
    errores,
    datos:
      errores.length === 0
        ? {
            codigo,
            fecha_solicitud: fechaIso,
            cliente,
            email,
            servicio,
            monto_estimado: montoRes.valor,
            estado,
          }
        : null,
  };
}

export function detectarDelimitadorCsv(texto) {
  const sinBom = limpiarBom(texto);
  const lineas = sinBom.split(/\r?\n/);
  const primeraLinea = lineas.find((l) => l.trim().length > 0) || '';

  let comas = 0;
  let puntoYComas = 0;
  let enComillas = false;

  for (let i = 0; i < primeraLinea.length; i += 1) {
    const ch = primeraLinea[i];
    if (ch === '"') {
      if (enComillas && primeraLinea[i + 1] === '"') {
        i += 1;
      } else {
        enComillas = !enComillas;
      }
    } else if (!enComillas) {
      if (ch === ',') comas += 1;
      if (ch === ';') puntoYComas += 1;
    }
  }

  return puntoYComas > comas ? ';' : ',';
}

export function validarArchivoCsvBasico({ sizeBytes = 0, texto = '' }) {
  if (sizeBytes > MAX_CSV_BYTES) {
    return {
      ok: false,
      motivo: 'El archivo excede el tamaño máximo permitido de 1 MB.',
    };
  }

  const limpio = limpiarBom(texto);
  if (!limpio.trim()) {
    return {
      ok: false,
      motivo: 'El archivo CSV está vacío.',
    };
  }

  return { ok: true };
}

export function validarCabecerasCsv(cabeceras) {
  const normalizadas = Array.isArray(cabeceras)
    ? cabeceras.map((c) => limpiarBom(String(c ?? '')).trim())
    : [];
  const faltantes = COLUMNAS_CSV.filter((col) => !normalizadas.includes(col));

  return {
    ok: faltantes.length === 0,
    faltantes,
    cabeceras: normalizadas,
  };
}

export function validarFilasCsv(filas, { codigosExistentes = [], hoy } = {}) {
  if (!Array.isArray(filas) || filas.length === 0) {
    return {
      ok: false,
      motivoGeneral: 'El archivo no contiene filas de datos para importar.',
      validas: [],
      errores: [],
    };
  }

  if (filas.length > MAX_CSV_FILAS) {
    return {
      ok: false,
      motivoGeneral: `El archivo supera el límite de ${MAX_CSV_FILAS} filas.`,
      validas: [],
      errores: [],
    };
  }

  const existentesSet = new Set(
    Array.from(codigosExistentes, (c) => String(c ?? '').trim()).filter(Boolean)
  );
  const vistosCsv = new Set();
  const validas = [];
  const errores = [];

  filas.forEach((fila, index) => {
    const numeroFila = index + 2;
    const validacion = validarSolicitud(fila, hoy);
    const codigoLimpio =
      typeof fila?.codigo === 'string' ? fila.codigo.trim() : String(fila?.codigo ?? '').trim();

    const erroresFila = [...validacion.errores];

    if (codigoLimpio) {
      if (existentesSet.has(codigoLimpio)) {
        erroresFila.push({
          campo: 'codigo',
          motivo: 'Código duplicado: ya existe en los registros guardados.',
        });
      } else if (vistosCsv.has(codigoLimpio)) {
        erroresFila.push({
          campo: 'codigo',
          motivo: 'Código duplicado dentro del mismo archivo CSV.',
        });
      }
      vistosCsv.add(codigoLimpio);
    }

    if (erroresFila.length > 0) {
      erroresFila.forEach((err) => {
        errores.push({
          fila: numeroFila,
          codigo: codigoLimpio || '(sin código)',
          campo: err.campo,
          motivo: err.motivo,
        });
      });
    } else if (validacion.datos) {
      validas.push({
        fila: numeroFila,
        datos: validacion.datos,
      });
    }
  });

  return {
    ok: true,
    motivoGeneral: '',
    validas,
    errores,
  };
}

export function filtrarSolicitudes(solicitudes, { estado = '', servicio = '' } = {}) {
  if (!Array.isArray(solicitudes)) return [];
  return solicitudes.filter((item) => {
    if (estado && item.estado !== estado) return false;
    if (servicio && item.servicio !== servicio) return false;
    return true;
  });
}

export function calcularKpis(solicitudes) {
  const lista = Array.isArray(solicitudes) ? solicitudes : [];
  const porEstado = Object.fromEntries(ESTADOS.map((estado) => [estado, 0]));
  const porServicio = Object.fromEntries(
    SERVICIOS.map((servicio) => [servicio, { cantidad: 0, monto: 0 }])
  );

  let montoCartera = 0;

  for (const item of lista) {
    if (Object.hasOwn(porEstado, item.estado)) {
      porEstado[item.estado] += 1;
    }

    const monto = Number(item.monto_estimado) || 0;
    if (Object.hasOwn(porServicio, item.servicio)) {
      porServicio[item.servicio].cantidad += 1;
      porServicio[item.servicio].monto += monto;
    }

    if (ESTADOS_CARTERA.includes(item.estado)) {
      montoCartera += monto;
    }
  }

  const ganadas = porEstado.Ganada;
  const perdidas = porEstado.Perdida;
  const cerradas = ganadas + perdidas;
  const tasaCierre = cerradas > 0 ? ganadas / cerradas : 0;

  return {
    total: lista.length,
    porEstado,
    porServicio,
    tasaCierre,
    montoCartera,
  };
}

export function sanitizarCeldaCsv(valor) {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor);
  if (FORMULA_INJECTION_REGEX.test(texto)) {
    return `'${texto}`;
  }
  return texto;
}

export function escaparCampoCsv(valor, delimitador = ',') {
  const seguro = sanitizarCeldaCsv(valor);
  if (
    seguro.includes('"') ||
    seguro.includes('\n') ||
    seguro.includes('\r') ||
    seguro.includes(',') ||
    seguro.includes(';') ||
    seguro.includes(delimitador)
  ) {
    return `"${seguro.replaceAll('"', '""')}"`;
  }
  return seguro;
}

export function generarCsvExportacion(solicitudes, delimitador = ',', columnas = COLUMNAS_CSV) {
  const lista = Array.isArray(solicitudes) ? solicitudes : [];
  const cabecera = columnas.join(delimitador);
  const filas = lista.map((item) =>
    columnas.map((col) => escaparCampoCsv(item?.[col] ?? '', delimitador)).join(delimitador)
  );
  return `\uFEFF${[cabecera, ...filas].join('\r\n')}`;
}
