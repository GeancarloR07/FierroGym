import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { getFood } from '@/data/foods';
import { clearMeal, getCheckin, getDay, listLogs, logPlanned, saveDay, trainedOn } from '@/db/nutrition';
import { useCatalogVersion } from '@/gym/version';
import { addDays, bogotaDay, dayText, portionText, slotName, sortMeals, thousands, timeText, totalsOf, weekdayText, type NutritionPlan, type PhotoMode, type PlanMeal, type Slot } from '@/lib/nutrition';
import { bogotaMinutes, checkinWeek, currentMeal, dayProgress, goalsFor, logText, photoFor, photoTimes, proteinStreak, weekOf, type DayProgress, type DayRow, type MealLog, type WeekDay } from '@/lib/nutrition-day';
import { formatNumber } from '@/lib/units';
import { dropMealPhoto } from '@/nutrition/photo';
import { refreshMealReminders } from '@/nutrition/reminders';
import { useNutrition } from '@/nutrition/state';
import { useLoad } from '@/state/settings';
import { colors, radius, spacing, TOUCH } from '@/theme';
import { MealPhoto, PhotoViewer } from './meal-photo';
import { Ring } from './ring';
import { TabScreen } from './screen';
import { afterClose, Sheet } from './sheet';
import { Button, Card, Chip, Divider, Icon, IconButton, LinkRow, Row, SectionLabel, Tap, Txt } from './ui';

/** Se puede corregir hasta una semana atrás; más allá uno ya no se acuerda. */
const MAX_BACK = 6;
const LETTERS = ['A', 'B', 'C'];

