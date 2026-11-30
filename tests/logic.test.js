import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CSV_BYTES,
  MAX_CSV_FILAS,
  calcularKpis,
  detectarDelimitadorCsv,
  esFechaNoFutura,
  filtrarSolicitudes,
  generarCsvExportacion,
  limpiarBom,
  obtenerFechaHoyLima,
  parsearFecha,
  parsearMonto,
  sanitizarCeldaCsv,
  validarArchivoCsvBasico,
  validarCabecerasCsv,
  validarEmail,
  validarFilasCsv,
  validarSolicitud,
} from '../public/logic.js';

test('obtenerFechaHoyLima respeta zona horaria America/Lima (UTC-5)', () => {
  const momentoUtcMedianoche = new Date('2026-11-30T03:30:00.000Z');
  assert.equal(obtenerFechaHoyLima(momentoUtcMedianoche), '2026-11-29');

  const momentoDiaLima = new Date('2026-11-30T15:00:00.000Z');
  assert.equal(obtenerFechaHoyLima(momentoDiaLima), '2026-11-30');
});

test('parsearFecha acepta DD/MM/AAAA y AAAA-MM-DD y rechaza fechas inválidas', () => {
  assert.equal(parsearFecha('29/11/2026'), '2026-11-29');
  assert.equal(parsearFecha('2026-11-29'), '2026-11-29');
  assert.equal(parsearFecha('29/02/2024'), '2024-02-29');

  assert.equal(parsearFecha('29/02/2025'), null);
  assert.equal(parsearFecha('31/02/2026'), null);
  assert.equal(parsearFecha('2026/11/29'), null);
  assert.equal(parsearFecha(''), null);
});

test('esFechaNoFutura compara correctamente contra hoy', () => {
  assert.equal(esFechaNoFutura('2026-11-29', '2026-11-29'), true);
  assert.equal(esFechaNoFutura('01/11/2026', '2026-11-29'), true);
  assert.equal(esFechaNoFutura('30/11/2026', '2026-11-29'), false);
});

test('parsearMonto limpia S/ y espacios, acepta punto decimal y rechaza comas o negativos', () => {
  assert.deepEqual(parsearMonto('1500.50'), { ok: true, valor: 1500.5 });
  assert.deepEqual(parsearMonto('S/ 2500'), { ok: true, valor: 2500 });
  assert.deepEqual(parsearMonto('  s/  980.25 '), { ok: true, valor: 980.25 });
  assert.deepEqual(parsearMonto('0'), { ok: true, valor: 0 });

  const conComa = parsearMonto('1,500.00');
  assert.equal(conComa.ok, false);
  assert.match(conComa.motivo, /coma/i);

  const decimalComa = parsearMonto('S/ 1500,50');
  assert.equal(decimalComa.ok, false);
  assert.match(decimalComa.motivo, /coma/i);

  assert.equal(parsearMonto('-10').ok, false);
  assert.equal(parsearMonto('').ok, false);
  assert.equal(parsearMonto('S/ ').ok, false);
  assert.equal(parsearMonto('abc').ok, false);
});

test('validarEmail acepta correos válidos y rechaza inválidos', () => {
  assert.equal(validarEmail('ana.perez@example.com'), true);
  assert.equal(validarEmail('ventas+ia@empresa.pe'), true);
  assert.equal(validarEmail('sin-arroba.com'), false);
  assert.equal(validarEmail('usuario@'), false);
  assert.equal(validarEmail('usuario@dominio'), false);
  assert.equal(validarEmail('con espacio@example.com'), false);
});

test('validarSolicitud valida campos, límites y fecha respecto a hoy', () => {
  const hoy = '2026-11-29';
  const ok = validarSolicitud(
    {
      codigo: 'SOL-001',
      fecha_solicitud: '28/11/2026',
      cliente: 'Empresa Andina S.A.C.',
      email: 'contacto@example.com',
      servicio: 'Consultoría IA',
      monto_estimado: 'S/ 4500.00',
      estado: 'Nueva',
    },
    hoy
  );
  assert.equal(ok.valido, true);
  assert.equal(ok.datos.fecha_solicitud, '2026-11-28');
  assert.equal(ok.datos.monto_estimado, 4500);

  const bad = validarSolicitud(
    {
      codigo: 'X'.repeat(51),
      fecha_solicitud: '2026-12-01',
      cliente: '',
      email: 'invalido',
      servicio: 'Otro',
      monto_estimado: '-5',
      estado: 'Archivada',
    },
    hoy
  );
  assert.equal(bad.valido, false);
  assert.equal(bad.errores.length, 7);
});

test('limpiarBom y detectarDelimitadorCsv funcionan con BOM y delimitadores coma o punto y coma', () => {
  const conBom = '\uFEFFcodigo;fecha_solicitud;cliente\nSOL-1;01/11/2026;"Acuña, S.A."';
  assert.equal(limpiarBom(conBom).startsWith('codigo;'), true);
  assert.equal(detectarDelimitadorCsv(conBom), ';');

  const conComa = 'codigo,fecha_solicitud,cliente\nSOL-1,2026-11-01,"Cliente; Prueba"';
  assert.equal(detectarDelimitadorCsv(conComa), ',');
});

