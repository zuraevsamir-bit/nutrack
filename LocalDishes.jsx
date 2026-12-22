import { useState } from 'react';

// Примерные значения на 100 г из открытых источников; реальные зависят от рецепта.
export const DISHES = [
  {id:'plov', ru:'Плов', en:'Plov', unitRu:'тарелка', unitEn:'plate', grams:300, per100:[217,6.9,19,12.6]},
  {id:'samsa', ru:'Самса с мясом', en:'Meat samsa', unitRu:'штука', unitEn:'piece', grams:150, per100:[223,8,24,10.5]},
  {id:'manty', ru:'Манты с мясом', en:'Meat manti', unitRu:'штука', unitEn:'piece', grams:95, per100:[185,9.5,22,6.5]},
  {id:'lagman', ru:'Лагман', en:'Lagman', unitRu:'порция', unitEn:'serving', grams:360, per100:[95,5.2,12.6,3.2]},
  {id:'shurpa', ru:'Шурпа из баранины', en:'Lamb shurpa', unitRu:'большая пиала', unitEn:'large bowl', grams:400, per100:[72,4.5,3.4,4.6]},
  {id:'non', ru:'Лепёшка (нон)', en:'Flatbread (non)', unitRu:'целая лепёшка', unitEn:'whole bread', grams:270, per100:[259,8,50,3]},
  {id:'non4', ru:'Лепёшка, четверть', en:'Flatbread, quarter', unitRu:'четверть', unitEn:'quarter', grams:68, per100:[259,8,50,3]}
];

export function dishEntry(dish,grams,lang) {
  const [kcal,protein,carbs,fat] = dish.per100.map(value=>Math.round(value*grams/10)/10);
  return {food_name:lang === 'ru' ? dish.ru : dish.en, amount_g:grams, energy_kcal:kcal, protein_g:protein, carbs_g:carbs, fat_g:fat};
}

export default function LocalDishes({lang,date,busy,onAdd}) {
  const [id,setId] = useState('plov');
  const [count,setCount] = useState('1');
  const [custom,setCustom] = useState('');
  const [meal,setMeal] = useState('lunch');
  const tr = (ru,en) => lang === 'ru' ? ru : en;
  const dish = DISHES.find(item=>item.id === id);
  const grams = custom !== '' ? Number(custom) : Math.round(Number(count)*dish.grams);
  const valid = grams > 0 && grams <= 3000;
  const entry = valid ? dishEntry(dish,grams,lang) : null;

  return <section className="panel">
    <h2>{tr('🍲 Местные блюда','🍲 Local dishes')}</h2>
    <label>{tr('Блюдо','Dish')}
      <select value={id} onChange={e=>{setId(e.target.value);setCount('1');setCustom('');}}>
        {DISHES.map(item=><option key={item.id} value={item.id}>{tr(item.ru,item.en)}</option>)}
      </select>
    </label>
    <div className="fields">
      <label>{tr('Сколько','How many')}: {tr(dish.unitRu,dish.unitEn)} (≈{dish.grams} {tr('г','g')})
        <input type="number" inputMode="decimal" min="0.5" step="0.5" value={count} onChange={e=>{setCount(e.target.value);setCustom('');}} />
      </label>
      <label>{tr('Или точный вес, г','Or exact weight, g')}
        <input type="number" inputMode="decimal" min="1" max="3000" value={custom} placeholder={valid ? String(grams) : ''} onChange={e=>setCustom(e.target.value)} />
      </label>
      <label>{tr('Приём пищи','Meal')}
        <select value={meal} onChange={e=>setMeal(e.target.value)}>
          <option value="breakfast">{tr('Завтрак','Breakfast')}</option>
          <option value="lunch">{tr('Обед','Lunch')}</option>
          <option value="dinner">{tr('Ужин','Dinner')}</option>
          <option value="snack">{tr('Перекус','Snack')}</option>
        </select>
      </label>
    </div>
    {entry && <p><b>{grams} {tr('г','g')} · {Math.round(entry.energy_kcal)} {tr('ккал','kcal')}</b><br/>
      <span className="muted">{tr('Б','P')} {entry.protein_g} · {tr('Ж','F')} {entry.fat_g} · {tr('У','C')} {entry.carbs_g}</span></p>}
    <button type="button" className="secondary" disabled={busy || !valid} onClick={()=>onAdd({...entry,meal_type:meal})}>{tr('Добавить в дневник','Add to diary')} ({date})</button>
    <p className="muted" style={{fontSize:'12px'}}>{tr('Значения примерные: в зависимости от рецепта и масла отличие может быть 30% и больше.','Values are approximate and can differ by 30% or more depending on the recipe.')}</p>
  </section>;
}