/** El día de comidas: cómo va, la comida que toca y, debajo, lo demás. `children` va al final. */
export function FoodDay({ plan, children }: { plan: NutritionPlan; children?: React.ReactNode }) {
  const db = useSQLiteContext();
  const today = bogotaDay();
  const [back, setBack] = useState(0);
  const date = addDays(today, -back);
  const [open, setOpen] = useState<Slot | null>(null);
  const [menu, setMenu] = useState<MealLog | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [photo, setPhoto] = useState<MealLog | null>(null);
  const { access } = useNutrition();
  const week = checkinWeek(today, bogotaDay(Date.parse(plan.created_at)));
  const { data, reload } = useLoad(async () => {
    refreshMealReminders(db);
    const [logs, day, trained, checkin] = await Promise.all([listLogs(db, addDays(today, -90), today), getDay(db, date), trainedOn(db, date), week ? getCheckin(db, week) : null]);
    return { date, logs, day, trained, checkin: !!checkin };
  }, [db, date, today, week]);

  // Pico y final: cuando se cierra el día (con un botón o con la foto), la app lo celebra una vez.
  const complete = data?.date === date ? dayProgress(plan.meals, data.logs.filter((l) => l.date === date)).complete : null;
  const seen = useRef<{ date: string; complete: boolean } | null>(null);
  useEffect(() => {
    if (complete == null) return;
    if (date === today && complete && seen.current?.date === date && !seen.current.complete) {
      setCelebrate(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    seen.current = { date, complete };
  }, [complete, date, today]);

  const title = back === 0 ? 'Hoy' : back === 1 ? 'Ayer' : weekdayText(date);
  const right = (
    <View style={{ flexDirection: 'row' }}>
      {back < MAX_BACK ? <IconButton name="left" label="Día anterior" onPress={() => { setBack(back + 1); setOpen(null); setCelebrate(false); }} /> : null}
      {back > 0 ? <IconButton name="right" label="Día siguiente" onPress={() => { setBack(back - 1); setOpen(null); }} /> : null}
    </View>
  );
  if (!data || data.date !== date) return <TabScreen title={title} eyebrow={dayText(date, today)} right={right}>{null}</TabScreen>;

  const meals = sortMeals(plan.meals);
  const logs = data.logs.filter((l) => l.date === date);
  const goals = goalsFor(plan, data.trained);
  const p = dayProgress(meals, logs);
  const now = currentMeal(meals, logs, back === 0 ? bogotaMinutes() : null);
  const expanded = open && !logs.some((l) => l.slot === open) ? open : now;
  const protein: Record<string, number> = {};
  for (const l of data.logs) if (l.status !== 'skip') protein[l.date] = (protein[l.date] ?? 0) + (l.protein_g ?? 0);
  const streak = proteinStreak(protein, Math.min(plan.protein_g, plan.rest_day?.protein_g ?? plan.protein_g), today);

  async function register(meal: PlanMeal, status: 'ok' | 'skip', option: number) {
    await logPlanned(db, date, meal, status, option, getFood);
    setOpen(null);
    await reload();
    refreshMealReminders(db);
  }
  async function undo(l: MealLog) {
    await clearMeal(db, l.date, l.slot);
    if (l.photo_path) dropMealPhoto(l.photo_path);
    setOpen(l.slot);
    await reload();
    refreshMealReminders(db);
  }
  async function setDay(d: DayRow) {
    await saveDay(db, date, d);
    await reload();
  }

  return (
    <TabScreen title={title} eyebrow={dayText(date, today)} right={right}>
      {p.complete ? <DayDone p={p} streak={back === 0 ? streak : 0} animate={celebrate} /> : null}
      <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[4] }} accessible accessibilityLabel={`Comidas: ${p.kept} de ${p.total}. Proteína: ${Math.round(p.protein)} de ${goals.protein_g} gramos. Calorías: ${thousands(p.kcal)} de ${thousands(goals.kcal)}`}>
          <Ring value={p.points / Math.max(1, p.total)}>
            <Txt variant="numero" style={{ fontSize: 30, lineHeight: 32 }}>{p.kept}/{p.total}</Txt>
            <Txt variant="caption">comidas</Txt>
          </Ring>
          <View style={{ flex: 1, gap: spacing[3] }}>
            <Bar label="Proteína" value={p.protein} goal={goals.protein_g} unit=" g" />
            <Bar label="Calorías" value={p.kcal} goal={goals.kcal} unit="" />
          </View>
        </View>
        {plan.rest_day && back === 0 ? <Txt variant="caption">{data.trained ? 'Hoy entrenaste: van las metas de día de entreno.' : `Si entrenas hoy, sube a ${thousands(plan.kcal)} calorías.`}</Txt> : null}
        {plan.water_ml ? <Water ml={data.day.water_ml} goal={plan.water_ml} onChange={(water_ml) => setDay({ ...data.day, water_ml })} /> : null}
      </Card>

      <View style={{ gap: spacing[2], paddingHorizontal: spacing[4] }}>
        {meals.map((m) => {
          const log = logs.find((l) => l.slot === m.slot);
          if (log) return <LoggedMeal key={m.slot} meal={m} log={log} onPress={() => setMenu(log)} />;
          if (m.slot === expanded) {
            return (
              <OpenMeal key={`${date}-${m.slot}`} meal={m} photo={photoFor(access, m.slot, back === 0)} onLog={(s, o) => register(m, s, o)}
                onPhoto={(o) => { setOpen(null); router.push({ pathname: '/nutricion/foto', params: { date, slot: m.slot, option: String(o) } }); }}
                onSwap={(o) => router.push({ pathname: '/nutricion/cambio', params: { date, slot: m.slot, option: String(o) } })} />
            );
          }
          return <PendingMeal key={m.slot} meal={m} onPress={() => setOpen(m.slot)} />;
        })}
      </View>

      {week && !data.checkin ? (
        <Card style={{ margin: spacing[4], marginBottom: 0 }}>
          <Txt variant="subtitulo">¿Cómo te fue esta semana?</Txt>
          <Txt>Cuéntale a tu entrenador en 20 segundos. Con eso te ajusta el plan.</Txt>
          <Button title="Contarle" style={{ backgroundColor: colors.acero }} onPress={() => router.push({ pathname: '/nutricion/semana', params: { week } })} />
        </Card>
      ) : null}

      {plan.supplements.length ? (
        <>
          <SectionLabel>Suplementos</SectionLabel>
          <View style={styles.group}>
            {plan.supplements.map((s, i) => {
              const on = data.day.supplements.includes(s.id);
              return (
                <View key={s.id}>
                  {i ? <Divider /> : null}
                  <Row accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={s.name}
                    onPress={() => setDay({ ...data.day, supplements: on ? data.day.supplements.filter((x) => x !== s.id) : [...data.day.supplements, s.id] })}>
                    <View style={[styles.box, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}>{on ? <Icon name="check" size={16} color={colors.carbon} /> : null}</View>
                    <View style={{ flex: 1 }}>
                      <Txt variant="bodyStrong">{s.name}{s.dose ? ` · ${s.dose}` : ''}</Txt>
                      {s.when ? <Txt variant="caption">{s.when}</Txt> : null}
                    </View>
                  </Row>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      <SectionLabel>Tu semana</SectionLabel>
      <FoodWeek days={weekOf(meals, data.logs, today)} today={today} streak={streak} />
      {children}

      <Sheet visible={!!menu} onClose={() => setMenu(null)} title={menu ? slotName(menu.slot) : ''}>
        {menu ? (
          <>
            {menu.photo_path ? <LinkRow icon="camera" title="Ver la foto" onPress={() => { const l = menu; setMenu(null); afterClose(() => setPhoto(l)); }} /> : null}
            {menu.status !== 'skip' && photoFor(access, menu.slot, menu.date === today) !== 'off' ? (
              <LinkRow icon="camera" title={menu.photo_path ? 'Tomar otra foto' : 'Agregarle foto'} onPress={() => { const l = menu; setMenu(null); afterClose(() => router.push({ pathname: '/nutricion/foto', params: { date: l.date, slot: l.slot, attach: '1' } })); }} />
            ) : null}
            <LinkRow icon="undo" title="Deshacer" detail="Vuelve a quedar pendiente" onPress={() => { const l = menu; setMenu(null); undo(l); }} />
            <LinkRow icon="swap" title={menu.status === 'skip' ? 'Sí comí algo' : 'Corregir lo que comí'} onPress={() => { const l = menu; setMenu(null); afterClose(() => router.push({ pathname: '/nutricion/cambio', params: { date: l.date, slot: l.slot, option: String(l.option ?? 0) } })); }} />
          </>
        ) : null}
      </Sheet>
      {photo?.photo_path ? <PhotoViewer path={photo.photo_path} title={slotName(photo.slot)} detail={photoTimes(photo.taken_at, null)} visible onClose={() => setPhoto(null)} /> : null}
    </TabScreen>
  );
}

function Bar({ label, value, goal, unit }: { label: string; value: number; goal: number; unit: string }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Txt variant="caption">{label}</Txt>
        <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{thousands(value)}<Txt variant="caption"> de {thousands(goal)}{unit}</Txt></Txt>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.acero, overflow: 'hidden' }}>
        <View style={{ height: 6, width: `${Math.min(100, Math.round((value / Math.max(1, goal)) * 100))}%`, backgroundColor: colors.ink }} />
      </View>
    </View>
  );
}

function Water({ ml, goal, onChange }: { ml: number; goal: number; onChange: (ml: number) => void }) {
  const l = (n: number) => formatNumber(n / 1000, 2);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
      <Icon name="water" color={ml >= goal ? colors.brasa : colors.inkMuted} />
      <Txt style={{ flex: 1 }}>{l(ml)} <Txt style={{ color: colors.inkMuted }}>de {l(goal)} litros</Txt></Txt>
      {ml > 0 ? <IconButton name="minus" label="Quitar un vaso de agua" onPress={() => onChange(Math.max(0, ml - 250))} /> : null}
      <Tap onPress={() => onChange(ml + 250)} style={styles.water} pressedStyle={{ opacity: 0.6, transform: [{ scale: 0.95 }] }} accessibilityRole="button" accessibilityLabel="Agregar un vaso de agua, 250 mililitros">
        <Txt variant="bodyStrong">+ 1 vaso</Txt>
      </Tap>
    </View>
  );
}

/** La comida que toca: qué comer y tres salidas. El único botón naranja de la pantalla. Si el entrenador pide foto, el naranja es la cámara. */
function OpenMeal({ meal, photo, onLog, onPhoto, onSwap }: { meal: PlanMeal; photo: PhotoMode; onLog: (s: 'ok' | 'skip', option: number) => Promise<void>; onPhoto: (option: number) => void; onSwap: (option: number) => void }) {
  const v = useCatalogVersion();
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const foods = meal.options[at]?.foods ?? [];
  const t = totalsOf(foods, (id) => getFood(id, v));
  const go = async (s: 'ok' | 'skip') => {
    setBusy(true);
    await onLog(s, at);
    setBusy(false);
  };
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing[2] }}>
        <Txt variant="subtitulo" style={{ flex: 1 }}>{slotName(meal.slot)}</Txt>
        <Txt style={{ color: colors.inkMuted }}>{meal.time ? `${timeText(meal.time)} · ` : ''}{thousands(t.kcal)} cal</Txt>
      </View>
      {meal.options.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          {meal.options.map((_, i) => <Chip key={i} raised label={`Opción ${LETTERS[i]}`} selected={i === at} onPress={() => setAt(i)} />)}
        </View>
      ) : null}
      <View style={{ gap: spacing[2] }}>
        {foods.map((x, i) => (
          <View key={`${x.id}-${i}`}>
            <Txt variant="bodyStrong">{getFood(x.id, v)?.name ?? 'Alimento'}</Txt>
            <Txt variant="caption">{portionText(x)}</Txt>
          </View>
        ))}
      </View>
      {meal.note ? <Txt style={{ color: colors.inkMuted }}>{meal.note}</Txt> : null}
      {photo === 'required' ? (
        <Button title="Tomar foto" icon="camera" variant="primary" disabled={busy} onPress={() => onPhoto(at)} accessibilityLabel={`Tomar la foto de ${slotName(meal.slot).toLowerCase()} y marcarla cumplida`} />
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          <Button title="Cumplí" icon="check" variant="primary" style={{ flex: 1 }} disabled={busy} onPress={() => go('ok')} accessibilityLabel={`Cumplí ${slotName(meal.slot).toLowerCase()}`} />
          {photo === 'optional' ? <IconButton name="camera" label={`Cumplí ${slotName(meal.slot).toLowerCase()}, con foto`} style={{ backgroundColor: colors.acero, borderRadius: radius.md, width: TOUCH, height: TOUCH }} onPress={() => onPhoto(at)} /> : null}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: spacing[2] }}>
        <Button title="Cambié" icon="swap" style={{ flex: 1, backgroundColor: colors.acero }} onPress={() => onSwap(at)} />
        <Button title="No comí" icon="close" disabled={busy} style={{ flex: 1, backgroundColor: colors.acero }} onPress={() => go('skip')} />
      </View>
      {photo === 'required' ? <Button title="Cumplí, pero sin foto" variant="ghost" disabled={busy} onPress={() => go('ok')} /> : null}
    </Card>
  );
}

