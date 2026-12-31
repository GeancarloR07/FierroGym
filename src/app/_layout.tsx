import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { migrate } from '@/db/schema';
import { CardioTimerProvider } from '@/state/cardio-timer';
import { RestTimerProvider, setupNotifications } from '@/state/rest-timer';
import { SettingsProvider, useSettings } from '@/state/settings';
import { SyncProvider, useSync } from '@/sync/provider';
import { colors, column, fonts } from '@/theme';
import type { SQLiteDatabase } from 'expo-sqlite';
import { loadCatalog } from '@/gym/catalog';
import { loadNutrition } from '@/nutrition/state';

// Antes de mostrar cualquier pantalla: base al día y biblioteca del gimnasio cargada
// (así ninguna lista se dibuja con el catálogo equivocado).
async function initDb(db: SQLiteDatabase) {
  await migrate(db);
  await loadCatalog(db);
  await loadNutrition(db);
}

SplashScreen.preventAutoHideAsync();

// En el navegador, al recargar una pantalla interna, la flecha de volver lleva al inicio.
export const unstable_settings = Platform.OS === 'web' ? { initialRouteName: '(tabs)' } : {};

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.brasa,
    background: colors.carbon,
    card: colors.carbon,
    text: colors.ink,
    border: colors.acero,
  },
};

/** Quita la pantalla de carga cuando ya están la base, los ajustes y la sesión (sin parpadeo). */
function SplashGate() {
  const { settings } = useSettings();
  const { ready } = useSync();
  useEffect(() => {
    if (settings && ready) SplashScreen.hideAsync();
  }, [settings, ready]);
  return null;
}

