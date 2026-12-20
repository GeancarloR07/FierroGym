import { Redirect } from 'expo-router';

// Google vuelve a fierro://auth-callback. El navegador seguro ya entregó el código a la app;
// si el sistema además abre esta ruta, solo se regresa al inicio.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
