import { View } from 'react-native';

import { CARDIO_PICKS } from '@/data/cardio';
import { getExercise } from '@/data/exercises';
import { useCatalogVersion } from '@/gym/version';
import { afterClose, Sheet } from './sheet';
import { Divider, ExerciseThumb, LinkRow, Row, Txt } from './ui';

/** Las máquinas de siempre a un toque; lo demás, en "Otro cardio". */
export function CardioPicker({ visible, onClose, onPick, onOther }: { visible: boolean; onClose: () => void; onPick: (exerciseId: string) => void; onOther: () => void }) {
  const v = useCatalogVersion();
  const leave = (fn: () => void) => {
    onClose();
    afterClose(fn);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="¿Qué cardio?">
      {CARDIO_PICKS.map((id) => {
        const ex = getExercise(id, v);
        return ex ? (
          <View key={id}>
            <Row onPress={() => leave(() => onPick(id))} accessibilityRole="button" accessibilityLabel={ex.name}>
              <ExerciseThumb id={id} size={44} />
              <Txt variant="bodyStrong" style={{ flex: 1 }}>{ex.name}</Txt>
            </Row>
            <Divider />
          </View>
        ) : null;
      })}
      <LinkRow icon="search" title="Otro cardio" onPress={() => leave(onOther)} />
    </Sheet>
  );
}
