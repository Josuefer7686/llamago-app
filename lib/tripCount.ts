const ORD = ['', 'Primer', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno', 'Décimo'];

/** "Primer viaje", "Segundo viaje"… hasta 10; después "Viaje #11". */
export const tripOrdinal = (n: number) => (n >= 1 && n <= 10 ? `${ORD[n]} viaje` : `Viaje #${n}`);

/** Frase de felicitación para el conductor al terminar su viaje número `n` del día. */
export const tripCongrats = (n: number) =>
  n === 1 ? '¡Primer viaje del día hecho! Felicidades 🎉'
  : n === 2 ? '¡Segundo viaje! Vas muy bien 💪'
  : n === 3 ? '¡Tercer viaje! Sigue así 🔥'
  : n === 5 ? '¡Quinto viaje! Eres una máquina 🚀'
  : n === 10 ? '¡10 viajes hoy! Increíble 🏆'
  : `¡${tripOrdinal(n)} del día! ✅`;
