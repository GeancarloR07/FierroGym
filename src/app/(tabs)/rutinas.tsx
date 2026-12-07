import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { TabScreen } from '@/components/screen';
import { Badge, Button, Divider, ExerciseThumb, IconButton, Row, SectionLabel, Txt } from '@/components/ui';
import { addTemplate, createRoutine, listRoutines } from '@/db/repo';
import { TEMPLATES } from '@/lib/templates';
import { useLoad } from '@/state/settings';
import { colors, spacing } from '@/theme';

export default function Rutinas() {
  const db = useSQLiteContext();
  const { data: routines, reload } = useLoad(() => listRoutines(db), [db]);
  const [busy, setBusy] = useState<string | null>(null);

  async function nueva() {
    const id = await createRoutine(db, 'Nueva rutina');
    router.push({ pathname: '/rutina/[id]', params: { id, nueva: '1' } });
  }

  async function plantilla(key: string) {
    const t = TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    setBusy(key);
    await addTemplate(db, t);
    await reload();
    setBusy(null);
  }

  return (
    <TabScreen title="Rutinas" right={<IconButton name="plus" label="Nueva rutina" filled onPress={nueva} />}>
      {routines && routines.length > 0 ? (
        routines.map((r, i) => (
          <View key={r.id}>
            {i > 0 ? <Divider /> : null}
            <Row onPress={() => router.push({ pathname: '/rutina/[id]', params: { id: r.id } })}>
              <ExerciseThumb id={r.exerciseIds[0] ?? ''} size={48} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{r.name}</Txt>
                <Txt variant="caption">
                  {r.exerciseCount === 0 ? 'Sin ejercicios' : `${r.exerciseCount} ejercicios`}
                  {r.assignedByName ? ` · de ${r.assignedByName}` : ''}
                </Txt>
              </View>
              {r.assignedByName ? <Badge label="Entrenador" tone="oro" /> : null}
            </Row>
          </View>
        ))
      ) : routines ? (
        <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
          <Txt style={{ color: colors.inkMuted }}>Todavía no hay rutinas. Arma una desde cero o agrega una plantilla y la ajustas a tu gusto.</Txt>
          <Button title="Nueva rutina" variant="primary" icon="plus" onPress={nueva} />
        </View>
      ) : null}

      <SectionLabel>Plantillas</SectionLabel>
      {TEMPLATES.map((t, i) => (
        <View key={t.key}>
          {i > 0 ? <Divider /> : null}
          <Row>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">{t.title}</Txt>
              <Txt variant="caption">
                {t.detail} · {t.routines.map((r) => r.name).join(', ')}
              </Txt>
            </View>
            <Button title="Agregar" loading={busy === t.key} onPress={() => plantilla(t.key)} style={{ minHeight: 40 }} />
          </Row>
        </View>
      ))}
    </TabScreen>
  );
}
