
import { useEffect, useMemo, useState } from 'react';
import { supabase, supabaseConfigured } from './supabase';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

const moveDate = (date,n) => {
  const d = new Date(date+'T12:00:00');
  d.setDate(d.getDate()+n);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

const initialForm = {
  food_name:'',amount_g:'100',
  energy_kcal:'',protein_g:'',carbs_g:'',fat_g:''
};

const translations = {
  ru:{
    tagline:'ТВОЙ ДНЕВНИК ПИТАНИЯ',today:'Сегодня',
    diary:'Дневник',search:'Поиск продуктов',
    statistics:'Статистика',add:'Добавить продукт',
    food:'Название продукта',grams:'Количество, г',
    kcal:'Калории',protein:'Белки',carbs:'Углеводы',
    fat:'Жиры',save:'Сохранить',delete:'Удалить',
    email:'Электронная почта',password:'Пароль',
    login:'Войти',signup:'Регистрация',logout:'Выйти',
    noItems:'Записей пока нет',searchPlaceholder:'Например, банан...',
    searchButton:'Найти',loading:'Загрузка...',
    previous:'Назад',next:'Вперёд',
    chooseDate:'Выбрать дату',results:'Результаты поиска',
    addFound:'Добавить',total:'Итого за день',
    welcome:'Добро пожаловать в JURAFIT',
    subtitle:'Следи за питанием и своим самочувствием',
    error:'Произошла ошибка',emptySearch:'Ничего не найдено',
    recent:'Последние записи',manual:'Ручной ввод'
  },
  en:{
    tagline:'YOUR NUTRITION JOURNAL',today:'Today',
    diary:'Diary',search:'Food search',
    statistics:'Statistics',add:'Add food',
    food:'Food name',grams:'Amount, g',
    kcal:'Calories',protein:'Protein',carbs:'Carbs',
    fat:'Fat',save:'Save',delete:'Delete',
    email:'Email',password:'Password',
    login:'Sign in',signup:'Sign up',logout:'Sign out',
    noItems:'No entries yet',searchPlaceholder:'For example, banana...',
    searchButton:'Search',loading:'Loading...',
    previous:'Previous',next:'Next',
    chooseDate:'Choose date',results:'Search results',
    addFound:'Add',total:'Daily total',
    welcome:'Welcome to JURAFIT',
    subtitle:'Track your nutrition and wellbeing',
    error:'An error occurred',emptySearch:'Nothing found',
    recent:'Recent entries',manual:'Manual entry'
  }
};

async function findFoods(query) {
  if(!query.trim()) return [];

  const url = 'https://world.openfoodfacts.org/cgi/search.pl?search_terms='+
    encodeURIComponent(query)+
    '&search_simple=1&action=process&json=1&page_size=15';

  const response = await fetch(url);
  if(!response.ok) throw new Error('Search unavailable');

  const data = await response.json();

  return (data.products || [])
    .filter(p => p.product_name && p.nutriments)
    .map(p => ({
      name:p.product_name,
      brand:p.brands || '',
      kcal:p.nutriments['energy-kcal_100g'] ?? null,
      protein:p.nutriments.proteins_100g ?? null,
      carbs:p.nutriments.carbohydrates_100g ?? null,
      fat:p.nutriments.fat_100g ?? null
    }));
}

export default function App() {
  const [lang,setLang] = useState('ru');
  const t = translations[lang];

  const [session,setSession] = useState(null);
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [entries,setEntries] = useState([]);
  const [date,setDate] = useState(today);
  const [tab,setTab] = useState('diary');
  const [form,setForm] = useState(initialForm);
  const [query,setQuery] = useState('');
  const [results,setResults] = useState([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');

  useEffect(()=>{
    if(!supabase) return;

    supabase.auth.getSession().then(({data})=>{
      setSession(data.session);
    });

    const {data:listener}=supabase.auth.onAuthStateChange(
      (_event,next)=>setSession(next)
    );

    return ()=>listener.subscription.unsubscribe();
  },[]);

  async function loadEntries(userId,selectedDate=date) {
    const start=new Date(selectedDate+'T00:00:00').toISOString();
    const end=new Date(moveDate(selectedDate,1)+'T00:00:00').toISOString();

    const {data,error}=await supabase
      .from('food_entries')
      .select('*')
      .eq('user_id',userId)
      .gte('consumed_at',start)
      .lt('consumed_at',end)
      .order('consumed_at',{ascending:false});

    if(error) setMessage(error.message);
    else setEntries(data || []);
  }

  useEffect(()=>{
    if(session?.user?.id) loadEntries(session.user.id,date);
    else setEntries([]);
  },[session?.user?.id,date]);

  async function auth(kind) {
    setBusy(true);
    setMessage('');

    const result=kind==='signup'
      ? await supabase.auth.signUp({email,password})
      : await supabase.auth.signInWithPassword({email,password});

    setBusy(false);

    setMessage(result.error
      ? result.error.message
      : kind==='signup'
        ? 'Проверь почту для подтверждения регистрации.'
        : ''
    );
  }

  async function saveFood(e) {
    e.preventDefault();
    if(!session?.user) return;

    setBusy(true);
    setMessage('');

    const payload={
      user_id:session.user.id,
      food_name:form.food_name.trim(),
      amount_g:Number(form.amount_g),
      energy_kcal:form.energy_kcal===''?null:Number(form.energy_kcal),
      protein_g:form.protein_g===''?null:Number(form.protein_g),
      carbs_g:form.carbs_g===''?null:Number(form.carbs_g),
      fat_g:form.fat_g===''?null:Number(form.fat_g),
      consumed_at:new Date(date+'T12:00:00').toISOString()
    };

    const {error}=await supabase.from('food_entries').insert(payload);

    if(error) setMessage(error.message);
    else {
      setForm(initialForm);
      setMessage('✓ '+t.save);
      await loadEntries(session.user.id,date);
    }

    setBusy(false);
  }

  async function search() {
    setBusy(true);
    setMessage('');
    try {
      setResults(await findFoods(query));
    } catch {
      setMessage('Не удалось выполнить поиск. Попробуй позже.');
      setResults([]);
    }
    setBusy(false);
  }

  function selectFood(food) {
    setForm({
      food_name:food.name,
      amount_g:'100',
      energy_kcal:food.kcal==null?'':String(food.kcal),
      protein_g:food.protein==null?'':String(food.protein),
      carbs_g:food.carbs==null?'':String(food.carbs),
      fat_g:food.fat==null?'':String(food.fat)
    });
    setTab('diary');
    setMessage('Проверь данные продукта перед сохранением.');
  }

  async function deleteFood(id) {
    const {error}=await supabase.from('food_entries')
      .delete().eq('id',id);

    if(error) setMessage(error.message);
    else await loadEntries(session.user.id,date);
  }

  const totals=useMemo(()=>entries.reduce((a,x)=>({
    kcal:a.kcal+Number(x.energy_kcal||0),
    protein:a.protein+Number(x.protein_g||0),
    carbs:a.carbs+Number(x.carbs_g||0),
    fat:a.fat+Number(x.fat_g||0)
  }),{kcal:0,protein:0,carbs:0,fat:0}),[entries]);

  const days=useMemo(()=>{
    const result={};
    entries.forEach(x=>{
      result[x.food_name]=(result[x.food_name]||0)+1;
    });
    return result;
  },[entries]);

  if(!supabaseConfigured) return <main className="shell">
    <h1>JURAFIT</h1>
    <section className="panel">
      <h2>Подключение Supabase не настроено</h2>
      <p>Проверь настройки подключения.</p>
    </section>
  </main>;

  return <main className="shell jf">
    <header className="jf-header">
      <div className="brand">
        <div className="logo">J</div>
        <div>
          <h1>JURAFIT</h1>
          <p>{t.tagline}</p>
        </div>
      </div>
      <div className="actions">
        <button className="lang" onClick={()=>setLang(lang==='ru'?'en':'ru')}>
          {lang.toUpperCase()}
        </button>
        {session && <button className="ghost" onClick={()=>supabase.auth.signOut()}>
          {t.logout}
        </button>}
      </div>
    </header>

    {!session ? <section className="panel auth">
      <h2>{t.welcome}</h2>
      <p className="muted">{t.subtitle}</p>
      <label>{t.email}
        <input type="email" value={email}
          onChange={e=>setEmail(e.target.value)}/>
      </label>
      <label>{t.password}
        <input type="password" value={password}
          onChange={e=>setPassword(e.target.value)}/>
      </label>
      <div className="buttons">
        <button disabled={busy||!email||password.length<6}
          onClick={()=>auth('login')}>{t.login}</button>
        <button className="secondary" disabled={busy||!email||password.length<6}
          onClick={()=>auth('signup')}>{t.signup}</button>
      </div>
    </section> : <>
      <nav className="jf-nav">
        <button className={tab==='diary'?'active':''}
          onClick={()=>setTab('diary')}>{t.diary}</button>
        <button className={tab==='search'?'active':''}
          onClick={()=>setTab('search')}>{t.search}</button>
        <button className={tab==='statistics'?'active':''}
          onClick={()=>setTab('statistics')}>{t.statistics}</button>
      </nav>

      {tab==='diary' && <>
        <section className="panel">
          <h2>{t.chooseDate}</h2>
          <div className="date-controls">
            <button className="secondary"
              onClick={()=>setDate(d=>moveDate(d,-1))}>←</button>
            <input type="date" value={date}
              max={today()}
              onChange={e=>e.target.value&&setDate(e.target.value)}/>
            <button className="secondary"
              disabled={date>=today()}
              onClick={()=>setDate(d=>moveDate(d,1))}>→</button>
          </div>
          <button className="ghost" onClick={()=>setDate(today())}>{t.today}</button>
        </section>

        <section className="summary">
          <div><span>{t.kcal}</span><strong>{Math.round(totals.kcal)}</strong><small>kcal</small></div>
          <div><span>{t.protein}</span><strong>{totals.protein.toFixed(1)}</strong><small>g</small></div>
          <div><span>{t.carbs}</span><strong>{totals.carbs.toFixed(1)}</strong><small>g</small></div>
          <div><span>{t.fat}</span><strong>{totals.fat.toFixed(1)}</strong><small>g</small></div>
        </section>

        <section className="panel">
          <h2>{t.add}</h2>
          <form onSubmit={saveFood}>
            <label>{t.food}
              <input required value={form.food_name}
                onChange={e=>setForm({...form,food_name:e.target.value})}/>
            </label>
            <div className="fields">
              {['amount_g','energy_kcal','protein_g','carbs_g','fat_g'].map((key,i)=>
                <label key={key}>
                  {[t.grams,t.kcal,t.protein,t.carbs,t.fat][i]}
                  <input type="number" min="0" step="0.1"
                    required={i===0} value={form[key]}
                    onChange={e=>setForm({...form,[key]:e.target.value})}/>
                </label>
              )}
            </div>
            <button disabled={busy}>{busy?t.loading:t.save}</button>
          </form>
        </section>

        <section className="panel">
          <h2>{t.diary}</h2>
          {entries.length===0?<p className="muted">{t.noItems}</p>:
            entries.map(item=><div className="entry" key={item.id}>
              <div><b>{item.food_name}</b>
                <p>{item.amount_g} g · {item.energy_kcal??'—'} kcal</p>
              </div>
              <button className="delete" onClick={()=>deleteFood(item.id)}>
                {t.delete}
              </button>
            </div>)
          }
        </section>
      </>}

      {tab==='search' && <section className="panel">
        <h2>{t.search}</h2>
        <div className="search-row">
          <input placeholder={t.searchPlaceholder}
            value={query} onChange={e=>setQuery(e.target.value)}
            onKeyDown={e=>e.key==='Enter'&&search()}/>
          <button disabled={busy||!query.trim()} onClick={search}>
            {busy?t.loading:t.searchButton}
          </button>
        </div>
        <p className="muted">Open Food Facts · Данные на 100 г. Проверяй информацию на упаковке.</p>
        <h3>{t.results}</h3>
        {results.length===0?<p className="muted">{t.emptySearch}</p>:
          results.map((food,i)=><div className="entry" key={i}>
            <div>
              <b>{food.name}</b>
              <p>{food.brand}</p>
              <small>{food.kcal??'—'} kcal · Б {food.protein??'—'} · У {food.carbs??'—'} · Ж {food.fat??'—'}</small>
            </div>
            <button onClick={()=>selectFood(food)}>{t.addFound}</button>
          </div>)
        }
      </section>}

      {tab==='statistics' && <section className="panel">
        <h2>{t.statistics}</h2>
        <p className="muted">Статистика выбранного дня</p>
        <section className="summary">
          <div><span>{t.kcal}</span><strong>{Math.round(totals.kcal)}</strong></div>
          <div><span>{t.protein}</span><strong>{totals.protein.toFixed(1)}</strong></div>
          <div><span>{t.carbs}</span><strong>{totals.carbs.toFixed(1)}</strong></div>
          <div><span>{t.fat}</span><strong>{totals.fat.toFixed(1)}</strong></div>
        </section>
        <h3>{t.recent}</h3>
        {entries.length===0?<p>{t.noItems}</p>:
          Object.entries(days).map(([name,count])=>
            <div className="entry" key={name}>
              <b>{name}</b><span>{count}×</span>
            </div>
          )
        }
      </section>}
    </>}

    {message && <p className="message">{message}</p>}
    <footer>JURAFIT · NUTRITION & WELLBEING</footer>
  </main>;
}
