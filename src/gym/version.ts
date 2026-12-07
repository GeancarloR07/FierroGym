import { useEffect, useState } from 'react';

import { onRemoteChange } from '@/sync/events';

/**
 * Versión de los datos que llegan de la nube (incluida la biblioteca del gimnasio).
 * El compilador de React memoriza los cálculos según lo que reciben; la biblioteca vive fuera
 * de React, así que se le pasa esta versión a getExercise/thumbFor/… para que recalcule al cambiar.
 */
export function useCatalogVersion() {
  const [v, setV] = useState(0);
  useEffect(() => onRemoteChange(() => setV((x) => x + 1)), []);
  return v;
}
