/* Daily Discipline — default data (exercise library, programmes, routines, habits).
   Everything here is a starting point; the user can edit all of it in the app. */
'use strict';

const EXERCISES = {
  // ---- Push ----
  knee_pushup:   { n: 'Knee push-up', u: 'reps', cue: 'Knees on the floor, hips in line with shoulders. Lower chest towards the floor with elbows about 45° from your body, then press up.', hard: 'incline_pushup' },
  incline_pushup:{ n: 'Incline push-up', u: 'reps', cue: 'Hands on a sturdy, non-sliding surface (kitchen worktop, solid table, stair). The higher the surface, the easier. Keep a straight line from head to heels.', easy: 'knee_pushup', hard: 'pushup' },
  pushup:        { n: 'Push-up', u: 'reps', cue: 'Hands just wider than shoulders, body rigid from head to heels. Lower until your chest is a fist above the floor, elbows about 45°, press away fully.', easy: 'incline_pushup', hard: 'decline_pushup', subs: ['incline_pushup', 'close_pushup'] },
  decline_pushup:{ n: 'Decline push-up', u: 'reps', cue: 'Feet on a stable step or sofa seat, hands on the floor. Keep core tight; do not let hips sag.', easy: 'pushup' },
  pike_pushup:   { n: 'Pike push-up', u: 'reps', cue: 'Hips high in an upside-down V. Bend elbows to bring the top of your head towards the floor in front of your hands, then press back up. Builds shoulders.', easy: 'incline_pushup', hard: 'elevated_pike', subs: ['pushup'] },
  elevated_pike: { n: 'Feet-elevated pike push-up', u: 'reps', cue: 'As pike push-up with feet on a stable step. Move slowly and keep the neck neutral.', easy: 'pike_pushup' },
  close_pushup:  { n: 'Close-grip push-up', u: 'reps', cue: 'Hands under shoulders or slightly narrower, elbows tucked close to the ribs. Targets triceps.', easy: 'incline_pushup', hard: 'diamond_pushup', subs: ['pushup'] },
  diamond_pushup:{ n: 'Diamond push-up', u: 'reps', cue: 'Index fingers and thumbs touching under the chest. Elbows stay close.', easy: 'close_pushup' },
  plank:         { n: 'Plank', u: 'sec', cue: 'Forearms under shoulders, squeeze glutes and brace your stomach. Straight line from head to heels; stop when the hips start to drop.', easy: 'knee_plank', hard: 'long_plank' },
  knee_plank:    { n: 'Kneeling plank', u: 'sec', cue: 'Plank on forearms and knees, hips in line.', hard: 'plank' },
  long_plank:    { n: 'Long-lever plank', u: 'sec', cue: 'Elbows slightly in front of shoulders. Harder for the core.', easy: 'plank' },
  // ---- Pull ----
  backpack_row:  { n: 'Backpack row', u: 'reps', load: true, cue: 'Fill a sturdy backpack (books, water bottles). Hinge at the hips with a flat back, hold the bag by its top handle or both straps and pull it to your lower ribs. Check stitching and straps before adding weight.', easy: 'sa_backpack_row', subs: ['sa_backpack_row', 'reverse_snow_angel'] },
  sa_backpack_row:{ n: 'Single-arm backpack row', u: 'reps', each: true, load: true, cue: 'One hand and knee on a stable bed or bench, back flat. Pull the bag towards the hip, pause, lower slowly.', hard: 'backpack_row' },
  reverse_snow_angel:{ n: 'Reverse snow angel', u: 'reps', cue: 'Lie face down, arms by your sides, lift chest and arms slightly. Sweep arms overhead and back in a wide arc without touching the floor.', subs: ['backpack_row'] },
  backpack_curl: { n: 'Backpack bicep curl', u: 'reps', load: true, cue: 'Hold the backpack by the top handle or straps, elbows pinned to your sides. Curl up, lower slowly. No swinging.' },
  pullup:        { n: 'Pull-up (optional)', u: 'reps', optional: true, cue: 'ONLY on a properly installed bar rated for your weight. Never use door frames, ledges or improvised bars. Start from a dead hang, pull chest towards the bar, lower under control.', easy: 'neg_pullup' },
  neg_pullup:    { n: 'Negative pull-up', u: 'reps', cue: 'Same safety rules as pull-ups. Step up to the top position, then lower yourself over 3–5 seconds.', hard: 'pullup' },
  // ---- Core ----
  leg_raise:     { n: 'Lying leg raise', u: 'reps', cue: 'Lie on your back, hands under hips. Keep lower back pressed down, raise straight legs to vertical, lower slowly without touching the floor.', easy: 'bent_leg_raise' },
  bent_leg_raise:{ n: 'Bent-knee leg raise', u: 'reps', cue: 'As leg raise with knees bent at 90°.', hard: 'leg_raise' },
  dead_bug:      { n: 'Dead bug', u: 'reps', each: true, cue: 'On your back, arms up, knees over hips. Lower opposite arm and leg slowly while keeping the lower back flat, return, switch sides.' },
  hollow_hold:   { n: 'Hollow body hold', u: 'sec', cue: 'On your back, lower back pressed into the floor, shoulders and legs lifted. Bend knees or bring arms forward to make it easier.', easy: 'tuck_hollow' },
  tuck_hollow:   { n: 'Tuck hollow hold', u: 'sec', cue: 'Hollow hold with knees tucked towards the chest.', hard: 'hollow_hold' },
  tuck_lsit:     { n: 'Tuck L-sit progression', u: 'sec', cue: 'Sit with hands beside hips (on the floor or two sturdy, equal-height surfaces). Press down, lift hips and tucked feet. Start with feet lightly touching if needed.', easy: 'foot_supported_lsit' },
  foot_supported_lsit:{ n: 'Foot-supported L-sit', u: 'sec', cue: 'Press down to lift hips while heels stay on the floor.', hard: 'tuck_lsit' },
  mountain_climber:{ n: 'Mountain climbers', u: 'sec', cue: 'High plank, drive knees towards your chest alternately at a steady pace. Keep hips level.' },
  // ---- Legs ----
  squat:         { n: 'Bodyweight squat', u: 'reps', cue: 'Feet shoulder-width, toes slightly out. Sit hips back and down, knees track over toes, chest up. Stand fully.', hard: 'backpack_squat', subs: ['reverse_lunge'] },
  backpack_squat:{ n: 'Backpack squat', u: 'reps', load: true, cue: 'Hold a loaded backpack against your chest (goblet style) and squat as normal.', easy: 'squat' },
  bulgarian:     { n: 'Bulgarian split squat', u: 'reps', each: true, cue: 'Rear foot on a stable sofa or bed edge (not a wheeled chair). Lower straight down until the front thigh is about parallel. Hold a wall for balance if needed.', easy: 'split_squat' },
  split_squat:   { n: 'Split squat', u: 'reps', each: true, cue: 'Both feet on the floor in a long stance. Lower the back knee towards the floor.', hard: 'bulgarian' },
  reverse_lunge: { n: 'Reverse lunge', u: 'reps', each: true, cue: 'Step back, lower the back knee towards the floor, push through the front heel to return.', easy: 'split_squat' },
  glute_bridge:  { n: 'Glute bridge', u: 'reps', cue: 'On your back, knees bent, feet flat. Drive through heels to lift hips, squeeze glutes at the top, lower slowly.', hard: 'sl_glute_bridge' },
  sl_glute_bridge:{ n: 'Single-leg glute bridge', u: 'reps', each: true, cue: 'Glute bridge with one leg extended.', easy: 'glute_bridge' },
  calf_raise:    { n: 'Calf raise', u: 'reps', cue: 'Rise onto the balls of your feet, pause, lower slowly. Do it on a step edge for more range, holding a rail.' },
  wall_sit:      { n: 'Wall sit', u: 'sec', cue: 'Back flat against a wall, thighs about parallel to the floor, knees over ankles.' },
  // ---- Gym (for when you join) ----
  bench_press:   { n: 'Bench press', u: 'reps', load: true, gym: true, cue: 'Feet planted, shoulder blades pinched. Lower bar to mid-chest, press up. Use safety arms or a spotter.' },
  db_press:      { n: 'Dumbbell shoulder press', u: 'reps', load: true, gym: true, cue: 'Seated or standing, press dumbbells overhead without arching the lower back.' },
  incline_db:    { n: 'Incline dumbbell press', u: 'reps', load: true, gym: true, cue: 'Bench at 30–45°. Lower dumbbells to upper chest, press up.' },
  lat_pulldown:  { n: 'Lat pulldown', u: 'reps', load: true, gym: true, cue: 'Pull the bar to the upper chest, elbows down and back. Control the return.', subs: ['assisted_pullup'] },
  assisted_pullup:{ n: 'Assisted pull-up (machine/band)', u: 'reps', load: true, gym: true, cue: 'Use the assistance so you can do full-range reps.' },
  seated_row:    { n: 'Seated cable row', u: 'reps', load: true, gym: true, cue: 'Chest up, pull handle to stomach, squeeze shoulder blades.' },
  goblet_squat:  { n: 'Goblet squat', u: 'reps', load: true, gym: true, cue: 'Hold a dumbbell at the chest, squat to depth with an upright torso.' },
  leg_press:     { n: 'Leg press', u: 'reps', load: true, gym: true, cue: 'Feet shoulder-width on the platform. Lower until knees reach about 90°; do not lock knees hard.' },
  rdl:           { n: 'Romanian deadlift (dumbbells)', u: 'reps', load: true, gym: true, cue: 'Soft knees, hinge at the hips with a flat back, lower to mid-shin, drive hips forward.' },
  leg_curl:      { n: 'Leg curl machine', u: 'reps', load: true, gym: true, cue: 'Controlled curl, pause, slow return.' },
  tricep_pushdown:{ n: 'Tricep pushdown', u: 'reps', load: true, gym: true, cue: 'Elbows pinned to your sides, extend fully.' },
  db_curl:       { n: 'Dumbbell curl', u: 'reps', load: true, gym: true, cue: 'Elbows still, no swinging.' },
};