function PendingMeal({ meal, onPress }: { meal: PlanMeal; onPress: () => void }) {
  const v = useCatalogVersion();
  return (
    <Tap onPress={onPress} style={styles.meal} pressedStyle={{ backgroundColor: colors.acero }} accessibilityRole="button" accessibilityLabel={`${slotName(meal.slot)}, pendiente. Abrir`}>
      <View style={styles.dot} />
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong">{slotName(meal.slot)}{meal.time ? <Txt style={{ color: colors.inkMuted }}> · {timeText(meal.time)}</Txt> : null}</Txt>
        <Txt variant="caption" numberOfLines={1}>{meal.options[0]?.foods.map((f) => getFood(f.id, v)?.name).filter(Boolean).join(', ')}</Txt>
      </View>
      <Icon name="down" color={colors.inkMuted} />
    </Tap>
  );
}

function LoggedMeal({ meal, log, onPress }: { meal: PlanMeal; log: MealLog; onPress: () => void }) {
  const v = useCatalogVersion();
  const skip = log.status === 'skip';
  const says = logText(meal, log, (id) => getFood(id, v)?.name, true);
  return (
    <View style={styles.logged}>
      <Tap onPress={onPress} style={[styles.meal, { flex: 1 }]} pressedStyle={{ backgroundColor: colors.acero }} accessibilityRole="button" accessibilityLabel={`${slotName(log.slot)}. ${says}. Corregir`}>
        <View style={[styles.dot, { borderWidth: 0, backgroundColor: skip ? colors.acero : colors.brasa }]}>
          <Icon name={skip ? 'close' : log.status === 'swap' && log.option == null ? 'swap' : 'check'} size={16} color={skip ? colors.inkMuted : colors.onBrasa} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong" style={skip ? { color: colors.inkMuted } : undefined}>{slotName(log.slot)}</Txt>
          <Txt variant="caption" numberOfLines={2}>{says}</Txt>
        </View>
        {skip ? null : <Txt style={{ color: colors.inkMuted, fontVariant: ['tabular-nums'] }}>{thousands(log.kcal ?? 0)} cal</Txt>}
      </Tap>
      {log.photo_path ? <MealPhoto path={log.photo_path} title={slotName(log.slot)} detail={photoTimes(log.taken_at, null)} size={48} /> : null}
    </View>
  );
}

