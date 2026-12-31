import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, Card, Divider, ExerciseThumb, SectionLabel, Txt } from '@/components/ui';
import { addTemplate, createRoutine } from '@/db/repo';
import { TEMPLATES, type Template } from '@/lib/templates';
import { colors, column, radius, spacing } from '@/theme';

/** Crear una rutina: desde cero (lo principal) o una ya lista que se ajusta después. */
export default function NuevaRutina() {
  const db = useSQLiteContext();
  const [busy, setBusy] = useState<string | null>(null);

  async function desdeCero() {
    setBusy('cero');
    const id = await createRoutine(db, 'Nueva rutina');
    router.replace({ pathname: '/rutina/[id]', params: { id, nueva: '1' } });
  }

  async function lista(t: Template) {
    setBusy(t.key);
    await addTemplate(db, t);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: spacing[8] * 2 }}>
      <View style={{ padding: spacing[4] }}>
        <Card>
          <Txt variant="subtitulo">Armar la mía</Txt>
          <Txt style={{ color: colors.inkMuted }}>Escoges los ejercicios, las series y las repeticiones.</Txt>
          <Button title="Empezar desde cero" variant="primary" icon="plus" loading={busy === 'cero'} disabled={!!busy} onPress={desdeCero} />
        </Card>
      </View>

      <SectionLabel style={{ paddingTop: spacing[2] }}>O agrega una ya lista</SectionLabel>
      {TEMPLATES.map((t, i) => (
        <View key={t.key}>
          {i > 0 ? <Divider /> : null}
          <View style={{ padding: spacing[4], gap: spacing[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{t.title}</Txt>
                <Txt variant="caption">{t.detail}</Txt>
              </View>
              <Button title="Agregar" loading={busy === t.key} disabled={!!busy} onPress={() => lista(t)} accessibilityLabel={`Agregar ${t.title}`} />
            </View>
            <View style={{ flexDirection: 'row', gap: spacing[1] }}>
              {t.routines
                .flatMap((r) => r.exercises.slice(0, Math.ceil(6 / t.routines.length)))
                .slice(0, 6)
                .map((e, k) => (
                  <View key={e.id + k} style={{ borderRadius: radius.md }}>
                    <ExerciseThumb id={e.id} size={40} />
                  </View>
                ))}
            </View>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
