// Ninety: the explanations behind each step, with their sources.
// Each `body` is a function of the current plan so the text can show his own times.
// Keep every claim tied to a source in `sources`; plain words, short paragraphs.

import { hm, dur } from './plan.js';

const SRC = {
  regularity: { label: 'Windred et al., Sleep, 2023', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501/' },
  hourApart: { label: 'NPR, A simple sleep hack could improve your health, 2026', url: 'https://www.kpbs.org/news/health/2026/11/30/a-simple-sleep-hack-could-improve-your-health' },
  duration: { label: 'AASM and SRS consensus, 2015', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/' },
  cycles: { label: 'Cajochen et al., Sleep Health, 2024', url: 'https://pubmed.ncbi.nlm.nih.gov/37914631/' },
  stages: { label: 'Sleep Foundation, Stages of sleep', url: 'https://www.sleepfoundation.org/stages-of-sleep' },
  inertia: { label: 'CDC NIOSH, Nap duration', url: 'https://www.cdc.gov/niosh/work-hour-training-for-nurses/longhours/mod7/05.html' },
  coffee: { label: 'Gardiner et al., Sleep Medicine Reviews, 2023', url: 'https://pubmed.ncbi.nlm.nih.gov/36870101/' },
  coffeeDose: { label: 'Dose and timing of caffeine, a trial in Sleep', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11985402/' },
  meal: { label: 'Evening meal timing and sleep quality in young adults', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7215804/' },
  mealFat: { label: 'Timing of nutrients and sodium, and sleep', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10838122/' },
  mealLab: { label: 'Late dinner and sleep architecture, a lab study', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8131073/' },
  light: { label: 'Gooley et al., J Clin Endocrinol Metab, 2011', url: 'https://pubmed.ncbi.nlm.nih.gov/21193540/' },
  dimEvening: { label: 'CDC NIOSH, Using light to wake up earlier', url: 'https://www.cdc.gov/niosh/work-hour-training-for-nurses/longhours/mod8/04.html' },
  morningLight: { label: 'CDC NIOSH, Effects of light on circadian rhythms', url: 'https://www.cdc.gov/niosh/work-hour-training-for-nurses/longhours/mod2/19.html' },
  stimulus: { label: 'AASM, Brief behavioral treatment for insomnia, 2025', url: 'https://aasm.org/wp-content/uploads/2025/11/ProviderFS_BBTI_updated-2025_final.pdf' },
  cbti: { label: 'AASM, CBT for insomnia (patient sheet)', url: 'https://aasm.org/wp-content/uploads/2017/09/PFS_Example.pdf' },
  napTen: { label: 'Brooks and Lack, Sleep, 2006', url: 'https://pubmed.ncbi.nlm.nih.gov/16796222/' },
  napWhen: { label: 'NPR Life Kit, How to take a refreshing nap, 2024', url: 'https://www.npr.org/2024/02/26/1199886001/how-to-take-the-perfect-nap' },
  napEight: { label: 'Sleep Foundation, Napping tips', url: 'https://www.sleepfoundation.org/shift-work-disorder/tips/napping' },
  napIdeal: { label: 'Sleep Foundation, Napping', url: 'https://sleepfoundation.org/sleep-hygiene/napping' },
  napAfterBad: { label: 'Sleep Foundation, How napping works', url: 'https://www.sleepfoundation.org/how-sleep-works/napping' },
  coffeeNap: { label: 'Reyner and Horne, Psychophysiology, 1997', url: 'https://pubmed.ncbi.nlm.nih.gov/9401427/' },
  caffeineAbsorb: { label: 'One cup of coffee and driving, Psychopharmacology, 2012', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3382640/' },
  napInsomnia: { label: 'AASM, Treatments for insomnia (patient guide)', url: 'https://aasm.org/wp-content/uploads/2021/08/Behavioral-and-Psychological-Treatments-for-Insomnia-Patient-Guide.pdf' },
  appleSleep: { label: 'Apple Support, Use Sleep on iPhone', url: 'https://support.apple.com/108906' },
  appleSchedule: { label: 'iPhone User Guide, Change sleep schedules', url: 'https://support.apple.com/guide/iphone/iph304a683a0/ios' },
  watchStudy: { label: 'Accuracy of three wearables for sleep tracking, Sensors, 2024', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11511193/' },
  appleStages: { label: 'Apple, Estimating sleep stages from Apple Watch, 2025', url: 'https://www.apple.com/kr/health/pdf/Estimating_Sleep_Stages_from_Apple_Watch_Oct_2025.pdf' },
  watchSleep: { label: 'Apple Watch User Guide, Track your sleep', url: 'https://support.apple.com/guide/watch/apd830528336/watchos' },
};

export const GUIDE = {
  wake: {
    title: 'Why a fixed wake-up time',
    body: (c) => [
      'The plan starts from when you get up, not from when you go to bed. You can’t decide when you fall asleep, but you can decide when the alarm rings.',
      'Keeping that time steady matters more than it sounds. In a study of 60,977 people who wore a wrist sensor for a week, regular sleep timing predicted the risk of dying over the next years better than how long they slept.',
      'It doesn’t have to be to the minute: researchers in this field suggest staying within about an hour, weekends included.',
      c.gap > 60 ? `Your weekend wake-up is ${dur(c.gap)} away from your weekday one. Bringing them closer is the single change most likely to help.` : 'Your two wake-up times are within an hour of each other. That’s the goal.',
    ],
    sources: [SRC.regularity, SRC.hourApart],
  },
  bed: {
    title: 'Why whole cycles',
    body: (c) => [
      'Sleep runs in cycles: light sleep, then deep sleep, then dream sleep (REM), then round again. Each cycle ends in lighter sleep.',
      'Waking near the end of a cycle, in light sleep, tends to feel less groggy than being pulled out of deep sleep. So Ninety counts back from your wake-up in whole cycles, plus a few minutes to fall asleep.',
      `90 minutes is the classic length of a cycle. A large lab study of over 6,000 cycles found a median of 96 minutes, with the first cycle shorter and real differences between people. Treat the times as a good guide, not a stopwatch. Yours is set to ${c.s.cycleMin} min, which you can change in Settings.`,
      `Adults need 7 hours of sleep or more on a regular basis. 5 cycles gives ${dur(5 * c.s.cycleMin)} asleep, 4 cycles only ${dur(4 * c.s.cycleMin)}.`,
      'How to read the ring: it’s a clock face. Each arc is one cycle, from bedtime to wake-up, and the dotted bit before them is the time to fall asleep. The dot on the outer edge is the time now.',
    ],
    sources: [SRC.cycles, SRC.inertia, SRC.duration, SRC.stages],
  },
  coffee: {
    title: 'Why the last coffee so early',
    body: (c) => [
      'Caffeine lingers in the body for hours after the last sip.',
      'Pooling 24 studies, researchers found caffeine cut sleep by about 45 minutes on average. To avoid losing sleep, they advise finishing a regular coffee at least 8.8 hours before bed.',
      'Dose matters. A later trial found a small 100 mg dose 4 hours before bed did no measurable harm, while a large 400 mg dose disturbed sleep even 12 hours before. People also clear caffeine at very different speeds.',
      `Nine hours is a safe default. Tonight that means ${hm(c.p.coffee)}. If you know you handle coffee well, you can shorten it in Settings.`,
    ],
    sources: [SRC.coffee, SRC.coffeeDose],
  },
  meal: {
    title: 'Why the last big meal',
    body: (c) => [
      'In a study of young adults, eating within 3 hours of bedtime went with waking up more often in the night, though not with taking longer to fall asleep.',
      'Another study linked fatty food in those last 3 hours to more time awake during the night.',
      'The evidence is mixed: in one lab study, moving dinner to an hour before bed didn’t change how people slept. So this is a gentle rule. Finish the main meal by the time shown, and keep anything later small and light.',
      `Tonight: ${hm(c.p.meal)}.`,
    ],
    sources: [SRC.meal, SRC.mealFat, SRC.mealLab],
  },
  dim: {
    title: 'Why lights and screens down',
    body: (c) => [
      'Light tells your body clock it’s still daytime. In the evening, it holds back melatonin, the hormone that makes you sleepy.',
      'In a lab study of 116 people, ordinary room light before bed delayed the start of melatonin in 99% of them and shortened its night by about 90 minutes, compared with dim light.',
      'Screens are light too. From the time shown, use low, warm lamps and turn the phone brightness right down, or put it away.',
      `Tonight: ${hm(c.p.dim)}, ${dur(c.s.dimMin)} before bed. To shift sleep earlier, US health guidance suggests only dim light for about 2 hours before bed.`,
    ],
    sources: [SRC.light, SRC.dimEvening],
  },
  morning: {
    title: 'Why daylight in the morning',
    body: () => [
      'Your body clock is most sensitive to light in the morning and in the evening, with opposite effects.',
      'Bright morning light moves it earlier, so you feel sleepy earlier in the evening and wake more easily. Bright evening light pushes it later.',
      'Get outside or sit by a window soon after you wake: a short walk, a coffee on the balcony, a commute on foot.',
    ],
    sources: [SRC.morningLight],
  },
  cantSleep: {
    title: 'Can’t sleep?',
    body: (c) => [
      'Don’t watch the clock. If it feels like you’ve been lying awake for about 20 minutes, get up.',
      'Go to another room and do something calm in dim light: read a paper book, stretch, listen to something quiet. Go back to bed when you feel sleepy, and repeat if you need to.',
      'This keeps your bed linked with sleeping, not with lying awake. It’s one of the two core parts of the behavioural treatment sleep doctors use for insomnia.',
      `Keep your wake-up time the next morning (${hm(c.p.wake)}), even after a bad night. Sleeping in makes the next night harder.`,
      'If you sleep badly most nights for several weeks, talk to a doctor and ask about CBT-I, the behavioural therapy for insomnia these steps come from.',
    ],
    sources: [SRC.stimulus, SRC.cbti],
  },
  naps: {
    title: 'Naps',
    body: () => [],
    sources: [SRC.napTen, SRC.inertia, SRC.napIdeal, SRC.napWhen, SRC.napEight, SRC.napAfterBad, SRC.coffeeNap, SRC.caffeineAbsorb, SRC.napInsomnia],
  },
  alarm: {
    title: 'Put these times on your iPhone',
    body: () => [
      'Ninety can’t ring an alarm: a web app has no access to your phone’s alarms. Your iPhone’s own Sleep schedule can do it, with a gentle reminder before bed.',
    ],
    sources: [SRC.appleSleep, SRC.appleSchedule],
  },
};

// ---------- the Naps page: advice for the nap picked ----------
// Each item: [tone, title, text]. tone: good, warn, tip or info.
// The Nights page: how far to trust what the Watch recorded.
GUIDE.watch = {
  title: 'How good are the Watch’s stages?',
  body: () => [
    'A sleep lab tells the stages apart from brain waves. The Apple Watch can’t see those: it estimates the stages from how you move and from your heart rate. Its stages are a good guess, not a measurement.',
    'Total sleep is the solid part. In a 2024 study, 29 adults slept in a lab wearing an Apple Watch Series 8: it caught 97% of the time they were asleep, and its total sleep was close to the lab’s.',
    'The stages were rougher. On average the Watch counted about 43 minutes too little deep sleep and 45 minutes too much core sleep (light sleep). REM was close.',
    'So trust the times and the total, and read the stage mix as a rough picture. A short or broken night now and then is normal and says little on its own.',
    'The cycle length on this page is the time from the start of one REM period to the start of the next, since each cycle ends in REM. Cycles vary from night to night and between people, so treat one night’s number as a hint before you change your setting.',
  ],
  sources: [SRC.watchStudy, SRC.appleStages, SRC.cycles, SRC.stages],
};
GUIDE.noSleep = { sources: [SRC.watchSleep] };

export const NAP_ADVICE = {
  timing: (n, p) => ({
    window: ['good', 'Good time for a nap', `Between noon and 3 pm is best if you sleep at night, and this one ends more than 8 hours before tonight’s bedtime (${hm(p.bed)}).`],
    early: ['info', 'Best after lunch', 'Naps work best between noon and 3 pm. After a short night, a nap earlier in the day can still help with daytime sleepiness.'],
    ok: ['info', 'A little late, but fine', `It’s after 3 pm, but the nap ends more than 8 hours before tonight’s bedtime (${hm(p.bed)}).`],
    late: ['warn', 'Too close to bedtime', `Tonight’s bedtime is ${hm(p.bed)}. Experts suggest napping 8 hours or more before bed, so waking by ${hm(n.latest)}. A late nap can make it harder to fall asleep tonight.`],
    night: ['warn', 'Your night has started', `It’s past tonight’s bedtime (${hm(p.bed)}): this would be sleep, not a nap. If you’re lying awake, see Can’t sleep? in the Guide.`],
  }[n.timing]),
  length: (n, s) => ({
    short: n.napMin <= 15
      ? ['good', 'Short and quick', 'In a lab study, a 10-minute nap made people more alert straight away, while a 5-minute one did little.']
      : ['good', 'The classic power nap', 'Short enough to wake before deep sleep, so you’re less likely to feel groggy.'],
    ok: ['good', 'A good length', 'A nap of 20 to 30 minutes should leave you refreshed without falling into deep sleep.'],
    groggy: ['warn', 'You may wake up groggy', 'Sleep gets deeper the longer you nap, reaching deep sleep in about an hour. Waking from it can leave you foggy for a while. 20 minutes or a full cycle is easier.'],
    cycle: ['good', 'A full cycle', `Waking after about one cycle (${s.cycleMin} min) usually means waking from light sleep, so grogginess is milder and passes sooner.`],
    long: ['warn', 'A long nap', 'A nap uses up some of the sleepiness you need at bedtime. Unless you’re making up for a short night, keep it shorter.'],
  }[n.length]),
  coffee: (n, p) => (!n.coffeeFits
    ? ['info', 'Coffee nap', 'A coffee nap pairs a coffee with a short nap of 20 minutes or less. Pick 10 or 20 minutes to try it.']
    : n.coffeeTooLate
      ? ['warn', 'No coffee nap now', `It’s past tonight’s last coffee (${hm(p.coffee)}). A plain nap is fine.`]
      : ['tip', 'Try a coffee nap', 'Drink a coffee just before you lie down. Caffeine takes a while to be absorbed, so it starts working around when you wake. In a driving-simulator study, coffee plus a short nap cut sleepy-driving incidents far more than coffee alone.']),
  whether: () => ['info', 'Should you nap at all?', 'If you sleep badly at night, skip naps: sleep doctors cut back daytime naps in insomnia treatment so you’re sleepier at bedtime. If you sleep well and a nap helps, keep it at the same time each day.'],
};

// ---------- the Today page: what today's list means for tonight ----------
// Advice only: the bedtime doesn't move. Each note: [tone, title, text].
export const COFFEE_SIZE = {
  small: { label: 'Small', hint: 'Espresso, tea or cola' },
  regular: { label: 'Regular', hint: 'A cup of coffee, a can of energy drink' },
  strong: { label: 'Strong', hint: 'A large or double coffee' },
};

export const TODAY_ADVICE = {
  summary: (t, wake) => ({
    empty: null,
    clear: ['good', `Nothing today should get in the way of ${hm(t.plan.bed)}`, `Lights out at ${hm(t.plan.bed)}, up at ${hm(wake)}.`],
    harder: ['warn', 'Tonight may take longer to fall asleep',
      t.nextStart
        ? `Go to bed at ${hm(t.plan.bed)} if you feel sleepy. If you don’t, wait for the next cycle start at ${hm(t.nextStart)} rather than lying awake, and keep ${hm(wake)} tomorrow.`
        : `Go to bed when you feel sleepy rather than lying awake, and keep your wake-up time (${hm(wake)}).`],
    restless: ['warn', 'A late meal may make your night more broken',
      `Keep lights out at ${hm(t.plan.bed)} and ${hm(wake)} tomorrow. A big meal close to bed is linked to waking more often in the night, not to falling asleep later.`],
  }[t.summary]),
  woke: (n, t) => (n.tone === 'warn'
    ? ['warn', `You slept in by ${dur(n.diff)}`, `You’ve been awake for less time than usual, so you may not feel sleepy by ${hm(t.plan.bed)}. Keep tomorrow’s wake-up time anyway: sleeping in again makes the next night harder.`]
    : n.early
      ? ['info', `Up ${dur(-n.diff)} early`, `You may feel sleepy before ${hm(t.plan.bed)}.${t.earlierStart ? ` If you do, ${hm(t.earlierStart)} is the cycle start before it.` : ''} Keep tomorrow’s wake-up time either way.`]
      : ['good', `Up on time (${hm(n.woke)})`, 'A regular wake-up is the best thing you can do for tonight.']),
  coffee: (n) => {
    const size = COFFEE_SIZE[n.size].label.toLowerCase();
    const when = `${hm(n.at)}, ${dur(Math.round(n.hoursBeforeBed * 60))} before bed`;
    const which = n.count > 1 ? `Your latest ${size} coffee` : `A ${size} coffee`;
    if (n.tone === 'good') return ['good', `Coffee at ${hm(n.at)}`, `${which} at ${when}: early enough.`];
    if (n.tone === 'info') {
      return n.size === 'strong'
        ? ['info', `Strong coffee at ${hm(n.at)}`, `${which} at ${when}. A strong dose can still disturb sleep up to about 12 hours later.`]
        : ['info', `Coffee at ${hm(n.at)}`, `${which} at ${when}. Studies suggest about 9 hours for a regular cup, so it may cut a little sleep.`];
    }
    return ['warn', `Coffee at ${hm(n.at)}`, `${which} at ${when}. That’s late enough to make falling asleep harder and cut your sleep.`];
  },
  nap: (n, t) => {
    const what = `Nap at ${hm(n.at)}, ${dur(n.min)}`;
    if (n.timing === 'night') return ['warn', what, 'That was during your night, so it counts as sleep, not a nap.'];
    if (n.timing === 'late') return ['warn', what, `It ended less than 8 hours before ${hm(t.plan.bed)}, so you may feel less sleepy at bedtime.`];
    if (n.length === 'long') return ['warn', what, 'A long nap uses up some of the sleepiness you need at bedtime.'];
    if (n.tone === 'info') return ['info', what, 'A longer nap takes the edge off your sleepiness tonight, but it was early enough.'];
    return ['good', what, 'Short and early: it shouldn’t get in the way of tonight.'];
  },
  meal: (n, t) => {
    const when = `${dur(Math.max(0, Math.round(n.hoursBeforeBed * 60)))} before bed`;
    const which = n.count > 1 ? 'Your latest big meal' : 'A big meal';
    if (n.tone === 'good') return ['good', `Big meal at ${hm(n.at)}`, `${which} ${when}: early enough.`];
    return ['warn', `Big meal at ${hm(n.at)}`, `${which} ${when}. Eating within about 3 hours of bed is linked to waking more often in the night, though not to taking longer to fall asleep. The evidence is mixed, so keep your bedtime (${hm(t.plan.bed)}) and keep anything later light.`];
  },
  sources: [SRC.coffee, SRC.coffeeDose, SRC.napEight, SRC.napWhen, SRC.meal, SRC.mealFat, SRC.mealLab, SRC.stimulus],
};

