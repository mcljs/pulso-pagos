import { Link } from '@tanstack/react-router'
import { ArrowLeft, FileText, LockKeyhole, ShieldAlert } from 'lucide-react'

export function TermsPage() {
  return (
    <div className="legalWrap">
      <div className="creditTop">
        <Link to="/" className="textBtn">
          <ArrowLeft />
          Volver a Pulso
        </Link>
      </div>
      <article className="panel legalCard">
        <span className="mode ensayo">
          <FileText /> Términos de uso de la demostración
        </span>
        <h1>Términos y alcance</h1>
        <p>
          Pulso es un prototipo de demostración técnica para autorizar y verificar cobros sin
          conexión mediante códigos QR o ondas de sonido.
        </p>
        <h2>1. Sin dinero real ni afiliación bancaria</h2>
        <p>
          Esta demostración pública no mueve dinero real, no custodia fondos y no está afiliada ni
          respaldada por ningún banco, red de pagos ni institución financiera. Todos los saldos,
          reservas, comisiones y liquidaciones son simulados.
        </p>
        <h2>2. Canales de respaldo desactivados para envío real</h2>
        <p>
          Las vistas de respaldo por SMS funcionan exclusivamente como simulación ilustrativa.
          Ningún botón de esta demo pública envía mensajes ni inicia transferencias bancarias
          reales.
        </p>
        <h2>3. Límites del prototipo</h2>
        <p>
          Las claves criptográficas y los comprobantes se guardan localmente en tu navegador. Si
          borras los datos del sitio, usas navegación privada o pierdes el equipo, se perderán los
          registros locales de prueba. No introduzcas datos bancarios ni personales reales.
        </p>
        <h2>4. Responsable y contacto</h2>
        <p>
          Proyecto desarrollado por: <b>[completar: nombre y perfil del responsable]</b>.
          <br />
          Contacto para piloto o consultas: <b>[completar: correo de contacto]</b>.
          <br />
          Jurisdicción y licencia de uso: <b>[completar: términos legales definitivos]</b>.
        </p>
        <div className="legalActions">
          <Link className="btn outline" to="/privacidad">
            Ver política de privacidad
          </Link>
          <Link className="btn primary" to="/">
            Volver a la billetera
          </Link>
        </div>
      </article>
    </div>
  )
}

export function PrivacyPage() {
  return (
    <div className="legalWrap">
      <div className="creditTop">
        <Link to="/" className="textBtn">
          <ArrowLeft />
          Volver a Pulso
        </Link>
      </div>
      <article className="panel legalCard">
        <span className="mode ensayo">
          <LockKeyhole /> Privacidad y manejo de datos
        </span>
        <h1>Política de privacidad</h1>
        <p>
          Pulso está diseñado para minimizar los datos tratados durante la demostración y explicar
          con transparencia qué permanece en tu teléfono y qué sale del dispositivo.
        </p>
        <h2>1. Qué se guarda en tu dispositivo</h2>
        <ul>
          <li>
            <b>IndexedDB:</b> clave criptográfica de prueba no exportable, certificados simulados,
            cobros abiertos, vales de ensayo e historial local.
          </li>
          <li>
            <b>localStorage / sessionStorage:</b> estado de pausa del banco de prueba, preferencia
            de ocultar avisos de instalación y último resultado de ensayos locales.
          </li>
        </ul>
        <h2>2. Qué sale del dispositivo y cuándo</h2>
        <ul>
          <li>
            <b>Sin conexión:</b> no sale ningún dato hacia internet; el intercambio de cobros y
            firmas ocurre únicamente por cámara/QR o micrófono/altavoz entre los dos equipos.
          </li>
          <li>
            <b>Al sincronizar con conexión:</b> el dispositivo envía al servidor de prueba los
            paquetes firmados de simulación y el identificador público de la billetera de prueba
            para calcular saldos y detectar dobles gastos.
          </li>
          <li>
            <b>Audio y cámara:</b> el vídeo de la cámara y el audio del micrófono se procesan
            exclusivamente en memoria local en tu navegador; no se graban ni se envían a ningún
            servidor.
          </li>
        </ul>
        <h2>3. Qué NO recopilamos</h2>
        <p>
          La demo no solicita contraseñas bancarias, claves temporales (OTP), números de tarjeta ni
          cuentas bancarias reales.
        </p>
        <h2>4. Contacto de privacidad</h2>
        <p>
          Responsable de datos del prototipo: <b>[completar: nombre del responsable]</b> ·{' '}
          <b>[completar: correo de privacidad]</b>.
        </p>
        <div className="legalActions">
          <Link className="btn outline" to="/terminos">
            Ver términos de uso
          </Link>
          <Link className="btn primary" to="/">
            Volver a la billetera
          </Link>
        </div>
      </article>
    </div>
  )
}

export function NotFoundPage() {
  return (
    <div className="legalWrap">
      <article className="panel legalCard notFound">
        <div className="notFoundIcon" aria-hidden="true">
          <ShieldAlert />
        </div>
        <span className="mode ensayo">Error 404 · Página no encontrada</span>
        <h1>Esta ruta no existe en Pulso</h1>
        <p>
          El enlace que abriste no corresponde a ninguna pantalla de la aplicación. Puedes volver a
          la billetera de prueba o abrir el ensayo de vales sin señal.
        </p>
        <div className="legalActions">
          <Link className="btn primary" to="/">
            Volver a la billetera
          </Link>
          <Link className="btn outline" to="/vales">
            Ir a vales sin señal
          </Link>
        </div>
      </article>
    </div>
  )
}