const p = (ex, sets, lo, hi) => ({ ex, sets, lo, hi });

const HOME_TEMPLATES = {
  push: { name: 'Push', items: [p('pushup', 3, 10, 15), p('pike_pushup', 3, 6, 10), p('close_pushup', 3, 8, 12), p('incline_pushup', 2, 12, 15), p('plank', 3, 30, 45)] },
  pull: { name: 'Pull and core', items: [p('backpack_row', 3, 10, 15), p('sa_backpack_row', 3, 10, 10), p('reverse_snow_angel', 3, 12, 15), p('backpack_curl', 3, 10, 15), p('leg_raise', 3, 8, 12), p('dead_bug', 3, 10, 10), p('pullup', 3, 1, 2)] },
  legs: { name: 'Legs', items: [p('squat', 3, 15, 20), p('bulgarian', 3, 8, 8), p('reverse_lunge', 3, 10, 10), p('glute_bridge', 3, 15, 15), p('calf_raise', 3, 20, 20), p('wall_sit', 2, 30, 45)] },
  full: { name: 'Full-body calisthenics', items: [p('pushup', 3, 12, 15), p('backpack_row', 3, 12, 12), p('squat', 3, 15, 15), p('hollow_hold', 3, 20, 30), p('tuck_lsit', 3, 10, 15), p('mountain_climber', 3, 30, 30)] },
  ot:   { name: 'Overtime quick circuit', circuit: true, items: [p('pushup', 3, 10, 10), p('squat', 3, 15, 15), p('backpack_row', 3, 12, 12), p('plank', 3, 30, 30)] },
};

