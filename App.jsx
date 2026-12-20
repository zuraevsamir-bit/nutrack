import { useEffect, useMemo, useState } from 'react';
import { supabase, supabaseConfigured } from './supabase';

const copy = {
  ru: {
    tagline: 'Твой дневник питания', email: 'Электронная почта', password: 'Пароль',
    login: 'Войти', signup: 'Создать аккаунт', logout: 'Выйти', diary: 'Дневник питания',
    add: 'Добавить продукт', food: 'Название продукта', grams: 'Количество, г',
    kcal: 'Энергия, ккал', protein: 'Белки, г', carbs: 'Углеводы, г', fat: 'Жиры, г',
    save: 'Сохранить', loading: 'Загрузка…', noItems: 'Пока нет записей.',
    setup: 'Сначала добавь URL и Publishable Key в файл .env.',
    authError: 'Проверь почту и пароль. Если регистрация требует подтверждения, подтверди email.',
    saved: 'Запись добавлена', delete: 'Удалить', today: 'Сегодня', configTitle: 'Подключение не настроено'
  },
  en: {
    tagline: 'Your nutrition journal', email: 'Email', password: 'Password',
    login: 'Sign in', signup: 'Create account', logout: 'Sign out', diary: 'Food diary',
    add: 'Add food', food: 'Food name', grams: 'Amount, g',
    kcal: 'Energy, kcal', protein: 'Protein, g', carbs: 'Carbs, g', fat: 'Fat, g',
    save: 'Save', loading: 'Loading…', noItems: 'No entries yet.',
    setup: 'Add your project URL and Publishable Key to the .env file first.',
    authError: 'Check your email and password. If email confirmation is enabled, confirm your address.',
    saved: 'Entry added', delete: 'Delete', today: 'Today', configTitle: 'Connection not configured'
  }
};

export default function App() {
  const [lang, setLang] = useState('ru');
  const t = copy[lang];
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState({ food_name: '', amount_g: '100', energy_kcal: '', protein_g: '', carbs_g: '', fat_g: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadEntries(userId) {
    const { data, error } = await supabase.from('food_entries')
      .select('*').eq('user_id', userId).order('consumed_at', { ascending: false });
    if (error) setMessage(error.message);
    else setEntries(data || []);
  }

  useEffect(() => {
    if (session?.user?.id) loadEntries(session.user.id);
    else setEntries([]);
  }, [session?.user?.id]);

  async function authenticate(kind) {
    setBusy(true); setMessage('');
    const result = kind === 'signup'
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setMessage(result.error ? result.error.message : (kind === 'signup' ? 'Проверь почту, если требуется подтверждение.' : ''));
  }

  async function addEntry(e) {
    e.preventDefault();
    if (!session?.user) return;
    setBusy(true); setMessage('');
    const payload = {
      user_id: session.user.id,
      food_name: form.food_name.trim(),
      amount_g: Number(form.amount_g),
      energy_kcal: form.energy_kcal === '' ? null : Number(form.energy_kcal),
      protein_g: form.protein_g === '' ? null : Number(form.protein_g),
      carbs_g: form.carbs_g === '' ? null : Number(form.carbs_g),
      fat_g: form.fat_g === '' ? null : Number(form.fat_g)
    };
    const { error } = await supabase.from('food_entries').insert(payload);
    if (error) setMessage(error.message);
    else {
      setForm({ food_name: '', amount_g: '100', energy_kcal: '', protein_g: '', carbs_g: '', fat_g: '' });
      setMessage(t.saved);
      await loadEntries(session.user.id);
    }
    setBusy(false);
  }

  async function removeEntry(id) {
    const { error } = await supabase.from('food_entries').delete().eq('id', id);
    if (error) setMessage(error.message);
    else await loadEntries(session.user.id);
  }

  const totals = useMemo(() => entries.reduce((a, x) => ({
    kcal: a.kcal + Number(x.energy_kcal || 0),
    protein: a.protein + Number(x.protein_g || 0),
    carbs: a.carbs + Number(x.carbs_g || 0),
    fat: a.fat + Number(x.fat_g || 0)
  }), { kcal: 0, protein: 0, carbs: 0, fat: 0 }), [entries]);

  if (!supabaseConfigured) return <main className="shell"><header><div className="logo">N</div><h1>NUTRACK</h1></header><section className="panel"><h2>{t.configTitle}</h2><p>{t.setup}</p><p className="muted">Не вставляй Secret key в приложение. Используй только Publishable key.</p></section></main>;

  return <main className="shell">
    <header>
      <div className="brand"><div className="logo">N</div><div><h1>NUTRACK</h1><p>{t.tagline}</p></div></div>
      <div className="actions"><button className="lang" onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}>{lang.toUpperCase()}</button>{session && <button className="ghost" onClick={() => supabase.auth.signOut()}>{t.logout}</button>}</div>
    </header>

    {!session ? <section className="panel auth">
      <h2>{t.login}</h2>
      <label>{t.email}<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
      <label>{t.password}<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></label>
      <div className="buttons"><button disabled={busy || !email || password.length < 6} onClick={() => authenticate('login')}>{t.login}</button><button className="secondary" disabled={busy || !email || password.length < 6} onClick={() => authenticate('signup')}>{t.signup}</button></div>
      <p className="muted">Пароль должен содержать не менее 6 символов.</p>
    </section> : <>
      <section className="summary">
        <div><span>{t.today}</span><strong>{Math.round(totals.kcal)}</strong><small>kcal</small></div>
        <div><span>{t.protein}</span><strong>{totals.protein.toFixed(1)}</strong><small>g</small></div>
        <div><span>{t.carbs}</span><strong>{totals.carbs.toFixed(1)}</strong><small>g</small></div>
        <div><span>{t.fat}</span><strong>{totals.fat.toFixed(1)}</strong><small>g</small></div>
      </section>
      <section className="panel">
        <h2>{t.add}</h2>
        <form onSubmit={addEntry}>
          <label>{t.food}<input required value={form.food_name} onChange={e => setForm({...form, food_name:e.target.value})} /></label>
          <div className="fields">
            {['amount_g','energy_kcal','protein_g','carbs_g','fat_g'].map((key, i) => <label key={key}>{[t.grams,t.kcal,t.protein,t.carbs,t.fat][i]}<input type="number" min="0" step="0.1" required={i===0} value={form[key]} onChange={e => setForm({...form,[key]:e.target.value})} /></label>)}
          </div>
          <button disabled={busy}>{t.save}</button>
        </form>
      </section>
      <section className="panel"><h2>{t.diary}</h2>{entries.length === 0 ? <p className="muted">{t.noItems}</p> : entries.map(item => <div className="entry" key={item.id}><div><b>{item.food_name}</b><p>{item.amount_g} g · {item.energy_kcal ?? '—'} kcal</p></div><button className="delete" onClick={() => removeEntry(item.id)}>{t.delete}</button></div>)}</section>
    </>}
    {message && <p className="message">{message}</p>}
    <footer>NUTRACK · Your food, your journal</footer>
  </main>;
}