import json, os, re, shutil, sys
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(os.path.join(src, 'data/exercises.json'), encoding='utf-8'))
ES = {
 '0025':'Press de banca con barra','0043':'Sentadilla con barra','0032':'Peso muerto con barra','0085':'Peso muerto rumano con barra',
 '0027':'Remo inclinado con barra','0652':'Dominadas','1326':'Dominadas supinas','0198':'Jalón al pecho en polea','0739':'Prensa 45°',
 '0426':'Press militar de pie con mancuernas','0405':'Press de hombro sentado con mancuernas','0314':'Press inclinado con mancuernas',
 '0047':'Press inclinado con barra','0289':'Press de banca con mancuernas','0334':'Elevaciones laterales con mancuernas','0031':'Curl con barra',
 '0447':'Curl con barra Z','0313':'Curl martillo con mancuernas','0201':'Extensión de tríceps en polea','0200':'Extensión de tríceps en polea con cuerda',
 '0194':'Extensión de tríceps sobre la cabeza con cuerda','0060':'Rompecráneos con barra','0599':'Curl femoral sentado','0586':'Curl femoral acostado',
 '0585':'Extensión de cuádriceps','0594':'Pantorrilla sentado en máquina','0605':'Pantorrilla de pie en máquina','0861':'Remo sentado en polea',
 '0293':'Remo inclinado con mancuernas','0308':'Aperturas con mancuernas','2292':'Pájaros con mancuernas','1409':'Puente de glúteo con barra',
 '0336':'Zancadas con mancuernas','1760':'Sentadilla goblet','1459':'Peso muerto rumano con mancuernas','0472':'Elevación de piernas colgado',
 '0175':'Crunch en polea de rodillas','0577':'Press de pecho en máquina','0770':'Sentadilla en Smith','0587':'Press militar en máquina',
 '0574':'Remo en máquina','1457':'Press militar de pie con barra','0091':'Press militar sentado con barra','0241':'Extensión de tríceps en polea (barra V)',
}
BODY = {'upper arms':'Brazos','upper legs':'Piernas','back':'Espalda','waist':'Abdomen','chest':'Pecho','shoulders':'Hombros','lower legs':'Pantorrillas','lower arms':'Antebrazos','cardio':'Cardio','neck':'Cuello'}
EQUIP = {'body weight':'Peso corporal','dumbbell':'Mancuernas','cable':'Polea','barbell':'Barra','leverage machine':'Máquina','band':'Banda','smith machine':'Smith','kettlebell':'Pesa rusa','weighted':'Con lastre','stability ball':'Balón de estabilidad','ez barbell':'Barra Z','assisted':'Asistido','sled machine':'Prensa','medicine ball':'Balón medicinal','rope':'Cuerda','roller':'Rodillo','resistance band':'Banda','bosu ball':'Bosu','olympic barbell':'Barra olímpica','wheel roller':'Rueda abdominal','upper body ergometer':'Ergómetro','skierg machine':'SkiErg','hammer':'Martillo','stationary bike':'Bicicleta estática','tire':'Llanta','trap bar':'Barra hexagonal','elliptical machine':'Elíptica','stepmill machine':'Escaladora'}
TARGET = {'abs':'Abdominales','pectorals':'Pectorales','biceps':'Bíceps','glutes':'Glúteos','delts':'Deltoides','triceps':'Tríceps','upper back':'Espalda alta','lats':'Dorsales','calves':'Pantorrillas','quads':'Cuádriceps','forearms':'Antebrazos','cardiovascular system':'Cardio','hamstrings':'Isquiotibiales','spine':'Lumbares','traps':'Trapecios','adductors':'Aductores','serratus anterior':'Serrato','abductors':'Abductores','levator scapulae':'Elevador de la escápula'}
BARBELLISH = {'barbell','ez barbell','olympic barbell','trap bar','smith machine'}
ISO = re.compile(r'calf|curl|extension|raise|fly|flye|crunch|kickback|shrug|twist|rotation|plank|stretch|wrist|crossover')
COMP = re.compile(r'squat|deadlift|press|row|pull-?up|pull up|chin-?up|dip|lunge|clean|snatch|thrust|push-?up|pulldown|step-?up|split|good morning')
def kind(x):
    n = x['name'].lower()
    if x['body_part'] == 'cardio': return 'cardio'
    if ISO.search(n) and not re.search(r'leg press|bench press', n): return 'iso'
    return 'comp' if COMP.search(n) else 'iso'
os.makedirs(os.path.join(out, 'assets/exercises'), exist_ok=True)
rows, thumbs = [], []
for x in sorted(d, key=lambda r: r['id']):
    name = x['name'].replace('в°', '°')
    media = os.path.splitext(os.path.basename(x['gif_url']))[0]
    rows.append({
        'id': x['id'], 'name': ES.get(x['id'], name[:1].upper() + name[1:]), 'nameEn': name,
        'bodyPart': BODY.get(x['body_part'], x['body_part']), 'target': TARGET.get(x['target'], x['target']),
        'equipment': EQUIP.get(x['equipment'], x['equipment']), 'barbell': x['equipment'] in BARBELLISH,
        'kind': kind(x), 'steps': x['instruction_steps']['es'], 'media': media,
    })
    shutil.copyfile(os.path.join(src, x['image']), os.path.join(out, 'assets/exercises', x['id'] + '.jpg'))
    thumbs.append(f"  '{x['id']}': require('@/assets/exercises/{x['id']}.jpg'),")
os.makedirs(os.path.join(out, 'src/data'), exist_ok=True)
json.dump(rows, open(os.path.join(out, 'src/data/exercises.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
open(os.path.join(out, 'src/data/thumbs.ts'), 'w').write(
 '// Generado por scripts/build_exercises.py — no editar a mano.\n// Imágenes © Gym visual — https://gymvisual.com/ (solo para pruebas personales).\n'
 'export const THUMBS: Record<string, number> = {\n' + '\n'.join(thumbs) + '\n};\n')
import collections
print(len(rows), collections.Counter(r['kind'] for r in rows), 'translated', sum(r['id'] in ES for r in rows))
for i in ['0025','0739','0334','0031','0652','0198','0586','0605']: print(i, next(r for r in rows if r['id']==i)['kind'], next(r for r in rows if r['id']==i)['name'])