const GYM_TEMPLATES = {
  upperA: { name: 'Upper A', items: [p('bench_press', 3, 6, 10), p('lat_pulldown', 3, 8, 12), p('db_press', 3, 8, 12), p('seated_row', 3, 8, 12), p('tricep_pushdown', 2, 10, 15)] },
  lowerA: { name: 'Lower A', items: [p('goblet_squat', 3, 8, 12), p('rdl', 3, 8, 12), p('bulgarian', 2, 8, 10), p('calf_raise', 3, 12, 20), p('plank', 3, 30, 45)] },
  upperB: { name: 'Upper B', items: [p('incline_db', 3, 8, 12), p('assisted_pullup', 3, 6, 10), p('pushup', 2, 10, 15), p('seated_row', 3, 10, 12), p('db_curl', 2, 10, 15)] },
  lowerB: { name: 'Lower B', items: [p('leg_press', 3, 10, 15), p('leg_curl', 3, 10, 15), p('reverse_lunge', 2, 10, 10), p('hollow_hold', 3, 20, 30)] },
  ot: HOME_TEMPLATES.ot,
};

const RECOVERY = [
  { id: 'walk', n: 'Easy walk, 20–30 min (counts towards steps)' },
  { id: 'catcow', n: 'Cat–cow, 10 slow reps' },
  { id: 'hip', n: 'Hip flexor stretch, 45 s each side' },
  { id: 'tspine', n: 'Thoracic rotations, 8 each side' },
  { id: 'ham', n: 'Hamstring stretch, 45 s each side' },
  { id: 'ankle', n: 'Ankle rocks, 10 each side' },
  { id: 'shoulder', n: 'Shoulder circles and wall slides, 10 reps' },
];