function DayDone({ p, streak, animate }: { p: DayProgress; streak: number; animate: boolean }) {
  const card = (
    <Card tone="brasa" style={{ marginHorizontal: spacing[4], marginBottom: spacing[3], flexDirection: 'row', alignItems: 'center' }}>
      <Icon name={p.good ? 'flame' : 'check'} size={32} color={colors.brasa} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="subtitulo">{p.good ? '¡Día cumplido!' : 'Día registrado'}</Txt>
        <Txt>
          {p.good
            ? `${p.kept === p.total ? 'Todas las comidas' : `${p.kept} de ${p.total} comidas`} y ${Math.round(p.protein)} g de proteína.${streak > 1 ? ` Van ${streak} días seguidos llegando a la proteína.` : ''}`
            : 'Anotarlo todo también cuenta: así tu entrenador te ajusta el plan. Mañana sigue.'}
        </Txt>
      </View>
    </Card>
  );
  return animate ? <Animated.View entering={ZoomIn.springify().damping(14)}>{card}</Animated.View> : card;
}

function FoodWeek({ days, today, streak }: { days: WeekDay[]; today: string; streak: number }) {
  const good = days.filter((d) => d.good).length;
  const passed = days.filter((d) => !d.future).length;
  const sunday = days[6].date === today;
  return (
    <Card style={{ marginHorizontal: spacing[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 2 }}>
          {sunday ? <Txt variant="label">Así te fue esta semana</Txt> : null}
          <Txt variant="subtitulo">Cumpliste {good} de {passed} {passed === 1 ? 'día' : 'días'}</Txt>
        </View>
        {streak > 0 ? (
          <View style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={`Racha: ${streak} días llegando a la proteína`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="flame" size={20} color={colors.brasa} />
              <Txt variant="numero" style={{ fontSize: 32, lineHeight: 34 }}>{streak}</Txt>
            </View>
            <Txt variant="caption">{streak === 1 ? 'día' : 'días'} de proteína</Txt>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: spacing[1] }} accessible accessibilityLabel={`Cumpliste ${good} días esta semana`}>
        {days.map((d, i) => (
          <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ height: 8, alignSelf: 'stretch', borderRadius: radius.sm, backgroundColor: d.good ? colors.brasa : d.logged ? colors.brasaTenue : colors.acero }} />
            <Txt variant="caption" style={{ color: d.date === today ? colors.ink : colors.inkMuted }}>{'LMMJVSD'[i]}</Txt>
          </View>
        ))}
      </View>
      <Txt variant="caption">{sunday ? sundayText(good) : 'Un día cuenta con 3 de cada 4 comidas. No tiene que ser perfecto.'}</Txt>
    </Card>
  );
}
const sundayText = (good: number) => (good >= 6 ? 'Semana redonda. Así se ven los cambios.' : good >= 4 ? 'Más días bien que mal: vas por buen camino.' : 'Semana difícil. Escoge una sola comida para cumplir todos los días y arranca por ahí.');

const styles = StyleSheet.create({
  group: { marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' },
  box: { width: 26, height: 26, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inkMuted, alignItems: 'center', justifyContent: 'center' },
  meal: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 64, paddingHorizontal: spacing[4], paddingVertical: spacing[2], borderRadius: radius.lg, backgroundColor: colors.yunque, overflow: 'hidden' },
  logged: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, backgroundColor: colors.yunque, overflow: 'hidden', paddingRight: spacing[2] },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.acero, alignItems: 'center', justifyContent: 'center' },
  water: { minHeight: TOUCH - 4, paddingHorizontal: spacing[4], borderRadius: radius.md, backgroundColor: colors.acero, alignItems: 'center', justifyContent: 'center' },
});
