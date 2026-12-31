import { ScrollView, View } from 'react-native';

import { Button, Chip, SectionLabel, SwitchRow, Txt } from '@/components/ui';
import { useRestTimer } from '@/state/rest-timer';
import { useSettings } from '@/state/settings';
import { column, spacing } from '@/theme';

export default function AjustesAvisos() {
  const { settings, update } = useSettings();
  const { preview } = useRestTimer();
  if (!settings) return null;
  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: spacing[8] * 2 }}>
      <SectionLabel style={{ paddingTop: spacing[2] }}>Al terminar el descanso</SectionLabel>
      <SwitchRow
        title="Campanita"
        detail="Suena aunque el celular esté en silencio, y solo baja un momento tu música"
        value={settings.restSound}
        onChange={(v) => update('rest_sound', v ? '1' : '0')}
      />
      <SwitchRow title="Vibrar" detail="Dos vibraciones cortas" value={settings.restVibrate} onChange={(v) => update('rest_vibrate', v ? '1' : '0')} />
      <View style={{ paddingHorizontal: spacing[4] }}>
        <Button title="Probar" icon="bell" onPress={preview} style={{ alignSelf: 'flex-start' }} />
      </View>

      <SectionLabel>Recordarme medidas y fotos</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], flexWrap: 'wrap' }}>
        {[4, 8, 12].map((w) => (
          <Chip key={w} label={`Cada ${w} semanas`} selected={settings.reevalWeeks === w} onPress={() => update('reeval_weeks', String(w))} />
        ))}
      </View>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        Comparar cada tanto es la mejor forma de ver el cambio.
      </Txt>
    </ScrollView>
  );
}