const clone = o => JSON.parse(JSON.stringify(o));

const PROGRAMMES = {
  home: { name: 'Home', templates: clone(HOME_TEMPLATES), week: { 1: 'push', 2: 'pull', 3: 'recovery', 4: 'legs', 5: 'full', 6: 'recovery', 0: 'rest' } },
  gym: { name: 'Gym', templates: clone(GYM_TEMPLATES), week: { 1: 'upperA', 2: 'lowerA', 3: 'recovery', 4: 'upperB', 5: 'lowerB', 6: 'recovery', 0: 'rest' } },
  calisthenics: { name: 'Calisthenics', templates: clone(HOME_TEMPLATES), week: { 1: 'push', 2: 'pull', 3: 'recovery', 4: 'legs', 5: 'full', 6: 'recovery', 0: 'rest' } },
  hybrid: { name: 'Hybrid gym + calisthenics', templates: { ...clone(GYM_TEMPLATES), full: clone(HOME_TEMPLATES.full) }, week: { 1: 'upperA', 2: 'lowerA', 3: 'recovery', 4: 'upperB', 5: 'full', 6: 'recovery', 0: 'rest' } },
};

// Routine items: [id, time, label, category, endTime?]
const r = (id, t, a, cat, end) => (end ? { id, t, a, cat, end } : { id, t, a, cat });
const ROUTINES = {
  standard: { name: 'Standard work day (2pm–10pm)', items: [
    r('wake', '08:30', 'Wake up, hydrate and make bed', 'wake'),
    r('mob', '08:45', 'Morning mobility', 'mobility'),
    r('bfast', '09:00', 'Breakfast', 'meal'),
    r('train', '09:30', 'Workout or active recovery', 'workout', '10:30'),
    r('shower', '10:30', 'Shower and recovery', 'routine'),
    r('proj', '11:00', 'Personal projects and development', 'projects', '12:15'),
    r('lunch', '12:15', 'Lunch and work preparation', 'meal'),
    r('work', '14:00', 'Work', 'work', '22:00'),
    r('dinner', '22:45', 'Dinner and relaxation', 'meal'),
    r('free', '23:30', 'Free time', 'free'),
    r('sleep', '00:30', 'Sleep', 'sleep'),
  ] },
  weekdayOT: { name: 'Weekday overtime (10am–10pm)', items: [
    r('wake', '07:30', 'Wake up', 'wake'),
    r('train', '07:45', 'Optional short workout', 'workout', '08:05'),
    r('bfast', '08:05', 'Shower and breakfast', 'meal'),
    r('prep', '08:45', 'Work preparation and commute', 'routine'),
    r('work', '10:00', 'Work (overtime)', 'work', '22:00'),
    r('dinner', '22:45', 'Dinner and relaxation', 'meal'),
    r('wind', '23:30', 'Sleep preparation', 'routine'),
    r('sleep', '00:00', 'Sleep', 'sleep'),
  ] },
  weekendOT: { name: 'Weekend overtime (6am–4pm) — proposed default', items: [
    r('wake', '05:00', 'Wake up and hydrate', 'wake'),
    r('bfast', '05:15', 'Quick breakfast', 'meal'),
    r('prep', '05:35', 'Commute', 'routine'),
    r('work', '06:00', 'Work (overtime)', 'work', '16:00'),
    r('shower', '16:45', 'Shower and recovery', 'routine'),
    r('lunch', '17:15', 'Late lunch', 'meal'),
    r('train', '18:00', 'Optional walk or mobility', 'workout', '18:30'),
    r('dinner', '19:30', 'Dinner and relaxation', 'meal'),
    r('wind', '21:00', 'Sleep preparation', 'routine'),
    r('sleep', '21:30', 'Sleep', 'sleep'),
  ] },
  weekendOTlong: { name: 'Weekend overtime (6am–6pm) — proposed default', items: [
    r('wake', '05:00', 'Wake up and hydrate', 'wake'),
    r('bfast', '05:15', 'Quick breakfast', 'meal'),
    r('prep', '05:35', 'Commute', 'routine'),
    r('work', '06:00', 'Work (overtime)', 'work', '18:00'),
    r('shower', '18:45', 'Shower and recovery', 'routine'),
    r('dinner', '19:15', 'Dinner and relaxation', 'meal'),
    r('wind', '21:00', 'Sleep preparation', 'routine'),
    r('sleep', '21:30', 'Sleep', 'sleep'),
  ] },
  off: { name: 'Day off — proposed default', items: [
    r('wake', '09:00', 'Wake up, hydrate and make bed', 'wake'),
    r('mob', '09:15', 'Morning mobility', 'mobility'),
    r('bfast', '09:30', 'Breakfast', 'meal'),
    r('train', '10:30', 'Workout or active recovery', 'workout', '11:30'),
    r('shower', '11:30', 'Shower and recovery', 'routine'),
    r('proj', '12:00', 'Personal projects and development', 'projects', '14:00'),
    r('lunch', '14:00', 'Lunch', 'meal'),
    r('free', '15:00', 'Free time / walk', 'free'),
    r('dinner', '18:30', 'Dinner', 'meal'),
    r('prep', '21:00', 'Prepare for tomorrow / weekly planning', 'routine'),
    r('sleep', '23:30', 'Sleep', 'sleep'),
  ] },
};

