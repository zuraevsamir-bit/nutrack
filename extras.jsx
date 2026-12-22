import { useState } from 'react';
import { supabase } from './supabase';

const pick = lang => (ru,en) => lang === 'ru' ? ru : en;

export function authErrorText(message,lang) {
  const known = [
    [/invalid login credentials/i,'Неверная почта или пароль.'],
    [/email not confirmed/i,'Сначала подтверди почту по ссылке из письма.'],
    [/already registered/i,'Такая почта уже зарегистрирована.'],
    [/rate limit|security purposes/i,'Слишком много попыток. Подожди немного и попробуй снова.'],
    [/should be different/i,'Новый пароль должен отличаться от старого.'],
    [/validate email|invalid.*email|email.*invalid/i,'Проверь адрес электронной почты.'],
    [/failed to fetch|network/i,'Нет соединения. Проверь интернет.']
  ];
  const found = lang === 'ru' && known.find(([pattern])=>pattern.test(message));
  return found ? found[1] : message;
}

export function ForgotPassword({lang,email}) {
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const tr = pick(lang);

  async function send() {
    if (!email) { setNote(tr('Сначала введи почту в поле выше.','Enter your email above first.')); return; }
    setBusy(true);
    const redirectTo = window.location.origin + import.meta.env.BASE_URL;
    const {error} = await supabase.auth.resetPasswordForEmail(email,{redirectTo});
    setBusy(false);
    setNote(error ? authErrorText(error.message,lang)
      : tr('Если такая почта зарегистрирована, мы отправили на неё ссылку. Проверь и папку «Спам».','If this email is registered, we sent it a link. Check your spam folder too.'));
  }

  return <div style={{marginTop:'12px'}}>
    <button type="button" className="ghost" disabled={busy} onClick={send}>{tr('Забыли пароль?','Forgot password?')}</button>
    {note && <p className="muted" role="status">{note}</p>}
  </div>;
}

export function NewPassword({lang,onDone}) {
  const [password,setPassword] = useState('');
  const [note,setNote] = useState('');
  const [busy,setBusy] = useState(false);
  const tr = pick(lang);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const {error} = await supabase.auth.updateUser({password});
    setBusy(false);
    if (error) { setNote(authErrorText(error.message,lang)); return; }
    onDone(tr('Пароль изменён.','Password changed.'));
  }

  return <section className="panel auth">
    <h2>{tr('Новый пароль','New password')}</h2>
    <form onSubmit={save}>
      <label>{tr('Минимум 6 символов','At least 6 characters')}
        <input type="password" autoComplete="new-password" minLength={6} required value={password} onChange={e=>setPassword(e.target.value)} />
      </label>
      <button disabled={busy || password.length < 6}>{tr('Сохранить пароль','Save password')}</button>
    </form>
    {note && <p className="muted" role="status">{note}</p>}
  </section>;
}

export function WaterGoal({lang,total,goal,onChange}) {
  const [draft,setDraft] = useState('');
  const tr = pick(lang);
  const target = Number(goal) || 2000;
  const percent = Math.min(100,Math.round(total/target*100));
  const value = Number(draft);

  return <div style={{margin:'12px 0'}}>
    <div style={{display:'flex',justifyContent:'space-between',fontSize:'13px',marginBottom:'6px'}}>
      <b>{tr('Цель на день','Daily goal')}: {target} {tr('мл','ml')}</b><span>{percent}%</span>
    </div>
    <div style={{height:'8px',borderRadius:'99px',background:'rgba(255,255,255,.09)',overflow:'hidden'}}>
      <div style={{height:'100%',width:percent+'%',background:'#a3f36b',transition:'width .25s'}} />
    </div>
    <details style={{marginTop:'8px'}}>
      <summary style={{cursor:'pointer'}}>{tr('Изменить цель','Change goal')}</summary>
      <label>{tr('Миллилитры, от 500 до 5000','Millilitres, 500 to 5000')}
        <input type="number" min="500" max="5000" step="50" value={draft} placeholder={String(target)} onChange={e=>setDraft(e.target.value)} />
      </label>
      <button type="button" className="secondary" disabled={!(value >= 500 && value <= 5000)} onClick={()=>{onChange(Math.round(value));setDraft('');}}>{tr('Сохранить','Save')}</button>
    </details>
  </div>;
}

