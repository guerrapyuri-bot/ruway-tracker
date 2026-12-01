import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularSla,
  generarCsvExportacion,
  obtenerSolicitudesAtenderHoy,
} from '../public/logic.js';

const solicitud = { estado: 'Nueva', fecha_solicitud: '27/11/2026' };

test('SLA del viernes vence el martes y usa el siguiente día hábil para el aviso', () => {
  assert.deepEqual(calcularSla(solicitud, '2026-11-27'), {
    fecha_limite: '2026-12-01',
    semaforo: 'enPlazo',
  });
  for (const hoy of ['2026-11-30', '2026-12-01']) {
    assert.equal(calcularSla(solicitud, hoy).semaforo, 'pronto');
  }
  assert.equal(calcularSla(solicitud, '2026-12-02').semaforo, 'vencida');
});

test('solo Nueva y En proceso tienen semáforo', () => {
  for (const estado of ['Cotizada', 'Ganada', 'Perdida']) {
    assert.equal(calcularSla({ ...solicitud, estado }, '2026-12-02'), null);
  }
  assert.equal(
    calcularSla({ ...solicitud, estado: 'En proceso' }, '2026-12-02').semaforo,
    'vencida'
  );
});

test('los feriados desplazan el vencimiento y se saltan al buscar el siguiente día hábil', () => {
  assert.deepEqual(calcularSla(solicitud, '2026-12-01', ['2026-11-30']), {
    fecha_limite: '2026-12-02',
    semaforo: 'pronto',
  });
  assert.equal(calcularSla(solicitud, '2026-12-01', ['2026-12-02']).semaforo, 'pronto');
  assert.equal(calcularSla(solicitud, '2026-11-30', ['2026-12-01']).semaforo, 'pronto');
});

test('Atender hoy excluye el resto y ordena por fecha límite y monto numérico descendente', () => {
  const solicitudes = [
    { ...solicitud, codigo: 'bajo', monto_estimado: '90' },
    { ...solicitud, codigo: 'alto', monto_estimado: '100' },
    { ...solicitud, codigo: 'antigua', fecha_solicitud: '2026-11-26', monto_estimado: 1 },
    { ...solicitud, codigo: 'en plazo', fecha_solicitud: '2026-11-30' },
    { ...solicitud, codigo: 'cotizada', estado: 'Cotizada' },
  ];

  assert.deepEqual(
    obtenerSolicitudesAtenderHoy(solicitudes, '2026-11-30').map(({ solicitud }) => solicitud.codigo),
    ['antigua', 'alto', 'bajo']
  );
});

test('la exportación con columnas de SLA conserva la protección contra fórmulas', () => {
  const csv = generarCsvExportacion(
    [{ codigo: '=1+1', fecha_limite: '2026-12-01', semaforo: 'Vence pronto' }],
    ',',
    ['codigo', 'fecha_limite', 'semaforo']
  );
  assert.equal(csv, "\uFEFFcodigo,fecha_limite,semaforo\r\n'=1+1,2026-12-01,Vence pronto");
});