const SHIFTS = {
  standard: { n: 'Standard shift', routine: 'standard' },
  weekdayOT: { n: 'Weekday overtime', routine: 'weekdayOT', ot: true },
  weekendOT: { n: 'Weekend overtime 6–4', routine: 'weekendOT', ot: true },
  weekendOTlong: { n: 'Weekend overtime 6–6', routine: 'weekendOTlong', ot: true },
  off: { n: 'Day off', routine: 'off' },
  holiday: { n: 'Holiday', routine: 'off' },
};

const HABITS = [
  { id: 'sleep', n: 'Get adequate sleep (7h+)', auto: 'sleep' },
  { id: 'workout', n: 'Complete scheduled workout or recovery', auto: 'workout' },
  { id: 'mobility', n: 'Complete morning mobility' },
  { id: 'protein', n: 'Reach protein target', auto: 'protein' },
  { id: 'kcal', n: 'Stay within calorie target', auto: 'kcal' },
  { id: 'water', n: 'Drink enough water', auto: 'water' },
  { id: 'steps', n: 'Reach daily step target', auto: 'steps' },
  { id: 'projects', n: 'Complete personal project tasks' },
  { id: 'prep', n: 'Prepare for tomorrow' },
];

// Approximate per-portion values (UK supermarket typical; check your packaging).
const QUICK_FOODS = [
  { n: '2 large eggs', kcal: 143, p: 12.6, c: 0.7, f: 9.5 },
  { n: 'Oats 60g (dry)', kcal: 225, p: 7.5, c: 36, f: 4.5 },
  { n: 'Chicken thighs, skinless 200g (raw)', kcal: 300, p: 40, c: 0, f: 15 },
  { n: 'White rice 75g (dry)', kcal: 265, p: 5.3, c: 58, f: 0.6 },
  { n: 'Red lentils 80g (dry)', kcal: 255, p: 19, c: 38, f: 1.5 },
  { n: 'Tinned tuna in water, 1 tin drained (~110g)', kcal: 120, p: 27, c: 0, f: 1 },
  { n: 'Frozen mixed veg 150g', kcal: 75, p: 4, c: 10, f: 1 },
  { n: 'Fat-free Greek-style yoghurt 170g', kcal: 100, p: 17, c: 6.5, f: 0.4 },
];

