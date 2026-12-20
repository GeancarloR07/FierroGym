import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Switch, View } from 'react-native';

import { TabScreen } from '@/components/screen';
import { Button, Chip, Icon, Option, Row, SectionLabel, Txt } from '@/components/ui';
import { MEDIA_ATTRIBUTION } from '@/data/exercises';
import { exportData, importData, parseBackup, summarize } from '@/db/backup';
import { ask, notify } from '@/lib/ask';
import { pickBackupText, shareBackupFile } from '@/lib/backup-file';
import { EXPERIENCE_LABEL, recommendedRest, formatClock, type Experience } from '@/lib/rest';
import { formatNumber, type Unit } from '@/lib/units';
import type { WarmupMode } from '@/lib/warmup';
import { useRestTimer } from '@/state/rest-timer';
import { useSettings } from '@/state/settings';
import { colors, spacing } from '@/theme';
import { useSync } from '@/sync/provider';

const WARMUP_OPTIONS: { mode: WarmupMode; title: string; detail: string }[] = [
  { mode: 'auto', title: 'Sugerir', detail: 'La app propone hasta 2, según el peso de hoy' },
  { mode: 'manual', title: 'Solo cuando las agregue', detail: 'Con "+ Aproximación" en las opciones del ejercicio' },
  { mode: 'off', title: 'Nunca', detail: 'No aparecen en el entreno' },
];

