import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, Card, Icon, SectionLabel, Txt } from '@/components/ui';
import { MEDIA_ATTRIBUTION } from '@/data/exercises';
import { exportData, importData, parseBackup, summarize } from '@/db/backup';
import { ask, notify } from '@/lib/ask';
import { pickBackupText, shareBackupFile } from '@/lib/backup-file';
import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, column, spacing } from '@/theme';

function ago(iso: string | null) {
  if (!iso) return 'todavía no';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

/** Todo lo de los datos junto: la nube, la copia en archivo y lo que borra (al final). */
export default function AjustesDatos() {
  const db = useSQLiteContext();
  const sync = useSync();
  const { update, reload } = useSettings();
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const st = sync.status;

  async function exportar() {
    setBusy('export');
    try {
      const b = await exportData(db);
      const day = new Date().toISOString().slice(0, 10);
      await shareBackupFile(JSON.stringify(b), `fierro-respaldo-${day}.json`);
    } catch (e) {
      notify('No se pudo guardar la copia', String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }

  async function importar() {
    setBusy('import');
    try {
      const text = await pickBackupText();
      if (!text) return;
      const b = parseBackup(text);
      const s = summarize(b);
      const date = new Date(s.exportedAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
      ask(
        '¿Reemplazar tus datos?',
        `Copia del ${date}: ${s.workouts} entrenos, ${s.routines} rutinas y ${s.measurements} registros de medidas. Lo que tienes ahora en este celular se borra.`,
        'Reemplazar',
        async () => {
          await importData(db, b);
          await update('onboarded', '1'); // recarga los ajustes que venían en la copia
          notify('Listo', 'Tus datos quedaron restaurados.');
        },
        { destructive: true },
      );
    } catch (e) {
      notify('No se pudo abrir la copia', String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }

  const stateText =
    st.state === 'syncing' ? 'Guardando…'
      : st.state === 'offline' ? 'Sin internet: se guarda cuando vuelva'
        : st.state === 'error' ? `No se pudo guardar: ${st.error}`
          : st.pending > 0 ? `${st.pending} cambios por guardar`
            : 'Todo guardado en la nube';

  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: spacing[8] * 2 }}>
      {sync.session ? (
        <Card style={{ margin: spacing[4] }} tone={st.state === 'error' ? 'brasa' : 'yunque'}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
            <Icon name={st.state === 'idle' && st.pending === 0 ? 'check' : 'cloud'} color={st.state === 'error' ? colors.brasa : colors.ink} />
            <Txt variant="bodyStrong" style={{ flex: 1 }}>{stateText}</Txt>
          </View>
          <Txt variant="caption">Última vez: {ago(st.lastSyncAt)}. Se guarda solo cada vez que hay internet.</Txt>
          <Button title="Guardar ahora" style={{ backgroundColor: colors.acero }} loading={st.state === 'syncing'} onPress={() => sync.syncNow()} />
        </Card>
      ) : null}

      <SectionLabel>Copia en un archivo</SectionLabel>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
        Tus entrenos, rutinas y medidas en un archivo para Drive, WhatsApp o tu correo. Las fotos no van.
      </Txt>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        <Button title="Guardar copia" icon="download" loading={busy === 'export'} onPress={exportar} style={{ flex: 1 }} />
        <Button title="Abrir copia" icon="upload" loading={busy === 'import'} onPress={importar} style={{ flex: 1 }} />
      </View>

      <SectionLabel>Empezar de cero</SectionLabel>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
        {sync.session
          ? 'Cierra tu sesión y deja este celular como recién instalado. Tus datos siguen en tu cuenta.'
          : 'Borra todo lo de este celular y vuelve a la bienvenida, como recién instalada.'}
      </Txt>
      <View style={{ paddingHorizontal: spacing[4] }}>
        <Button
          title="Limpiar este celular"
          variant="ghost"
          onPress={() =>
            ask(
              '¿Empezar de cero?',
              sync.session
                ? st.pending > 0
                  ? `Hay ${st.pending} cambios que todavía no están en la nube (sin internet). Si sigues, se pierden. Lo demás queda en tu cuenta.`
                  : 'Se cierra tu sesión y este celular queda limpio. Todo sigue en tu cuenta: para recuperarlo, inicia sesión.'
                : 'Se borra todo lo de este celular: entrenos, rutinas, medidas, fotos, logros y ajustes. No se puede deshacer. Si quieres conservarlo, primero crea una cuenta o guarda una copia.',
              'Limpiar',
              async () => {
                await sync.resetDevice();
                await reload();
                router.replace('/');
              },
              { destructive: true },
            )
          }
          style={{ alignSelf: 'flex-start' }}
        />
      </View>

      {sync.session ? (
        <>
          <SectionLabel>Borrar mi cuenta</SectionLabel>
          <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
            Se borra todo de la nube, para siempre: entrenos, rutinas, medidas, fotos y logros.
          </Txt>
          <View style={{ paddingHorizontal: spacing[4] }}>
            <Button
              title="Borrar mi cuenta"
              variant="ghost"
              icon="trash"
              onPress={() =>
                ask(
                  '¿Borrar tu cuenta?',
                  'Se borra de la nube TODO: entrenos, rutinas, medidas, fotos y logros, y sales de tu gimnasio. No se puede deshacer. Si quieres conservar algo, guarda antes una copia en un archivo.',
                  'Continuar',
                  () =>
                    ask('Última confirmación', `Se borra para siempre la cuenta ${sync.session?.user.email}.`, 'Borrar para siempre', async () => {
                      try {
                        await sync.deleteAccount();
                        await reload();
                        router.replace('/');
                      } catch (e) {
                        notify('No se pudo borrar', (e as Error).message);
                      }
                    }, { destructive: true }),
                  { destructive: true },
                )
              }
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        </>
      ) : null}

      <SectionLabel>Acerca de</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        <Txt variant="caption">
          Fierro funciona sin señal; {sync.session ? 'se guarda en tu cuenta cuando hay internet.' : 'sin cuenta, todo queda solo en este celular.'}
        </Txt>
        <Txt variant="caption">Imágenes de ejercicios: {MEDIA_ATTRIBUTION}, solo para pruebas.</Txt>
      </View>
    </ScrollView>
  );
}
