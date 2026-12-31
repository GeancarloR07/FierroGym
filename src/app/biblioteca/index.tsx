import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Button, Chip, Divider, ExerciseThumb, Icon, Row, SwitchRow, Txt } from '@/components/ui';
import { allExercises, baseMedia, currentGym, demoMediaOn, EXERCISES, type Exercise } from '@/data/exercises';
import { syncBase, syncCatalog } from '@/gym/catalog';
import { notify } from '@/lib/ask';
import { useCatalogVersion } from '@/gym/version';
import { notifyRemoteChange } from '@/sync/events';
import { useSync } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

type Filter = 'todos' | 'video' | 'propios' | 'ocultos';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'video', label: 'Con video' },
  { key: 'propios', label: 'Propios' },
  { key: 'ocultos', label: 'Ocultos' },
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Biblioteca del gimnasio (entrenadores y dueño). Aquí se cambia solo lo que el gimnasio quiera:
 * grabar el video de sus máquinas, renombrar, dejar indicaciones, ocultar o crear ejercicios.
 * Lo que no se toque queda como viene.
 */
export default function Biblioteca() {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const sync = useSync();
  const { base: startBase } = useLocalSearchParams<{ base?: string }>();
  // El administrador de Fierro puede cambiar el catálogo base, para todos los gimnasios.
  const [base, setBase] = useState(startBase === '1');
  const onBase = sync.isAdmin && (base || !sync.isStaff);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [version, setVersion] = useState(0);
  const [demo, setDemo] = useState(demoMediaOn());

  const refresh = useCallback(async () => {
    try {
      const gym = await syncCatalog(db, (since) => cloud.rpc('gym_catalog', { p_since: since }));
      const own = await syncBase(db, (since) => cloud.rpc('base_catalog', { p_since: since }));
      if (gym || own) notifyRemoteChange();
    } catch {
      // sin señal: se muestra lo guardado
    }
    setDemo(demoMediaOn(Date.now()));
    setVersion((v) => v + 1);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  // Cualquier cambio de la biblioteca (guardar en el editor, sincronización) rearma la lista.
  const remote = useCatalogVersion();
  useEffect(() => {
    setDemo(demoMediaOn(remote));
    setVersion((v) => v + 1);
  }, [remote]);

  // Primero lo que el gimnasio ya tocó, luego los ejercicios en español, luego el resto (A-Z).
  const all = useMemo(() => {
    const rank = (e: Exercise) => (e.custom || e.video || e.gymNotes || e.hidden ? 0 : !e.nameEn || e.name.toLowerCase() !== e.nameEn.toLowerCase() ? 1 : 2);
    return (onBase ? EXERCISES : allExercises(version))
      .map((e) => ({ e, k: `${rank(e)}${norm(e.name)}` }))
      .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
      .map((x) => x.e);
  }, [version, onBase]);
  const counts = useMemo(
    () => ({ video: all.filter((e) => e.video).length, propios: all.filter((e) => e.custom).length, ocultos: all.filter((e) => e.hidden).length }),
    [all],
  );
  const list = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    const matches = (e: Exercise) => {
      if (!words.length) return true;
      const text = norm(`${e.name} ${e.nameEn} ${e.bodyPart} ${e.equipment} ${e.target}`);
      return words.every((w) => text.includes(w));
    };
    return all.filter((e) => {
      if (onBase) return matches(e);
      if (filter === 'video' && !e.video) return false;
      if (filter === 'propios' && !e.custom) return false;
      if (filter === 'ocultos' && !e.hidden) return false;
      return matches(e);
    });
  }, [all, filter, query, onBase]);

  async function toggleDemo(on: boolean) {
    setDemo(on);
    try {
      await cloud.rpc('gym_set_demo_media', { p_on: on });
      await refresh();
    } catch (e) {
      setDemo(!on);
      notify('No se pudo cambiar', friendlyError(e));
    }
  }

  if (!sync.isStaff && !sync.isAdmin) {
    return <Txt style={{ padding: spacing[6], color: colors.inkMuted }}>Solo para entrenadores y el dueño del gimnasio.</Txt>;
  }

  const searchBox = (
    <View style={styles.search}>
      <Icon name="search" color={colors.inkMuted} />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar: prensa, polea, pecho…"
        placeholderTextColor={colors.inkMuted}
        style={styles.searchInput}
        autoCorrect={false}
        accessibilityLabel="Buscar en la biblioteca"
      />
    </View>
  );
  const adminSwitch =
    sync.isAdmin && sync.isStaff ? (
      <SwitchRow title="Catálogo base (todos los gimnasios)" detail="Solo tú lo ves: eres administrador de Fierro" value={onBase} onChange={setBase} />
    ) : null;

  const header = onBase ? (
    <View style={{ gap: spacing[3], paddingBottom: spacing[2] }}>
      {adminSwitch}
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        <Txt style={{ color: colors.inkMuted }}>
          Lo que cambies aquí se ve en TODOS los gimnasios que no hayan grabado el suyo. {EXERCISES.filter((e) => baseMedia(e.id, version)?.video_path).length} de {EXERCISES.length.toLocaleString('es-CO')} ya tienen video de Fierro.
        </Txt>
        {searchBox}
      </View>
    </View>
  ) : (
    <View style={{ gap: spacing[3], paddingBottom: spacing[2] }}>
      {adminSwitch}
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        <Txt style={{ color: colors.inkMuted }}>
          Lo que cambies aquí lo ven los miembros de {currentGym()?.name ?? 'tu gimnasio'}. Graba solo los ejercicios de tus máquinas: el resto queda como viene.
        </Txt>
        <Txt variant="caption">
          {counts.video} con video propio · {counts.propios} creados aquí · {counts.ocultos} ocultos
        </Txt>
      </View>

      <Row>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">GIF de demostración</Txt>
          <Txt variant="caption">En los ejercicios que todavía no tienen video propio. Son de prueba: apágalos antes de vender.</Txt>
        </View>
        <Switch value={demo} onValueChange={toggleDemo} trackColor={{ true: colors.brasa, false: colors.acero }} accessibilityLabel="Mostrar GIF de demostración" />
      </Row>

      <View style={{ paddingHorizontal: spacing[4] }}>
        <Button title="Crear ejercicio del gimnasio" icon="plus" onPress={() => router.push({ pathname: '/biblioteca/[id]', params: { id: 'nuevo' } })} />
      </View>

      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        {searchBox}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
          {FILTERS.map((f) => (
            <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </View>
      </View>
    </View>
  );

  return (
    <>
    <Stack.Screen options={{ title: onBase ? 'Catálogo base de Fierro' : 'Ejercicios del gimnasio' }} />
    <FlatList
      data={list}
      keyExtractor={(e) => e.id}
      ListHeaderComponent={header}
      ItemSeparatorComponent={Divider}
      contentContainerStyle={{ paddingTop: spacing[2], paddingBottom: insets.bottom + spacing[8] }}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={14}
      windowSize={7}
      ListEmptyComponent={<Txt style={{ padding: spacing[6], color: colors.inkMuted }}>No hay ejercicios con ese filtro.</Txt>}
      renderItem={({ item }) => (onBase ? <BaseItem e={item} version={version} /> : <Item e={item} />)}
    />
    </>
  );
}

function BaseItem({ e, version }: { e: Exercise; version: number }) {
  const m = baseMedia(e.id, version);
  return (
    <Row onPress={() => router.push({ pathname: '/biblioteca/base', params: { id: e.id } })} accessibilityLabel={e.name}>
      <ExerciseThumb id={e.id} size={44} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="bodyStrong" numberOfLines={1}>{e.name}</Txt>
        <Txt variant="caption" numberOfLines={1}>{[e.bodyPart, e.equipment].filter(Boolean).join(' · ')}</Txt>
        {m ? <Badge label={m.media_off ? 'Sin video' : 'Video de Fierro'} tone={m.media_off ? 'muted' : 'oro'} /> : null}
      </View>
      <Icon name="right" color={colors.inkMuted} />
    </Row>
  );
}

function Item({ e }: { e: Exercise }) {
  return (
    <Row onPress={() => router.push({ pathname: '/biblioteca/[id]', params: { id: e.id } })} accessibilityLabel={e.name}>
      <View style={{ opacity: e.hidden ? 0.4 : 1 }}>
        <ExerciseThumb id={e.id} size={44} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="bodyStrong" numberOfLines={1} style={{ color: e.hidden ? colors.inkMuted : colors.ink }}>
          {e.name}
        </Txt>
        <Txt variant="caption" numberOfLines={1}>
          {[e.bodyPart, e.equipment].filter(Boolean).join(' · ')}
        </Txt>
        {e.video || e.custom || e.hidden || e.gymNotes ? (
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {e.video ? <Badge label="Video propio" tone="oro" /> : null}
            {e.custom ? <Badge label="Del gimnasio" /> : null}
            {e.hidden ? <Badge label="Oculto" /> : null}
            {e.gymNotes ? <Badge label="Con indicaciones" /> : null}
          </View>
        ) : null}
      </View>
      <Icon name="right" color={colors.inkMuted} />
    </Row>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    minHeight: TOUCH,
  },
  searchInput: { flex: 1, color: colors.ink, fontFamily: fonts.sans, fontSize: 16, minHeight: TOUCH },
});