export default function Ajustes() {
  const sync = useSync();
  const { settings, update, reload } = useSettings();
  const { preview } = useRestTimer();
  const db = useSQLiteContext();
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);

  async function exportar() {
    setBusy('export');
    try {
      const b = await exportData(db);
      const day = new Date().toISOString().slice(0, 10);
      await shareBackupFile(JSON.stringify(b), `fierro-respaldo-${day}.json`);
    } catch (e) {
      notify('No se pudo exportar', String((e as Error).message ?? e));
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
        `Respaldo del ${date}: ${s.workouts} entrenos, ${s.routines} rutinas y ${s.measurements} registros de medidas. Lo que tienes ahora en este celular se borra.`,
        'Reemplazar',
        async () => {
          await importData(db, b);
          await update('onboarded', '1'); // recarga los ajustes que venían en el respaldo
          notify('Listo', 'Tus datos quedaron restaurados.');
        },
        { destructive: true },
      );
    } catch (e) {
      notify('No se pudo importar', String((e as Error).message ?? e));
    } finally {
      setBusy(null);
    }
  }
  if (!settings) return <TabScreen title="Ajustes">{null}</TabScreen>;
  const { experience, unit, gym, trackRir } = settings;

  return (
    <TabScreen title="Ajustes">
      {sync.enabled ? (
        <>
          <SectionLabel>Cuenta y nube</SectionLabel>
          <Row onPress={() => router.push('/cuenta')} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">{sync.session ? sync.displayName || sync.session.user.email : 'Crear cuenta o iniciar sesión'}</Txt>
              <Txt variant="caption">
                {!sync.session
                  ? 'Guarda tu progreso en la nube por si pierdes o cambias el celular'
                  : sync.status.state === 'syncing'
                    ? 'Sincronizando…'
                    : sync.status.state === 'error'
                      ? 'No se pudo sincronizar · toca para ver'
                      : sync.status.pending > 0
                        ? `${sync.status.pending} cambios por subir`
                        : 'Todo guardado en la nube'}
                {sync.membership ? ` · ${sync.membership.name}` : ''}
              </Txt>
            </View>
            <Icon name="right" color={colors.inkMuted} />
          </Row>
        </>
      ) : null}
      <SectionLabel>Tiempo entrenando</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        {(Object.keys(EXPERIENCE_LABEL) as Experience[]).map((k) => (
          <Option
            key={k}
            title={EXPERIENCE_LABEL[k].title}
            detail={`Descanso sugerido: ${formatClock(recommendedRest('comp', k))} en compuestos, ${formatClock(recommendedRest('iso', k))} en aislamiento`}
            selected={experience === k}
            onPress={() => update('experience', k)}
          />
        ))}
      </View>

      <SectionLabel>Meta semanal</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], flexWrap: 'wrap' }}>
        {[2, 3, 4, 5, 6].map((n) => (
          <Chip key={n} label={`${n} días`} selected={settings.weeklyGoal === n} onPress={() => update('weekly_goal', String(n))} />
        ))}
      </View>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        Cada semana que la cumplas suma a tu racha.
      </Txt>

      <SectionLabel>Registrar pesas en</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        {(['kg', 'lb'] as Unit[]).map((u) => (
          <View key={u} style={{ flex: 1 }}>
            <Option title={u === 'kg' ? 'Kilos' : 'Libras'} selected={unit === u} onPress={() => update('unit', u)} />
          </View>
        ))}
      </View>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        Solo para las pesas. Tu peso corporal siempre se registra en kilos.
      </Txt>

      <SectionLabel>Barra y discos</SectionLabel>
      <Row onPress={() => router.push('/gimnasio')} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">Barra y discos</Txt>
          <Txt variant="caption">
            Barra de {formatNumber(gym.bar, 2)} {gym.unit} · {gym.plates.length} tipos de disco
          </Txt>
        </View>
        <Icon name="right" color={colors.inkMuted} />
      </Row>

      <SectionLabel>Registro</SectionLabel>
      <Row>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">Registrar RIR</Txt>
          <Txt variant="caption">Repeticiones que te quedaron en reserva (0 = al fallo)</Txt>
        </View>
        <Switch
          value={trackRir}
          onValueChange={(v) => update('track_rir', v ? '1' : '0')}
          trackColor={{ true: colors.brasa, false: colors.acero }}
          accessibilityLabel="Registrar RIR"
        />
      </Row>

      <SectionLabel>Series de aproximación</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        {WARMUP_OPTIONS.map((o) => (
          <Option key={o.mode} title={o.title} detail={o.detail} selected={settings.warmupMode === o.mode} onPress={() => update('warmup_mode', o.mode)} />
        ))}
      </View>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        Son para llegar listo al peso de trabajo. No cuentan para récords ni volumen. Si tu entrenador fijó otra cosa en un ejercicio, eso manda.
      </Txt>

      <SectionLabel>Fin del descanso</SectionLabel>
      <Row>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">Campanita</Txt>
          <Txt variant="caption">Suena aunque el celular esté en silencio y solo baja el volumen de tu música</Txt>
        </View>
        <Switch
          value={settings.restSound}
          onValueChange={(v) => update('rest_sound', v ? '1' : '0')}
          trackColor={{ true: colors.brasa, false: colors.acero }}
          accessibilityLabel="Sonar campanita al terminar el descanso"
        />
      </Row>
      <Row>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">Vibrar</Txt>
          <Txt variant="caption">Dos vibraciones cortas</Txt>
        </View>
        <Switch
          value={settings.restVibrate}
          onValueChange={(v) => update('rest_vibrate', v ? '1' : '0')}
          trackColor={{ true: colors.brasa, false: colors.acero }}
          accessibilityLabel="Vibrar al terminar el descanso"
        />
      </Row>
      <View style={{ paddingHorizontal: spacing[4] }}>
        <Button title="Probar" variant="ghost" icon="bell" onPress={preview} style={{ alignSelf: 'flex-start' }} />
      </View>

      <SectionLabel>Recordatorio de medidas y fotos</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        {[4, 8, 12].map((w) => (
          <Chip key={w} label={`Cada ${w} semanas`} selected={settings.reevalWeeks === w} onPress={() => update('reeval_weeks', String(w))} />
        ))}
      </View>

      <SectionLabel>Respaldo</SectionLabel>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
        Guarda tus entrenos, rutinas y medidas en un archivo (en Drive, WhatsApp o tu correo) para no perderlos si cambias de celular. Las fotos no se incluyen.
      </Txt>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        <Button title="Exportar" icon="download" loading={busy === 'export'} onPress={exportar} style={{ flex: 1 }} />
        <Button title="Importar" icon="upload" loading={busy === 'import'} onPress={importar} style={{ flex: 1 }} />
      </View>

      <SectionLabel>Este celular</SectionLabel>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
        {sync.session
          ? 'Cierra tu sesión y deja el celular como recién instalado. Tus datos siguen en tu cuenta.'
          : 'Borra todo lo de este celular y vuelve a la bienvenida, como recién instalada.'}
      </Txt>
      <View style={{ paddingHorizontal: spacing[4] }}>
        <Button
          title="Borrar todo y empezar de cero"
          variant="ghost"
          icon="trash"
          onPress={() =>
            ask(
              '¿Empezar de cero?',
              sync.session
                ? sync.status.pending > 0
                  ? `Hay ${sync.status.pending} cambios que todavía no subieron a la nube (sin conexión). Si sigues, se pierden. Lo demás queda en tu cuenta.`
                  : 'Se cierra tu sesión y este celular queda limpio. Todo sigue en tu cuenta: para recuperarlo, inicia sesión con "Ya tengo cuenta".'
                : 'Se borra todo lo de este celular: entrenos, rutinas, medidas, fotos, logros y ajustes. No se puede deshacer. Si quieres conservarlo, primero crea una cuenta (se sube a la nube) o exporta un respaldo.',
              'Borrar todo',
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

      <SectionLabel>Acerca de</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        <Txt variant="caption">
          Fierro · fase 4. Funciona sin señal; {sync.session ? 'se sincroniza con tu cuenta cuando hay internet.' : 'sin cuenta, todo se guarda solo en este teléfono.'}
        </Txt>
        <Txt variant="caption">Imágenes de ejercicios: {MEDIA_ATTRIBUTION}, solo para pruebas.</Txt>
      </View>
    </TabScreen>
  );
}
