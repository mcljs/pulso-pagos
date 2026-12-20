// Pure local formatting. Never handle an OTP or send a payment here.
export function draft({ sender, bank, phone, documentType, documentId, amount, owner, account }) {
  if (!['Banco de Venezuela', 'Banesco', 'Mercantil'].includes(sender)) {
    throw Error('Selecciona el banco de origen.')
  }
  if (!/^0\d{3}$/.test(bank)) throw Error('Escribe los cuatro dígitos del banco de destino.')
  if (!/^04\d{9}$/.test(phone))
    throw Error('Revisa el teléfono de destino. Debe tener 11 dígitos y comenzar por 04.')
  if (!['V', 'E', 'J'].includes(documentType) || !/^\d{5,10}$/.test(documentId))
    throw Error('Revisa el documento del beneficiario.')
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(amount))
    throw Error('Escribe el monto sin separador de miles y con un máximo de dos decimales.')
  const [unit, fraction = ''] = amount.split(/[.,]/)
  const value = Number(unit)
  const decimal = fraction.padEnd(2, '0')
  if (value === 0 && decimal === '00') throw Error('El monto debe ser positivo.')
  if (sender === 'Banco de Venezuela')
    return {
      to: '2661',
      text: ['PAGAR', bank, phone, documentId, value + ',' + decimal].join(' '),
    }
  if (sender === 'Banesco')
    return {
      to: '2846',
      text: [bank, phone, documentType, documentId, value + ',' + decimal].join(' '),
    }
  if (!/^[VEP]\d{5,10}$/.test(owner) || !/^C[CA][12]$/.test(account))
    throw Error('Revisa tu documento con la letra inicial y la cuenta de débito.')
  if (decimal !== '00')
    throw Error('Para Tpago por SMS usa bolívares enteros. No redondearemos el monto.')
  return {
    to: '24024',
    text: ['Tpago', owner, account, bank, phone, documentType + documentId, value].join(' '),
  }
}