test('validarArchivoCsvBasico y validarCabecerasCsv rechazan vacío, tamaño > 1MB y columnas faltantes', () => {
  assert.equal(validarArchivoCsvBasico({ sizeBytes: 10, texto: '\uFEFF   \n ' }).ok, false);
  assert.equal(validarArchivoCsvBasico({ sizeBytes: MAX_CSV_BYTES + 1, texto: 'a' }).ok, false);

  const cab = validarCabecerasCsv(['\uFEFFcodigo', 'fecha_solicitud', 'cliente']);
  assert.equal(cab.ok, false);
  assert.deepEqual(cab.faltantes, ['email', 'servicio', 'monto_estimado', 'estado']);
});

test('validarFilasCsv reporta duplicados internos/existentes y conserva filas válidas', () => {
  const hoy = '2026-11-29';
  const res = validarFilasCsv(
    [
      {
        codigo: 'SOL-010',
        fecha_solicitud: '20/11/2026',
        cliente: 'Cliente Uno',
        email: 'uno@example.com',
        servicio: 'Datos',
        monto_estimado: '1200',
        estado: 'Cotizada',
      },
      {
        codigo: 'SOL-001',
        fecha_solicitud: '20/11/2026',
        cliente: 'Cliente Existente',
        email: 'dos@example.com',
        servicio: 'Datos',
        monto_estimado: '1200',
        estado: 'Nueva',
      },
      {
        codigo: 'SOL-010',
        fecha_solicitud: '20/11/2026',
        cliente: 'Cliente Repetido',
        email: 'tres@example.com',
        servicio: 'Datos',
        monto_estimado: '1200',
        estado: 'Nueva',
      },
    ],
    { codigosExistentes: ['SOL-001'], hoy }
  );

  assert.equal(res.ok, true);
  assert.equal(res.validas.length, 1);
  assert.equal(res.validas[0].datos.codigo, 'SOL-010');
  assert.equal(res.errores.length, 2);
  assert.equal(res.errores[0].fila, 3);
  assert.equal(res.errores[1].fila, 4);

  const demasiadas = Array.from({ length: MAX_CSV_FILAS + 1 }, () => ({}));
  const exceso = validarFilasCsv(demasiadas, { hoy });
  assert.equal(exceso.ok, false);
});

test('filtrarSolicitudes y calcularKpis calculan métricas exactas', () => {
  const datos = [
    { estado: 'Nueva', servicio: 'Consultoría IA', monto_estimado: 1000 },
    { estado: 'En proceso', servicio: 'Automatización', monto_estimado: 2000 },
    { estado: 'Cotizada', servicio: 'Datos', monto_estimado: 3000 },
    { estado: 'Ganada', servicio: 'Agentes IA', monto_estimado: 5000 },
    { estado: 'Ganada', servicio: 'Agentes IA', monto_estimado: 4000 },
    { estado: 'Perdida', servicio: 'Consultoría IA', monto_estimado: 1500 },
  ];

  const filtradas = filtrarSolicitudes(datos, { estado: 'Ganada', servicio: 'Agentes IA' });
  assert.equal(filtradas.length, 2);

  const kpis = calcularKpis(datos);
  assert.equal(kpis.total, 6);
  assert.equal(kpis.porEstado.Nueva, 1);
  assert.equal(kpis.porEstado['En proceso'], 1);
  assert.equal(kpis.porEstado.Cotizada, 1);
  assert.equal(kpis.porEstado.Ganada, 2);
  assert.equal(kpis.porEstado.Perdida, 1);
  assert.equal(kpis.montoCartera, 6000);
  assert.ok(Math.abs(kpis.tasaCierre - 2 / 3) < 1e-9);
  assert.equal(kpis.porServicio['Agentes IA'].cantidad, 2);
  assert.equal(kpis.porServicio['Agentes IA'].monto, 9000);

  const sinCerradas = calcularKpis([{ estado: 'Nueva', servicio: 'Datos', monto_estimado: 500 }]);
  assert.equal(sinCerradas.tasaCierre, 0);
});

test('sanitizarCeldaCsv y generarCsvExportacion neutralizan CSV Injection', () => {
  assert.equal(sanitizarCeldaCsv('=HYPERLINK("http://example.com")'), '\'=HYPERLINK("http://example.com")');
  assert.equal(sanitizarCeldaCsv('+1+1'), '\'+1+1');
  assert.equal(sanitizarCeldaCsv('-cmd'), '\'-cmd');
  assert.equal(sanitizarCeldaCsv('@SUM(A1)'), '\'@SUM(A1)');
  assert.equal(sanitizarCeldaCsv('Cliente Seguro'), 'Cliente Seguro');

  const csv = generarCsvExportacion([
    {
      codigo: 'SOL-99',
      fecha_solicitud: '2026-11-28',
      cliente: '=HYPERLINK("http://example.com")',
      email: 'test@example.com',
      servicio: 'Datos',
      monto_estimado: 1500,
      estado: 'Nueva',
    },
  ]);

  assert.match(csv, /"'=HYPERLINK\(""http:\/\/example\.com""\)"/);
});