const DEFAULT_STATE = () => ({
  version: 1,
  settings: {
    appName: 'Daily Discipline',
    theme: 'dark',
    rollover: 4,            // day changes at 4am, so your 12:30am bedtime still counts as "today"
    restSec: 90,
    startDate: null,        // set on first run; first 7 days use 2 sets per exercise
    programme: 'home',
    targets: { kcal: 2500, p: 180, c: 276, f: 75, water: 2500, steps: 9000, sleep: 7 },
    sound: true,
  },
  programmes: clone(PROGRAMMES),
  customExercises: {},
  routines: clone(ROUTINES),
  week: { 1: 'standard', 2: 'standard', 3: 'standard', 4: 'standard', 5: 'standard', 6: 'off', 0: 'off' },
  overrides: {},            // date -> { shift, workout, workStart, workEnd, note }
  sessions: [],             // completed workouts
  active: null,             // in-progress workout
  recovery: {},             // date -> { itemId: true }
  habits: clone(HABITS),
  habitLog: {},             // date -> { habitId: true }
  food: {},                 // date -> [ {id,n,kcal,p,c,f} ]
  meals: [],                // saved reusable meals
  water: {},                // date -> ml
  steps: {},                // date -> number
  sleep: {},                // date -> hours
  weights: [],              // {date, kg}
  measures: [],             // {date, waist, chest, arm, thigh, hips}
  worklog: {},              // date -> { type, start, end, breakMins, hours, paid, reason, note }
  pay: { rate: null, wdOT: 1, weOT: 1, breakMins: 30, contracted: 7.5, leaveHours: 7.5, bankHols: true, holidayDays: 30, holidayYearStart: '04-01', jobStart: null, taxAllowance: 12570, pensionPct: 0, otherMonthly: 0 },
  migrations: {},
  finance: {},               // { url, code, lastSent } — finance sheet link (optional)
  cal: {
    cats: { work: true, workout: true, meals: false, sleep: true, projects: true, routine: false },
    remind: { work: true, workout: true, meals: false, sleep: false, projects: false, routine: false },
    days: 14,
  },
});

// England & Wales bank holidays, from gov.uk/bank-holidays (checked 2026-12-23). Weekday dates only matter.
const BANK_HOLIDAYS = {
  '2026-01-01': "New Year's Day", '2026-04-03': 'Good Friday', '2026-04-06': 'Easter Monday', '2026-05-04': 'Early May bank holiday',
  '2026-05-25': 'Spring bank holiday', '2026-08-31': 'Summer bank holiday', '2026-12-25': 'Christmas Day', '2026-12-28': 'Boxing Day (substitute day)',
  '2027-01-01': "New Year's Day", '2027-03-26': 'Good Friday', '2027-03-29': 'Easter Monday', '2027-05-03': 'Early May bank holiday',
  '2027-05-31': 'Spring bank holiday', '2027-08-30': 'Summer bank holiday', '2027-12-27': 'Christmas Day (substitute day)', '2027-12-28': 'Boxing Day (substitute day)',
  '2028-01-03': "New Year's Day (substitute day)", '2028-04-14': 'Good Friday', '2028-04-17': 'Easter Monday', '2028-05-01': 'Early May bank holiday',
  '2028-05-29': 'Spring bank holiday', '2028-08-28': 'Summer bank holiday', '2028-12-25': 'Christmas Day', '2028-12-26': 'Boxing Day',
};
