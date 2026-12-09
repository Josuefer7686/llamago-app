import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de Privacidad | LlamaGO',
  description: 'Política de privacidad y tratamiento de datos personales de LlamaGO.',
};

export default function PrivacidadPage() {
  return (
    <main style={{ minHeight: '100vh', background: '#111', color: '#fff', padding: '48px 20px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.6 }}>
      <div style={{ maxWidth: 680, margin: '0 auto' }}>
        <p style={{ color: '#ffe500', fontWeight: 800, letterSpacing: 1 }}>LLAMAGO</p>
        <h1>Política de Privacidad</h1>
        <p style={{ color: '#aaa', fontSize: 14 }}>Última actualización: 9 de diciembre de 2026</p>

        <p>
          LlamaGO ofrece servicios de movilidad y entregas locales para pasajeros, conductores y comercios en Bolivia.
          Responsable de contacto: <a href="mailto:jefar612@gmail.com" style={{ color: '#ffe500' }}>jefar612@gmail.com</a>.
        </p>

        <h2 style={{ color: '#ffe500', marginTop: 28 }}>1. Información que recopilamos</h2>
        <ul>
          <li><strong>Cuenta y contacto:</strong> nombre, correo electrónico, número de teléfono y foto de perfil.</li>
          <li><strong>Ubicación:</strong> ubicación aproximada y precisa para mostrar el mapa, calcular rutas, conectar pasajeros con conductores/repartidores y seguir el viaje o pedido.</li>
          <li><strong>Ubicación en segundo plano (solo conductores):</strong> cuando un conductor se conecta para recibir solicitudes o realiza un servicio activo, la aplicación puede usar la ubicación en segundo plano mediante un servicio en primer plano visible para mantener su disponibilidad y actualizar su posición.</li>
          <li><strong>Viajes, pedidos y mensajes:</strong> origen, destino, estado del servicio, historial y mensajes de chat relacionados con el viaje o pedido.</li>
          <li><strong>Verificación de conductores:</strong> datos del vehículo, fotografías y documentos de identificación cuando el usuario solicita registrarse como conductor.</li>
          <li><strong>Recargas y billetera:</strong> comprobantes de recarga y movimientos de saldo dentro de la aplicación.</li>
          <li><strong>Cámara e imágenes:</strong> acceso solicitado únicamente cuando el usuario toma o adjunta fotos (por ejemplo, verificación de conductor o comprobantes).</li>
          <li><strong>Datos técnicos y notificaciones:</strong> identificadores de dispositivo/token para notificaciones push y reportes técnicos de errores.</li>
        </ul>

        <h2 style={{ color: '#ffe500', marginTop: 28 }}>2. Cómo usamos y compartimos la información</h2>
        <p>
          Usamos los datos para crear y administrar cuentas, conectar pasajeros con conductores y comercios, coordinar viajes y entregas,
          verificar conductores, gestionar recargas, enviar notificaciones del servicio y atender soporte o seguridad.
        </p>
        <p>
          La información necesaria para completar un servicio (como nombre, ubicación de recogida/entrega y mensajes del servicio)
          se comparte únicamente entre las partes que participan en ese viaje o pedido.
        </p>
        <p>
          Para operar la plataforma utilizamos servicios de infraestructura como <strong>Google Firebase</strong> (autenticación, base de datos y notificaciones),
          <strong>Vercel</strong> (alojamiento web y API), servicios de mapas y rutas (como <strong>OSRM</strong>) y <strong>Shorebird</strong> (actualizaciones de la app).
        </p>

        <h2 style={{ color: '#ffe500', marginTop: 28 }}>3. Conservación y eliminación de datos</h2>
        <p>
          Conservamos la información mientras la cuenta permanezca activa o sea necesaria para prestar el servicio y atender obligaciones operativas o de soporte.
        </p>
        <p>
          Puedes solicitar la eliminación de tu cuenta y datos asociados en{' '}
          <a href="/eliminar-cuenta" style={{ color: '#ffe500' }}>https://llamago.vercel.app/eliminar-cuenta</a>{' '}
          o escribiendo a <a href="mailto:jefar612@gmail.com" style={{ color: '#ffe500' }}>jefar612@gmail.com</a>.
          El proceso requiere verificación de identidad antes de ejecutarse.
        </p>

        <h2 style={{ color: '#ffe500', marginTop: 28 }}>4. Contacto</h2>
        <p>
          Para consultas sobre privacidad o datos personales, escribe a{' '}
          <a href="mailto:jefar612@gmail.com" style={{ color: '#ffe500' }}>jefar612@gmail.com</a>.
          No envíes contraseñas ni códigos de verificación.
        </p>
      </div>
    </main>
  );
}
