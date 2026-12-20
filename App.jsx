
import { useEffect, useMemo, useState } from 'react';
import { supabase, supabaseConfigured } from './supabase';

const todayDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

const shiftDate = (date, amount) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + amount);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

const copy = {
  ru: {
    tagline:'Твой дневник питания', email:'Электронная почта',
    password:'Пароль', login:'Войти', signup:'Создать аккаунт',
    logout:'Выйти', diary:'Дневник питания', add:'Добавить продукт',
    food:'Название продукта', grams:'Количество, г',
    kcal:'Энергия, ккал', protein:'Белки, г',
    carbs:'Углеводы, г', fat:'Жиры, г',
    save:'Сохранить', loading:'Загрузка…',
    noItems:'За этот день записей пока нет.',
    setup:'Сначала настрой подключение Supabase.',
    saved:'Запись добавлена', delete:'Удалить',
    today:'Сегодня', date:'Выбрать дату',
    previous:'Назад', next:'Вперёд',
    configTitle:'Подключение не настроено',
    total:'Итого за день'
  },
  en: {
    tagline:'Your nutrition journal', email:'Email',
    password:'Password', login:'Sign in', signup:'Create account',
    logout:'Sign out', diary:'Food diary', add:'Add food',
    food:'Food name', grams:'Amount, g',
    kcal:'Energy, kcal', protein:'Protein, g',
    carbs:'Carbs, g', fat:'Fat, g',
    save:'Save', loading:'Loading…',
    noItems:'No entries for this day yet.',
    setup:'Configure Supabase connection first.',
    saved:'Entry added', delete:'Delete',
    today:'Today', date:'Choose date',
    previous:'Previous', next:'Next',
    configTitle:'Connection not configured',
    total:'Daily total'
  }
};

