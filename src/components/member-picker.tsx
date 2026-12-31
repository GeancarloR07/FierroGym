import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';

import { cloud, friendlyError } from '@/sync/supabase';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';
import { Button, Divider, Icon, Row, Txt } from './ui';

type Person = { user_id: string; name: string };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lista de personas del gimnasio con buscador y selección múltiple. */
export function MemberPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    cloud
      .rpc<Person[]>('gym_overview')
      .then((r) => alive && setPeople([...r].sort((a, b) => a.name.localeCompare(b.name, 'es'))))
      .catch((e) => alive && setError(friendlyError(e)));
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (error) {
    return (
      <View style={{ gap: spacing[2] }}>
        <Txt variant="caption">No se pudo cargar la lista de miembros.</Txt>
        <Button title="Reintentar" onPress={() => setAttempt((n) => n + 1)} />
      </View>
    );
  }
  if (!people) return <ActivityIndicator color={colors.brasa} />;
  if (!people.length) return <Txt variant="caption">Todavía no hay miembros en el gimnasio.</Txt>;
  const shown = people.filter((p) => norm(p.name).includes(norm(q.trim())));
  return (
    <View style={{ gap: spacing[2] }}>
      {people.length > 6 ? (
        <TextInput value={q} onChangeText={setQ} placeholder="Buscar por nombre" placeholderTextColor={colors.inkMuted} style={styles.input} autoCorrect={false} accessibilityLabel="Buscar miembro" />
      ) : null}
      <View style={{ backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        {shown.map((p, i) => {
          const on = selected.includes(p.user_id);
          return (
            <View key={p.user_id}>
              {i > 0 ? <Divider /> : null}
              <Row
                onPress={() => onChange(on ? selected.filter((x) => x !== p.user_id) : [...selected, p.user_id])}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={p.name}
                style={{ minHeight: TOUCH + 4 }}>
                <Txt variant="bodyStrong" style={{ flex: 1 }}>{p.name || 'Sin nombre'}</Txt>
                <View style={[styles.check, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}>
                  {on ? <Icon name="check" size={16} color={colors.carbon} /> : null}
                </View>
              </Row>
            </View>
          );
        })}
        {!shown.length ? <Txt variant="caption" style={{ padding: spacing[4] }}>Nadie con ese nombre.</Txt> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: TOUCH, color: colors.ink, backgroundColor: colors.yunque, borderRadius: radius.md, paddingHorizontal: spacing[3], fontFamily: fonts.sans, fontSize: 16 },
  check: { width: 26, height: 26, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inkMuted, alignItems: 'center', justifyContent: 'center' },
});
