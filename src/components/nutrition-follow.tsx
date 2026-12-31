import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { getFood } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { addDays, bogotaDay, dayText, goalTitle, mismatch, slotName, thousands, weekdayText, weightTrend, type NutritionPlan } from '@/lib/nutrition';
import { coachDays, FEELINGS, followUp, logText, photoTimes, readLogs, type CoachDay } from '@/lib/nutrition-day';
import { formatNumber } from '@/lib/units';
import type { CloudCheckin, CloudLog, MemberNutrition } from '@/nutrition/member';
import { colors, spacing } from '@/theme';
import { LineChart } from './line-chart';
import { MealPhoto } from './meal-photo';
import { Button, Card, Divider, Icon, SectionLabel, Txt } from './ui';

type Log = ReturnType<typeof readLogs<CloudLog>>[number];

/** Cómo va un miembro con su plan. Primero la respuesta (¿está cumpliendo?), después el plan (`children`) y el detalle. */
export function NutritionFollow({ d, plan, first, children }: { d: MemberNutrition; plan: NutritionPlan; first: string; children?: ReactNode }) {
  const today = bogotaDay();
  const logs: Log[] = readLogs<CloudLog>(d.logs);
  const f = followUp(plan, d.since ?? today, logs, d.days ?? [], today);
  const weights = d.weights ?? [];
  const odd = mismatch({ goal: plan.goal, meals: plan.meals.length, days21: f.days21, points21: f.points21, weights }, today);
  const trend = weightTrend(weights, today);
  const asked = d.access.photo_mode === 'required' ? (d.access.photo_slots ?? []) : [];
  const askedSince = d.access.updated_at ? bogotaDay(Date.parse(d.access.updated_at)) : today;

  return (
    <>
      <SectionLabel>Cómo va</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }}>
        {f.pct7 == null ? (
          <Txt>Empezó hoy. Mañana ya ves aquí cuánto cumple.</Txt>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
              <Txt variant="numero" style={{ fontSize: 48, lineHeight: 50 }}>{f.pct7} %</Txt>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong" style={{ color: tone(f.pct7) }}>{f.pct7 >= 80 ? 'Va muy bien' : f.pct7 >= 60 ? 'Va a medias' : 'Le está costando'}</Txt>
                <Txt variant="caption">de las comidas, {f.days < 7 ? (f.days === 1 ? 'ayer' : `en ${f.days} días`) : 'en 7 días'}</Txt>
              </View>
            </View>
            {f.days > 7 && f.pct28 != null ? <Fact name={f.days >= 28 ? 'En 28 días' : `En ${f.days} días`} value={`${f.pct28} %`} /> : null}
            {plan.water_ml && f.water != null ? <Fact name="Agua al día" value={`${formatNumber(f.water / 1000, 1)} de ${formatNumber(plan.water_ml / 1000, 2)} litros`} /> : null}
            {f.supplements != null ? <Fact name="Suplementos" value={`${f.supplements} %`} /> : null}
          </>
        )}
      </Card>
      {odd ? (
        <Card tone="brasa" style={{ marginHorizontal: spacing[4], marginTop: spacing[2] }}>
          <Txt variant="bodyStrong">Cumple casi todo, pero {odd}</Txt>
          <Txt>Puede que las porciones sean más grandes de lo que registra, o que haya que ajustar las metas. Mírale las fotos y habla con {first}.</Txt>
        </Card>
      ) : null}

      {children}

      <SectionLabel>Peso</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }}>
        {weights.length ? (
          <>
            <Txt>
              {trend ? (Math.abs(trend.delta) < 0.15 ? 'Pesa casi lo mismo que hace' : `${trend.delta < 0 ? 'Bajó' : 'Subió'} ${formatNumber(Math.abs(trend.delta))} kg en`) + ` ${Math.round(trend.days / 7)} semanas. ` : weights.length > 1 ? '' : `Pesa ${formatNumber(weights[0].kg)} kg. `}
              <Txt style={{ color: colors.inkMuted }}>Objetivo: {goalTitle(plan.goal).toLowerCase()}.</Txt>
            </Txt>
            {weights.length > 1 ? <LineChart data={weights.map((w) => ({ t: Date.parse(w.at), y: w.kg }))} height={140} formatY={(v) => formatNumber(v)} seriesLabel="Peso (kg)" /> : null}
          </>
        ) : (
          <Txt style={{ color: colors.inkMuted }}>Todavía no se ha pesado. La app se lo pide los domingos.</Txt>
        )}
      </Card>

      <DayByDay plan={plan} logs={logs} start={f.start} today={today} noPhoto={(l) => asked.includes(l.slot) && l.date >= askedSince && l.status !== 'skip' && !l.photo_path} />
      {d.checkins?.length ? <Checkins list={d.checkins} today={today} /> : null}
    </>
  );
}

