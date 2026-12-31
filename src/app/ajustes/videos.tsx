import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { Button, Divider, Empty, ExerciseThumb, Row, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { getHiddenMedia } from '@/db/repo';
import { hideMedia } from '@/gym/catalog';
import { useCatalogVersion } from '@/gym/version';
import { useLoad } from '@/state/settings';
import { colors, column, radius, spacing } from '@/theme';

/** Los videos que la persona ocultó, para recuperarlos sin buscar ejercicio por ejercicio. */
export default function VideosOcultos() {
  const db = useSQLiteContext();
  const v = useCatalogVersion();
  const { data, reload } = useLoad(() => getHiddenMedia(db), [db]);
  if (!data) return null;
  if (!data.length) {
    return <Empty title="No hay videos ocultos" detail="Si un video te estorba, ocúltalo desde las opciones (⋯) del ejercicio. Aquí lo recuperas." />;
  }
  return (
    <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[3] }}>
      <Txt style={{ color: colors.inkMuted }}>Solo tú los tienes ocultos. Los demás los siguen viendo.</Txt>
      <View style={{ backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        {data.map((id, i) => {
          const name = getExercise(id, v)?.name ?? 'Ejercicio';
          return (
            <View key={id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <ExerciseThumb id={id} size={44} />
                <Txt variant="bodyStrong" style={{ flex: 1 }}>{name}</Txt>
                <Button
                  title="Mostrar"
                  accessibilityLabel={`Mostrar el video de ${name}`}
                  style={{ backgroundColor: colors.acero }}
                  onPress={async () => {
                    await hideMedia(db, id, false);
                    reload();
                  }}
                />
              </Row>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
