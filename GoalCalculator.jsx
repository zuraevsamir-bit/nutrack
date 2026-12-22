import { useState } from 'react';
import { calculateGoals } from './nutritionCalc';

export default function GoalCalculator({lang,onApply}) {
  const [data,setData] = useState({sex:'female',age:'',height:'',weight:'',activity:'light',goal:'maintain'});
  const [note,setNote] = useState('');
  const tr = (ru,en) => lang === 'ru' ? ru : en;
  const set = key => e => { setData(prev=>({...prev,[key]:e.target.value})); setNote(''); };

  function calculate() {
    const result = calculateGoals(data);
    if (result.error === 'age') {
      setNote(tr('Калькулятор сделан для взрослых. До 18 лет норму лучше обсудить с врачом.','This calculator is for adults. Under 18, please ask a doctor.'));
      return;
    }
    if (result.error) {
      setNote(tr('Проверь возраст, рост (120–230 см) и вес (35–300 кг).','Check age, height (120–230 cm) and weight (35–300 kg).'));
      return;
    }
    const {underweight,limited,...goals} = result;
    onApply(goals);
    setNote((limited ? tr('Расчёт оказался очень низким, поэтому показан минимум. Норму стоит обсудить с врачом. ','The estimate was very low, so the minimum is shown. Please discuss your target with a doctor. ') : '')
      + (underweight ? tr('При таком росте и весе снижать калории не стоит, поэтому посчитана поддерживающая норма. ','At this height and weight a calorie deficit is not advised, so this is a maintenance target. ') : '')
      + tr('Значения подставлены ниже. Нажми «Сохранить цели».','Values are filled in below. Press “Save goals”.'));
  }

  const number = (key,label) => <label>{label}
    <input type="number" inputMode="decimal" value={data[key]} onChange={set(key)} />
  </label>;

  return <div style={{marginBottom:'16px'}}>
    <b>{tr('Рассчитать мою норму','Calculate my targets')}</b>
    <div className="fields" style={{marginTop:'8px'}}>
      <label>{tr('Пол','Sex')}
        <select value={data.sex} onChange={set('sex')}>
          <option value="female">{tr('Женский','Female')}</option>
          <option value="male">{tr('Мужской','Male')}</option>
        </select>
      </label>
      {number('age',tr('Возраст','Age'))}
      {number('height',tr('Рост, см','Height, cm'))}
      {number('weight',tr('Вес, кг','Weight, kg'))}
      <label>{tr('Активность','Activity')}
        <select value={data.activity} onChange={set('activity')}>
          <option value="low">{tr('Сидячая','Sedentary')}</option>
          <option value="light">{tr('Лёгкая, 1–3 тренировки','Light, 1–3 workouts')}</option>
          <option value="medium">{tr('Средняя, 3–5 тренировок','Moderate, 3–5 workouts')}</option>
          <option value="high">{tr('Высокая, 6–7 тренировок','High, 6–7 workouts')}</option>
        </select>
      </label>
      <label>{tr('Цель','Goal')}
        <select value={data.goal} onChange={set('goal')}>
          <option value="lose">{tr('Плавное снижение веса','Gradual weight loss')}</option>
          <option value="maintain">{tr('Поддержание','Maintain')}</option>
          <option value="gain">{tr('Набор массы','Build muscle')}</option>
        </select>
      </label>
    </div>
    <button type="button" className="secondary" onClick={calculate}>{tr('Рассчитать','Calculate')}</button>
    {note && <p className="muted" role="status">{note}</p>}
    <small className="muted">{tr('Это ориентир, а не медицинская рекомендация. При беременности, кормлении грудью или заболеваниях норму подбирает врач.','This is an estimate, not medical advice. If you are pregnant, breastfeeding or have a health condition, ask a doctor.')}</small>
  </div>;
}