export function WeightChart({lang,measurements}) {
  const tr = pick(lang);
  const points = measurements
    .filter(item=>item.date && Number(item.weight) > 0)
    .map(item=>({date:item.date,weight:Number(item.weight),id:item.id}))
    .sort((a,b)=>a.date.localeCompare(b.date) || a.id-b.id);
  if (points.length < 2) return <p className="muted">{tr('График веса появится после двух замеров.','The weight chart appears after two measurements.')}</p>;

  const weights = points.map(p=>p.weight);
  const min = Math.min(...weights), max = Math.max(...weights);
  const time = date => new Date(date+'T12:00:00').getTime();
  const first = time(points[0].date), span = time(points[points.length-1].date) - first;
  const x = (p,i) => 10 + 300 * (span ? (time(p.date)-first)/span : i/(points.length-1));
  const y = w => max === min ? 60 : 105 - 90*(w-min)/(max-min);

  return <figure style={{margin:'14px 0'}}>
    <figcaption className="muted">{tr('Вес, кг','Weight, kg')}: {weights[0]} → {weights[weights.length-1]} (min {min}, max {max})</figcaption>
    <svg viewBox="0 0 320 120" style={{width:'100%',height:'auto'}} role="img" aria-label={tr('График веса','Weight chart')}>
      <polyline fill="none" stroke="#a3f36b" strokeWidth="2.5" points={points.map((p,i)=>x(p,i)+','+y(p.weight)).join(' ')} />
      {points.map((p,i)=><circle key={p.id} cx={x(p,i)} cy={y(p.weight)} r="3.5" fill="#a3f36b"><title>{p.date}: {p.weight}</title></circle>)}
    </svg>
    <div className="muted" style={{display:'flex',justifyContent:'space-between',fontSize:'12px'}}><span>{points[0].date}</span><span>{points[points.length-1].date}</span></div>
  </figure>;
}

export function buildCsv(rows,lang) {
  const tr = pick(lang);
  const number = v => v == null ? '' : lang === 'ru' ? String(v).replace('.',',') : String(v);
  const text = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // защита от формул в Excel
    return '"' + s.replace(/"/g,'""') + '"';
  };
  const head = [tr('Дата','Date'),tr('Время','Time'),tr('Продукт','Food'),tr('Граммы','Grams'),tr('Ккал','Kcal'),tr('Белки','Protein'),tr('Углеводы','Carbs'),tr('Жиры','Fat')];
  const pad = n => String(n).padStart(2,'0');
  const lines = rows.map(r=>{
    const d = new Date(r.consumed_at);
    return [`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,`${pad(d.getHours())}:${pad(d.getMinutes())}`,text(r.food_name),
      ...[r.amount_g,r.energy_kcal,r.protein_g,r.carbs_g,r.fat_g].map(number)].join(';');
  });
  return '\uFEFF' + [head.join(';'),...lines].join('\r\n');
}

export function ExportDiary({lang,userId}) {
  const [busy,setBusy] = useState(false);
  const [note,setNote] = useState('');
  const tr = pick(lang);

  async function download() {
    setBusy(true);
    setNote('');
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const {data,error} = await supabase.from('food_entries').select('*').eq('user_id',userId)
        .order('consumed_at',{ascending:true}).order('id').range(from,from+999);
      if (error) { setNote(authErrorText(error.message,lang)); setBusy(false); return; }
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    setBusy(false);
    if (!rows.length) { setNote(tr('Записей пока нет.','No entries yet.')); return; }
    const url = URL.createObjectURL(new Blob([buildCsv(rows,lang)],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jurafit-diary.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <div style={{marginTop:'12px'}}>
    <button type="button" className="secondary" disabled={busy} onClick={download}>{busy ? tr('Готовим файл...','Preparing...') : tr('⬇ Скачать дневник для Excel','⬇ Download diary for Excel')}</button>
    {note && <p className="muted" role="status">{note}</p>}
  </div>;
}