export default function RootLayout() {
  const [loaded] = useFonts({
    // Este paquete no trae subrutas por peso: cargamos solo los dos .ttf que usamos.
    BigShouldersDisplay_700Bold: require('@expo-google-fonts/big-shoulders-display/BigShouldersDisplay_700Bold.ttf'),
    BigShouldersDisplay_800ExtraBold: require('@expo-google-fonts/big-shoulders-display/BigShouldersDisplay_800ExtraBold.ttf'),
    Barlow_500Medium,
    Barlow_600SemiBold,
    Barlow_700Bold,
  });

  useEffect(() => {
    setupNotifications();
  }, []);

  // La pantalla de carga se quita cuando la app está lista de verdad (ver SplashGate).
  // Por si algo falla, nunca se queda más de 6 segundos.
  useEffect(() => {
    const t = setTimeout(() => SplashScreen.hideAsync(), 6000);
    return () => clearTimeout(t);
  }, []);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.carbon }}>
      <ThemeProvider value={navTheme}>
        <SQLiteProvider databaseName="fierro.db" onInit={initDb}>
          <SettingsProvider>
            <SyncProvider>
            <SplashGate />
            <RestTimerProvider>
            <CardioTimerProvider>
              <StatusBar style="light" />
              <Stack
                screenOptions={{
                  headerStyle: { backgroundColor: colors.carbon },
                  headerTintColor: colors.ink,
                  headerTitleStyle: { fontFamily: fonts.sansBold },
                  headerShadowVisible: false,
                  // En el computador el contenido no se estira: queda centrado y legible.
                  contentStyle: { backgroundColor: colors.carbon, ...(Platform.OS === 'web' ? column : null) },
                  headerBackButtonDisplayMode: 'minimal',
                }}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: { backgroundColor: colors.carbon } }} />
                <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
                <Stack.Screen name="bienvenida" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
                <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
                <Stack.Screen name="entreno" options={{ title: 'Entreno', gestureEnabled: false }} />
                <Stack.Screen name="rutina/[id]" options={{ title: 'Rutina' }} />
                <Stack.Screen name="ejercicios" options={{ title: 'Agregar ejercicios', presentation: 'modal' }} />
                <Stack.Screen name="ejercicio/[id]" options={{ title: '', presentation: 'modal' }} />
                <Stack.Screen
                  name="discos"
                  options={{
                    title: 'Discos',
                    presentation: 'formSheet',
                    sheetAllowedDetents: [0.6, 1],
                    sheetGrabberVisible: true,
                    contentStyle: { backgroundColor: colors.yunque },
                  }}
                />
                <Stack.Screen name="sesion/[id]" options={{ title: 'Entreno' }} />
                <Stack.Screen name="gimnasio" options={{ title: 'Barra y discos' }} />
                <Stack.Screen name="progreso/[id]" options={{ title: '' }} />
                <Stack.Screen name="cuerpo/index" options={{ title: 'Peso y medidas' }} />
                <Stack.Screen name="cuerpo/registrar" options={{ title: 'Registrar medidas', presentation: 'modal' }} />
                <Stack.Screen name="cuerpo/fotos" options={{ title: 'Fotos de progreso' }} />
                <Stack.Screen name="cuerpo/camara" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
                <Stack.Screen name="cuerpo/comparar" options={{ title: 'Comparar' }} />
                <Stack.Screen name="cuerpo/reporte" options={{ title: '' }} />
                <Stack.Screen name="logros" options={{ title: '' }} />
                <Stack.Screen name="mes" options={{ title: 'Tu mes' }} />
                <Stack.Screen name="cardio" options={{ title: 'Cardio' }} />
                <Stack.Screen name="historial" options={{ title: 'Entrenos anteriores' }} />
                <Stack.Screen name="musculos" options={{ title: 'Músculos de la semana' }} />
                <Stack.Screen name="cuenta" options={{ title: 'Tu cuenta' }} />
                <Stack.Screen name="mi-gym" options={{ title: 'Mi gimnasio' }} />
                <Stack.Screen name="rol" options={{ title: '' }} />
                <Stack.Screen name="nueva-rutina" options={{ title: 'Nueva rutina' }} />
                <Stack.Screen name="ajustes/entreno" options={{ title: 'Mi entreno' }} />
                <Stack.Screen name="ajustes/avisos" options={{ title: 'Descanso y avisos' }} />
                <Stack.Screen name="ajustes/datos" options={{ title: 'Mis datos' }} />
                <Stack.Screen name="miembro/[id]" options={{ title: '' }} />
                <Stack.Screen name="ajustes/videos" options={{ title: 'Videos ocultos' }} />
                <Stack.Screen name="miembro/alimentacion" options={{ title: 'Alimentación' }} />
                <Stack.Screen name="nutricion/datos" options={{ title: 'Mis datos' }} />
                <Stack.Screen name="nutricion/plan" options={{ title: 'Mi plan' }} />
                <Stack.Screen name="nutricion/cambio" options={{ title: '¿Qué comiste?', presentation: 'modal' }} />
                <Stack.Screen name="nutricion/foto" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
                <Stack.Screen name="nutricion/semana" options={{ title: 'Tu semana' }} />
                <Stack.Screen name="nutricion/mercado" options={{ title: 'Lista de mercado' }} />
                <Stack.Screen name="plan/index" options={{ title: 'Plan' }} />
                <Stack.Screen name="plan/metas" options={{ title: 'Metas del día' }} />
                <Stack.Screen name="plan/comida" options={{ title: 'Comida' }} />
                <Stack.Screen name="plan/alimentos" options={{ title: 'Agregar alimentos', presentation: 'modal' }} />
                <Stack.Screen name="plan/alimento" options={{ title: 'Alimento propio', presentation: 'modal' }} />
                <Stack.Screen name="plan/suplementos" options={{ title: 'Suplementos' }} />
                <Stack.Screen name="plan/plantillas" options={{ title: 'Plantillas' }} />
                <Stack.Screen name="miembro/video" options={{ title: 'Video para el miembro' }} />
                <Stack.Screen name="miembro/rutina" options={{ title: 'Rutina para el miembro' }} />
                <Stack.Screen name="biblioteca/index" options={{ title: 'Ejercicios del gimnasio' }} />
                <Stack.Screen name="biblioteca/[id]" options={{ title: '' }} />
                <Stack.Screen name="biblioteca/base" options={{ title: 'Catálogo base' }} />
                <Stack.Screen name="biblioteca/grabar" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
                <Stack.Screen name="actividad" options={{ title: 'Actividad del gimnasio' }} />
              </Stack>
            </CardioTimerProvider>
            </RestTimerProvider>
            </SyncProvider>
          </SettingsProvider>
        </SQLiteProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
