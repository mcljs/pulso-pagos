// Formateo ilustrativo local para simulación de respaldo SMS.
// Nunca solicita claves temporales (OTP) ni envía mensajes reales.
export const SIMULATED_SENDERS = [
  'Banco Aliado A (ejemplo)',
  'Banco Aliado B (ejemplo)',
  'Banco Aliado C (ejemplo)',
]

export function draft({ sender, bank, phone, documentType, documentId, amount, owner, account }) {
  if (!SIMULATED_SENDERS.includes(sender)) {
    throw Error('Selecciona un banco aliado de ejemplo.')
  }
  if (!/^\d{4}$/.test(bank)) {
    throw Error('Escribe un código ilustrativo de 4 dígitos para el banco de destino (ej. 0001).')
  }
  if (!/^04\d{9}$/.test(phone)) {
    throw Error('Revisa el teléfono de destino. Debe tener 11 dígitos y comenzar por 04.')
  }
  if (!['V', 'E', 'J'].includes(documentType) || !/^\d{5,10}$/.test(documentId)) {
    throw Error('Revisa el documento del beneficiario.')
  }
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(amount)) {
    throw Error('Escribe el monto sin separador de miles y con un máximo de dos decimales.')
  }
  const [unit, fraction = ''] = amount.split(/[.,]/)
  const value = Number(unit)
  const decimal = fraction.padEnd(2, '0')
  if (value === 0 && decimal === '00') throw Error('El monto debe ser positivo.')

  if (sender === 'Banco Aliado A (ejemplo)') {
    return {
      simulated: true,
      to: 'SIM-01',
      text: [bank, phone, documentType, documentId, value + ',' + decimal].join(' '),
    }
  }
  if (sender === 'Banco Aliado B (ejemplo)') {
    return {
      simulated: true,
      to: 'SIM-02',
      text: ['PAGAR', bank, phone, documentId, value + ',' + decimal].join(' '),
    }
  }
  if (!/^[VEP]\d{5,10}$/.test(owner) || !/^C[CA][12]$/.test(account)) {
    throw Error('Revisa tu documento de ejemplo con la letra inicial y la cuenta a debitar.')
  }
  if (decimal !== '00') {
    throw Error('En el formato del Banco Aliado C usa montos enteros sin decimales.')
  }
  return {
    simulated: true,
    to: 'SIM-03',
    text: ['PAGO', owner, account, bank, phone, documentType + documentId, value].join(' '),
  }
}
