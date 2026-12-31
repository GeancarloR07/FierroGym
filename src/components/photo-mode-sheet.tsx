import { useState } from 'react';
import { View } from 'react-native';

import { notify } from '@/lib/ask';
import { slotName, SLOTS, type PhotoMode, type Slot, type StaffAccess } from '@/lib/nutrition';
import { cloud, friendlyError } from '@/sync/supabase';
import { spacing } from '@/theme';
import { Sheet } from './sheet';
import { Button, Chip, Option, Txt } from './ui';

export const PHOTO_MODES: { key: PhotoMode; title: string; detail: string }[] = [
  { key: 'off', title: 'No pedir foto', detail: 'Le crees lo que registra' },
  { key: 'optional', title: 'Foto si quiere', detail: 'Tiene la cámara al lado de "Cumplí"' },
  { key: 'required', title: 'Pedirle foto', detail: 'En las comidas que elijas' },
];

/** El entrenador decide si pide fotos de las comidas. */
export function PhotoModeSheet({ visible, onClose, member, access, slots, onDone }: { visible: boolean; onClose: () => void; member: string; access: StaffAccess; slots: Slot[]; onDone: (a: StaffAccess) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Fotos de las comidas">
      {visible ? <Body member={member} access={access} slots={slots.length ? slots : SLOTS.map((s) => s.key)} onDone={onDone} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Body({ member, access, slots, onDone, onClose }: { member: string; access: StaffAccess; slots: Slot[]; onDone: (a: StaffAccess) => void; onClose: () => void }) {
  const [mode, setMode] = useState<PhotoMode>(access.photo_mode ?? 'off');
  const [asked, setAsked] = useState<Slot[]>(() => {
    const now = (access.photo_slots ?? []).filter((s) => slots.includes(s));
    const usual = slots.filter((s) => s === 'almuerzo' || s === 'cena');
    return now.length ? now : usual.length ? usual : slots.slice(0, 1);
  });
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      onDone(await cloud.rpc<StaffAccess>('trainer_set_photo_mode', { p_member: member, p_mode: mode, p_slots: mode === 'required' ? asked : [] }));
      onClose();
    } catch (e) {
      const text = friendlyError(e);
      notify('No se pudo guardar', text.includes('conexión') ? 'Necesitas internet para esto.' : text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ paddingHorizontal: spacing[4], gap: spacing[3], paddingBottom: spacing[2] }}>
      <View style={{ gap: spacing[2] }} accessibilityRole="radiogroup">
        {PHOTO_MODES.map((m) => <Option key={m.key} title={m.title} detail={m.detail} selected={mode === m.key} onPress={() => setMode(m.key)} />)}
      </View>
      {mode === 'required' ? (
        <View style={{ gap: spacing[2] }}>
          <Txt variant="bodyStrong">¿En cuáles?</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
            {slots.map((s) => <Chip key={s} raised label={slotName(s)} selected={asked.includes(s)} onPress={() => setAsked((l) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]))} />)}
          </View>
          <Txt variant="caption">Si un día no puede, la registra sin foto y tú lo ves.</Txt>
        </View>
      ) : null}
      <Txt variant="caption">Las fotos se toman en el momento, solo las ve el equipo del gimnasio y se borran solas a los 30 días.</Txt>
      <Button title="Guardar" variant="primary" loading={busy} disabled={mode === 'required' && !asked.length} onPress={save} />
    </View>
  );
}