const tone = (pct: number) => (pct >= 80 ? colors.bien : pct >= 60 ? colors.casi : colors.lejos);

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing[3] }}>
      <Txt style={{ flex: 1, color: colors.inkMuted }}>{name}</Txt>
      <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{value}</Txt>
    </View>
  );
}

const dayTitle = (date: string, today: string) => (date === today ? 'Hoy' : date === addDays(today, -1) ? 'Ayer' : `${weekdayText(date)} ${dayText(date, today)}`);

function DayByDay({ plan, logs, start, today, noPhoto }: { plan: NutritionPlan; logs: Log[]; start: string; today: string; noPhoto: (l: Log) => boolean }) {
  const [shown, setShown] = useState(3);
  const days = coachDays(plan.meals, logs, start, today, 28);
  return (
    <>
      <SectionLabel>Día por día</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        {days.slice(0, shown).map((d) => <Day key={d.date} d={d} title={dayTitle(d.date, today)} isToday={d.date === today} noPhoto={noPhoto} />)}
        {days.length > shown ? <Button title="Ver más días" onPress={() => setShown(shown + 7)} /> : null}
      </View>
    </>
  );
}

function Day({ d, title, isToday, noPhoto }: { d: CoachDay<Log>; title: string; isToday: boolean; noPhoto: (l: Log) => boolean }) {
  const v = useCatalogVersion();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <Txt variant="subtitulo" style={{ flex: 1 }}>{title}</Txt>
        <Txt style={{ color: colors.inkMuted }}>{d.kept} de {d.total} comidas</Txt>
      </View>
      {isToday && !d.rows.length ? <Txt style={{ color: colors.inkMuted }}>Todavía no ha registrado nada hoy.</Txt> : null}
      {d.rows.map((r, i) => {
        const l = r.log;
        const says = l ? logText(r.meal, l, (id) => getFood(id, v)?.name, false) : 'Sin registrar';
        const other = l?.status === 'swap' && l.option == null;
        const good = !!l && l.status !== 'skip';
        const times = l ? photoTimes(l.taken_at, l.photo_received_at) : '';
        return (
          <View key={r.slot} style={{ gap: spacing[3] }}>
            {i ? <Divider /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
              <Icon name={good ? (other ? 'swap' : 'check') : l ? 'close' : 'minus'} size={18} color={good && !other ? colors.bien : good ? colors.casi : colors.inkMuted} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{slotName(r.slot)}{good && l.kcal ? <Txt style={{ color: colors.inkMuted }}> · {thousands(l.kcal)} cal</Txt> : null}</Txt>
                <Txt style={{ color: colors.inkMuted }}>{says}</Txt>
                {l && noPhoto(l) ? <Txt variant="caption" style={{ color: colors.casi }}>Sin foto</Txt> : null}
                {l?.photo_path && times ? <Txt variant="caption">{times}</Txt> : null}
              </View>
              {l?.photo_path ? <MealPhoto path={l.photo_path} title={slotName(r.slot)} detail={[title, times].filter(Boolean).join(' · ')} size={64} /> : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function Checkins({ list, today }: { list: CloudCheckin[]; today: string }) {
  return (
    <>
      <SectionLabel>Lo que te contó cada semana</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }}>
        {list.slice(0, 6).map((c, i) => (
          <View key={c.week} style={{ gap: spacing[3] }}>
            {i ? <Divider /> : null}
            <View style={{ gap: 2 }}>
              <Txt variant="bodyStrong">{c.feeling ? FEELINGS[c.feeling - 1] : 'Sin respuesta'}{c.weight_kg ? ` · ${formatNumber(c.weight_kg)} kg` : ''}</Txt>
              {c.note ? <Txt>{c.note}</Txt> : null}
              <Txt variant="caption">Semana del {dayText(c.week, today)}</Txt>
            </View>
          </View>
        ))}
      </Card>
    </>
  );
}
