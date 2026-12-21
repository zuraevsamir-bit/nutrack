import { useEffect, useMemo, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { pipeline } from '@huggingface/transformers';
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
  food_name:'',
  amount_g:'100',
  energy_kcal:'',
  protein_g:'',
  carbs_g:'',
  fat_g:'',
  meal_type:'snack'
};

const mealTypes = ['breakfast','lunch','dinner','snack'];

let foodClassifierPromise = null;

async function recognizeFoodPhoto(file) {
  if (!foodClassifierPromise) {
    foodClassifierPromise = pipeline(
      'image-classification',
      'onnx-community/swin-finetuned-food101-ONNX',
      { dtype:'q4' }
    ).catch(error => {
      foodClassifierPromise = null;
      throw error;
    });
  }

  const classifier = await foodClassifierPromise;
  const imageUrl = URL.createObjectURL(file);

  try {
    return await classifier(imageUrl,{top_k:5});
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

const translations = {
  ru:{
    tagline:'ТВОЙ ДНЕВНИК ПИТАНИЯ',
    today:'Сегодня', diary:'Дневник', search:'Поиск продуктов',
    statistics:'Статистика', water:'Вода',
    favorites:'Избранное', favorite:'В избранное',
    addFavorite:'Добавить в избранное',
    removeFavorite:'Убрать',
    favoriteEmpty:'Избранных продуктов пока нет',
    addToDiary:'Добавить в дневник',
    favoriteAdded:'Продукт добавлен в избранное',
    favoriteRemoved:'Продукт удалён из избранного',
    alreadyFavorite:'Этот продукт уже в избранном',
    add:'Добавить продукт', food:'Название продукта',
    grams:'Количество, г', kcal:'Калории',
    protein:'Белки', carbs:'Углеводы', fat:'Жиры',
    save:'Сохранить', delete:'Удалить',
    edit:'Изменить', cancel:'Отмена',
    email:'Электронная почта', password:'Пароль',
    login:'Войти', signup:'Регистрация', logout:'Выйти',
    noItems:'Записей пока нет',
    searchPlaceholder:'Например, банан...',
    searchButton:'Найти', loading:'Загрузка...',
    previous:'Назад', next:'Вперёд',
    chooseDate:'Выбрать дату', results:'Результаты поиска',
    addFound:'Добавить', total:'Итого за день',
    welcome:'Добро пожаловать в JURAFIT',
    subtitle:'Следи за питанием и своим самочувствием',
    error:'Произошла ошибка', emptySearch:'Ничего не найдено',
    recent:'Последние записи', manual:'Ручной ввод',
    week:'7 дней', month:'30 дней',
    average:'Среднее за день', activeDays:'Дней с записями',
    foodDays:'Динамика питания', macroChart:'Питательные вещества',
    noStats:'За этот период записей пока нет',
    entriesCount:'Всего записей', period:'Период',
    kcalChart:'Калории по дням',
    scanner:'Сканер штрихкода',
    startScan:'Включить камеру',
    stopScan:'Остановить камеру',
    scanHint:'Наведи камеру на штрихкод продукта',
    scanLoading:'Ищем продукт...',
    scanError:'Продукт не найден в базе.',
    cameraError:'Не удалось запустить камеру. Проверь разрешение браузера.',
    scanSuccess:'Продукт загружен! Проверь данные перед сохранением.',
    manualBarcode:'Добавить продукт вручную',
    manualHint:'Продукта нет в базе. Введи данные с упаковки.',
    barcode:'Штрихкод',
    useProduct:'Перенести в дневник',
    waterTitle:'Учёт воды',
    waterToday:'Выпито за день',
    waterAdd:'Добавить воду',
    waterCustom:'Свой объём, мл',
    waterHistory:'История воды',
    waterEmpty:'Пока нет записей о воде',
    waterAdded:'Вода добавлена',
    waterError:'Не удалось сохранить воду',
    waterWeek:'Вода за последние 7 дней',
    waterNoWeek:'За последние 7 дней записей о воде нет',
    meal:'Приём пищи',
    breakfast:'Завтрак',
    lunch:'Обед',
    dinner:'Ужин',
    snack:'Перекус',
    editTitle:'Редактировать продукт',
    saved:'Изменения сохранены',
    deleteConfirm:'Удалить эту запись?',
    photoTitle:'Распознавание еды по фото',
    photoHint:'Загрузи фото блюда. Модель попробует определить его название.',
    photoChoose:'Выбрать фото',
    photoRecognize:'Распознать еду',
    photoLoading:'Загружаем модель и анализируем фото...',
    photoResults:'Возможные варианты',
    photoNote:'Распознавание может ошибаться. Калории и состав по фото не определяются — проверь и заполни их самостоятельно.',
    photoError:'Не удалось распознать фото. Попробуй другое изображение.',
    photoSelected:'Название перенесено в дневник.'
  },
  en:{
    tagline:'YOUR NUTRITION JOURNAL',
    today:'Today', diary:'Diary', search:'Food search',
    statistics:'Statistics', water:'Water',
    favorites:'Favorites', favorite:'Favorite',
    addFavorite:'Add to favorites',
    removeFavorite:'Remove',
    favoriteEmpty:'No favorite foods yet',
    addToDiary:'Add to diary',
    favoriteAdded:'Food added to favorites',
    favoriteRemoved:'Food removed from favorites',
    alreadyFavorite:'This food is already in favorites',
    add:'Add food', food:'Food name',
    grams:'Amount, g', kcal:'Calories',
    protein:'Protein', carbs:'Carbs', fat:'Fat',
    save:'Save', delete:'Delete',
    edit:'Edit', cancel:'Cancel',
    email:'Email', password:'Password',
    login:'Sign in', signup:'Sign up', logout:'Sign out',
    noItems:'No entries yet',
    searchPlaceholder:'For example, banana...',
    searchButton:'Search', loading:'Loading...',
    previous:'Previous', next:'Next',
    chooseDate:'Choose date', results:'Search results',
    addFound:'Add', total:'Daily total',
    welcome:'Welcome to JURAFIT',
    subtitle:'Track your nutrition and wellbeing',
    error:'An error occurred', emptySearch:'Nothing found',
    recent:'Recent entries', manual:'Manual entry',
    week:'7 days', month:'30 days',
    average:'Daily average', activeDays:'Days with entries',
    foodDays:'Nutrition activity', macroChart:'Nutrients',
    noStats:'No entries during this period',
    entriesCount:'Total entries', period:'Period',
    kcalChart:'Calories by day',
    scanner:'Barcode scanner',
    startScan:'Start camera',
    stopScan:'Stop camera',
    scanHint:'Point your camera at the product barcode',
    scanLoading:'Searching for product...',
    scanError:'Product not found in database.',
    cameraError:'Could not start camera. Check browser permissions.',
    scanSuccess:'Product loaded! Check the details before saving.',
    manualBarcode:'Add product manually',
    manualHint:'Product is not in the database. Enter details from the package.',
    barcode:'Barcode',
    useProduct:'Add to diary',
    waterTitle:'Water tracker',
    waterToday:'Water today',
    waterAdd:'Add water',
    waterCustom:'Custom amount, ml',
    waterHistory:'Water history',
    waterEmpty:'No water entries yet',
    waterAdded:'Water added',
    waterError:'Could not save water',
    waterWeek:'Water over the last 7 days',
    waterNoWeek:'No water entries in the last 7 days',
    meal:'Meal',
    breakfast:'Breakfast',
    lunch:'Lunch',
    dinner:'Dinner',
    snack:'Snack',
    editTitle:'Edit food',
    saved:'Changes saved',
    deleteConfirm:'Delete this entry?',
    photoTitle:'Food photo recognition',
    photoHint:'Upload a meal photo. The model will try to identify it.',
    photoChoose:'Choose photo',
    photoRecognize:'Recognize food',
    photoLoading:'Loading model and analyzing photo...',
    photoResults:'Possible matches',
    photoNote:'Recognition can be wrong. Calories and nutrients cannot be determined from a photo — check and enter them yourself.',
    photoError:'Could not recognize this photo. Try another image.',
    photoSelected:'Food name added to the diary form.'
  }
};

async function findFoods(query) {
  if (!query.trim()) return [];

  const url =
    'https://world.openfoodfacts.org/cgi/search.pl?search_terms='+
    encodeURIComponent(query)+
    '&search_simple=1&action=process&json=1&page_size=15';

  const response = await fetch(url);
  if (!response.ok) throw new Error('Search unavailable');

  const data = await response.json();

  return (data.products || [])
    .filter(p=>p.product_name && p.nutriments)
    .map(p=>({
      name:p.product_name,
      brand:p.brands || '',
      kcal:p.nutriments['energy-kcal_100g'] ?? null,
      protein:p.nutriments.proteins_100g ?? null,
      carbs:p.nutriments.carbohydrates_100g ?? null,
      fat:p.nutriments.fat_100g ?? null
    }));
}

async function findBarcode(barcode) {
  const response = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`
  );

  if (!response.ok) throw new Error('Product lookup failed');

  const data = await response.json();

  if (data.status !== 1 || !data.product) {
    throw new Error('Product not found');
  }

  const p = data.product;
  const n = p.nutriments || {};

  return {
    name:p.product_name_ru || p.product_name || p.product_name_en || '',
    brand:p.brands || '',
    kcal:n['energy-kcal_100g'] ?? (
      n.energy_100g != null ? Number(n.energy_100g)/4.184 : null
    ),
    protein:n.proteins_100g ?? null,
    carbs:n.carbohydrates_100g ?? null,
    fat:n.fat_100g ?? null
  };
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
  const [statsBusy,setStatsBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [period,setPeriod] = useState(7);
  const [statsEntries,setStatsEntries] = useState([]);
  const [scannerOpen,setScannerOpen] = useState(false);
  const [scannerMessage,setScannerMessage] = useState('');
  const [scanBusy,setScanBusy] = useState(false);
  const [barcodeDraft,setBarcodeDraft] = useState(null);

  const [waterEntries,setWaterEntries] = useState([]);
  const [waterAmount,setWaterAmount] = useState('250');
  const [waterBusy,setWaterBusy] = useState(false);
  const [waterWeek,setWaterWeek] = useState([]);
  const [waterWeekBusy,setWaterWeekBusy] = useState(false);

  const [editingEntry,setEditingEntry] = useState(null);
  const [editForm,setEditForm] = useState(initialForm);
  const [editBusy,setEditBusy] = useState(false);

  const [favorites,setFavorites] = useState([]);
  const [favoritesBusy,setFavoritesBusy] = useState(false);

  const [photoFile,setPhotoFile] = useState(null);
  const [photoPreview,setPhotoPreview] = useState('');
  const [photoResults,setPhotoResults] = useState([]);
  const [photoBusy,setPhotoBusy] = useState(false);
  const [photoMessage,setPhotoMessage] = useState('');

  useEffect(()=>{
    if (!supabase) return;

    supabase.auth.getSession().then(({data})=>setSession(data.session));

    const {data:listener} = supabase.auth.onAuthStateChange(
      (_event,next)=>setSession(next)
    );

    return ()=>listener.subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    return ()=>{
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  },[photoPreview]);

  function handlePhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoMessage(lang==='ru'?'Выбери изображение.':'Please choose an image.');
      return;
    }

    if (file.size > 8*1024*1024) {
      setPhotoMessage(lang==='ru'
        ? 'Размер фото не должен превышать 8 МБ.'
        : 'Image must be smaller than 8 MB.'
      );
      e.target.value = '';
      return;
    }

    setPhotoFile(file);
    setPhotoResults([]);
    setPhotoMessage('');
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handlePhotoRecognition() {
    if (!photoFile || photoBusy) return;

    setPhotoBusy(true);
    setPhotoMessage(t.photoLoading);
    setPhotoResults([]);

    try {
      const predictions = await recognizeFoodPhoto(photoFile);

      if (!Array.isArray(predictions) || predictions.length===0) {
        throw new Error('Модель не вернула результаты.');
      }

      setPhotoResults(predictions);
      setPhotoMessage('');
    } catch (error) {
      console.error('Photo recognition error:',error);

      const details = error?.message || String(error);

      setPhotoMessage(
        (lang==='ru'?'Ошибка распознавания: ':'Recognition error: ')+
        details.slice(0,300)
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  function selectPhotoFood(result) {
    const name = String(result.label || '')
      .replace(/_/g,' ')
      .replace(/\s+/g,' ')
      .trim();

    if (!name) return;

    setForm(current=>({
      ...initialForm,
      food_name:name,
      amount_g:'100',
      meal_type:current.meal_type || 'snack'
    }));

    setPhotoMessage(t.photoSelected);
    setTab('diary');
  }  async function loadEntries(userId, selectedDate = date) {
    const start = new Date(`${selectedDate}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const { data, error } = await supabase
      .from('food_entries')
      .select('*')
      .eq('user_id', userId)
      .gte('consumed_at', start.toISOString())
      .lt('consumed_at', end.toISOString())
      .order('consumed_at', { ascending: true });

    if (error) {
      setMessage(error.message);
      return;
    }

    setEntries(data || []);
  }

  async function loadFavorites(userId) {
    const { data, error } = await supabase
      .from('favorite_foods')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      setMessage(error.message);
      return;
    }

    setFavorites(data || []);
  }

  async function addFavorite(item) {
    if (!session?.user) return;

    const name = String(item.food_name || '').trim();
    if (!name) return;

    const exists = favorites.some(
      favorite =>
        favorite.food_name?.toLowerCase() === name.toLowerCase()
    );

    if (exists) {
      setMessage(t.alreadyFavorite);
      return;
    }

    const payload = {
      user_id: session.user.id,
      food_name: name,
      amount_g: Number(item.amount_g) || 100,
      energy_kcal: Number(item.energy_kcal) || 0,
      protein_g: Number(item.protein_g) || 0,
      carbs_g: Number(item.carbs_g) || 0,
      fat_g: Number(item.fat_g) || 0,
      meal_type: item.meal_type || 'snack'
    };

    const { error } = await supabase
      .from('favorite_foods')
      .insert(payload);

    if (error) {
      setMessage(error.message);
      return;
    }

    await loadFavorites(session.user.id);
    setMessage(t.favoriteAdded);
  }

  async function removeFavorite(id) {
    const { error } = await supabase
      .from('favorite_foods')
      .delete()
      .eq('id', id);

    if (error) {
      setMessage(error.message);
      return;
    }

    await loadFavorites(session.user.id);
  }

  async function addFavoriteToDiary(item) {
    if (!session?.user) return;

    const payload = {
      user_id: session.user.id,
      food_name: item.food_name,
      amount_g: Number(item.amount_g) || 100,
      energy_kcal: Number(item.energy_kcal) || 0,
      protein_g: Number(item.protein_g) || 0,
      carbs_g: Number(item.carbs_g) || 0,
      fat_g: Number(item.fat_g) || 0,
      meal_type: item.meal_type || 'snack',
      consumed_at: new Date(date + 'T12:00:00').toISOString()
    };

    const { error } = await supabase
      .from('food_entries')
      .insert(payload);

    if (error) {
      setMessage(error.message);
      return;
    }

    await loadEntries(session.user.id, date);
    await loadStats(session.user.id, statsPeriod);
    setMessage(t.added);
  }

  async function loadWater(userId, selectedDate = date) {
    const start = new Date(`${selectedDate}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const { data, error } = await supabase
      .from('water_entries')
      .select('*')
      .eq('user_id', userId)
      .gte('created_at', start.toISOString())
      .lt('created_at', end.toISOString())
      .order('created_at', { ascending: true });

    if (error) {
      setMessage(error.message);
      return;
    }

    setWaterEntries(data || []);
  }

  async function loadWaterWeek(userId) {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
      .from('water_entries')
      .select('*')
      .eq('user_id', userId)
      .gte('created_at', start.toISOString())
      .lte('created_at', end.toISOString())
      .order('created_at', { ascending: true });

    if (error) {
      setMessage(error.message);
      return;
    }

    setWaterWeek(data || []);
  }

  async function loadStats(userId, days = statsPeriod) {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - Number(days) + 1);
    start.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
      .from('food_entries')
      .select('*')
      .eq('user_id', userId)
      .gte('consumed_at', start.toISOString())
      .lte('consumed_at', end.toISOString())
      .order('consumed_at', { ascending: true });

    if (error) {
      setMessage(error.message);
      return;
    }

    setStatsEntries(data || []);
  }

  useEffect(() => {
    let active = true;

    async function loadUserData() {
      if (!session?.user) return;

      await Promise.all([
        loadEntries(session.user.id, date),
        loadFavorites(session.user.id),
        loadWater(session.user.id, date),
        loadWaterWeek(session.user.id)
      ]);
    }

    if (active) loadUserData();

    return () => {
      active = false;
    };
  }, [session, date]);

  useEffect(() => {
    if (session?.user) {
      loadStats(session.user.id, statsPeriod);
    }
  }, [session, statsPeriod]);

  async function auth(kind) {
    setBusy(true);
    setMessage('');

    try {
      const method =
        kind === 'signup'
          ? supabase.auth.signUp
          : supabase.auth.signInWithPassword;

      const { error } = await method({
        email: email.trim(),
        password
      });

      if (error) throw error;

      setMessage(
        kind === 'signup'
          ? t.checkEmail
          : t.loginSuccess
      );
    } catch (error) {
      setMessage(error.message || t.error);
    } finally {
      setBusy(false);
    }
  }

  async function saveFood(e) {
    e.preventDefault();

    if (!session?.user) return;

    if (!form.food_name.trim() || !form.amount_g) {
      setMessage(t.fillRequired);
      return;
    }

    setBusy(true);
    setMessage('');

    const payload = {
      user_id: session.user.id,
      food_name: form.food_name.trim(),
      amount_g: Number(form.amount_g),
      energy_kcal:
        form.energy_kcal === '' ? null : Number(form.energy_kcal),
      protein_g:
        form.protein_g === '' ? null : Number(form.protein_g),
      carbs_g:
        form.carbs_g === '' ? null : Number(form.carbs_g),
      fat_g:
        form.fat_g === '' ? null : Number(form.fat_g),
      meal_type: form.meal_type || 'snack',
      consumed_at: new Date(date + 'T12:00:00').toISOString()
    };

    try {
      const { error } = await supabase
        .from('food_entries')
        .insert(payload);

      if (error) throw error;

      setForm({ ...initialForm, meal_type: form.meal_type });
      await loadEntries(session.user.id, date);
      await loadStats(session.user.id, statsPeriod);
      setMessage(t.saved);
    } catch (error) {
      setMessage(error.message || t.error);
    } finally {
      setBusy(false);
    }
  }  function openEdit(item) {
    setEditingId(item.id);

    setEditForm({
      food_name: item.food_name || '',
      amount_g: String(item.amount_g ?? 100),
      energy_kcal: String(item.energy_kcal ?? ''),
      protein_g: String(item.protein_g ?? ''),
      carbs_g: String(item.carbs_g ?? ''),
      fat_g: String(item.fat_g ?? ''),
      meal_type: item.meal_type || 'snack'
    });
  }

  async function saveEdit(e) {
    e.preventDefault();

    if (!editingId) return;

    setBusy(true);
    setMessage('');

    try {
      const payload = {
        food_name: editForm.food_name.trim(),
        amount_g: Number(editForm.amount_g),
        energy_kcal:
          editForm.energy_kcal === '' ? null : Number(editForm.energy_kcal),
        protein_g:
          editForm.protein_g === '' ? null : Number(editForm.protein_g),
        carbs_g:
          editForm.carbs_g === '' ? null : Number(editForm.carbs_g),
        fat_g:
          editForm.fat_g === '' ? null : Number(editForm.fat_g),
        meal_type: editForm.meal_type
      };

      const { error } = await supabase
        .from('food_entries')
        .update(payload)
        .eq('id', editingId);

      if (error) throw error;

      setEditingId(null);
      await loadEntries(session.user.id, date);
      await loadStats(session.user.id, statsPeriod);
      setMessage(t.updated);
    } catch (error) {
      setMessage(error.message || t.error);
    } finally {
      setBusy(false);
    }
  }

  async function addWater(amount) {
    if (!session?.user) return;

    const value = Number(amount);
    if (!value || value <= 0) return;

    const { error } = await supabase
      .from('water_entries')
      .insert({
        user_id: session.user.id,
        amount_ml: value,
        created_at: new Date(date + 'T12:00:00').toISOString()
      });

    if (error) {
      setMessage(error.message);
      return;
    }

    setCustomWater('');
    await loadWater(session.user.id, date);
    await loadWaterWeek(session.user.id);
  }

  async function deleteWater(id) {
    const { error } = await supabase
      .from('water_entries')
      .delete()
      .eq('id', id);

    if (error) {
      setMessage(error.message);
      return;
    }

    await loadWater(session.user.id, date);
    await loadWaterWeek(session.user.id);
  }

  async function search() {
    const query = searchQuery.trim();

    if (!query) return;

    setSearchBusy(true);
    setSearchResults([]);
    setMessage('');

    try {
      const results = await findFoods(query);
      setSearchResults(results);
    } catch (error) {
      setMessage(error.message || t.error);
    } finally {
      setSearchBusy(false);
    }
  }

  function selectFood(food) {
    setForm(current => ({
      ...initialForm,
      food_name: food.food_name || food.product_name || '',
      amount_g: '100',
      energy_kcal: String(food.energy_kcal ?? ''),
      protein_g: String(food.protein_g ?? ''),
      carbs_g: String(food.carbs_g ?? ''),
      fat_g: String(food.fat_g ?? ''),
      meal_type: current.meal_type || 'snack'
    }));

    setTab('diary');
    setMessage(t.foodSelected);
  }

  async function handleBarcode(barcode) {
    if (!barcode) return;

    setBarcodeBusy(true);
    setMessage('');

    try {
      const food = await findBarcode(barcode);

      if (!food) {
        setMessage(t.barcodeNotFound);
        return;
      }

      selectFood(food);
    } catch (error) {
      setMessage(error.message || t.error);
    } finally {
      setBarcodeBusy(false);
    }
  }

  function useBarcodeDraft() {
    const value = barcodeInput.trim();

    if (!value) return;

    handleBarcode(value);
  }

  useEffect(() => {
    if (!scannerOpen) return;

    let reader;
    let active = true;

    async function startScanner() {
      try {
        reader = new BrowserMultiFormatReader();

        const video = document.getElementById('barcode-video');

        if (!video) return;

        await reader.decodeFromVideoDevice(
          undefined,
          video,
          (result, error) => {
            if (!active || !result) return;

            const code = result.getText();

            setBarcodeInput(code);
            setScannerOpen(false);

            if (reader) {
              reader.reset();
            }

            handleBarcode(code);
          }
        );
      } catch (error) {
        console.error('Barcode scanner error:', error);
        setMessage(t.cameraError);
        setScannerOpen(false);
      }
    }

    startScanner();

    return () => {
      active = false;

      if (reader) {
        reader.reset();
      }
    };
  }, [scannerOpen]);

  async function deleteFood(id) {
    const { error } = await supabase
      .from('food_entries')
      .delete()
      .eq('id', id);

    if (error) {
      setMessage(error.message);
      return;
    }

    await loadEntries(session.user.id, date);
    await loadStats(session.user.id, statsPeriod);
  }

  const totals = useMemo(() => {
    return entries.reduce(
      (acc, item) => {
        acc.kcal += Number(item.energy_kcal) || 0;
        acc.protein += Number(item.protein_g) || 0;
        acc.carbs += Number(item.carbs_g) || 0;
        acc.fat += Number(item.fat_g) || 0;
        return acc;
      },
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [entries]);

  const groupedEntries = useMemo(() => {
    return mealTypes.map(meal => ({
      ...meal,
      items: entries.filter(item => item.meal_type === meal.value)
    }));
  }, [entries, mealTypes]);

  const waterTotal = useMemo(
    () => waterEntries.reduce(
      (sum, item) => sum + (Number(item.amount_ml) || 0),
      0
    ),
    [waterEntries]
  );

  const waterWeekStats = useMemo(() => {
    const days = [];

    for (let i = 6; i >= 0; i--) {
      const day = new Date();
      day.setDate(day.getDate() - i);

      const key = [
        day.getFullYear(),
        String(day.getMonth() + 1).padStart(2, '0'),
        String(day.getDate()).padStart(2, '0')
      ].join('-');

      const amount = waterWeek
        .filter(item => {
          const itemDate = new Date(item.created_at);
          return itemDate.toLocaleDateString('en-CA') === key;
        })
        .reduce(
          (sum, item) => sum + (Number(item.amount_ml) || 0),
          0
        );

      days.push({
        date: key,
        amount,
        label: day.toLocaleDateString(
          lang === 'ru' ? 'ru-RU' : 'en-US',
          { weekday: 'short' }
        )
      });
    }

    return days;
  }, [waterWeek, lang]);

  const maxWater = Math.max(
    1,
    ...waterWeekStats.map(item => item.amount)
  );

  const stats = useMemo(() => {
    const days = Number(statsPeriod);
    const kcal = statsEntries.reduce(
      (sum, item) => sum + (Number(item.energy_kcal) || 0),
      0
    );

    const protein = statsEntries.reduce(
      (sum, item) => sum + (Number(item.protein_g) || 0),
      0
    );

    const carbs = statsEntries.reduce(
      (sum, item) => sum + (Number(item.carbs_g) || 0),
      0
    );

    const fat = statsEntries.reduce(
      (sum, item) => sum + (Number(item.fat_g) || 0),
      0
    );

    const activeDays = new Set(
      statsEntries.map(item =>
        new Date(item.consumed_at).toLocaleDateString('en-CA')
      )
    ).size;

    return {
      kcal,
      protein,
      carbs,
      fat,
      averageKcal: kcal / days,
      averageProtein: protein / days,
      averageCarbs: carbs / days,
      averageFat: fat / days,
      activeDays
    };
  }, [statsEntries, statsPeriod]);

  const maxKcal = Math.max(
    1,
    ...statsEntries.map(item => Number(item.energy_kcal) || 0)
  );

  const maxMacro = Math.max(
    1,
    stats.protein,
    stats.carbs,
    stats.fat
  );

  function shortDate(value) {
    return new Date(value + 'T12:00:00').toLocaleDateString(
      lang === 'ru' ? 'ru-RU' : 'en-US',
      { day: 'numeric', month: 'short' }
    );
  }

  function shortDay(value) {
    return new Date(value + 'T12:00:00').toLocaleDateString(
      lang === 'ru' ? 'ru-RU' : 'en-US',
      { weekday: 'short' }
    );
  }

  if (!supabaseConfigured) {
    return (
      <main className="app">
        <div className="card">
          <h2>{t.setupTitle}</h2>
          <p>{t.setupText}</p>
        </div>
      </main>
    );
  }  return (
    <main className="app">
      <header className="header">
        <div>
          <h1>JURAFIT</h1>
          <p>{t.subtitle}</p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}
          >
            {lang === 'ru' ? 'EN' : 'RU'}
          </button>

          {session && (
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
            >
              {t.logout}
            </button>
          )}
        </div>
      </header>

      {!session ? (
        <section className="card auth-card">
          <h2>{t.welcome}</h2>

          <form
            onSubmit={e => {
              e.preventDefault();
              auth('login');
            }}
          >
            <label>{t.email}</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />

            <label>{t.password}</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />

            <button type="submit" disabled={busy}>
              {busy ? t.loading : t.login}
            </button>

            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => auth('signup')}
            >
              {t.signup}
            </button>
          </form>
        </section>
      ) : (
        <>
          <nav className="tabs">
            {[
              ['diary', t.diary],
              ['favorites', t.favorites],
              ['water', t.water],
              ['search', t.search],
              ['stats', t.stats]
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={tab === value ? 'active' : ''}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </nav>

          {tab === 'diary' && (
            <section className="content">
              <div className="card">
                <div className="section-heading">
                  <h2>{t.diary}</h2>
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                  />
                </div>

                <div className="totals-grid">
                  <div className="total-box">
                    <strong>{Math.round(totals.kcal)}</strong>
                    <span>{t.kcal}</span>
                  </div>

                  <div className="total-box">
                    <strong>{totals.protein.toFixed(1)} г</strong>
                    <span>{t.protein}</span>
                  </div>

                  <div className="total-box">
                    <strong>{totals.carbs.toFixed(1)} г</strong>
                    <span>{t.carbs}</span>
                  </div>

                  <div className="total-box">
                    <strong>{totals.fat.toFixed(1)} г</strong>
                    <span>{t.fat}</span>
                  </div>
                </div>
              </div>

              <div className="card">
                <h2>{t.addFood}</h2>

                <form onSubmit={saveFood}>
                  <label>{t.foodName}</label>
                  <input
                    value={form.food_name}
                    onChange={e =>
                      setForm({ ...form, food_name: e.target.value })
                    }
                    required
                  />

                  <label>{t.amount}</label>
                  <input
                    type="number"
                    min="1"
                    value={form.amount_g}
                    onChange={e =>
                      setForm({ ...form, amount_g: e.target.value })
                    }
                    required
                  />

                  <label>{t.meal}</label>
                  <select
                    value={form.meal_type}
                    onChange={e =>
                      setForm({ ...form, meal_type: e.target.value })
                    }
                  >
                    {mealTypes.map(meal => (
                      <option key={meal.value} value={meal.value}>
                        {meal.label}
                      </option>
                    ))}
                  </select>

                  <div className="form-grid">
                    <div>
                      <label>{t.kcal}</label>
                      <input
                        type="number"
                        min="0"
                        value={form.energy_kcal}
                        onChange={e =>
                          setForm({ ...form, energy_kcal: e.target.value })
                        }
                      />
                    </div>

                    <div>
                      <label>{t.protein}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={form.protein_g}
                        onChange={e =>
                          setForm({ ...form, protein_g: e.target.value })
                        }
                      />
                    </div>

                    <div>
                      <label>{t.carbs}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={form.carbs_g}
                        onChange={e =>
                          setForm({ ...form, carbs_g: e.target.value })
                        }
                      />
                    </div>

                    <div>
                      <label>{t.fat}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        value={form.fat_g}
                        onChange={e =>
                          setForm({ ...form, fat_g: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={busy}>
                    {busy ? t.loading : t.save}
                  </button>
                </form>
              </div>

              {groupedEntries.map(meal => (
                <div className="card" key={meal.value}>
                  <h3>{meal.label}</h3>

                  {meal.items.length === 0 ? (
                    <p className="muted">{t.empty}</p>
                  ) : (
                    meal.items.map(item => (
                      <div className="food-row" key={item.id}>
                        <div className="food-info">
                          <strong>{item.food_name}</strong>
                          <span>
                            {item.amount_g} г · {item.energy_kcal ?? 0} {t.kcal}
                          </span>
                        </div>

                        <div className="row-actions">
                          <button
                            type="button"
                            onClick={() => addFavorite(item)}
                            title={t.addFavorite}
                          >
                            ★
                          </button>

                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                          >
                            ✎
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteFood(item.id)}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </section>
          )}

          {tab === 'favorites' && (
            <section className="content">
              <div className="card">
                <h2>{t.favorites}</h2>

                {favorites.length === 0 ? (
                  <p className="muted">{t.emptyFavorites}</p>
                ) : (
                  favorites.map(item => (
                    <div className="food-row" key={item.id}>
                      <div className="food-info">
                        <strong>{item.food_name}</strong>
                        <span>
                          {item.energy_kcal ?? 0} {t.kcal} · {item.amount_g} г
                        </span>
                      </div>

                      <div className="row-actions">
                        <button
                          type="button"
                          onClick={() => addFavoriteToDiary(item)}
                        >
                          +
                        </button>

                        <button
                          type="button"
                          onClick={() => removeFavorite(item.id)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {tab === 'water' && (
            <section className="content">
              <div className="card">
                <h2>{t.water}</h2>

                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                />

                <div className="water-total">
                  <strong>{waterTotal} мл</strong>
                  <span>{t.waterToday}</span>
                </div>

                <div className="quick-water">
                  {[150, 250, 300, 500].map(amount => (
                    <button
                      type="button"
                      key={amount}
                      onClick={() => addWater(amount)}
                    >
                      +{amount} мл
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={e => {
                    e.preventDefault();
                    addWater(customWater);
                  }}
                >
                  <label>{t.customWater}</label>
                  <input
                    type="number"
                    min="1"
                    value={customWater}
                    onChange={e => setCustomWater(e.target.value)}
                    placeholder="250"
                  />

                  <button type="submit">{t.add}</button>
                </form>
              </div>

              <div className="card">
                <h3>{t.waterWeek}</h3>

                <div className="water-chart">
                  {waterWeekStats.map(item => (
                    <div className="water-chart-column" key={item.date}>
                      <span>{item.amount}</span>
                      <div className="water-chart-track">
                        <div
                          className="water-chart-fill"
                          style={{
                            height: `${(item.amount / maxWater) * 100}%`
                          }}
                        />
                      </div>
                      <small>{item.label}</small>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <h3>{t.waterHistory}</h3>

                {waterEntries.length === 0 ? (
                  <p className="muted">{t.empty}</p>
                ) : (
                  waterEntries.map(item => (
                    <div className="food-row" key={item.id}>
                      <span>{item.amount_ml} мл</span>
                      <button
                        type="button"
                        onClick={() => deleteWater(item.id)}
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {tab === 'search' && (
            <section className="content">
              <div className="card">
                <h2>{t.photoTitle}</h2>
                <p>{t.photoDescription}</p>

                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoChange}
                />

                {photoPreview && (
                  <img
                    src={photoPreview}
                    alt="Food preview"
                    className="photo-preview"
                  />
                )}

                <button
                  type="button"
                  onClick={handlePhotoRecognition}
                  disabled={!photoFile || photoBusy}
                >
                  {photoBusy ? t.photoLoading : t.recognizePhoto}
                </button>

                {photoMessage && (
                  <p className="status-message">{photoMessage}</p>
                )}

                {photoResults.length > 0 && (
                  <div className="photo-results">
                    <h3>{t.photoResults}</h3>

                    {photoResults.map((result, index) => (
                      <button
                        type="button"
                        className="photo-result"
                        key={`${result.label}-${index}`}
                        onClick={() => selectPhotoFood(result)}
                      >
                        <span>
                          {result.label.replace(/_/g, ' ')}
                        </span>
                        <span>
                          {Math.round((result.score || 0) * 100)}%
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="card">
                <h2>{t.barcode}</h2>

                <input
                  value={barcodeInput}
                  onChange={e => setBarcodeInput(e.target.value)}
                  placeholder={t.barcodePlaceholder}
                />

                <button
                  type="button"
                  disabled={barcodeBusy}
                  onClick={useBarcodeDraft}
                >
                  {barcodeBusy ? t.loading : t.findBarcode}
                </button>

                <button
                  type="button"
                  className="secondary"
                  onClick={() => setScannerOpen(!scannerOpen)}
                >
                  {scannerOpen ? t.stopScanner : t.startScanner}
                </button>

                {scannerOpen && (
                  <video
                    id="barcode-video"
                    className="barcode-video"
                    autoPlay
                    muted
                    playsInline
                  />
                )}
              </div>

              <div className="card">
                <h2>{t.searchFood}</h2>

                <form
                  onSubmit={e => {
                    e.preventDefault();
                    search();
                  }}
                >
                  <input
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                  />

                  <button type="submit" disabled={searchBusy}>
                    {searchBusy ? t.loading : t.search}
                  </button>
                </form>

                {searchResults.map((food, index) => (
                  <div className="food-row" key={food.code || index}>
                    <div className="food-info">
                      <strong>
                        {food.food_name || food.product_name}
                      </strong>
                      <span>
                        {food.energy_kcal ?? 0} {t.kcal} / 100 г
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => selectFood(food)}
                    >
                      {t.select}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'stats' && (
            <section className="content">
              <div className="card">
                <h2>{t.stats}</h2>

                <select
                  value={statsPeriod}
                  onChange={e => setStatsPeriod(Number(e.target.value))}
                >
                  <option value={7}>7 {t.days}</option>
                  <option value={30}>30 {t.days}</option>
                </select>

                <div className="totals-grid">
                  <div className="total-box">
                    <strong>{Math.round(stats.averageKcal)}</strong>
                    <span>{t.averageKcal}</span>
                  </div>

                  <div className="total-box">
                    <strong>{stats.averageProtein.toFixed(1)} г</strong>
                    <span>{t.protein}</span>
                  </div>

                  <div className="total-box">
                    <strong>{stats.averageCarbs.toFixed(1)} г</strong>
                    <span>{t.carbs}</span>
                  </div>

                  <div className="total-box">
                    <strong>{stats.averageFat.toFixed(1)} г</strong>
                    <span>{t.fat}</span>
                  </div>
                </div>

                <p>{t.activeDays}: {stats.activeDays}</p>
              </div>

              <div className="card">
                <h3>{t.kcalChart}</h3>

                <div className="stats-chart">
                  {statsEntries.map(item => (
                    <div className="stats-chart-row" key={item.id}>
                      <span>{shortDate(item.consumed_at.slice(0, 10))}</span>

                      <div className="stats-chart-track">
                        <div
                          className="stats-chart-fill"
                          style={{
                            width: `${((Number(item.energy_kcal) || 0) / maxKcal) * 100}%`
                          }}
                        />
                      </div>

                      <strong>{Math.round(item.energy_kcal || 0)}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <h3>{t.macros}</h3>

                {[
                  [t.protein, stats.protein],
                  [t.carbs, stats.carbs],
                  [t.fat, stats.fat]
                ].map(([label, value]) => (
                  <div className="macro-row" key={label}>
                    <span>{label}</span>
                    <div className="macro-track">
                      <div
                        className="macro-fill"
                        style={{
                          width: `${(value / maxMacro) * 100}%`
                        }}
                      />
                    </div>
                    <strong>{value.toFixed(1)} г</strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {editingId && (
        <div className="modal-backdrop">
          <div className="card modal">
            <h2>{t.editFood}</h2>

            <form onSubmit={saveEdit}>
              <label>{t.foodName}</label>
              <input
                value={editForm.food_name}
                onChange={e =>
                  setEditForm({ ...editForm, food_name: e.target.value })
                }
                required
              />

              <label>{t.amount}</label>
              <input
                type="number"
                min="1"
                value={editForm.amount_g}
                onChange={e =>
                  setEditForm({ ...editForm, amount_g: e.target.value })
                }
                required
              />

              <label>{t.meal}</label>
              <select
                value={editForm.meal_type}
                onChange={e =>
                  setEditForm({ ...editForm, meal_type: e.target.value })
                }
              >
                {mealTypes.map(meal => (
                  <option key={meal.value} value={meal.value}>
                    {meal.label}
                  </option>
                ))}
              </select>

              <div className="form-grid">
                {[
                  ['energy_kcal', t.kcal],
                  ['protein_g', t.protein],
                  ['carbs_g', t.carbs],
                  ['fat_g', t.fat]
                ].map(([key, label]) => (
                  <div key={key}>
                    <label>{label}</label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={editForm[key]}
                      onChange={e =>
                        setEditForm({
                          ...editForm,
                          [key]: e.target.value
                        })
                      }
                    />
                  </div>
                ))}
              </div>

              <button type="submit" disabled={busy}>
                {t.save}
              </button>

              <button
                type="button"
                className="secondary"
                onClick={() => setEditingId(null)}
              >
                {t.cancel}
              </button>
            </form>
          </div>
        </div>
      )}

      {message && (
        <div className="message">
          {message}
          <button type="button" onClick={() => setMessage('')}>
            ×
          </button>
        </div>
      )}

      <footer className="footer">
        JURAFIT · {t.footer}
      </footer>
    </main>
  );
}
