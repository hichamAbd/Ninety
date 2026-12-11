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
  appleSleep: { label: 'Apple Support, Use Sleep on iPhone', url: 'https://support.apple.com/108906' },
  appleSchedule: { label: 'iPhone User Guide, Change sleep schedules', url: 'https://support.apple.com/guide/iphone/iph304a683a0/ios' },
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
    body: () => [
      'Short is best. In a lab study, a 10-minute nap made people more alert straight away, while a 5-minute one did little.',
      'Waking after about 20 minutes, before deep sleep, or after a full cycle means less grogginess. Waking in between, in deep sleep, can leave you foggy for a while.',
      'If you sleep at night, nap between noon and 3 pm. Later naps can push tonight’s sleep back.',
      'The times below include 5 minutes to fall asleep. Set a timer on your phone.',
    ],
    sources: [SRC.napTen, SRC.inertia, SRC.napWhen],
  },
  alarm: {
    title: 'Put these times on your iPhone',
    body: () => [
      'Ninety can’t ring an alarm: a web app has no access to your phone’s alarms. Your iPhone’s own Sleep schedule can do it, with a gentle reminder before bed.',
    ],
    sources: [SRC.appleSleep, SRC.appleSchedule],
  },
};
