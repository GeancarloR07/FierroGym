import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

const TAG = 'fierro-entreno';

/**
 * Mantiene la pantalla encendida mientras la pantalla está montada.
 * A diferencia de `useKeepAwake`, nunca lanza error: en web el bloqueo de pantalla
 * puede tardar o fallar, y si se desmontaba antes de activarse salía
 * "The wake lock … has not activated yet".
 */
export function useSafeKeepAwake() {
  useEffect(() => {
    const activation = activateKeepAwakeAsync(TAG).then(
      () => true,
      () => false,
    );
    return () => {
      activation.then((ok) => {
        if (ok) deactivateKeepAwake(TAG).catch(() => {});
      });
    };
  }, []);
}