export default function App() {
  const [lang,setLang] = useState('ru');
  const t = copy[lang];
  const [session,setSession] = useState(null);
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [entries,setEntries] = useState([]);
  const [selectedDate,setSelectedDate] = useState(todayDate);
  const [form,setForm] = useState({
    food_name:'', amount_g:'100',
    energy_kcal:'', protein_g:'',
    carbs_g:'', fat_g:''
  });
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:listener} = supabase.auth.onAuthStateChange(
      (_event,next) => setSession(next)
    );
    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadEntries(userId,date) {
    const start = new Date(`${date}T00:00:00`).toISOString();
    const end = new Date(`${shiftDate(date,1)}T00:00:00`).toISOString();

    const {data,error} = await supabase
      .from('food_entries')
      .select('*')
      .eq('user_id',userId)
      .gte('consumed_at',start)
      .lt('consumed_at',end)
      .order('consumed_at',{ascending:false});

    if (error) setMessage(error.message);
    else setEntries(data || []);
  }

  useEffect(() => {
    if (session?.user?.id) {
      loadEntries(session.user.id,selectedDate);
    } else {
      setEntries([]);
    }
  }, [session?.user?.id,selectedDate]);

  async function authenticate(kind) {
    setBusy(true);
    setMessage('');

    const result = kind === 'signup'
      ? await supabase.auth.signUp({email,password})
      : await supabase.auth.signInWithPassword({email,password});

    setBusy(false);
    setMessage(result.error
      ? result.error.message
      : (kind === 'signup' ? 'Проверь почту для подтверждения.' : '')
    );
  }

  async function addEntry(e) {
    e.preventDefault();
    if (!session?.user) return;

    setBusy(true);
    setMessage('');

    const payload = {
      user_id:session.user.id,
      food_name:form.food_name.trim(),
      amount_g:Number(form.amount_g),
      energy_kcal:form.energy_kcal === '' ? null : Number(form.energy_kcal),
      protein_g:form.protein_g === '' ? null : Number(form.protein_g),
      carbs_g:form.carbs_g === '' ? null : Number(form.carbs_g),
      fat_g:form.fat_g === '' ? null : Number(form.fat_g),
      consumed_at:new Date(`${selectedDate}T12:00:00`).toISOString()
    };

    const {error} = await supabase.from('food_entries').insert(payload);

    if (error) {
      setMessage(error.message);
    } else {
      setForm({
        food_name:'', amount_g:'100',
        energy_kcal:'', protein_g:'',
        carbs_g:'', fat_g:''
      });
      setMessage(t.saved);
      await loadEntries(session.user.id,selectedDate);
    }

    setBusy(false);
  }

  async function removeEntry(id) {
    const {error} = await supabase
      .from('food_entries')
      .delete()
      .eq('id',id);

    if (error) setMessage(error.message);
    else await loadEntries(session.user.id,selectedDate);
  }

  const totals = useMemo(() => entries.reduce((a,x) => ({
    kcal:a.kcal + Number(x.energy_kcal || 0),
    protein:a.protein + Number(x.protein_g || 0),
    carbs:a.carbs + Number(x.carbs_g || 0),
    fat:a.fat + Number(x.fat_g || 0)
  }),{kcal:0,protein:0,carbs:0,fat:0}),[entries]);

  if (!supabaseConfigured) {
    return <main className="shell">
      <header><div className="logo">N</div><h1>NUTRACK</h1></header>
      <section className="panel">
        <h2>{t.configTitle}</h2>
        <p>{t.setup}</p>
        <p className="muted">Используй только Publishable Key.</p>
      </section>
    </main>;
  }

  return <main className="shell">
    <header>
      <div className="brand">
        <div className="logo">N</div>
        <div><h1>NUTRACK</h1><p>{t.tagline}</p></div>
      </div>
      <div className="actions">
        <button className="lang" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}>
          {lang.toUpperCase()}
        </button>
        {session && <button className="ghost" onClick={() => supabase.auth.signOut()}>
          {t.logout}
        </button>}
      </div>
    </header>

    {!session ? <section className="panel auth">
      <h2>{t.login}</h2>
      <label>{t.email}
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      <label>{t.password}
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <div className="buttons">
        <button disabled={busy || !email || password.length < 6} onClick={() => authenticate('login')}>
          {t.login}
        </button>
        <button className="secondary" disabled={busy || !email || password.length < 6} onClick={() => authenticate('signup')}>
          {t.signup}
        </button>
      </div>
      <p className="muted">Пароль должен содержать не менее 6 символов.</p>
    </section> : <>
      <section className="panel">
        <h2>{t.date}</h2>
        <div className="buttons">
          <button className="secondary" onClick={() => setSelectedDate(d => shiftDate(d,-1))}>
            ← {t.previous}
          </button>
          <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} />
          <button className="secondary" disabled={selectedDate >= todayDate()} onClick={() => setSelectedDate(d => shiftDate(d,1))}>
            {t.next} →
          </button>
        </div>
        <button className="ghost" onClick={() => setSelectedDate(todayDate())}>{t.today}</button>
      </section>

      <section className="summary">
        <div><span>{t.total}</span><strong>{Math.round(totals.kcal)}</strong><small>kcal</small></div>
        <div><span>{t.protein}</span><strong>{totals.protein.toFixed(1)}</strong><small>g</small></div>
        <div><span>{t.carbs}</span><strong>{totals.carbs.toFixed(1)}</strong><small>g</small></div>
        <div><span>{t.fat}</span><strong>{totals.fat.toFixed(1)}</strong><small>g</small></div>
      </section>

      <section className="panel">
        <h2>{t.add}</h2>
        <form onSubmit={addEntry}>
          <label>{t.food}
            <input required value={form.food_name} onChange={e => setForm({...form,food_name:e.target.value})} />
          </label>
          <div className="fields">
            {['amount_g','energy_kcal','protein_g','carbs_g','fat_g'].map((key,i) =>
              <label key={key}>
                {[t.grams,t.kcal,t.protein,t.carbs,t.fat][i]}
                <input type="number" min="0" step="0.1" required={i===0}
                  value={form[key]}
                  onChange={e => setForm({...form,[key]:e.target.value})}
                />
              </label>
            )}
          </div>
          <button disabled={busy}>{busy ? t.loading : t.save}</button>
        </form>
      </section>

      <section className="panel">
        <h2>{t.diary}</h2>
        {entries.length === 0
          ? <p className="muted">{t.noItems}</p>
          : entries.map(item =>
            <div className="entry" key={item.id}>
              <div>
                <b>{item.food_name}</b>
                <p>{item.amount_g} g · {item.energy_kcal ?? '—'} kcal</p>
              </div>
              <button className="delete" onClick={() => removeEntry(item.id)}>
                {t.delete}
              </button>
            </div>
          )
        }
      </section>
    </>}

    {message && <p className="message">{message}</p>}
    <footer>NUTRACK · Your food, your journal</footer>
  </main>;
}
