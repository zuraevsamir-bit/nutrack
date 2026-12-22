// Ориентировочная норма по формуле Миффлина — Сан-Жеора.
const ACTIVITY = { low:1.2, light:1.375, medium:1.55, high:1.725 };
const GOAL = { lose:0.85, maintain:1, gain:1.1 };
const MIN_KCAL = { female:1200, male:1500 };

export function calculateGoals({sex,age,height,weight,activity,goal}) {
  const a = Number(age), h = Number(height), w = Number(weight);
  if (!MIN_KCAL[sex] || !ACTIVITY[activity] || !GOAL[goal]) return {error:'input'};
  if (!(h >= 120 && h <= 230 && w >= 35 && w <= 300 && a > 0 && a <= 90)) return {error:'input'};
  if (a < 18) return {error:'age'};

  const bmr = 10*w + 6.25*h - 5*a + (sex === 'male' ? 5 : -161);
  const tdee = bmr * ACTIVITY[activity];

  // При недостаточном весе дефицит не считаем.
  const underweight = w / (h/100)**2 < 18.5;
  const appliedGoal = goal === 'lose' && underweight ? 'maintain' : goal;

  let kcal = tdee * GOAL[appliedGoal];
  // Не предлагаем меньше безопасного минимума.
  const limited = kcal < MIN_KCAL[sex];
  kcal = Math.round(Math.max(kcal, MIN_KCAL[sex])/10)*10;

  const proteinShare = appliedGoal === 'maintain' ? 0.2 : 0.25;
  const protein = Math.round(kcal*proteinShare/4);
  const fat = Math.round(kcal*0.3/9);
  const carbs = Math.round((kcal - protein*4 - fat*9)/4);

  return {kcal,protein,carbs,fat,limited,underweight:underweight && goal === 'lose'};
}
