import { useState } from 'react';
import { View } from 'react-native';

import { ask, notify } from '@/lib/ask';
import { addDays, addMonths, bogotaDay, dayText, isActive, weekdayText, type StaffAccess } from '@/lib/nutrition';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, spacing } from '@/theme';
import { Field } from './field';
import { MiniStepper } from './mini-stepper';
import { Sheet } from './sheet';
import { Button, Chip, Txt } from './ui';

const MONTHS = [1, 2, 3];

/** El entrenador activa, renueva o quita la alimentación. La app no cobra: solo guarda hasta cuándo. */
export function AccessSheet({ visible, onClose, member, first, access, onDone }: { visible: boolean; onClose: () => void; member: string; first: string; access: StaffAccess; onDone: (a: StaffAccess) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={isActive(access) ? 'Renovar alimentación' : 'Activar alimentación'}>
      {visible ? <Body member={member} first={first} access={access} onDone={onDone} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Body({ member, first, access, onDone, onClose }: { member: string; first: string; access: StaffAccess; onDone: (a: StaffAccess) => void; onClose: () => void }) {
  const today = bogotaDay();
  const active = isActive(access, today);
  // Si todavía está activa, los meses se suman a lo que le queda.
  const from = active ? access.until! : today;
  const [months, setMonths] = useState(1);
  const [extra, setExtra] = useState(0);
  const [note, setNote] = useState(access.note ?? '');
  const [busy, setBusy] = useState(false);
  const until = addDays(addMonths(from, months), extra);

  async function save(enabled: boolean) {
    setBusy(true);
    try {
      onDone(await cloud.rpc<StaffAccess>('trainer_set_nutrition_access', { p_member: member, p_enabled: enabled, p_until: enabled ? until : null, p_note: note }));
      onClose();
    } catch (e) {
      const text = friendlyError(e);
      notify('No se pudo guardar', text.includes('conexión') ? 'Necesitas internet para esto.' : text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ paddingHorizontal: spacing[4], gap: spacing[4], paddingBottom: spacing[2] }}>
      <View style={{ gap: spacing[2] }}>
        <Txt variant="bodyStrong">{active ? `Ahora va hasta el ${dayText(access.until!, today)}. ¿Cuánto más?` : '¿Por cuánto tiempo?'}</Txt>
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          {MONTHS.map((m) => (
            <Chip key={m} raised label={m === 1 ? '1 mes' : `${m} meses`} selected={months === m && extra === 0} onPress={() => { setMonths(m); setExtra(0); }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
          <View style={{ flex: 1 }}>
            <Txt variant="caption">Activa hasta el</Txt>
            <Txt variant="subtitulo">{dayText(until, today)}</Txt>
            <Txt variant="caption">{weekdayText(until)}</Txt>
          </View>
          <MiniStepper label="Días" hideLabel value={extra} min={-90} max={90} onChange={(v) => { if (addDays(addMonths(from, months), v) >= today) setExtra(v); }} format={(v) => (v === 0 ? 'día' : v > 0 ? `+${v}` : `−${-v}`)} />
        </View>
      </View>
      <Field label="Nota para ti" hint={`${first} no la ve`} placeholder="Ej: pagó el 3 de enero" value={note} onChangeText={setNote} maxLength={300} style={{ backgroundColor: colors.acero }} />
      <Button title={active ? 'Renovar' : 'Activar'} variant="primary" loading={busy} onPress={() => save(true)} />
      {active ? (
        <Button
          title="Quitarle el acceso"
          variant="ghost"
          onPress={() => ask(`¿Quitarle la alimentación a ${first}?`, 'Deja de verla hoy mismo. Sus registros no se borran: vuelven si la activas otra vez.', 'Quitar', () => save(false), { destructive: true })}
        />
      ) : null}
    </View>
  );
}
