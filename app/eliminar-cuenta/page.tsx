import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Eliminar mi cuenta | LlamaGO',
  description: 'Solicita la eliminación de tu cuenta y datos de LlamaGO.',
};

export default function EliminarCuentaPage() {
  const subject = encodeURIComponent('Solicitud de eliminación de cuenta LlamaGO');
  const body = encodeURIComponent(
    'Hola, solicito eliminar mi cuenta de LlamaGO y los datos asociados.\n\nNombre de la cuenta:\nNúmero de teléfono asociado:\n\nPor favor, indíquenme cómo verificar mi identidad y continuar con la solicitud.',
  );

  return (
    <main style={{ minHeight: '100vh', background: '#111', color: '#fff', padding: '48px 20px', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ maxWidth: 600, margin: '0 auto' }}>
        <p style={{ color: '#ffe500', fontWeight: 800, letterSpacing: 1 }}>LLAMAGO</p>
        <h1>Solicitar la eliminación de tu cuenta</h1>
        <p>Si ya no quieres usar LlamaGO, puedes pedir la eliminación de tu cuenta y de los datos asociados escribiendo a nuestro equipo de soporte.</p>
        <p>Indica el nombre y el número de teléfono asociados a tu cuenta. Te explicaremos cómo verificar tu identidad antes de procesar la solicitud. No envíes contraseñas ni códigos de verificación por correo.</p>
        <p>Si tienes un viaje o pedido en curso, espera a que termine antes de solicitar la eliminación. Si tienes saldo pendiente, consulta con soporte cómo resolverlo.</p>
        <a href={`mailto:jefar612@gmail.com?subject=${subject}&body=${body}`} style={{ display: 'inline-block', background: '#ffe500', color: '#111', padding: '14px 20px', borderRadius: 12, fontWeight: 800, textDecoration: 'none', margin: '12px 0' }}>Solicitar por correo</a>
        <p>También puedes escribir directamente a <a href="mailto:jefar612@gmail.com" style={{ color: '#ffe500' }}>jefar612@gmail.com</a>.</p>
      </div>
    </main>
  );
}
