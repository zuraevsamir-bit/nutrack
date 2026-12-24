import { useEffect, useMemo, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { pipeline } from '@huggingface/transformers';
import { supabase, supabaseConfigured, openedFromRecoveryLink } from './supabase';
import { authErrorText, ForgotPassword, NewPassword, WaterGoal, WeightChart, ExportDiary } from './extras';
import GoalCalculator from './GoalCalculator';
import LocalDishes from './LocalDishes';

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

const mealIdeaLibrary = {
  breakfast:[
    {name:'Овсянка с бананом и йогуртом',en:'Oatmeal with banana and yogurt',items:['овсянка','банан','йогурт'],tags:['овсянка','банан','йогурт','oats','banana','yogurt']},
    {name:'Яйца с тостом и овощами',en:'Eggs with toast and vegetables',items:['яйца','хлеб','помидор','огурец'],tags:['яйца','хлеб','помидор','огурец','eggs','bread','tomato','cucumber']},
    {name:'Творог с ягодами и фруктами',en:'Cottage cheese with berries and fruit',items:['творог','ягоды','фрукты'],tags:['творог','ягоды','фрукты','cottage cheese','berries','fruit']},
    {name:'Сырники с йогуртом',en:'Syrniki with yogurt',items:['творог','яйцо','мука','йогурт'],tags:['творог','яйцо','мука','йогурт','cottage cheese','egg','flour','yogurt']},
    {name:'Лаваш с сыром и зеленью',en:'Lavash with cheese and herbs',items:['лаваш','сыр','зелень'],tags:['лаваш','сыр','зелень','lavash','cheese','herbs']}
  ],
  lunch:[
    {name:'Курица с рисом и салатом',en:'Chicken with rice and salad',items:['курица','рис','овощной салат'],tags:['курица','рис','салат','chicken','rice','salad']},
    {name:'Гречка с грибами и яйцом',en:'Buckwheat with mushrooms and egg',items:['гречка','грибы','яйцо'],tags:['гречка','грибы','яйцо','buckwheat','mushrooms','egg']},
    {name:'Чечевичный суп с хлебом',en:'Lentil soup with bread',items:['чечевица','морковь','лук','хлеб'],tags:['чечевица','морковь','лук','хлеб','lentils','carrot','onion','bread']},
    {name:'Рыба с картофелем и овощами',en:'Fish with potatoes and vegetables',items:['рыба','картофель','овощи'],tags:['рыба','картофель','овощи','fish','potato','vegetables']},
    {name:'Паста с фасолью и томатами',en:'Pasta with beans and tomatoes',items:['макароны','фасоль','томаты'],tags:['макароны','фасоль','томаты','pasta','beans','tomatoes']}
  ],
  dinner:[
    {name:'Омлет с овощами и хлебом',en:'Vegetable omelet with bread',items:['яйца','овощи','хлеб'],tags:['яйца','овощи','хлеб','eggs','vegetables','bread']},
    {name:'Индейка с булгуром',en:'Turkey with bulgur',items:['индейка','булгур','овощи'],tags:['индейка','булгур','овощи','turkey','bulgur','vegetables']},
    {name:'Тушёная фасоль с рисом',en:'Stewed beans with rice',items:['фасоль','рис','морковь'],tags:['фасоль','рис','морковь','beans','rice','carrot']},
    {name:'Запечённая рыба с овощами',en:'Baked fish with vegetables',items:['рыба','овощи','лимон'],tags:['рыба','овощи','лимон','fish','vegetables','lemon']},
    {name:'Тофу с овощами и лапшой',en:'Tofu with vegetables and noodles',items:['тофу','овощи','лапша'],tags:['тофу','овощи','лапша','tofu','vegetables','noodles']}
  ],
  snack:[
    {name:'Йогурт с фруктом',en:'Yogurt with fruit',items:['йогурт','фрукты'],tags:['йогурт','фрукты','yogurt','fruit']},
    {name:'Орехи и яблоко',en:'Nuts and apple',items:['орехи','яблоко'],tags:['орехи','яблоко','nuts','apple']},
    {name:'Хлеб с сыром',en:'Bread with cheese',items:['хлеб','сыр'],tags:['хлеб','сыр','bread','cheese']},
    {name:'Банан и кефир',en:'Banana and kefir',items:['банан','кефир'],tags:['банан','кефир','banana','kefir']}
  ]
};

const scaleNutrition = (value,amount) => {
  if (value === '' || value == null) return null;
  const result = Number(value) * Number(amount) / 100;
  return Number.isFinite(result) ? Math.round(result * 10) / 10 : null;
};

const unscaleNutrition = (value,amount) => {
  const grams = Number(amount);
  const result = Number(value) * 100 / (grams > 0 ? grams : 100);
  return Number.isFinite(result) ? Math.round(result * 10) / 10 : 0;
};

let foodClassifierPromise = null;
const offlineSyncLocks = new Set();
const createUuid = () => window.crypto?.randomUUID ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&0x3|0x8)).toString(16);});

async function recognizeFoodPhoto(file) {
  if (!foodClassifierPromise) {
    foodClassifierPromise = pipeline(
      'image-classification',
      'onnx-community/swin-finetuned-food101-ONNX',
      { dtype:'q4' }
    );
  }

  let classifier;
  try { classifier = await foodClassifierPromise; }
  catch (error) { foodClassifierPromise = null; throw error; }
  const originalUrl = URL.createObjectURL(file);
  let cropUrl = null;
  let flipUrl = null;

  try {
    const originalResults = await classifier(originalUrl,{top_k:10});
    let cropResults = [];

    // A second, tighter view helps when the dish fills only part of the photo.
    try {
      const image = new Image();
      image.src = originalUrl;
      await new Promise((resolve,reject)=>{
        image.onload = resolve;
        image.onerror = reject;
      });

      const side = Math.min(image.naturalWidth,image.naturalHeight) * 0.82;
      const sx = (image.naturalWidth-side)/2;
      const sy = (image.naturalHeight-side)/2;
      const canvas = document.createElement('canvas');
      canvas.width = 384;
      canvas.height = 384;
      const context = canvas.getContext('2d');
      context.drawImage(image,sx,sy,side,side,0,0,384,384);

      const cropBlob = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.88));
      if (cropBlob) {
        cropUrl = URL.createObjectURL(cropBlob);
        cropResults = await classifier(cropUrl,{top_k:10});
        const flippedCanvas=document.createElement('canvas');
        flippedCanvas.width=384;
        flippedCanvas.height=384;
        const flippedContext=flippedCanvas.getContext('2d');
        flippedContext.translate(384,0);
        flippedContext.scale(-1,1);
        flippedContext.drawImage(canvas,0,0);
        const flippedBlob=await new Promise(resolve=>flippedCanvas.toBlob(resolve,'image/jpeg',0.88));
        if (flippedBlob) {
          flipUrl=URL.createObjectURL(flippedBlob);
          const flippedResults=await classifier(flipUrl,{top_k:10});
          cropResults=[...cropResults,...flippedResults.map(item=>({...item,score:(item.score||0)*0.65}))];
        }
      }
    } catch (cropError) {
      console.warn('Center-crop recognition skipped:',cropError);
    }

    const combined = new Map();
    for (const item of originalResults || []) {
      combined.set(item.label,{...item,score:(item.score || 0) * 0.6});
    }
    for (const item of cropResults || []) {
      const previous = combined.get(item.label);
      combined.set(item.label,{
        ...item,
        score:(previous?.score || 0) + (item.score || 0) * 0.4
      });
    }

    return [...combined.values()]
      .sort((a,b)=>b.score-a.score)
      .slice(0,5);
  } finally {
    URL.revokeObjectURL(originalUrl);
    if (cropUrl) URL.revokeObjectURL(cropUrl);
    if (flipUrl) URL.revokeObjectURL(flipUrl);
  }
}

const translations = {
  ru:{
    tagline:'ТВОЙ ДНЕВНИК ПИТАНИЯ',
    installApp:'Установить приложение', installIosHint:'Чтобы установить JURAFIT на iPhone: открой сайт именно в Safari → нажми «Поделиться» → «На экран Домой» → «Добавить». Это ограничение iOS — сайт не может выполнить добавление автоматически.', installManualHint:'Открой меню браузера и выбери «Установить приложение» или «Добавить на главный экран».',
    today:'Сегодня', diary:'Дневник', search:'Поиск продуктов',
    mealRoutine:'Регулярность питания', mealRoutineHint:'Отмечай приёмы пищи в течение дня — без оценок и ограничений.', mealDone:'Отмечено', mealProgress:'Приёмов пищи отмечено',
    calendar:'Календарь', calendarHint:'Нажми на день, чтобы открыть дневник.', monthFood:'Записи о еде', monthWater:'Вода', monthMeals:'Приёмы пищи', noActivity:'Нет отметок',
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
    grams:'Количество, г', kcal:'Калории', per100:'на 100 г',
    protein:'Белки', carbs:'Углеводы', fat:'Жиры',
    save:'Сохранить', delete:'Удалить',
    edit:'Изменить', cancel:'Отмена',
    email:'Электронная почта', password:'Пароль',
    login:'Войти', signup:'Регистрация', logout:'Выйти',
    noItems:'Записей пока нет',
    searchPlaceholder:'Например, банан...',
    searchStart:'Введи название продукта и нажми «Найти».',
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
    weeklyReport:'Итоги недели', streakTitle:'Серия активности', streakDays:'дней подряд', streakHint:'Дни с записями в дневнике', quickWater:'Быстро добавить воду', reportFoodDays:'Дней с записями еды', reportFoodEntries:'Записей о еде', reportWaterAverage:'Средний объём воды в день', reportMostActive:'Самый активный день', reportNoWater:'Нет записей о воде за неделю',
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
    photoChoose:'Выбрать из галереи',
    photoCamera:'Сделать фото камерой',
    photoRecognize:'Распознать еду',
    photoLoading:'Загружаем модель и анализируем фото...',
    photoResults:'Возможные варианты',
    photoNote:'ИИ определяет название блюда по фото, а калории и БЖУ подбираются отдельно из базы продуктов на 100 г. Это приблизительные данные — обязательно проверь их перед сохранением.',
    photoError:'Не удалось распознать фото. Попробуй другое изображение.',
    photoSelected:'Название и примерные КБЖУ перенесены в форму. Проверь данные и укажи вес.',
    photoSelectedNoNutrition:'Название перенесено в форму. Данные КБЖУ не найдены — заполни их вручную.',
    photoCorrectTitle:'Не угадал блюдо? Исправь название', photoCorrectHint:'Введи правильное название и найди КБЖУ в базе.', photoCorrectSearch:'Найти продукт', photoCorrectEmpty:'По этому названию ничего не найдено.', photoCorrectLoading:'Ищем продукт...'
  },
  en:{
    tagline:'YOUR NUTRITION JOURNAL',
    installApp:'Install app', installIosHint:'To install JURAFIT on iPhone: open this site in Safari → tap Share → Add to Home Screen → Add. iOS does not allow websites to add themselves automatically.', installManualHint:'Open your browser menu and choose “Install app” or “Add to Home Screen”.',
    today:'Today', diary:'Diary', search:'Food search',
    mealRoutine:'Meal routine', mealRoutineHint:'Tick meals as you have them — no scores or restrictions.', mealDone:'Done', mealProgress:'Meals checked',
    calendar:'Calendar', calendarHint:'Tap a day to open its diary.', monthFood:'Food entries', monthWater:'Water', monthMeals:'Meals', noActivity:'No activity',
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
    grams:'Amount, g', kcal:'Calories', per100:'per 100 g',
    protein:'Protein', carbs:'Carbs', fat:'Fat',
    save:'Save', delete:'Delete',
    edit:'Edit', cancel:'Cancel',
    email:'Email', password:'Password',
    login:'Sign in', signup:'Sign up', logout:'Sign out',
    noItems:'No entries yet',
    searchPlaceholder:'For example, banana...',
    searchStart:'Enter a food name and press Search.',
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
    weeklyReport:'Weekly overview', streakTitle:'Activity streak', streakDays:'days in a row', streakHint:'Days with diary entries', quickWater:'Quick water add', reportFoodDays:'Days with food entries', reportFoodEntries:'Food entries', reportWaterAverage:'Average water per day', reportMostActive:'Most active day', reportNoWater:'No water entries this week',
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
    photoChoose:'Choose from gallery',
    photoCamera:'Take a photo',
    photoRecognize:'Recognize food',
    photoLoading:'Loading model and analyzing photo...',
    photoResults:'Possible matches',
    photoNote:'AI identifies the food from the photo; calories and macros are matched separately from the food database per 100 g. These are estimates — check them before saving.',
    photoError:'Could not recognize this photo. Try another image.',
    photoFallback:'Advanced AI is not connected yet — using basic recognition.',
    photoSelected:'Food name and estimated macros added. Check them and set the amount.',
    photoSelectedNoNutrition:'Food name added. Nutrition data was not found — enter it manually.',
    photoCorrectTitle:'Wrong food label? Correct it', photoCorrectHint:'Enter the correct name and find nutrition data in the database.', photoCorrectSearch:'Find food', photoCorrectEmpty:'No foods found for this name.', photoCorrectLoading:'Searching...'
  }
};

async function findFoods(query) {
  const term = query.trim();
  if (!term) return [];

  const url =
    'https://world.openfoodfacts.org/cgi/search.pl?search_terms='+
    encodeURIComponent(term)+
    '&search_simple=1&action=process&json=1&page_size=50&lc=ru&fields=product_name,product_name_ru,product_name_en,brands,nutriments';

  const response = await fetch(url);
  if (!response.ok) throw new Error('Search unavailable');

  const data = await response.json();
  const normalize = value => String(value || '').trim().toLocaleLowerCase();
  const seen = new Set();

  return (data.products || [])
    .map(p=>{
      const n = p.nutriments || {};
      const name = p.product_name_ru || p.product_name || p.product_name_en || '';
      const kcal = n['energy-kcal_100g'] ?? (
        n.energy_100g != null ? Number(n.energy_100g)/4.184 : null
      );
      return {
        name,
        brand:p.brands || '',
        kcal:kcal == null ? null : Number(kcal),
        protein:n.proteins_100g == null ? null : Number(n.proteins_100g),
        carbs:n.carbohydrates_100g == null ? null : Number(n.carbohydrates_100g),
        fat:n.fat_100g == null ? null : Number(n.fat_100g)
      };
    })
    .filter(food=>food.name && [food.kcal,food.protein,food.carbs,food.fat].some(v=>Number.isFinite(v)))
    .filter(food=>{
      const key = normalize(food.name)+'|'+normalize(food.brand);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(food=>({
      ...food,
      _rank:
        (normalize(food.name)===normalize(term) ? 100 : 0) +
        (normalize(food.name).startsWith(normalize(term)) ? 30 : 0) +
        [food.kcal,food.protein,food.carbs,food.fat].filter(Number.isFinite).length * 5
    }))
    .sort((a,b)=>b._rank-a._rank)
    .slice(0,20)
    .map(({_rank,...food})=>food);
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
} export default function App() {
  const [lang,setLang] = useState('ru');
  const [profileSync,setProfileSync] = useState('local');
  const [profileSyncReady,setProfileSyncReady] = useState(false);
  const [nutritionGoals,setNutritionGoals] = useState({kcal:2000,protein:120,carbs:250,fat:70});
  const [goalsDraft,setGoalsDraft] = useState({kcal:2000,protein:120,carbs:250,fat:70});
  const [nutritionProfile,setNutritionProfile] = useState({goal:'maintain',preferredFoods:'',avoidFoods:''});
  const [bodyMeasurements,setBodyMeasurements] = useState([]);
  const [workoutLogs,setWorkoutLogs] = useState([]);
  const [mealPlan,setMealPlan] = useState({});
  const [shoppingList,setShoppingList] = useState([]);
  const [shoppingDraft,setShoppingDraft] = useState('');
  const [measurementDraft,setMeasurementDraft] = useState({date:today(),weight:'',waist:'',chest:'',notes:''});
  const [workoutDraft,setWorkoutDraft] = useState({name:'',sets:'3',reps:'10',weight:'',notes:''});
  const [mealPlanDraft,setMealPlanDraft] = useState({breakfast:'',lunch:'',dinner:'',snack:''});
  const [generatedMealPlan,setGeneratedMealPlan] = useState(null);
  const t = translations[lang];
  const [installPrompt,setInstallPrompt] = useState(null);
  const [installMessage,setInstallMessage] = useState('');
  const [appInstalled,setAppInstalled] = useState(false);

  const [session,setSession] = useState(null);
  const [recovery,setRecovery] = useState(openedFromRecoveryLink);
  const [profileOpen,setProfileOpen] = useState(false);
  const [profileName,setProfileName] = useState('');
  const [profileNameDraft,setProfileNameDraft] = useState('');
  const [profileAvatar,setProfileAvatar] = useState('');
  const [profileAvatarDraft,setProfileAvatarDraft] = useState('');
  const [profileBusy,setProfileBusy] = useState(false);
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [entries,setEntries] = useState([]);
  const [historyEntries,setHistoryEntries] = useState([]);
  const [historyQuery,setHistoryQuery] = useState('');
  const [historyBusy,setHistoryBusy] = useState(false);
  const [historyOpen,setHistoryOpen] = useState(false);
  const [mealTemplates,setMealTemplates] = useState(()=>{
    try { return JSON.parse(localStorage.getItem('jurafit-meal-templates') || '[]'); }
    catch { return []; }
  });
  const [templatesSync,setTemplatesSync] = useState('local');
  const [date,setDate] = useState(today);
  const [calendarMonth,setCalendarMonth] = useState(()=>today().slice(0,7));
  const [calendarFood,setCalendarFood] = useState([]);
  const [calendarWater,setCalendarWater] = useState([]);
  const [calendarBusy,setCalendarBusy] = useState(false);
  const [mealRoutine,setMealRoutine] = useState(()=>{
    try { return JSON.parse(localStorage.getItem('jurafit-meal-routine') || '{}'); }
    catch { return {}; }
  });
  const [tab,setTab] = useState('diary');
  const [toolsTab,setToolsTab] = useState('progress');
  const [quickMenuOpen,setQuickMenuOpen] = useState(false);
  const [form,setForm] = useState(initialForm);
  const [query,setQuery] = useState('');
  const [recentSearches,setRecentSearches] = useState([]);
  const [results,setResults] = useState([]);
  const [searchDone,setSearchDone] = useState(false);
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
  const [personalFoods,setPersonalFoods] = useState([]);
  const [personalFoodDraft,setPersonalFoodDraft] = useState({name:'',kcal:'',protein:'',carbs:'',fat:''});
  const [offlinePending,setOfflinePending] = useState([]);
  const [favoritesBusy,setFavoritesBusy] = useState(false);

  const [photoFile,setPhotoFile] = useState(null);
  const [photoPreview,setPhotoPreview] = useState('');
  const [photoResults,setPhotoResults] = useState([]);
  const [photoBusy,setPhotoBusy] = useState(false);
  const [photoMessage,setPhotoMessage] = useState('');
  const [photoCorrection,setPhotoCorrection] = useState('');
  const [photoCorrectionResults,setPhotoCorrectionResults] = useState([]);
  const [photoCorrectionBusy,setPhotoCorrectionBusy] = useState(false);
  const [photoCorrectionSearched,setPhotoCorrectionSearched] = useState(false);
  const [photoCorrections,setPhotoCorrections] = useState(()=>{
    try {
      return JSON.parse(localStorage.getItem('jurafit-photo-corrections') || '{}');
    } catch {
      return {};
    }
  });

  useEffect(()=>{
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    setAppInstalled(standalone);
    const onBeforeInstall = event=>{
      event.preventDefault();
      setInstallPrompt(event);
    };
    const onInstalled = ()=>{
      setAppInstalled(true);
      setInstallPrompt(null);
      setInstallMessage(lang==='ru'?'JURAFIT установлен!':'JURAFIT is installed!');
    };
    window.addEventListener('beforeinstallprompt',onBeforeInstall);
    window.addEventListener('appinstalled',onInstalled);
    return ()=>{
      window.removeEventListener('beforeinstallprompt',onBeforeInstall);
      window.removeEventListener('appinstalled',onInstalled);
    };
  },[lang]);

  function openSearchSection(id) {
    setTab('search');
    setQuickMenuOpen(false);
    setTimeout(()=>{
      const element=document.getElementById(id);
      if (!element) return;
      if (element.tagName==='DETAILS') element.open=true;
      element.scrollIntoView({behavior:'smooth',block:'start'});
    },50);
  }

  async function handleInstallApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === 'accepted') setInstallMessage(lang==='ru'?'Установка запущена.':'Installation started.');
      setInstallPrompt(null);
      return;
    }
    const isAppleMobile = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    setInstallMessage(isAppleMobile ? t.installIosHint : t.installManualHint);
  }

  useEffect(()=>{
    const userId=session?.user?.id;
    if (!userId || !supabase) {
      setProfileSyncReady(false);
      setProfileSync('local');
      return;
    }
    let cancelled=false;
    async function syncProfile() {
      setProfileSync('syncing');
      setProfileSyncReady(false);
      const {data:{user},error}=await supabase.auth.getUser();
      if (cancelled) return;
      if (error || !user) {
        setProfileSync('error');
        return;
      }
      const meta=user.user_metadata?.jurafit_preferences || {};
      const readLocal=(key,fallback)=>{
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
      };
      const localRoutine=readLocal('jurafit-meal-routine-'+userId,readLocal('jurafit-meal-routine',{}));
      const localCorrections=readLocal('jurafit-photo-corrections-'+userId,readLocal('jurafit-photo-corrections',{}));
      const routine={...localRoutine,...(meta.mealRoutine || {})};
      const corrections={...localCorrections,...(meta.photoCorrections || {})};
      const nextLang=meta.lang==='en' || meta.lang==='ru' ? meta.lang : (localStorage.getItem('jurafit-lang-'+userId) || localStorage.getItem('jurafit-lang') || 'ru');
      const nextGoals={kcal:2000,protein:120,carbs:250,fat:70,...(meta.nutritionGoals || {})};
      const nextNutritionProfile={goal:'maintain',preferredFoods:'',avoidFoods:'',...(meta.nutritionProfile || {})};
      setNutritionProfile(nextNutritionProfile);
      setBodyMeasurements(Array.isArray(meta.bodyMeasurements)?meta.bodyMeasurements:[]);
      setWorkoutLogs(Array.isArray(meta.workoutLogs)?meta.workoutLogs:[]);
      setMealPlan(meta.mealPlan && typeof meta.mealPlan==='object'?meta.mealPlan:{});
      setShoppingList(Array.isArray(meta.shoppingList)?meta.shoppingList:[]);
      setPersonalFoods(Array.isArray(meta.personalFoods)?meta.personalFoods:[]);
      try { setOfflinePending(JSON.parse(localStorage.getItem('jurafit-pending-'+userId) || '[]')); } catch { setOfflinePending([]); }
      setNutritionGoals(nextGoals);
      setGoalsDraft(nextGoals);
      setMealRoutine(routine);
      setPhotoCorrections(corrections);
      setLang(nextLang==='en'?'en':'ru');
      localStorage.setItem('jurafit-meal-routine-'+userId,JSON.stringify(routine));
      localStorage.setItem('jurafit-photo-corrections-'+userId,JSON.stringify(corrections));
      localStorage.setItem('jurafit-lang-'+userId,nextLang);
      localStorage.removeItem('jurafit-meal-routine');
      localStorage.removeItem('jurafit-photo-corrections');
      if (JSON.stringify(meta.mealRoutine || {})!==JSON.stringify(routine) ||
          JSON.stringify(meta.photoCorrections || {})!==JSON.stringify(corrections) ||
          meta.lang!==nextLang ||
          JSON.stringify(meta.nutritionGoals || {})!==JSON.stringify(nextGoals) ||
          JSON.stringify(meta.nutritionProfile || {})!==JSON.stringify(nextNutritionProfile) || !Array.isArray(meta.bodyMeasurements) || !Array.isArray(meta.workoutLogs) || !meta.mealPlan || !Array.isArray(meta.personalFoods) || !Array.isArray(meta.shoppingList)) {
        const {error:saveError}=await supabase.auth.updateUser({data:{jurafit_preferences:{...meta,lang:nextLang,mealRoutine:routine,photoCorrections:corrections,nutritionGoals:nextGoals,nutritionProfile:nextNutritionProfile,bodyMeasurements:Array.isArray(meta.bodyMeasurements)?meta.bodyMeasurements:[],workoutLogs:Array.isArray(meta.workoutLogs)?meta.workoutLogs:[],mealPlan:meta.mealPlan || {},personalFoods:Array.isArray(meta.personalFoods)?meta.personalFoods:[],shoppingList:Array.isArray(meta.shoppingList)?meta.shoppingList:[]}}});
        if (cancelled) return;
        if (saveError) {
          setProfileSync('error');
          setProfileSyncReady(true);
          return;
        }
      }
      if (cancelled) return;
      setProfileSync('synced');
      setProfileSyncReady(true);
    }
    syncProfile();
    return ()=>{cancelled=true};
  },[session?.user?.id]);

  useEffect(()=>{
    if (tab==='tools') setMealPlanDraft(mealPlan[date] || {breakfast:'',lunch:'',dinner:'',snack:''});
  },[tab,date,mealPlan]);

  useEffect(()=>{
    if (!profileSyncReady || !session?.user?.id || !supabase) return;
    const userId=session.user.id;
    localStorage.setItem('jurafit-meal-routine-'+userId,JSON.stringify(mealRoutine));
    localStorage.setItem('jurafit-photo-corrections-'+userId,JSON.stringify(photoCorrections));
    localStorage.setItem('jurafit-lang-'+userId,lang);
    const timer=setTimeout(async()=>{
      setProfileSync('syncing');
      const {data:{user}}=await supabase.auth.getUser();
      if (!user || user.id!==userId) return;
      const current=user.user_metadata?.jurafit_preferences || {};
      const {error}=await supabase.auth.updateUser({data:{jurafit_preferences:{...current,lang,mealRoutine,photoCorrections,nutritionGoals,nutritionProfile,bodyMeasurements,workoutLogs,mealPlan,personalFoods,shoppingList}}});
      setProfileSync(error?'error':'synced');
    },500);
    return ()=>clearTimeout(timer);
  },[profileSyncReady,session?.user?.id,lang,mealRoutine,photoCorrections,nutritionGoals,nutritionProfile,bodyMeasurements,workoutLogs,mealPlan,personalFoods,shoppingList]);

  useEffect(()=>{
    const user=session?.user;
    if (!user) {
      setProfileName('');
      return;
    }
    const name=String(user.user_metadata?.display_name || user.user_metadata?.full_name || '').trim();
    setProfileName(name);
    setProfileAvatar(String(user.user_metadata?.jurafit_avatar || ''));
  },[session?.user?.id,session?.user?.user_metadata?.display_name,session?.user?.user_metadata?.full_name]);

  async function saveProfileName() {
    const nextName=profileNameDraft.trim().slice(0,40);
    if (!session?.user || !nextName) return;
    setProfileBusy(true);
    const currentPreferences=session.user.user_metadata?.jurafit_preferences || {};
    const {data,error}=await supabase.auth.updateUser({data:{display_name:nextName,jurafit_avatar:profileAvatarDraft,jurafit_preferences:{...currentPreferences,nutritionProfile}}});
    setProfileBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setProfileName(data.user?.user_metadata?.display_name || nextName);
    setProfileAvatar(String(data.user?.user_metadata?.jurafit_avatar || profileAvatarDraft));
    setProfileOpen(false);
    setMessage(lang==='ru'?'Имя профиля сохранено':'Profile name saved');
  }

  useEffect(()=>{
    if (!supabase) return;

    supabase.auth.getSession().then(({data})=>setSession(data.session));

    const {data:listener} = supabase.auth.onAuthStateChange(
      (event,next)=>{ if (event==='PASSWORD_RECOVERY') setRecovery(true); setSession(next); }
    );

    return ()=>listener.subscription.unsubscribe();
  },[]);

  useEffect(()=>{
    const userId=session?.user?.id;
    if (!userId || !supabase) {
      setTemplatesSync('local');
      return;
    }
    let cancelled=false;
    async function syncTemplates() {
      setTemplatesSync('syncing');
      const {data:{user},error:userError}=await supabase.auth.getUser();
      if (cancelled) return;
      if (userError || !user) {
        setTemplatesSync('error');
        return;
      }
      const remote=Array.isArray(user.user_metadata?.jurafit_meal_templates)
        ? user.user_metadata.jurafit_meal_templates : [];
      const accountKey='jurafit-meal-templates-'+userId;
      const local=(()=>{try{return JSON.parse(localStorage.getItem(accountKey) || localStorage.getItem('jurafit-meal-templates') || '[]')}catch{return []}})();
      const byId=new Map();
      [...remote,...local].forEach(item=>byId.set(String(item.id),item));
      const merged=Array.from(byId.values()).slice(0,30);
      if (merged.length!==remote.length) {
        const {error}=await supabase.auth.updateUser({data:{jurafit_meal_templates:merged}});
        if (cancelled) return;
        if (error) {
          setTemplatesSync('error');
          setMealTemplates(merged);
          localStorage.setItem('jurafit-meal-templates-'+userId,JSON.stringify(merged));
          localStorage.removeItem('jurafit-meal-templates');
          return;
        }
      }
      if (cancelled) return;
      setMealTemplates(merged);
      localStorage.setItem('jurafit-meal-templates-'+userId,JSON.stringify(merged));
      localStorage.removeItem('jurafit-meal-templates');
      setTemplatesSync('synced');
    }
    syncTemplates();
    return ()=>{cancelled=true};
  },[session?.user?.id]);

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
    setPhotoCorrectionResults([]);
    setPhotoCorrectionSearched(false);
    setPhotoCorrection('');

    try {
      const predictions = await recognizeFoodPhoto(photoFile);
      const enriched = await Promise.all((predictions || []).map(async prediction=>{
        const originalName = String(prediction.label || '')
          .replace(/_/g,' ')
          .replace(/\s+/g,' ')
          .trim();
        const learnedName = photoCorrections[originalName.toLocaleLowerCase()];
        const name = learnedName || originalName;
        try {
          const matches = await findFoods(name);
          const nutrition = matches.find(food =>
            [food.kcal,food.protein,food.carbs,food.fat].some(value=>Number.isFinite(value))
          );
          return {...prediction,originalName,displayName:name,learned:Boolean(learnedName),nutrition:nutrition || null};
        } catch {
          return {...prediction,originalName,displayName:name,learned:Boolean(learnedName),nutrition:null};
        }
      }));
      setPhotoResults(enriched);
      setPhotoCorrection(enriched[0]?.displayName || '');
      setPhotoMessage('');
      if (!enriched.length) setPhotoMessage(t.photoError);
    } catch (error) {
      console.error('Photo recognition error:',error);
      foodClassifierPromise=null;
      setPhotoMessage(t.photoError);
    } finally {
      setPhotoBusy(false);
    }
  }

  function selectCorrectedPhotoFood(food) {
    const sourceName = photoResults[0]?.originalName ||
      String(photoResults[0]?.label || '').replace(/_/g,' ').replace(/\s+/g,' ').trim();
    const correctedName = String(food.name || photoCorrection).trim();

    if (sourceName && correctedName) {
      const next = {...photoCorrections,[sourceName.toLocaleLowerCase()]:correctedName};
      setPhotoCorrections(next);
      try {
        const key=session?.user?.id ? 'jurafit-photo-corrections-'+session.user.id : 'jurafit-photo-corrections';
        localStorage.setItem(key,JSON.stringify(next));
      } catch (error) {
        console.warn('Could not save photo correction:',error);
      }
    }

    selectFood(food);
  }

  async function searchCorrectedPhotoFood() {
    if (!photoCorrection.trim() || photoCorrectionBusy) return;
    setPhotoCorrectionBusy(true);
    setPhotoCorrectionResults([]);
    setPhotoCorrectionSearched(true);
    try {
      setPhotoCorrectionResults(await findFoods(photoCorrection));
    } catch {
      setPhotoMessage(t.photoError);
    } finally {
      setPhotoCorrectionBusy(false);
    }
  }

  function selectPhotoFood(result) {
    const name = result.displayName || String(result.label || '')
      .replace(/_/g,' ')
      .replace(/\s+/g,' ')
      .trim();

    if (!name) return;

    const nutrition = result.nutrition;
    setForm(current=>({
      ...initialForm,
      food_name:nutrition?.name || name,
      amount_g:'100',
      energy_kcal:nutrition?.kcal == null ? '' : String(Math.round(nutrition.kcal*10)/10),
      protein_g:nutrition?.protein == null ? '' : String(Math.round(nutrition.protein*10)/10),
      carbs_g:nutrition?.carbs == null ? '' : String(Math.round(nutrition.carbs*10)/10),
      fat_g:nutrition?.fat == null ? '' : String(Math.round(nutrition.fat*10)/10),
      meal_type:current.meal_type || 'snack'
    }));

    setPhotoMessage(nutrition ? t.photoSelected : t.photoSelectedNoNutrition);
    setTab('diary');
  }

  async function loadEntries(userId,selectedDate=date) {
    const start = new Date(selectedDate+'T00:00:00').toISOString();
    const end = new Date(moveDate(selectedDate,1)+'T00:00:00').toISOString();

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

  async function loadHistory(userId) {
    if (!userId) return;
    setHistoryBusy(true);
    const {data,error} = await supabase
      .from('food_entries')
      .select('*')
      .eq('user_id',userId)
      .order('consumed_at',{ascending:false})
      .limit(500);
    if (error) setMessage(error.message);
    else setHistoryEntries(data || []);
    setHistoryBusy(false);
  }

  function generateShoppingList() {
    const end=moveDate(today(),6);
    const planned=Object.entries(mealPlan).filter(([day,plan])=>day>=today() && day<=end && plan && typeof plan==='object');
    const found=new Map();
    planned.forEach(([day,plan])=>{
      mealTypes.forEach(type=>{
        const dish=String(plan[type]||'').trim();
        if(!dish) return;
        const normalized=dish.toLocaleLowerCase();
        const known=mealIdeaLibrary[type].find(item=>item.name.toLocaleLowerCase()===normalized || item.en.toLocaleLowerCase()===normalized);
        const ingredients=known?.items || [dish];
        ingredients.forEach(name=>{
          const key=name.toLocaleLowerCase();
          if(!found.has(key)) found.set(key,{id:'auto-'+key,name,checked:false,source:'auto'});
        });
      });
    });
    if(!found.size) {
      setMessage(lang==='ru'?'Сначала сохрани блюда в планировщике на ближайшие 7 дней.':'Save meals in the planner for the next 7 days first.');
      return;
    }
    setShoppingList(current=>{
      const manual=current.filter(item=>item.source==='manual');
      const checked=new Set(current.filter(item=>item.checked).map(item=>item.name.toLocaleLowerCase()));
      return [...Array.from(found.values()).map(item=>({...item,checked:checked.has(item.name.toLocaleLowerCase())})),...manual];
    });
    setMessage(lang==='ru'?'✓ Список покупок составлен по меню на 7 дней':'✓ Shopping list created from your 7-day menu');
  }

  function addShoppingItem(event) {
    event.preventDefault();
    const name=shoppingDraft.trim();
    if(!name) return;
    if(shoppingList.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())) {
      setMessage(lang==='ru'?'Этот продукт уже есть в списке':'This item is already on the list');
      return;
    }
    setShoppingList(current=>[{id:'manual-'+Date.now(),name,checked:false,source:'manual'},...current]);
    setShoppingDraft('');
  }

  function toggleShoppingItem(id) {
    setShoppingList(current=>current.map(item=>item.id===id?{...item,checked:!item.checked}:item));
  }

  function removeShoppingItem(id) {
    setShoppingList(current=>current.filter(item=>item.id!==id));
  }

  function generateDailyMenu() {
    const preferred=String(nutritionProfile.preferredFoods||'').toLocaleLowerCase().split(/[,;\\n]+/).map(x=>x.trim()).filter(Boolean);
    const avoid=String(nutritionProfile.avoidFoods||'').toLocaleLowerCase().split(/[,;\\n]+/).map(x=>x.trim()).filter(Boolean);
    const available=[...favorites.map(x=>x.food_name||x.name),...personalFoods.map(x=>x.name)].filter(Boolean).join(' ').toLocaleLowerCase();
    const next={};
    ['breakfast','lunch','dinner','snack'].forEach(type=>{
      const options=mealIdeaLibrary[type].filter(meal=>!avoid.some(word=>word && (meal.tags.join(' ')+' '+meal.name+' '+meal.en).toLocaleLowerCase().includes(word)));
      const ranked=options.map(meal=>({...meal,score:preferred.reduce((n,word)=>n+(meal.tags.join(' ').toLocaleLowerCase().includes(word)?3:0),0)+meal.tags.reduce((n,tag)=>n+(available.includes(tag.toLocaleLowerCase())?1:0),0)})).sort((a,b)=>b.score-a.score);
      const top=ranked.slice(0,Math.min(3,ranked.length));
      const pick=top[Math.floor(Math.random()*top.length)] || mealIdeaLibrary[type][0];
      next[type]=lang==='ru'?pick.name:pick.en;
    });
    setGeneratedMealPlan(next);
    setMealPlanDraft(next);
  }

  function useGeneratedMeal(type) {
    const name=generatedMealPlan?.[type];
    if(!name) return;
    setForm({...initialForm,food_name:name,meal_type:type});
    setTab('diary');
    setMessage(lang==='ru'?'Блюдо перенесено в форму дневника. Укажи количество и данные о питательности.':'Meal added to the diary form. Enter the amount and nutrition details.');
  }

  async function saveMealTemplate(items) {
    if (!items?.length) return;
    const suggested=(t[items[0].meal_type] || t.snack)+' '+new Date(items[0].consumed_at).toLocaleDateString(lang==='ru'?'ru-RU':'en-US');
    const name=window.prompt(lang==='ru'?'Название шаблона:':'Template name:',suggested);
    if (!name?.trim()) return;
    const template={id:Date.now(),name:name.trim(),meal_type:items[0].meal_type || 'snack',items:items.map(item=>({
      food_name:item.food_name,amount_g:Number(item.amount_g ?? 100),energy_kcal:item.energy_kcal,
      protein_g:item.protein_g,carbs_g:item.carbs_g,fat_g:item.fat_g
    }))};
    const next=[template,...mealTemplates].slice(0,30);
    setMealTemplates(next);
    localStorage.setItem(session?.user?.id ? 'jurafit-meal-templates-'+session.user.id : 'jurafit-meal-templates',JSON.stringify(next));
    if (session?.user && supabase) {
      setTemplatesSync('syncing');
      const {error}=await supabase.auth.updateUser({data:{jurafit_meal_templates:next}});
      setTemplatesSync(error?'error':'synced');
      setMessage(error
        ? (lang==='ru'?'Шаблон сохранён на этом устройстве, но не синхронизирован: ':'Saved locally, but cloud sync failed: ')+error.message
        : (lang==='ru'?'Шаблон сохранён и синхронизирован':'Template saved and synced'));
    } else {
      setMessage(lang==='ru'?'Шаблон сохранён на этом устройстве':'Template saved on this device');
    }
  }

  async function applyMealTemplate(template) {
    if (!session?.user || !template?.items?.length) return;
    setBusy(true);
    const payload=template.items.map(item=>({...item,user_id:session.user.id,meal_type:template.meal_type || 'snack',consumed_at:new Date(date+'T12:00:00').toISOString()}));
    const {error}=await supabase.from('food_entries').insert(payload);
    if(error) setMessage(error.message);
    else {
      setMessage(lang==='ru'?'✓ Шаблон добавлен в дневник':'✓ Template added to diary');
      await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
      await loadHistory(session.user.id);
    }
    setBusy(false);
  }

  async function deleteMealTemplate(id) {
    const next=mealTemplates.filter(item=>item.id!==id);
    setMealTemplates(next);
    localStorage.setItem(session?.user?.id ? 'jurafit-meal-templates-'+session.user.id : 'jurafit-meal-templates',JSON.stringify(next));
    if (session?.user && supabase) {
      setTemplatesSync('syncing');
      const {error}=await supabase.auth.updateUser({data:{jurafit_meal_templates:next}});
      setTemplatesSync(error?'error':'synced');
      if (error) setMessage((lang==='ru'?'Удалено на этом устройстве, но синхронизация не удалась: ':'Deleted locally, but sync failed: ')+error.message);
    }
  }

  async function repeatYesterday() {
    if (!session?.user) return;
    const yesterday=moveDate(date,-1);
    const start=new Date(yesterday+'T00:00:00').toISOString();
    const end=new Date(moveDate(yesterday,1)+'T00:00:00').toISOString();
    setBusy(true);
    const {data,error}=await supabase.from('food_entries').select('*').eq('user_id',session.user.id).gte('consumed_at',start).lt('consumed_at',end).order('consumed_at',{ascending:true});
    if (error) { setMessage(error.message); setBusy(false); return; }
    if (!data?.length) { setMessage(lang==='ru'?'За предыдущий день записей нет':'No entries found for the previous day'); setBusy(false); return; }
    if (!window.confirm(lang==='ru'?`Повторить все ${data.length} записей за ${yesterday} в выбранный день ${date}?`:`Copy all ${data.length} entries from ${yesterday} to ${date}?`)) { setBusy(false); return; }
    const payload=data.map(item=>({user_id:session.user.id,food_name:item.food_name,amount_g:item.amount_g,energy_kcal:item.energy_kcal,protein_g:item.protein_g,carbs_g:item.carbs_g,fat_g:item.fat_g,meal_type:item.meal_type || 'snack',consumed_at:new Date(date+'T12:00:00').toISOString()}));
    const {error:insertError}=await supabase.from('food_entries').insert(payload);
    if (insertError) setMessage(insertError.message);
    else {
      setMessage(lang==='ru'?'✓ Вчерашний дневник скопирован':'✓ Previous day copied');
      await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
      if (historyOpen) await loadHistory(session.user.id);
    }
    setBusy(false);
  }

  async function copyMealToDate(items) {
    if (!session?.user || !items?.length) return;
    const mealName=t[items[0].meal_type] || t.snack;
    if (!window.confirm(lang==='ru'?'Добавить весь приём пищи «'+mealName+'» ('+items.length+' поз.) в '+date+'?':'Copy this '+mealName+' ('+items.length+' items) to '+date+'?')) return;
    setBusy(true);
    const payload=items.map(item=>({
      user_id:session.user.id, food_name:item.food_name, amount_g:Number(item.amount_g ?? 100),
      energy_kcal:item.energy_kcal, protein_g:item.protein_g, carbs_g:item.carbs_g, fat_g:item.fat_g,
      meal_type:item.meal_type || 'snack', consumed_at:new Date(date+'T12:00:00').toISOString()
    }));
    const {error}=await supabase.from('food_entries').insert(payload);
    if (error) setMessage(error.message);
    else {
      setMessage(lang==='ru'?'✓ Приём пищи скопирован':'✓ Meal copied');
      await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
      await loadHistory(session.user.id);
    }
    setBusy(false);
  }

  async function deleteHistoryEntry(item) {
    if (!session?.user || !window.confirm(lang==='ru'?'Удалить эту запись?':'Delete this entry?')) return;
    const {error} = await supabase.from('food_entries').delete().eq('id',item.id).eq('user_id',session.user.id);
    if (error) setMessage(error.message);
    else {
      setHistoryEntries(current=>current.filter(entry=>entry.id!==item.id));
      if (item.consumed_at?.slice(0,10)===date) await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
      setMessage(lang==='ru'?'Запись удалена':'Entry deleted');
    }
  }

  useEffect(()=>{
    const userId=session?.user?.id;
    if (!userId || !supabase) return;
    const syncPending=async()=>{
      if (!navigator.onLine || offlineSyncLocks.has(userId)) return;
      offlineSyncLocks.add(userId);
      const key='jurafit-pending-'+userId;
      let queued=[];
      try { queued=JSON.parse(localStorage.getItem(key)||'[]'); } catch { queued=[]; }
      if (!queued.length) { setOfflinePending([]); offlineSyncLocks.delete(userId); return; }
      const remaining=[];
      let synced=0;
      try {
        for (const item of queued) {
          const {_localId,...storedPayload}=item;
          const payload={...storedPayload,id:storedPayload.id || (createUuid())};
          const {error}=await supabase.from('food_entries').upsert(payload,{onConflict:'id',ignoreDuplicates:true});
          if (error) remaining.push({...payload,_localId:item._localId || Date.now()});
          else synced++;
        }
        localStorage.setItem(key,JSON.stringify(remaining));
        setOfflinePending(remaining);
        if (synced>0) {
          await loadEntries(userId,date);
          await loadStats(userId,period);
          if (historyOpen) await loadHistory(userId);
          setMessage(lang==='ru'?`Синхронизировано записей: ${synced}`:`Entries synced: ${synced}`);
        }
      } finally { offlineSyncLocks.delete(userId); }
    };
    window.addEventListener('online',syncPending);
    syncPending();
    return ()=>window.removeEventListener('online',syncPending);
  },[session?.user?.id,date,period,lang,historyOpen]);

  async function loadFavorites(userId) {
    setFavoritesBusy(true);

    const {data,error} = await supabase
      .from('favorite_foods')
      .select('*')
      .eq('user_id',userId)
      .order('created_at',{ascending:false});

    if (error) {
      setMessage(error.message);
      setFavorites([]);
    } else {
      setFavorites(data || []);
    }

    setFavoritesBusy(false);
  }

  async function addFavorite(item) {
    if (!session?.user) return;

    const alreadyExists = favorites.some(
      favorite=>favorite.food_name.trim().toLowerCase()===item.food_name.trim().toLowerCase()
    );

    if (alreadyExists) {
      setMessage(t.alreadyFavorite);
      return;
    }

    const {error} = await supabase
      .from('favorite_foods')
      .insert({
        user_id:session.user.id,
        food_name:item.food_name,
        amount_g:item.amount_g ?? 100,
        energy_kcal:item.energy_kcal,
        protein_g:item.protein_g,
        carbs_g:item.carbs_g,
        fat_g:item.fat_g,
        meal_type:item.meal_type || 'snack'
      });

    if (error) {
      setMessage(error.message);
    } else {
      setMessage('⭐ '+t.favoriteAdded);
      await loadFavorites(session.user.id);
    }
  }

  async function removeFavorite(id) {
    if (!session?.user) return;

    const {error} = await supabase
      .from('favorite_foods')
      .delete()
      .eq('id',id)
      .eq('user_id',session.user.id);

    if (error) {
      setMessage(error.message);
    } else {
      setFavorites(current=>current.filter(item=>item.id!==id));
      setMessage(t.favoriteRemoved);
    }
  }

  async function addFavoriteToDiary(item) {
    if (!session?.user) return;

    setBusy(true);
    setMessage('');

    const {error} = await supabase
      .from('food_entries')
      .insert({
        user_id:session.user.id,
        food_name:item.food_name,
        amount_g:Number(item.amount_g ?? 100),
        energy_kcal:item.energy_kcal,
        protein_g:item.protein_g,
        carbs_g:item.carbs_g,
        fat_g:item.fat_g,
        meal_type:item.meal_type || 'snack',
        consumed_at:new Date(date+'T12:00:00').toISOString()
      });

    if (error) {
      setMessage(error.message);
    } else {
      setMessage('✓ '+t.addToDiary);
      await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
    }

    setBusy(false);
  }

  async function loadWater(userId,selectedDate=date) {
    const start = new Date(selectedDate+'T00:00:00').toISOString();
    const end = new Date(moveDate(selectedDate,1)+'T00:00:00').toISOString();

    const {data,error} = await supabase
      .from('water_entries')
      .select('*')
      .eq('user_id',userId)
      .gte('consumed_at',start)
      .lt('consumed_at',end)
      .order('consumed_at',{ascending:false});

    if (error) {
      setMessage(error.message);
      setWaterEntries([]);
    } else {
      setWaterEntries(data || []);
    }
  }

  async function loadWaterWeek(userId) {
    setWaterWeekBusy(true);

    const endDate = today();
    const startDate = moveDate(endDate,-6);

    const start = new Date(startDate+'T00:00:00').toISOString();
    const end = new Date(moveDate(endDate,1)+'T00:00:00').toISOString();

    const {data,error} = await supabase
      .from('water_entries')
      .select('*')
      .eq('user_id',userId)
      .gte('consumed_at',start)
      .lt('consumed_at',end)
      .order('consumed_at',{ascending:true});

    if (error) {
      setMessage(error.message);
      setWaterWeek([]);
    } else {
      setWaterWeek(data || []);
    }

    setWaterWeekBusy(false);
  }

  async function loadCalendar(userId,month) {
    setCalendarBusy(true);
    const [year,monthNumber] = month.split('-').map(Number);
    const startDate = `${month}-01`;
    const end = new Date(year,monthNumber,1);
    const endDate = `${end.getFullYear()}-${String(end.getMonth()+1).padStart(2,'0')}-01`;
    const start = new Date(startDate+'T00:00:00').toISOString();
    const finish = new Date(endDate+'T00:00:00').toISOString();
    const [foodResult,waterResult] = await Promise.all([
      supabase.from('food_entries').select('consumed_at').eq('user_id',userId).gte('consumed_at',start).lt('consumed_at',finish),
      supabase.from('water_entries').select('consumed_at').eq('user_id',userId).gte('consumed_at',start).lt('consumed_at',finish)
    ]);
    if (foodResult.error || waterResult.error) setMessage(foodResult.error?.message || waterResult.error?.message || t.error);
    setCalendarFood(foodResult.data || []);
    setCalendarWater(waterResult.data || []);
    setCalendarBusy(false);
  }

  async function loadStats(userId,days) {
    setStatsBusy(true);
    const endDate = today();
    const startDate = moveDate(endDate,-89);

    const {data,error} = await supabase
      .from('food_entries')
      .select('*')
      .eq('user_id',userId)
      .gte('consumed_at',new Date(startDate+'T00:00:00').toISOString())
      .lt('consumed_at',new Date(moveDate(endDate,1)+'T00:00:00').toISOString())
      .order('consumed_at',{ascending:true});

    if (error) {
      setMessage(error.message);
      setStatsEntries([]);
    } else setStatsEntries(data || []);

    setStatsBusy(false);
  }

  useEffect(()=>{
    const userId=session?.user?.id;
    if (userId) {
      try { setRecentSearches(JSON.parse(localStorage.getItem('jurafit-recent-searches-'+userId) || '[]').slice(0,8)); }
      catch { setRecentSearches([]); }
      loadEntries(userId,date);
      loadWater(session.user.id,date);
      loadWaterWeek(session.user.id);
      loadFavorites(session.user.id);
    } else {
      setEntries([]);
      setWaterEntries([]);
      setWaterWeek([]);
      setFavorites([]);
    }
  },[session?.user?.id,date]);

  useEffect(()=>{
    if (session?.user?.id) loadStats(session.user.id,period);
    else setStatsEntries([]);
  },[session?.user?.id,period]);

  async function auth(kind) {
    setBusy(true);
    setMessage('');

    try {
      const result = kind==='signup'
        ? await supabase.auth.signUp({email,password})
        : await supabase.auth.signInWithPassword({email,password});

      setMessage(result.error
        ? authErrorText(result.error.message,lang)
        : kind==='signup'
          ? 'Проверь почту для подтверждения регистрации.'
          : ''
      );
    } catch (error) {
      setMessage(authErrorText(error.message || t.error,lang));
    } finally {
      setBusy(false);
    }
  }

  function queueOfflineFood(payload) {
    const key='jurafit-pending-'+session.user.id;
    const queued=(()=>{try{return JSON.parse(localStorage.getItem(key)||'[]')}catch{return []}})();
    const safePayload={...payload,id:payload.id || (createUuid())};
    const next=[...queued.filter(item=>item.id!==safePayload.id),{...safePayload,_localId:Date.now()}];
    localStorage.setItem(key,JSON.stringify(next));
    setOfflinePending(next);
    return next.length;
  }

  async function saveFood(e) {
    e.preventDefault();
    if (!session?.user) return;

    const payload = {
      user_id:session.user.id,
      food_name:form.food_name.trim(),
      amount_g:Number(form.amount_g),
      energy_kcal:scaleNutrition(form.energy_kcal,form.amount_g),
      protein_g:scaleNutrition(form.protein_g,form.amount_g),
      carbs_g:scaleNutrition(form.carbs_g,form.amount_g),
      fat_g:scaleNutrition(form.fat_g,form.amount_g),
      meal_type:form.meal_type || 'snack',
      consumed_at:new Date(date+'T12:00:00').toISOString(),
      id:createUuid()
    };

    await saveEntry(payload,()=>setForm(initialForm));
  }

  async function addDish(entry) {
    if (!session?.user) return;
    await saveEntry({...entry,user_id:session.user.id,consumed_at:new Date(date+'T12:00:00').toISOString(),id:createUuid()});
  }

  async function saveEntry(payload,onSaved) {
    setBusy(true);
    setMessage('');

    try {
      if (!navigator.onLine) {
        queueOfflineFood(payload);
        onSaved?.();
        setMessage(lang==='ru'?'Сохранено на устройстве. Отправим при подключении к интернету.':'Saved on this device. It will sync when you are online.');
        return;
      }
      const {error} = await supabase.from('food_entries').insert(payload);

      if (error && /fetch|network|timeout|connection|offline/i.test(error.message || '')) {
        queueOfflineFood(payload);
        onSaved?.();
        setMessage(lang==='ru'?'Связь прервалась. Запись сохранена и будет синхронизирована автоматически.':'Connection interrupted. Entry saved and will sync automatically.');
      } else if (error) setMessage(error.message);
      else {
        onSaved?.();
        setMessage('✓ '+t.save);
        await loadEntries(session.user.id,date);
        await loadStats(session.user.id,period);
      }
    } catch (error) {
      setMessage(error.message || t.error);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(item) {
    setEditingEntry(item);
    setEditForm({
      food_name:item.food_name || '',
      amount_g:String(item.amount_g ?? '100'),
      energy_kcal:item.energy_kcal == null ? '' : String(unscaleNutrition(item.energy_kcal,item.amount_g)),
      protein_g:item.protein_g == null ? '' : String(unscaleNutrition(item.protein_g,item.amount_g)),
      carbs_g:item.carbs_g == null ? '' : String(unscaleNutrition(item.carbs_g,item.amount_g)),
      fat_g:item.fat_g == null ? '' : String(unscaleNutrition(item.fat_g,item.amount_g)),
      meal_type:mealTypes.includes(item.meal_type) ? item.meal_type : 'snack'
    });
    setMessage('');
  }

  async function saveEdit(e) {
    e.preventDefault();

    if (!editingEntry || !session?.user) return;

    if (!editForm.food_name.trim() || !Number.isFinite(Number(editForm.amount_g)) || Number(editForm.amount_g)<=0) {
      setMessage(lang==='ru'
        ? 'Проверь название и количество продукта.'
        : 'Check the food name and amount.'
      );
      return;
    }

    const numericFields = [
      editForm.energy_kcal,
      editForm.protein_g,
      editForm.carbs_g,
      editForm.fat_g
    ];

    if (numericFields.some(value=>value!=='' && (!Number.isFinite(Number(value)) || Number(value)<0))) {
      setMessage(lang==='ru'
        ? 'Питательные значения должны быть неотрицательными числами.'
        : 'Nutrition values must be non-negative numbers.'
      );
      return;
    }

    setEditBusy(true);
    setMessage('');

    const {error} = await supabase
      .from('food_entries')
      .update({
        food_name:editForm.food_name.trim(),
        amount_g:Number(editForm.amount_g),
        energy_kcal:scaleNutrition(editForm.energy_kcal,editForm.amount_g),
        protein_g:scaleNutrition(editForm.protein_g,editForm.amount_g),
        carbs_g:scaleNutrition(editForm.carbs_g,editForm.amount_g),
        fat_g:scaleNutrition(editForm.fat_g,editForm.amount_g),
        meal_type:editForm.meal_type
      })
      .eq('id',editingEntry.id)
      .eq('user_id',session.user.id);

    if (error) {
      setMessage(error.message);
    } else {
      setEditingEntry(null);
      setMessage('✓ '+t.saved);
      await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
      if (historyOpen) await loadHistory(session.user.id);
    }

    setEditBusy(false);
  }  async function addWater(amount) {
    const ml = Number(amount);

    if (!session?.user || !Number.isFinite(ml) || ml<=0 || ml>5000) {
      setMessage(lang==='ru'
        ? 'Введи объём от 1 до 5000 мл.'
        : 'Enter an amount from 1 to 5000 ml.'
      );
      return;
    }

    setWaterBusy(true);
    setMessage('');

    const {error} = await supabase
      .from('water_entries')
      .insert({
        user_id:session.user.id,
        amount_ml:Math.round(ml),
        consumed_at:new Date(date+'T12:00:00').toISOString()
      });

    if (error) {
      setMessage(t.waterError+': '+error.message);
    } else {
      setMessage('✓ '+t.waterAdded);
      await loadWater(session.user.id,date);
      await loadWaterWeek(session.user.id);
    }

    setWaterBusy(false);
  }

  async function deleteWater(id) {
    const {error} = await supabase
      .from('water_entries')
      .delete()
      .eq('id',id)
      .eq('user_id',session.user.id);

    if (error) setMessage(error.message);
    else {
      await loadWater(session.user.id,date);
      await loadWaterWeek(session.user.id);
    }
  }

  function savePersonalFood(e) {
    e.preventDefault();
    const name=personalFoodDraft.name.trim();
    if (!name || !Number.isFinite(Number(personalFoodDraft.kcal)) || Number(personalFoodDraft.kcal)<0) return;
    const item={id:Date.now(),name,kcal:Number(personalFoodDraft.kcal),protein:personalFoodDraft.protein===''?null:Number(personalFoodDraft.protein),carbs:personalFoodDraft.carbs===''?null:Number(personalFoodDraft.carbs),fat:personalFoodDraft.fat===''?null:Number(personalFoodDraft.fat),brand:lang==='ru'?'Мой продукт':'My food'};
    setPersonalFoods(current=>[item,...current.filter(food=>food.name.toLowerCase()!==name.toLowerCase())].slice(0,100));
    setPersonalFoodDraft({name:'',kcal:'',protein:'',carbs:'',fat:''});
    setMessage(lang==='ru'?'Свой продукт сохранён':'Custom food saved');
  }
  function removePersonalFood(id) { setPersonalFoods(current=>current.filter(food=>food.id!==id)); }

  async function search(searchTerm=query) {
    const searchValue=String(searchTerm || '').trim();
    if (!searchValue) return;
    setQuery(searchValue);
    setBusy(true);
    setSearchDone(true);
    setMessage('');
    const recentKey='jurafit-recent-searches-'+(session?.user?.id || 'guest');
    const recentNext=[searchValue,...recentSearches.filter(item=>item.toLocaleLowerCase()!==searchValue.toLocaleLowerCase())].slice(0,8);
    setRecentSearches(recentNext);
    try { localStorage.setItem(recentKey,JSON.stringify(recentNext)); } catch {}

    try {
      const remote=await findFoods(searchValue);
      const term=searchValue.toLocaleLowerCase();
      const local=personalFoods.filter(food=>food.name.toLocaleLowerCase().includes(term));
      setResults([...local,...remote.filter(food=>!local.some(item=>item.name.toLocaleLowerCase()===food.name.toLocaleLowerCase()))]);
    } catch {
      const term=searchValue.toLocaleLowerCase();
      const local=personalFoods.filter(food=>food.name.toLocaleLowerCase().includes(term));
      setResults(local);
      setMessage(local.length ? '' : (lang==='ru'?'Поиск недоступен без интернета.':'Search is unavailable offline.'));
    } finally {
      setBusy(false);
    }
  }

  function selectFood(food) {
    setForm({
      food_name:food.name || '',
      amount_g:'100',
      energy_kcal:food.kcal==null ? '' : String(Math.round(Number(food.kcal)*10)/10),
      protein_g:food.protein==null ? '' : String(food.protein),
      carbs_g:food.carbs==null ? '' : String(food.carbs),
      fat_g:food.fat==null ? '' : String(food.fat),
      meal_type:form.meal_type || 'snack'
    });

    setBarcodeDraft(null);
    setScannerOpen(false);
    setScannerMessage('');
    setTab('diary');
    setMessage(t.scanSuccess);
  }

  async function handleBarcode(barcode) {
    if (scanBusy) return;

    setScanBusy(true);
    setScannerMessage(t.scanLoading);
    setBarcodeDraft(null);

    try {
      const food = await findBarcode(barcode);

      if (!food.name) throw new Error('Product name unavailable');

      selectFood(food);
    } catch (error) {
      console.error('Barcode lookup error:',error);

      setScannerMessage(t.scanError);
      setBarcodeDraft({
        barcode,
        food_name:'',
        amount_g:'100',
        energy_kcal:'',
        protein_g:'',
        carbs_g:'',
        fat_g:''
      });
    } finally {
      setScanBusy(false);
    }
  }

  function useBarcodeDraft() {
    if (!barcodeDraft?.food_name.trim()) {
      setScannerMessage(lang==='ru'?'Введи название продукта.':'Enter a product name.');
      return;
    }

    selectFood({
      name:barcodeDraft.food_name,
      kcal:barcodeDraft.energy_kcal,
      protein:barcodeDraft.protein_g,
      carbs:barcodeDraft.carbs_g,
      fat:barcodeDraft.fat_g
    });

    setForm({
      food_name:barcodeDraft.food_name,
      amount_g:barcodeDraft.amount_g || '100',
      energy_kcal:barcodeDraft.energy_kcal,
      protein_g:barcodeDraft.protein_g,
      carbs_g:barcodeDraft.carbs_g,
      fat_g:barcodeDraft.fat_g,
      meal_type:form.meal_type || 'snack'
    });
  }

  useEffect(()=>{
    if (!scannerOpen) return;

    let cancelled = false;
    let controls = null;
    let handled = false;
    let video = null;

    const container = document.getElementById('jurafit-reader');
    if (!container) return;

    const reader = new BrowserMultiFormatReader();

    video = document.createElement('video');
    video.setAttribute('playsinline','true');
    video.setAttribute('autoplay','true');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.style.width = '100%';
    video.style.display = 'block';
    video.style.objectFit = 'contain';

    container.appendChild(video);

    async function startScanner() {
      try {
        const resultControls = await reader.decodeFromConstraints(
          {
            audio:false,
            video:{facingMode:{ideal:'environment'}}
          },
          video,
          (result)=>{
            if (cancelled || handled || !result) return;

            handled = true;
            const barcode = result.getText();

            if (controls) {
              controls.stop();
              controls = null;
            }

            if (video?.srcObject) {
              video.srcObject.getTracks().forEach(track=>track.stop());
              video.srcObject = null;
            }

            setScannerOpen(false);
            handleBarcode(barcode);
          }
        );

        controls = resultControls;

        if (cancelled && controls) {
          controls.stop();
          controls = null;
        }
      } catch (error) {
        console.error('Scanner error:',error);
        if (!cancelled) setScannerMessage(t.cameraError);
      }
    }

    startScanner();

    return ()=>{
      cancelled = true;

      if (controls) {
        controls.stop();
        controls = null;
      }

      if (video?.srcObject) {
        video.srcObject.getTracks().forEach(track=>track.stop());
        video.srcObject = null;
      }

      if (video) video.remove();
    };
  },[scannerOpen]);

  async function deleteFood(id) {
    if (!window.confirm(t.deleteConfirm)) return;

    const {error} = await supabase
      .from('food_entries')
      .delete()
      .eq('id',id)
      .eq('user_id',session.user.id);

    if (error) setMessage(error.message);
    else {
      setMessage(lang==='ru'?'Запись удалена':'Entry deleted');
      await loadEntries(session.user.id,date);
      await loadStats(session.user.id,period);
    }
  }

  const totals = useMemo(()=>entries.reduce((a,x)=>({
    kcal:a.kcal+Number(x.energy_kcal || 0),
    protein:a.protein+Number(x.protein_g || 0),
    carbs:a.carbs+Number(x.carbs_g || 0),
    fat:a.fat+Number(x.fat_g || 0)
  }),{kcal:0,protein:0,carbs:0,fat:0}),[entries]);

  const smartSuggestions = useMemo(()=>{
    const names = entries.map(item=>String(item.food_name||'').toLocaleLowerCase());
    const joined = names.join(' ');
    const suggestions = [];
    const hasFruitVeg = /(яблок|банан|апельсин|ягод|овощ|салат|помидор|огур|морков|капуст|фрукт|fruit|vegetable|salad|tomato|cucumber|carrot|broccoli)/i.test(joined);
    const hasProtein = /(куриц|говядин|рыб|яйц|творог|йогурт|фасол|чечевиц|нут|тофу|chicken|beef|fish|egg|cottage|yogurt|beans|lentil|tofu)/i.test(joined);
    const hasGrain = /(рис|греч|овся|макарон|хлеб|картоф|булгур|rice|oat|pasta|bread|potato|quinoa)/i.test(joined);
    if (!hasFruitVeg) suggestions.push(lang==='ru'?'Добавь к одному из приёмов пищи фрукт или овощ — например, яблоко, помидор или салат.':'Add a fruit or vegetable to a meal — for example, an apple, tomato or salad.');
    if (!hasProtein) suggestions.push(lang==='ru'?'Для разнообразия можно выбрать источник белка: яйца, рыбу, бобовые, йогурт или тофу.':'For variety, consider a protein source such as eggs, fish, beans, yogurt or tofu.');
    if (!hasGrain) suggestions.push(lang==='ru'?'Можно дополнить рацион сытным гарниром: рисом, гречкой, овсянкой или картофелем.':'You could add a satisfying side such as rice, oats, buckwheat or potatoes.');
    const missing = mealTypes.filter(type=>!entries.some(item=>(item.meal_type||'snack')===type));
    if (entries.length===0) suggestions.unshift(lang==='ru'?'Начни с обычного приёма пищи и добавь его в дневник — помощник подскажет идеи по мере заполнения.':'Start by logging a regular meal — suggestions become more useful as your diary fills.');
    else if (missing.length) suggestions.push((lang==='ru'?'В дневнике пока нет отметок: ':'Not logged yet: ')+missing.map(type=>t[type].toLowerCase()).join(', ')+(lang==='ru'?'. Это не обязательный график — ориентируйся на свой режим и аппетит.':'. This is not a required schedule — follow your own routine and appetite.'));
    return suggestions.slice(0,3);
  },[entries,lang,t]);
  const groupedEntries = useMemo(()=>{
    const groups = {};
    mealTypes.forEach(type=>groups[type]=[]);
    entries.forEach(item=>{
      const type = mealTypes.includes(item.meal_type) ? item.meal_type : 'snack';
      groups[type].push(item);
    });
    return groups;
  },[entries]);

  const waterTotal = useMemo(
    ()=>waterEntries.reduce((sum,item)=>sum+Number(item.amount_ml || 0),0),
    [waterEntries]
  );

  const waterWeekStats = useMemo(()=>{
    const map = {};

    for (let i=6;i>=0;i--) {
      const day = moveDate(today(),-i);
      map[day] = {date:day,total:0};
    }

    waterWeek.forEach(item=>{
      const d = new Date(item.consumed_at);
      const day = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

      if (map[day]) {
        map[day].total += Number(item.amount_ml || 0);
      }
    });

    return Object.values(map);
  },[waterWeek]);

  const maxWater = Math.max(1,...waterWeekStats.map(x=>x.total));

  const stats = useMemo(()=>{
    const map = {};

    for (let i=period-1;i>=0;i--) {
      const day = moveDate(today(),-i);
      map[day] = {date:day,kcal:0,protein:0,carbs:0,fat:0,count:0};
    }

    statsEntries.forEach(item=>{
      const d = new Date(item.consumed_at);
      const day = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      if (!map[day]) return;

      map[day].kcal += Number(item.energy_kcal || 0);
      map[day].protein += Number(item.protein_g || 0);
      map[day].carbs += Number(item.carbs_g || 0);
      map[day].fat += Number(item.fat_g || 0);
      map[day].count++;
    });

    const list = Object.values(map);
    const active = list.filter(x=>x.count>0);
    const sum = active.reduce((a,x)=>({
      kcal:a.kcal+x.kcal,
      protein:a.protein+x.protein,
      carbs:a.carbs+x.carbs,
      fat:a.fat+x.fat
    }),{kcal:0,protein:0,carbs:0,fat:0});

    return {
      list,active,sum,
      days:active.length,
      count:statsEntries.length,
      average:{
        kcal:active.length ? sum.kcal/active.length : 0,
        protein:active.length ? sum.protein/active.length : 0,
        carbs:active.length ? sum.carbs/active.length : 0,
        fat:active.length ? sum.fat/active.length : 0
      }
    };
  },[statsEntries,period]);

  const maxKcal = Math.max(1,...stats.list.map(x=>x.kcal));
  const maxMacro = Math.max(1,...stats.list.flatMap(x=>[x.protein,x.carbs,x.fat]));
  const weeklyStats = stats.list.slice(-7);
  const activityStreak = useMemo(()=>{
    const activeDates = new Set(statsEntries.map(item=>{const d=new Date(item.consumed_at);return String(d.getFullYear())+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}));
    let cursor=activeDates.has(today())?today():moveDate(today(),-1); let count=0;
    while(activeDates.has(cursor) && count<90){count++;cursor=moveDate(cursor,-1);} return count;
  },[statsEntries]);

  const calendarCells = useMemo(()=>{
    const [year,monthNumber] = calendarMonth.split('-').map(Number);
    const first = new Date(year,monthNumber-1,1);
    const offset = (first.getDay()+6)%7;
    const count = new Date(year,monthNumber,0).getDate();
    const foodDays = new Set(calendarFood.map(item=>{
      const d = new Date(item.consumed_at);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }));
    const waterDays = new Set(calendarWater.map(item=>{
      const d = new Date(item.consumed_at);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }));
    return [...Array(offset).fill(null),...Array.from({length:count},(_,i)=>{
      const day = String(i+1).padStart(2,'0');
      const key = `${calendarMonth}-${day}`;
      return {key,day,food:foodDays.has(key),water:waterDays.has(key),meals:Object.values(mealRoutine[key]||{}).some(Boolean),future:key>today()};
    })];
  },[calendarMonth,calendarFood,calendarWater,mealRoutine]);

  useEffect(()=>{
    if (tab==='calendar' && session?.user?.id) loadCalendar(session.user.id,calendarMonth);
  },[tab,session?.user?.id,calendarMonth]);

  const shiftCalendarMonth = amount=>{
    const [year,monthNumber] = calendarMonth.split('-').map(Number);
    const d = new Date(year,monthNumber-1+amount,1);
    setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);
  };

  const shortDate = value=>{
    const d = new Date(value+'T12:00:00');
    return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}`;
  };

  const shortDay = value=>{
    const d = new Date(value+'T12:00:00');
    return d.toLocaleDateString(lang==='ru'?'ru-RU':'en-US',{weekday:'short'});
  };

  if (!supabaseConfigured) {
    return <main className="shell">
      <h1>JURAFIT</h1>
      <section className="panel">
        <h2>Подключение Supabase не настроено</h2>
        <p>Проверь настройки подключения.</p>
      </section>
    </main>;
  }  return <main className="shell jf">
    <header className="jf-header">
      <div className="brand">
        <div className="logo">J</div>
        <div>
          <h1>JURAFIT</h1>
          <p>{t.tagline}</p>
        </div>
      </div>

      <div className="actions">
        {!session && !appInstalled && <button className="ghost jf-install-button" type="button" onClick={handleInstallApp}>
          <img src="/nutrack/icon.svg" alt="" className="jf-app-avatar" />
          <span>{t.installApp}</span>
        </button>}
        {!session && <button className="lang" onClick={()=>setLang(lang==='ru'?'en':'ru')}>
          {lang.toUpperCase()}
        </button>}

        {session && <button className="ghost" type="button" onClick={()=>{setProfileNameDraft(profileName);setProfileAvatarDraft(profileAvatar);setProfileOpen(true);}} style={{display:'inline-flex',alignItems:'center',gap:'7px'}}>
          <span style={{width:'28px',height:'28px',borderRadius:'50%',display:'grid',placeItems:'center',background:'var(--primary)',color:'var(--on-primary)',fontWeight:900,fontSize:'12px'}}>{profileAvatar || (profileName || session.user.email || 'J').trim().slice(0,1).toUpperCase()}</span>
          <span>{lang==='ru'?'Профиль':'Profile'}</span>
        </button>}
      </div>
    </header>
    {installMessage && <p className="message" role="status">{installMessage}</p>}

    {recovery && session ? (
      <NewPassword lang={lang} onDone={text=>{setRecovery(false);setMessage(text);}} />
    ) : !session ? (
      <section className="panel auth">
        <h2>{t.welcome}</h2>
        <p className="muted">{t.subtitle}</p>

        <label>{t.email}
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} />
        </label>

        <label>{t.password}
          <input type="password" value={password} onChange={e=>setPassword(e.target.value)} />
        </label>

        <div className="buttons">
          <button disabled={busy || !email || password.length<6} onClick={()=>auth('login')}>
            {t.login}
          </button>
          <button className="secondary" disabled={busy || !email || password.length<6} onClick={()=>auth('signup')}>
            {t.signup}
          </button>
        </div>
        <ForgotPassword lang={lang} email={email} />
      </section>
    ) : <>
      <nav className="jf-nav jf-bottom-nav" aria-label={lang==='ru'?'Основная навигация':'Main navigation'}>
        <button className={tab==='diary'?'active':''} onClick={()=>setTab('diary')} aria-label={t.diary}><span className="jf-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg></span><small>{t.diary}</small></button>
        <button className={tab==='search'?'active':''} onClick={()=>setTab('search')} aria-label={t.search}><span className="jf-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg></span><small>{lang==='ru'?'Поиск':'Search'}</small></button>
        <button className={tab==='favorites'?'active':''} onClick={()=>setTab('favorites')} aria-label={t.favorites}><span className="jf-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg></span><small>{lang==='ru'?'Избранное':'Saved'}</small></button>
        <button className={tab==='water'?'active':''} onClick={()=>setTab('water')} aria-label={t.water}><span className="jf-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg></span><small>{t.water}</small></button>
        <button className={tab==='statistics'?'active':''} onClick={()=>setTab('statistics')} aria-label={t.statistics}><span className="jf-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20v-7M12 20V4M19 20v-11"/></svg></span><small>{lang==='ru'?'Стат.':'Stats'}</small></button>
        <button className={tab==='tools'?'active':''} onClick={()=>setTab('tools')} aria-label={lang==='ru'?'Прогресс и тренировки':'Progress and workouts'}><span className="jf-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg></span><small>{lang==='ru'?'Ещё':'More'}</small></button>
      </nav>

      {tab==='calendar' && <section className="panel">
        <h2>{t.calendar}</h2>
        <p className="muted">{t.calendarHint}</p>
        <div className="date-controls" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px'}}>
          <button className="secondary" onClick={()=>shiftCalendarMonth(-1)}>←</button>
          <strong>{new Date(calendarMonth+'-01T12:00:00').toLocaleDateString(lang==='ru'?'ru-RU':'en-US',{month:'long',year:'numeric'})}</strong>
          <button className="secondary" disabled={calendarMonth>=today().slice(0,7)} onClick={()=>shiftCalendarMonth(1)}>→</button>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(7,minmax(0,1fr))',gap:'6px',marginTop:'16px'}}>
          {(lang==='ru'?['Пн','Вт','Ср','Чт','Пт','Сб','Вс']:['Mo','Tu','We','Th','Fr','Sa','Su']).map((name,i)=><div key={name} style={{textAlign:'center',fontSize:'12px',color:'var(--muted,var(--muted))',padding:'6px 0'}}>{name}</div>)}
          {calendarCells.map((cell,i)=>cell ? <button key={cell.key} type="button" disabled={cell.future} onClick={()=>{setDate(cell.key);setTab('diary');}} style={{minHeight:'54px',padding:'5px 2px',borderRadius:'10px',border:cell.key===date?'2px solid var(--primary)':'1px solid var(--border,var(--border))',background:cell.key===today()?'var(--primary-soft)':'var(--soft)',color:'inherit',opacity:cell.future?.35:1}}>
            <strong style={{display:'block',fontSize:'14px'}}>{cell.day}</strong>
            <span style={{display:'flex',justifyContent:'center',gap:'3px',marginTop:'5px',minHeight:'6px'}}>
              {cell.food && <i style={{width:'5px',height:'5px',borderRadius:'50%',background:'var(--primary)'}}/>}
              {cell.water && <i style={{width:'5px',height:'5px',borderRadius:'50%',background:'var(--accent)'}}/>}
              {cell.meals && <i style={{width:'5px',height:'5px',borderRadius:'50%',background:'var(--warm)'}}/>}
            </span>
          </button> : <span key={'blank-'+i}/>) }
        </div>
        <div style={{display:'flex',flexWrap:'wrap',gap:'14px',marginTop:'16px',fontSize:'12px',color:'var(--muted,var(--muted))'}}>
          <span>🟢 {t.monthFood}</span><span>🔵 {t.monthWater}</span><span>🟡 {t.monthMeals}</span>
        </div>
        {calendarBusy && <p className="muted">{t.loading}</p>}
      </section>}

      {tab==='diary' && <>
        <section className="jf-dashboard">
          <div className="jf-calorie-card">
            <div className="jf-calorie-ring" role="img" aria-label={Math.round(totals.kcal)+(lang==='ru'?' ккал ':' kcal ')+(lang==='ru'?'за день':'today')}>
              <svg viewBox="0 0 150 150" aria-hidden="true"><circle className="jf-ring-track" cx="75" cy="75" r="64"/><circle className="jf-ring-value" cx="75" cy="75" r="64" style={{strokeDasharray:402,strokeDashoffset:402-(402*Math.min(100,Math.max(0,totals.kcal/Math.max(Number(nutritionGoals.kcal)||1,1)*100))/100)}}/></svg>
              <div className="jf-ring-center"><strong>{Math.round(totals.kcal).toLocaleString()}</strong><span>{lang==='ru'?'ккал':'kcal'}</span></div>
            </div>
            <div className="jf-calorie-copy"><span>{lang==='ru'?'СЪЕДЕНО ЗА ДЕНЬ':'CONSUMED TODAY'}</span><b>{t.total}</b><small>{lang==='ru'?`Ориентир: ${nutritionGoals.kcal} ккал`:`Daily reference: ${nutritionGoals.kcal} kcal`}</small></div>
          </div>
          <div className="jf-macro-dashboard">
            {[
              {key:'protein',name:t.protein,value:totals.protein,color:'protein'},
              {key:'carbs',name:t.carbs,value:totals.carbs,color:'carbs'},
              {key:'fat',name:t.fat,value:totals.fat,color:'fat'}
            ].map(item=><div className={'jf-dash-macro '+item.color} key={item.key}>
              <div><b>{item.name}</b><strong>{item.value.toFixed(1)} <small>{lang==='ru'?'г':'g'}</small></strong></div>
              <div className="jf-dash-track"><i style={{width:(Math.max(0,Math.min(100,item.value/Math.max(Number(nutritionGoals[item.key])||1,1)*100))+'%')}} /></div>
            </div>)}
          </div>
        </section>

        <section className="jf-quick-actions">
          <button type="button" className="jf-quick-primary" onClick={()=>setTab('search')}>
            <span className="jf-quick-icon">＋</span>
            <span><b>{lang==='ru'?'Добавить еду':'Add food'}</b><small>{lang==='ru'?'Поиск и фото':'Search and photo'}</small></span>
          </button>
          <button type="button" onClick={()=>openSearchSection('jf-photo')}>
            <svg className="jf-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h3l1.5-2h7l1.5 2h3A1.5 1.5 0 0 1 21.5 9v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z"/><circle cx="12" cy="13" r="3.5"/></svg>
            <span>{lang==='ru'?'Фото':'Photo'}</span>
          </button>
          <button type="button" onClick={()=>{setScannerMessage('');setBarcodeDraft(null);setScannerOpen(true);openSearchSection('jf-scanner');}}>
            <svg className="jf-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v14M6 5v14M9 5v14M12 5v14M14 5v14M17 5v14M19 5v14M21 5v14"/></svg>
            <span>{lang==='ru'?'Штрихкод':'Barcode'}</span>
          </button>
          <button type="button" onClick={repeatYesterday} disabled={busy}>
            <span className="jf-quick-icon">⟳</span>
            <span>{lang==='ru'?'Повторить вчера':'Repeat yesterday'}</span>
          </button>
        </section>

        <section className="jf-streak-water">
          <div className="jf-streak-card"><span className="jf-streak-icon">🔥</span><div><small>{t.streakTitle}</small><strong>{activityStreak} {t.streakDays}</strong><span>{t.streakHint}</span></div></div>
          <div className="jf-water-quick"><div className="jf-water-quick-head"><b>💧 {t.water}</b><strong>{waterTotal.toLocaleString()} {lang==='ru'?'мл':'ml'}</strong></div><small>{t.quickWater}</small><div className="jf-water-quick-buttons">{[250,500].map(amount=><button type="button" key={amount} disabled={waterBusy} onClick={()=>addWater(amount)}>+{amount} {lang==='ru'?'мл':'ml'}</button>)}</div></div>
        </section>

        <section className="panel jf-smart-helper">
          <div className="jf-smart-head"><span className="jf-smart-icon">✦</span><div><h3>{lang==='ru'?'Умный помощник':'Smart assistant'}</h3><p>{lang==='ru'?'Небольшие идеи для разнообразного питания':'Small ideas for a varied, balanced diet'}</p></div></div>
          <div className="jf-smart-tips">
            {smartSuggestions.map((tip,index)=><div className="jf-smart-tip" key={index}><span>{index+1}</span><p>{tip}</p></div>)}
          </div>
          <small className="jf-smart-note">{lang==='ru'?'Это идеи, а не правила. Не нужно стремиться выполнить всё сразу.':'These are ideas, not rules. You do not need to do everything at once.'}</small>
        </section>


        <section className="panel">
          <h2>{t.chooseDate}</h2>
          <div className="date-controls">
            <button className="secondary" onClick={()=>setDate(d=>moveDate(d,-1))}>←</button>
            <input type="date" value={date} max={today()} onChange={e=>e.target.value && setDate(e.target.value)} />
            <button className="secondary" disabled={date>=today()} onClick={()=>setDate(d=>moveDate(d,1))}>→</button>
          </div>
          <div className="jf-diary-tools">
            <button className="ghost" onClick={()=>setDate(today())}>{t.today}</button>
            <button className="ghost" type="button" onClick={()=>setTab('calendar')}>{lang==='ru'?'Календарь':'Calendar'}</button>
          </div>
        </section>

        <section className="panel jf-history-panel">
          <button type="button" className="jf-history-toggle" onClick={()=>{
            const opening=!historyOpen;
            setHistoryOpen(opening);
            if (opening) loadHistory(session.user.id);
          }}>
            <span><b>{lang==='ru'?'История питания':'Food history'}</b><small>{lang==='ru'?'Все прошлые записи':'Your past entries'}</small></span>
            <strong>{historyOpen?'−':'＋'}</strong>
          </button>
          {historyOpen && <>
            <input
              type="search"
              value={historyQuery}
              onChange={e=>setHistoryQuery(e.target.value)}
              placeholder={lang==='ru'?'Поиск по названию блюда...':'Search food entries...'}
              aria-label={lang==='ru'?'Поиск по истории':'Search history'}
            />
            {historyBusy ? <p className="muted">{t.loading}</p> : (() => {
              const term=historyQuery.trim().toLocaleLowerCase();
              const grouped=new Map();
              historyEntries.forEach(item=>{
                const key=item.consumed_at?.slice(0,10)+'|'+(item.meal_type || 'snack');
                if (!grouped.has(key)) grouped.set(key,{key,date:item.consumed_at?.slice(0,10),meal:item.meal_type || 'snack',items:[]});
                grouped.get(key).items.push(item);
              });
              const groups=[...grouped.values()].filter(group=>!term || group.items.some(item=>String(item.food_name || '').toLocaleLowerCase().includes(term)));
              return groups.length ? <div className="jf-history-list">
                {groups.map(group=>{
                  const dateLabel=new Date(group.date+'T12:00:00').toLocaleDateString(lang==='ru'?'ru-RU':'en-US',{day:'numeric',month:'short',year:'numeric'});
                  const visibleItems=group.items.filter(item=>!term || String(item.food_name || '').toLocaleLowerCase().includes(term));
                  return <div className="jf-history-group" key={group.key}>
                    <div className="jf-history-group-head">
                      <div><b>{t[group.meal] || t.snack}</b><small>{dateLabel} · {group.items.length} {lang==='ru'?'поз.':'items'}</small></div>
                      <button type="button" className="secondary jf-copy-meal" disabled={busy} onClick={()=>copyMealToDate(group.items)}>⧉ {lang==='ru'?'Копировать приём':'Copy meal'}</button>
                      <button type="button" className="secondary jf-copy-meal" onClick={()=>saveMealTemplate(group.items)}>☆ {lang==='ru'?'В шаблоны':'Save template'}</button>
                    </div>
                    {visibleItems.map(item=><article className="jf-history-item" key={item.id}>
                      <div className="jf-history-info"><b>{item.food_name}</b>
                        <small>{item.amount_g ?? 100} {lang==='ru'?'г':'g'} · {Math.round(Number(item.energy_kcal || 0))} {lang==='ru'?'ккал':'kcal'} · Б {Number(item.protein_g || 0).toFixed(1)} · У {Number(item.carbs_g || 0).toFixed(1)} · Ж {Number(item.fat_g || 0).toFixed(1)}</small>
                      </div>
                      <div className="jf-history-actions">
                        <button type="button" className="secondary" onClick={()=>addFavoriteToDiary(item)} title={lang==='ru'?'Добавить в выбранный день':'Add to selected day'}>＋</button>
                        <button type="button" className="secondary" onClick={()=>openEdit(item)}>{t.edit}</button>
                        <button type="button" className="delete" onClick={()=>deleteHistoryEntry(item)}>{t.delete}</button>
                      </div>
                    </article>)}
                  </div>;
                })}
              </div> : <p className="muted">{lang==='ru'?'Записи не найдены':'No matching entries'}</p>;
            })()}
            <p className="muted jf-history-foot">{lang==='ru'?'Показаны последние 500 записей. Повторное добавление перенесёт блюдо в выбранную дату дневника.':'Showing the latest 500 entries. Re-adding copies the meal to the selected diary date.'}</p>
          </>}
        </section>

        <section className="panel jf-templates-panel">
          <div className="jf-templates-heading"><div><h3>{lang==='ru'?'Мои шаблоны питания':'My meal templates'}</h3><p className="muted">{lang==='ru'?'Сохраняй готовые приёмы и добавляй их одним нажатием':'Save meals and add them in one tap'}</p></div><span>☆</span></div>
          <p className="muted jf-templates-sync-note">{templatesSync==='syncing'?(lang==='ru'?'Синхронизация с аккаунтом…':'Syncing with account…'):templatesSync==='synced'?(lang==='ru'?'✓ Шаблоны синхронизированы с аккаунтом':'✓ Templates synced with account'):templatesSync==='error'?(lang==='ru'?'Не удалось синхронизировать. Шаблоны пока сохранены на устройстве.':'Sync failed. Templates remain on this device.'):(lang==='ru'?'Войдите в аккаунт, чтобы синхронизировать шаблоны между устройствами.':'Sign in to sync templates across devices.')}</p>
          {mealTemplates.length ? <div className="jf-templates-list">
            {mealTemplates.map(template=><article className="jf-template-item" key={template.id}>
              <div><b>{template.name}</b><small>{t[template.meal_type] || t.snack} · {template.items.length} {lang==='ru'?'блюд':'foods'} · {Math.round(template.items.reduce((sum,item)=>sum+Number(item.energy_kcal||0),0))} kcal</small></div>
              <div className="jf-template-actions">
                <button type="button" disabled={busy} onClick={()=>applyMealTemplate(template)}>{lang==='ru'?'Добавить':'Add'}</button>
                <button type="button" className="delete" onClick={()=>deleteMealTemplate(template.id)}>{t.delete}</button>
              </div>
            </article>)}
          </div> : <p className="muted">{lang==='ru'?'Пока нет шаблонов. Сохрани приём пищи из истории.':'No templates yet. Save a meal from your history.'}</p>}
          <p className="muted jf-history-foot">{lang==='ru'?'Шаблоны связаны с аккаунтом; локальная копия помогает открыть их быстрее.':'Templates are linked to your account; a local copy helps load them faster.'}</p>
        </section>


        <section className="panel">
          <h2>{t.mealRoutine}</h2>
          <p className="muted">{t.mealRoutineHint}</p>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:'10px'}}>
            {['breakfast','lunch','dinner'].map(type=><label key={type} style={{display:'flex',alignItems:'center',gap:'8px',padding:'12px',borderRadius:'12px',background:mealRoutine[date]?.[type]?'var(--primary-soft)':'var(--soft)',border:'1px solid var(--border,var(--border))',cursor:'pointer'}}>
              <input type="checkbox" checked={Boolean(mealRoutine[date]?.[type])} onChange={e=>setMealRoutine(prev=>({...prev,[date]:{...(prev[date]||{}),[type]:e.target.checked}}))} />
              <span>{t[type]}</span>
            </label>)}
          </div>
          <p className="muted" style={{marginBottom:0}}>{Object.values(mealRoutine[date]||{}).filter(Boolean).length} / 3 — {t.mealProgress}</p>
        </section>


        <section className="panel" style={{marginTop:'14px'}}>
          <details>
            <summary style={{cursor:'pointer',fontWeight:800}}>{lang==='ru'?'🎯 Мои цели питания':'🎯 My nutrition goals'}</summary>
            <p className="muted">{lang==='ru'?'Настрой дневные ориентиры. Они сохраняются в аккаунте и синхронизируются между устройствами.':'Set daily targets. They are saved to your account and sync across devices.'}</p>
            <GoalCalculator lang={lang} onApply={setGoalsDraft} />
            <div className="fields">
              {[
                ['kcal',lang==='ru'?'Калории, ккал':'Calories, kcal'],
                ['protein',lang==='ru'?'Белки, г':'Protein, g'],
                ['carbs',lang==='ru'?'Углеводы, г':'Carbs, g'],
                ['fat',lang==='ru'?'Жиры, г':'Fat, g']
              ].map(([key,label])=><label key={key}>{label}
                <input type="number" min="1" max="10000" step="1" value={goalsDraft[key]} onChange={e=>setGoalsDraft(prev=>({...prev,[key]:e.target.value}))}/>
              </label>)}
            </div>
            <button type="button" onClick={()=>{
              const next={kcal:2000,protein:120,carbs:250,fat:70};
              Object.keys(next).forEach(key=>{const n=Number(goalsDraft[key]);if(Number.isFinite(n)&&n>0)next[key]=Math.min(10000,Math.round(n));});
              setNutritionGoals(next);setGoalsDraft(next);setMessage(lang==='ru'?'Цели питания сохранены':'Nutrition goals saved');
            }}>{lang==='ru'?'Сохранить цели':'Save goals'}</button>
            <div style={{marginTop:'14px',display:'grid',gap:'9px'}}>
              {[
                ['kcal',lang==='ru'?'Калории':'Calories',totals.kcal,lang==='ru'?'ккал':'kcal'],
                ['protein',lang==='ru'?'Белки':'Protein',totals.protein,lang==='ru'?'г':'g'],
                ['carbs',lang==='ru'?'Углеводы':'Carbs',totals.carbs,lang==='ru'?'г':'g'],
                ['fat',lang==='ru'?'Жиры':'Fat',totals.fat,lang==='ru'?'г':'g']
              ].map(([key,label,value,unit])=><div key={key}>
                <div style={{display:'flex',justifyContent:'space-between',gap:'8px',fontSize:'13px',marginBottom:'5px'}}><b>{label}</b><span>{Math.round(value)} / {nutritionGoals[key]} {unit}</span></div>
                <div style={{height:'7px',borderRadius:'99px',background:'var(--soft)',overflow:'hidden'}}><div style={{height:'100%',width:Math.min(100,Math.max(0,value/Math.max(1,nutritionGoals[key])*100))+'%',background:'var(--primary)',borderRadius:'99px',transition:'width .25s'}}/></div>
              </div>)}
            </div>
          </details>
        </section>

        <section className="panel jf-manual-panel">
          <details>
            <summary>{lang==='ru'?'＋ Добавить вручную':'＋ Add manually'}</summary>
            <form onSubmit={saveFood}>
            <label>{t.food}
              <input required value={form.food_name} onChange={e=>setForm({...form,food_name:e.target.value})} />
            </label>

            <label>{t.meal}
              <select
                value={form.meal_type}
                onChange={e=>setForm({...form,meal_type:e.target.value})}
              >
                {mealTypes.map(type=>
                  <option key={type} value={type}>{t[type]}</option>
                )}
              </select>
            </label>

            <div className="fields">
              {['amount_g','energy_kcal','protein_g','carbs_g','fat_g'].map((key,i)=>
                <label key={key}>
                  {[t.grams,`${t.kcal} (${t.per100})`,`${t.protein} (${t.per100})`,`${t.carbs} (${t.per100})`,`${t.fat} (${t.per100})`][i]}
                  <input type="number" min="0" step="0.1" required={i===0} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})} />
                </label>
              )}
            </div>

              <button disabled={busy}>{busy?t.loading:t.save}</button>
            </form>
          </details>
        </section>

        <section className="panel">
          <h2>{t.diary}</h2>

          {entries.length===0 ? <p className="muted">{t.noItems}</p> :
            mealTypes.map(type=>(
              <div key={type} style={{marginBottom:'20px'}}>
                <h3 className="jf-meal-heading"><span>{({breakfast:'☀️',lunch:'🍽️',dinner:'🌙',snack:'🍎'})[type]} {t[type]}</span><small>{groupedEntries[type].length} · {Math.round(groupedEntries[type].reduce((sum,item)=>sum+Number(item.energy_kcal||0),0))} kcal</small></h3>

                {groupedEntries[type].length===0 ?
                  <p className="muted" style={{fontSize:'13px'}}>—</p> :
                  groupedEntries[type].map(item=><div className="entry jf-meal-entry" key={item.id}>
                    <div style={{minWidth:0,flex:1}}>
                      <b>{item.food_name}</b>
                      <p>{item.amount_g} g · {item.energy_kcal ?? '—'} kcal</p>
                      <small>
                        Б: {item.protein_g ?? '—'} г ·
                        У: {item.carbs_g ?? '—'} г ·
                        Ж: {item.fat_g ?? '—'} г
                      </small>
                    </div>
                    <div style={{display:'flex',gap:'7px',flexWrap:'wrap'}}>
                      <button type="button" className="secondary" onClick={()=>addFavorite(item)} disabled={busy || editBusy} title={t.addFavorite}>⭐</button>
                      <button type="button" className="secondary" onClick={()=>openEdit(item)} disabled={busy || editBusy}>{t.edit}</button>
                      <button type="button" className="delete" onClick={()=>deleteFood(item.id)} disabled={busy || editBusy}>{t.delete}</button>
                    </div>
                  </div>)
                }
              </div>
            ))
          }
        </section>
      </>}

      {tab==='favorites' && <section className="panel">
        <h2>⭐ {t.favorites}</h2>
        <p className="muted">
          {lang==='ru'
            ? 'Сохраняй продукты, которые часто добавляешь в дневник.'
            : 'Save foods you often add to your diary.'}
        </p>

        {favoritesBusy ? <p className="muted">{t.loading}</p> :
          favorites.length===0 ? <p className="muted">{t.favoriteEmpty}</p> :
          favorites.map(item=><div className="entry" key={item.id}>
            <div style={{minWidth:0,flex:1}}>
              <b>⭐ {item.food_name}</b>
              <p>{item.amount_g} g · {item.energy_kcal ?? '—'} kcal</p>
              <small>
                Б: {item.protein_g ?? '—'} г ·
                У: {item.carbs_g ?? '—'} г ·
                Ж: {item.fat_g ?? '—'} г
              </small>
              <p className="muted" style={{fontSize:'12px'}}>
                {t[item.meal_type] || t.snack}
              </p>
            </div>
            <div style={{display:'flex',gap:'7px',flexWrap:'wrap'}}>
              <button type="button" disabled={busy} onClick={()=>addFavoriteToDiary(item)}>
                {busy?t.loading:t.addToDiary}
              </button>
              <button type="button" className="delete" onClick={()=>removeFavorite(item.id)}>
                {t.removeFavorite}
              </button>
            </div>
          </div>)
        }
      </section>}

      {tab==='water' && <>
        <section className="panel">
          <h2>{t.waterTitle}</h2>
          <p className="muted">{t.chooseDate}</p>
          <div className="date-controls">
            <button className="secondary" onClick={()=>setDate(d=>moveDate(d,-1))}>←</button>
            <input type="date" value={date} max={today()} onChange={e=>e.target.value && setDate(e.target.value)} />
            <button className="secondary" disabled={date>=today()} onClick={()=>setDate(d=>moveDate(d,1))}>→</button>
          </div>
          <button className="ghost" onClick={()=>setDate(today())}>{t.today}</button>
        </section>

        <section className="panel" style={{textAlign:'center'}}>
          <div style={{fontSize:'48px',marginBottom:'8px'}}>💧</div>
          <p className="muted">{t.waterToday}</p>
          <div style={{fontSize:'42px',fontWeight:800,color:'var(--primary)'}}>
            {waterTotal.toLocaleString()} <span style={{fontSize:'18px'}}>{lang==='ru'?'мл':'ml'}</span>
          </div>
          <p className="muted">{(waterTotal/1000).toFixed(2)} л</p>
          <WaterGoal lang={lang} total={waterTotal} goal={nutritionProfile.waterGoal} onChange={waterGoal=>setNutritionProfile(prev=>({...prev,waterGoal}))} />
        </section>

        <section className="panel">
          <h2>{t.waterAdd}</h2>
          <div className="buttons" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'10px'}}>
            {[150,250,500].map(amount=>
              <button key={amount} type="button" disabled={waterBusy} onClick={()=>addWater(amount)}>
                +{amount} мл
              </button>
            )}
          </div>

          <label style={{display:'block',marginTop:'18px'}}>
            {t.waterCustom}
            <input type="number" min="1" max="5000" step="1" value={waterAmount} onChange={e=>setWaterAmount(e.target.value)} />
          </label>
          <button type="button" disabled={waterBusy || !waterAmount || Number(waterAmount)<=0 || Number(waterAmount)>5000} onClick={()=>addWater(waterAmount)}>
            {waterBusy?t.loading:t.waterAdd}
          </button>
        </section>

        <section className="panel">
          <h2>{t.waterWeek}</h2>

          {waterWeekBusy ? <p className="muted">{t.loading}</p> :
            waterWeekStats.every(day=>day.total===0) ?
              <p className="muted">{t.waterNoWeek}</p> :
              <div className="jf-chart">
                {waterWeekStats.map(day=><div className="jf-bar-column" key={day.date}>
                  <span className="jf-bar-value">{day.total ? day.total : ''}</span>
                  <div className="jf-bar-track">
                    <div className="jf-bar" style={{height:`${day.total ? Math.max(3,day.total/maxWater*100) : 0}%`,background:'var(--primary)'}} />
                  </div>
                  <small>{shortDay(day.date)}</small>
                  <small>{shortDate(day.date)}</small>
                </div>)}
              </div>
          }

          <div style={{marginTop:'14px'}}>
            {waterWeekStats.map(day=>
              <div className="entry" key={day.date}>
                <div><b>{shortDay(day.date)} · {shortDate(day.date)}</b></div>
                <strong>{day.total.toLocaleString()} мл</strong>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <h2>{t.waterHistory}</h2>
          {waterEntries.length===0 ? <p className="muted">{t.waterEmpty}</p> :
            waterEntries.map(item=><div className="entry" key={item.id}>
              <div>
                <b>💧 {item.amount_ml} мл</b>
                <p>{new Date(item.consumed_at).toLocaleTimeString(lang==='ru'?'ru-RU':'en-US',{hour:'2-digit',minute:'2-digit'})}</p>
              </div>
              <button className="delete" onClick={()=>deleteWater(item.id)}>{t.delete}</button>
            </div>)
          }
        </section>
      </>}

      {tab==='search' && <>
        <section className="panel">
          <div className="search-row">
            <input placeholder={t.searchPlaceholder} value={query} onChange={e=>{setQuery(e.target.value);setResults([]);setSearchDone(false);}} onKeyDown={e=>e.key==='Enter' && search()} />
            <button disabled={busy || !query.trim()} onClick={search}>{busy?t.loading:t.searchButton}</button>
          </div>

          <p className="muted">Open Food Facts · Данные на 100 г. Проверяй информацию на упаковке.</p>
          <details className="jf-own-food"><summary>{lang==='ru'?'＋ Создать свой продукт':'＋ Create custom food'}</summary>
            <form onSubmit={savePersonalFood}>
              <label>{t.food}<input required value={personalFoodDraft.name} onChange={e=>setPersonalFoodDraft({...personalFoodDraft,name:e.target.value})}/></label>
              <div className="fields">{[['kcal',t.kcal],['protein',t.protein],['carbs',t.carbs],['fat',t.fat]].map(([key,label])=><label key={key}>{label} / 100 г<input type="number" min="0" step="0.1" required={key==='kcal'} value={personalFoodDraft[key]} onChange={e=>setPersonalFoodDraft({...personalFoodDraft,[key]:e.target.value})}/></label>)}</div>
              <button type="submit">{lang==='ru'?'Сохранить продукт':'Save food'}</button>
            </form>
          </details>
          {personalFoods.length>0 && <div className="jf-own-food-list"><b>{lang==='ru'?'Мои продукты':'My foods'}</b>{personalFoods.map(food=><div key={food.id}><span>{food.name} · {food.kcal} {lang==='ru'?'ккал':'kcal'}</span><button type="button" className="delete" onClick={()=>removePersonalFood(food.id)}>{lang==='ru'?'Удалить':'Remove'}</button></div>)}</div>}
          {offlinePending.length>0 && <p className="jf-offline-note">{lang==='ru'?`Ожидают синхронизации: ${offlinePending.length}`:`Waiting to sync: ${offlinePending.length}`}</p>}
          {recentSearches.length>0 && <div className="jf-recent-searches"><div><b>{lang==='ru'?'Недавние запросы':'Recent searches'}</b><button type="button" className="ghost" onClick={()=>{setRecentSearches([]);localStorage.removeItem('jurafit-recent-searches-'+(session?.user?.id || 'guest'));}}>{lang==='ru'?'Очистить':'Clear'}</button></div><div className="jf-recent-chips">{recentSearches.map(term=><button type="button" key={term} disabled={busy} onClick={()=>search(term)}>{term}</button>)}</div></div>}
          <h3>{t.results}</h3>

          {results.length===0 ? <p className="muted">{searchDone?t.emptySearch:t.searchStart}</p> :
            results.map((food,i)=><div className="entry" key={i}>
              <div>
                <b>{food.name}</b>
                <p>{food.brand}</p>
                <small>{food.kcal ?? '—'} {lang==='ru'?'ккал':'kcal'} · Б {food.protein ?? '—'} · У {food.carbs ?? '—'} · Ж {food.fat ?? '—'}</small>
              </div>
              <button onClick={()=>selectFood(food)}>{t.addFound}</button>
            </div>)
          }
        </section>

        <section id="jf-scanner" className="panel scanner-panel">
          <h3>{t.scanner}</h3>
          <p className="muted">{t.scanHint}</p>

          {!scannerOpen ?
            <button disabled={scanBusy} onClick={()=>{
              setScannerMessage('');
              setBarcodeDraft(null);
              setScannerOpen(true);
            }}>
              {t.startScan}
            </button> :
            <button className="secondary" onClick={()=>setScannerOpen(false)}>
              {t.stopScan}
            </button>
          }

          {scannerOpen && <div id="jurafit-reader" style={{width:'100%',maxWidth:'420px',margin:'16px auto',overflow:'hidden',borderRadius:'14px'}} />}

          {scannerMessage && <p className="message">{scannerMessage}</p>}

          {barcodeDraft && <div className="panel" style={{marginTop:'16px'}}>
            <h3>{t.manualBarcode}</h3>
            <p className="muted">{t.manualHint}</p>
            <p className="muted">{t.barcode}: {barcodeDraft.barcode}</p>

            <label>{t.food}
              <input value={barcodeDraft.food_name} onChange={e=>setBarcodeDraft({...barcodeDraft,food_name:e.target.value})} placeholder={t.food} />
            </label>

            <div className="fields">
              {['amount_g','energy_kcal','protein_g','carbs_g','fat_g'].map((key,i)=>
                <label key={key}>
                  {[t.grams,t.kcal,t.protein,t.carbs,t.fat][i]}
                  <input type="number" min="0" step="0.1" value={barcodeDraft[key]} onChange={e=>setBarcodeDraft({...barcodeDraft,[key]:e.target.value})} />
                </label>
              )}
            </div>

            <button type="button" onClick={useBarcodeDraft}>{t.useProduct}</button>
          </div>}
        </section>

        <details id="jf-dishes" className="jf-fold">
          <summary className="panel" style={{cursor:'pointer',fontWeight:800}}>{lang==='ru'?'🍲 Местные блюда':'🍲 Local dishes'}</summary>
          <LocalDishes lang={lang} date={date} busy={busy} onAdd={addDish} />
        </details>

        <details id="jf-photo" className="jf-fold">
          <summary className="panel" style={{cursor:'pointer',fontWeight:800}}>📷 {t.photoTitle}</summary>
        <section className="panel">
          <h2>{t.photoTitle}</h2>
          <p className="muted">{t.photoHint}</p>

          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'10px',marginBottom:'12px'}}>
            <label style={{display:'block',margin:0}}>
              <span style={{display:'block',padding:'13px 8px',borderRadius:'12px',background:'var(--primary)',color:'var(--on-primary)',fontWeight:800,textAlign:'center'}}>{t.photoChoose}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
              />
            </label>
            <label style={{display:'block',margin:0}}>
              <span style={{display:'block',padding:'13px 8px',borderRadius:'12px',background:'var(--soft)',border:'1px solid var(--border)',color:'var(--primary)',fontWeight:800,textAlign:'center'}}>{t.photoCamera}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
              />
            </label>
          </div>

          {photoPreview && <img
            src={photoPreview}
            alt="Food preview"
            style={{
              display:'block',
              width:'100%',
              maxWidth:'420px',
              maxHeight:'300px',
              objectFit:'contain',
              borderRadius:'14px',
              margin:'12px auto'
            }}
          />}

          <button
            type="button"
            disabled={!photoFile || photoBusy}
            onClick={handlePhotoRecognition}
          >
            {photoBusy?t.photoLoading:t.photoRecognize}
          </button>

          {photoMessage && <p className="message">{photoMessage}</p>}

          {photoResults.length>0 && <>
            <h3>{t.photoResults}</h3>
            {photoResults.map((item,index)=><div className="entry" key={index}>
              <div style={{minWidth:0,flex:1}}>
                <b>{item.displayName || String(item.label).replace(/_/g,' ')}</b>
                {item.learned && <small style={{display:'block',color:'var(--primary)'}}>{lang==='ru'?'✓ Учтено твоё исправление':'✓ Your correction applied'}</small>}
                <p>{Math.round(item.score*100)}% · {lang==='ru'?'уверенность модели':'model confidence'}</p>
                {item.nutrition ?
                  <small>
                    {Math.round(item.nutrition.kcal ?? 0)} kcal ·
                    Б {item.nutrition.protein ?? '—'} г ·
                    У {item.nutrition.carbs ?? '—'} г ·
                    Ж {item.nutrition.fat ?? '—'} г
                    <br />{lang==='ru'?'примерно на 100 г из базы':'approx. per 100 g from database'}
                  </small> :
                  <small>{lang==='ru'?'КБЖУ не найдены в базе':'Nutrition data not found'}</small>
                }
              </div>
              <button type="button" onClick={()=>selectPhotoFood(item)}>
                {t.addFound}
              </button>
            </div>)}
          </>}

          {photoResults.length>0 && <div style={{marginTop:'18px',paddingTop:'16px',borderTop:'1px solid var(--border)'}}>
            <h3>{t.photoCorrectTitle}</h3>
            <p className="muted">{t.photoCorrectHint}</p>
            <div className="search-row">
              <input value={photoCorrection} onChange={e=>{setPhotoCorrection(e.target.value);setPhotoCorrectionResults([]);setPhotoCorrectionSearched(false);}} onKeyDown={e=>e.key==='Enter' && searchCorrectedPhotoFood()} placeholder={t.food} />
              <button type="button" disabled={photoCorrectionBusy || !photoCorrection.trim()} onClick={searchCorrectedPhotoFood}>{photoCorrectionBusy?t.photoCorrectLoading:t.photoCorrectSearch}</button>
            </div>
            {photoCorrectionResults.map((food,index)=><div className="entry" key={index}>
              <div style={{minWidth:0,flex:1}}><b>{food.name}</b><small>{food.kcal ?? '—'} {lang==='ru'?'ккал':'kcal'} · Б {food.protein ?? '—'} · У {food.carbs ?? '—'} · Ж {food.fat ?? '—'} на 100 г</small></div>
              <button type="button" onClick={()=>selectCorrectedPhotoFood(food)}>{t.addFound}</button>
            </div>)}
            {photoCorrectionSearched && photoCorrectionResults.length===0 && !photoCorrectionBusy && <p className="muted">{t.photoCorrectEmpty}</p>}
          </div>}

          <p className="muted" style={{fontSize:'12px',marginTop:'12px'}}>
            {t.photoNote}
          </p>
        </section>
        </details>
      </>}

      {tab==='tools' && <div className="jf-tools-page">
        <div className="buttons" style={{marginBottom:'14px'}}>
          {[['progress','Прогресс','Progress'],['workouts','Тренировки','Workouts'],['menu','Меню и покупки','Menu and shopping']].map(([key,ru,en])=><button key={key} type="button" className={toolsTab===key?'':'ghost'} style={toolsTab===key?undefined:{background:'var(--soft)',color:'var(--muted)'}} aria-pressed={toolsTab===key} onClick={()=>setToolsTab(key)}>{lang==='ru'?ru:en}</button>)}
        </div>
        <div hidden={toolsTab!=='progress'}>
        <section className="panel">
          <h2>{lang==='ru'?'📈 Прогресс':'📈 Progress'}</h2>
          <div className="summary">
            <div><span>{lang==='ru'?'Калории сегодня':'Calories today'}</span><strong>{Math.round(totals.kcal)}</strong><small>/ {nutritionGoals.kcal}</small></div>
            <div><span>{lang==='ru'?'Вода сегодня':'Water today'}</span><strong>{waterTotal}</strong><small>{lang==='ru'?'мл':'ml'}</small></div>
            <div><span>{lang==='ru'?'Тренировок':'Workouts'}</span><strong>{workoutLogs.length}</strong></div>
            <div><span>{lang==='ru'?'Замеров':'Measurements'}</span><strong>{bodyMeasurements.length}</strong></div>
          </div>
          <h3>{lang==='ru'?'Достижения':'Achievements'}</h3>
          <div className="jf-achievements">
            <div className={statsEntries.length?'unlocked':''}>🥗 <b>{lang==='ru'?'Первый дневник':'First diary'}</b><small>{statsEntries.length?'✓':'—'}</small></div>
            <div className={activityStreak>=7?'unlocked':''}>🔥 <b>{lang==='ru'?'Неделя подряд':'7-day streak'}</b><small>{activityStreak>=7?'✓':activityStreak+'/7'}</small></div>
            <div className={workoutLogs.length>=1?'unlocked':''}>🏋️ <b>{lang==='ru'?'Первая тренировка':'First workout'}</b><small>{workoutLogs.length?'✓':'—'}</small></div>
            <div className={waterTotal>=1000?'unlocked':''}>💧 <b>{lang==='ru'?'Водный баланс':'Water log'}</b><small>{waterTotal>=1000?'✓':'—'}</small></div>
          </div>
        </section>

        <section className="panel">
          <h2>{lang==='ru'?'📏 Замеры':'📏 Body measurements'}</h2>
          <p className="muted">{lang==='ru'?'Записывай показатели и отслеживай изменения во времени.':'Log measurements and follow changes over time.'}</p>
          <div className="fields">
            <label>{lang==='ru'?'Дата':'Date'}<input type="date" value={measurementDraft.date} max={today()} onChange={e=>setMeasurementDraft(v=>({...v,date:e.target.value}))}/></label>
            <label>{lang==='ru'?'Вес, кг':'Weight, kg'}<input type="number" min="0" max="500" step="0.1" value={measurementDraft.weight} onChange={e=>setMeasurementDraft(v=>({...v,weight:e.target.value}))}/></label>
            <label>{lang==='ru'?'Талия, см':'Waist, cm'}<input type="number" min="0" max="300" step="0.1" value={measurementDraft.waist} onChange={e=>setMeasurementDraft(v=>({...v,waist:e.target.value}))}/></label>
            <label>{lang==='ru'?'Грудь, см':'Chest, cm'}<input type="number" min="0" max="300" step="0.1" value={measurementDraft.chest} onChange={e=>setMeasurementDraft(v=>({...v, chest:e.target.value}))}/></label>
          </div>
          <label>{lang==='ru'?'Заметка':'Note'}<input value={measurementDraft.notes} onChange={e=>setMeasurementDraft(v=>({...v,notes:e.target.value}))}/></label>
          <button type="button" disabled={!measurementDraft.weight&&!measurementDraft.waist&&!measurementDraft.chest} onClick={()=>{setBodyMeasurements(prev=>[{...measurementDraft,id:Date.now()},...prev].slice(0,100));setMeasurementDraft(v=>({...v,weight:'',waist:'',chest:'',notes:''}));}}>{lang==='ru'?'Сохранить замер':'Save measurement'}</button>
          <WeightChart lang={lang} measurements={bodyMeasurements} />
          {bodyMeasurements.slice(0,8).map(item=><div className="entry" key={item.id}><div><b>{item.date}</b><small>{[item.weight&&('⚖ '+item.weight+(lang==='ru'?' кг':' kg')),item.waist&&((lang==='ru'?'Талия ':'Waist ')+item.waist+(lang==='ru'?' см':' cm')),item.chest&&((lang==='ru'?'Грудь ':'Chest ')+item.chest+(lang==='ru'?' см':' cm')),item.notes].filter(Boolean).join(' · ')}</small></div><button className="delete" type="button" onClick={()=>setBodyMeasurements(prev=>prev.filter(x=>x.id!==item.id))}>{t.delete}</button></div>)}
        </section>
        </div>
        <div hidden={toolsTab!=='workouts'}>
        <section className="panel">
          <h2>{lang==='ru'?'🏋️ Дневник тренировок':'🏋️ Workout log'}</h2>
          <div className="fields">
            <label>{lang==='ru'?'Упражнение':'Exercise'}<input value={workoutDraft.name} onChange={e=>setWorkoutDraft(v=>({...v,name:e.target.value}))} placeholder={lang==='ru'?'Например, жим лёжа':'e.g. Bench press'}/></label>
            <label>{lang==='ru'?'Подходы':'Sets'}<input type="number" min="1" max="30" value={workoutDraft.sets} onChange={e=>setWorkoutDraft(v=>({...v,sets:e.target.value}))}/></label>
            <label>{lang==='ru'?'Повторения':'Reps'}<input type="number" min="1" max="100" value={workoutDraft.reps} onChange={e=>setWorkoutDraft(v=>({...v,reps:e.target.value}))}/></label>
            <label>{lang==='ru'?'Вес, кг':'Weight, kg'}<input type="number" min="0" max="1000" step="0.5" value={workoutDraft.weight} onChange={e=>setWorkoutDraft(v=>({...v,weight:e.target.value}))}/></label>
          </div>
          <label>{lang==='ru'?'Заметка':'Note'}<input value={workoutDraft.notes} onChange={e=>setWorkoutDraft(v=>({...v,notes:e.target.value}))}/></label>
          <button type="button" disabled={!workoutDraft.name.trim()} onClick={()=>{setWorkoutLogs(prev=>[{...workoutDraft,id:Date.now(),date:today()},...prev].slice(0,200));setWorkoutDraft(v=>({...v,name:'',notes:''}));}}>{lang==='ru'?'Добавить упражнение':'Add exercise'}</button>
          {workoutLogs.slice(0,15).map(item=><div className="entry" key={item.id}><div><b>{item.name}</b><small>{item.date} · {item.sets} × {item.reps}{item.weight?' · '+item.weight+(lang==='ru'?' кг':' kg'):''}{item.notes?' · '+item.notes:''}</small></div><button className="delete" type="button" onClick={()=>setWorkoutLogs(prev=>prev.filter(x=>x.id!==item.id))}>{t.delete}</button></div>)}
        </section>
        </div>
        <div hidden={toolsTab!=='menu'}>
        <section className="panel jf-menu-generator">
          <div className="jf-menu-gen-head"><span>✦</span><div><h2>{lang==='ru'?'🍽 Генератор меню на день':'🍽 Daily menu generator'}</h2><p className="muted">{lang==='ru'?'Идеи блюд с учётом предпочтений, избранного и продуктов, которых ты избегаешь.':'Meal ideas based on your preferences, favorites and foods you avoid.'}</p></div></div>
          <button type="button" onClick={generateDailyMenu} className="jf-generate-button">✦ {lang==='ru'?'Составить меню':'Generate a menu'}</button>
          {generatedMealPlan && <div className="jf-generated-list">
            {['breakfast','lunch','dinner','snack'].map(type=><div className="jf-generated-meal" key={type}>
              <div><small>{t[type]}</small><b>{generatedMealPlan[type]}</b><span>{lang==='ru'?'Ингредиенты можно менять по вкусу':'Ingredients can be adjusted to taste'}</span></div>
              <button type="button" className="secondary" onClick={()=>useGeneratedMeal(type)}>{lang==='ru'?'В дневник':'To diary'}</button>
            </div>)}
            <button type="button" className="secondary" onClick={()=>{setMealPlanDraft(generatedMealPlan);setMealPlan(prev=>({...prev,[date]:{...generatedMealPlan}}));setMessage(lang==='ru'?'✓ Меню сохранено в планировщике':'✓ Menu saved to planner');}}>{lang==='ru'?'Сохранить меню на выбранную дату':'Save menu for selected date'}</button>
          </div>}
          <small className="jf-menu-gen-note">{lang==='ru'?'Это идеи, а не строгий рацион. Порции и состав выбирай по аппетиту, доступности продуктов и своим потребностям.':'These are ideas, not a strict diet. Choose portions and ingredients based on appetite, availability and your needs.'}</small>
        </section>

        <section className="panel">
          <h2>{lang==='ru'?'🗓 Планировщик питания':'🗓 Meal planner'}</h2>
          <p className="muted">{lang==='ru'?'Заполни план на выбранную дату.':'Plan meals for the selected date.'}</p>
          <label>{lang==='ru'?'Дата плана':'Plan date'}<input type="date" value={date} onChange={e=>{setDate(e.target.value);setMealPlanDraft(mealPlan[e.target.value]||{breakfast:'',lunch:'',dinner:'',snack:''});}}/></label>
          {['breakfast','lunch','dinner','snack'].map(type=><label key={type}>{t[type]}<input value={mealPlanDraft[type]} onChange={e=>setMealPlanDraft(v=>({...v,[type]:e.target.value}))} placeholder={lang==='ru'?'Что планируешь съесть?':'What do you plan to eat?'}/></label>)}
          <button type="button" onClick={()=>setMealPlan(prev=>({...prev,[date]:{...mealPlanDraft}}))}>{lang==='ru'?'Сохранить план':'Save plan'}</button>
          {mealPlan[date] && <div className="jf-plan-preview">{['breakfast','lunch','dinner','snack'].filter(type=>mealPlan[date][type]).map(type=><p key={type}><b>{t[type]}:</b> {mealPlan[date][type]}</p>)}</div>}
        </section>

        <section className="panel jf-shopping-panel">
          <div className="jf-menu-gen-head"><span>🛒</span><div><h2>{lang==='ru'?'Список покупок':'Shopping list'}</h2><p className="muted">{lang==='ru'?'Собери продукты из меню на ближайшие 7 дней и отмечай купленное.':'Build a list from your next 7 days of meals and check off what you have.'}</p></div></div>
          <button type="button" className="jf-generate-button" onClick={generateShoppingList}>🛒 {lang==='ru'?'Собрать из меню на 7 дней':'Build from 7-day menu'}</button>
          <form className="jf-shopping-add" onSubmit={addShoppingItem}>
            <input value={shoppingDraft} onChange={e=>setShoppingDraft(e.target.value)} placeholder={lang==='ru'?'Добавить продукт вручную…':'Add an item manually…'} maxLength={80}/>
            <button type="submit" disabled={!shoppingDraft.trim()}>{lang==='ru'?'Добавить':'Add'}</button>
          </form>
          {shoppingList.length ? <>
            <div className="jf-shopping-progress"><span>{lang==='ru'?'Куплено':'Checked'}</span><b>{shoppingList.filter(item=>item.checked).length} / {shoppingList.length}</b></div>
            <div className="jf-shopping-items">{shoppingList.map(item=><div className={'jf-shopping-item '+(item.checked?'is-checked':'')} key={item.id}>
              <label><input type="checkbox" checked={Boolean(item.checked)} onChange={()=>toggleShoppingItem(item.id)}/><span>{item.name}</span></label>
              <button type="button" className="delete" onClick={()=>removeShoppingItem(item.id)} aria-label={lang==='ru'?'Удалить '+item.name:'Remove '+item.name}>×</button>
            </div>)}</div>
            <div className="jf-shopping-actions">
              <button type="button" className="secondary" onClick={()=>setShoppingList(current=>current.map(item=>({...item,checked:false})))}>{lang==='ru'?'Снять отметки':'Uncheck all'}</button>
              <button type="button" className="secondary" onClick={()=>setShoppingList(current=>current.filter(item=>!item.checked))}>{lang==='ru'?'Удалить купленное':'Remove checked'}</button>
            </div>
          </> : <p className="muted">{lang==='ru'?'Список пока пуст. Составь меню на неделю или добавь продукты вручную.':'Your list is empty. Generate it from a weekly menu or add items manually.'}</p>}
          <small className="jf-menu-gen-note">{lang==='ru'?'Список сохраняется в аккаунте и синхронизируется между устройствами. Для неизвестных блюд добавляется название блюда целиком — ингредиенты не угадываются.':'The list syncs with your account. For unrecognized dishes, the dish name is kept as one item rather than guessing ingredients.'}</small>
        </section>
        </div>
      </div>}

      {tab==='statistics' && <section className="panel">
        <h2>{t.statistics}</h2>
          <ExportDiary lang={lang} userId={session.user.id} />
        <p className="muted">{t.period}</p>

        <div className="jf-nav jf-period">
          <button className={period===7?'active':''} onClick={()=>setPeriod(7)}>{t.week}</button>
          <button className={period===30?'active':''} onClick={()=>setPeriod(30)}>{t.month}</button>
        </div>

        {statsBusy ? <p className="muted">{t.loading}</p> : <>
          <section className="summary">
            <div><span>{t.average} · {t.kcal}</span><strong>{Math.round(stats.average.kcal)}</strong><small>{lang==='ru'?'ккал':'kcal'}</small></div>
            <div><span>{t.activeDays}</span><strong>{stats.days}</strong><small>/ {period}</small></div>
            <div><span>{t.entriesCount}</span><strong>{stats.count}</strong></div>
            <div><span>{t.average} · {t.protein}</span><strong>{stats.average.protein.toFixed(1)}</strong><small>{lang==='ru'?'г':'g'}</small></div>
          </section>

          <section style={{marginTop:'18px',padding:'16px',borderRadius:'16px',background:'var(--primary-soft)',border:'1px solid var(--border)'}}>
            <h3 style={{marginTop:0}}>{t.weeklyReport}</h3>
            <div className="summary">
              <div><span>{t.reportFoodDays}</span><strong>{weeklyStats.filter(day=>day.count>0).length}</strong><small>/ 7</small></div>
              <div><span>{t.reportFoodEntries}</span><strong>{weeklyStats.reduce((sum,day)=>sum+day.count,0)}</strong></div>
              <div><span>{t.reportWaterAverage}</span><strong>{Math.round(waterWeekStats.reduce((sum,day)=>sum+day.total,0)/7)}</strong><small>ml</small></div>
            </div>
            {weeklyStats.some(day=>day.count>0) && <p className="muted" style={{marginBottom:0}}>{t.reportMostActive}: <b>{shortDate(weeklyStats.reduce((best,day)=>day.count>best.count?day:best,weeklyStats[0]).date)}</b></p>}
            <h3>{lang==='ru'?'БЖУ за 7 дней':'Macros over 7 days'}</h3>
            <div className="jf-weekly-macro-chart">{weeklyStats.map(day=><div className="jf-weekly-macro-day" key={day.date}><div className="jf-weekly-macro-bars"><i className="protein" style={{height:(Math.max(2,day.protein/Math.max(1,...weeklyStats.map(x=>x.protein))*100))+'%'}}/><i className="carbs" style={{height:(Math.max(2,day.carbs/Math.max(1,...weeklyStats.map(x=>x.carbs))*100))+'%'}}/><i className="fat" style={{height:(Math.max(2,day.fat/Math.max(1,...weeklyStats.map(x=>x.fat))*100))+'%'}}/></div><small>{shortDay(day.date)}</small></div>)}</div>
            <div className="jf-weekly-macro-legend"><span className="protein">● {t.protein}</span><span className="carbs">● {t.carbs}</span><span className="fat">● {t.fat}</span></div>
            {waterWeekBusy && <p className="muted">{t.loading}</p>}
            {!waterWeekBusy && waterWeekStats.every(day=>day.total===0) && <p className="muted">{t.reportNoWater}</p>}
          </section>

          {stats.count===0 ? <p className="muted">{t.noStats}</p> : <>
            <h3>{t.kcalChart}</h3>
            <div className="jf-chart">
              {stats.list.map(day=><div className="jf-bar-column" key={day.date}>
                <span className="jf-bar-value">{day.kcal ? Math.round(day.kcal) : ''}</span>
                <div className="jf-bar-track">
                  <div className="jf-bar" style={{height:`${Math.max(day.kcal ? 3 : 0,day.kcal/maxKcal*100)}%`}} />
                </div>
                <small>{shortDate(day.date)}</small>
              </div>)}
            </div>

            <h3>{t.macroChart}</h3>
            <div className="jf-macro-list">
              {[
                {name:t.protein,key:'protein',value:stats.sum.protein},
                {name:t.carbs,key:'carbs',value:stats.sum.carbs},
                {name:t.fat,key:'fat',value:stats.sum.fat}
              ].map(item=><div className="jf-macro" key={item.key}>
                <div className="jf-macro-heading"><b>{item.name}</b><span>{item.value.toFixed(1)} g</span></div>
                <div className="jf-macro-track">
                  <div className="jf-macro-fill" style={{width:`${item.value/maxMacro*100}%`}} />
                </div>
              </div>)}
            </div>

            <h3>{t.foodDays}</h3>
            {stats.list.filter(x=>x.count>0).slice().reverse().map(day=>
              <div className="entry" key={day.date}>
                <div><b>{shortDate(day.date)}</b><p>{day.count} {lang==='ru'?'записей':'entries'}</p></div>
                <strong>{Math.round(day.kcal)} kcal</strong>
              </div>
            )}
          </>}
        </>}
      </section>}
    </>}

    {profileOpen && session && <div
      onClick={e=>{if(e.target===e.currentTarget && !profileBusy) setProfileOpen(false);}}
      style={{position:'fixed',inset:0,zIndex:1100,background:'rgba(0,0,0,.78)',display:'flex',alignItems:'center',justifyContent:'center',padding:'16px'}}
    >
      <section className="panel" style={{width:'100%',maxWidth:'440px',maxHeight:'90vh',overflowY:'auto',border:'1px solid var(--border)',boxShadow:'0 20px 70px rgba(0,0,0,.5)'}}>
        <div style={{display:'flex',alignItems:'center',gap:'14px',marginBottom:'18px'}}>
          <div style={{width:'58px',height:'58px',flexShrink:0,borderRadius:'50%',display:'grid',placeItems:'center',background:'var(--primary)',color:'var(--on-primary)',fontSize:'24px',fontWeight:900}}>{profileAvatarDraft || (profileName || session.user.email || 'J').trim().slice(0,1).toUpperCase()}</div>
          <div style={{minWidth:0}}>
            <h2 style={{margin:'0 0 4px'}}>{lang==='ru'?'Мой профиль':'My profile'}</h2>
            <p className="muted" style={{margin:0,overflowWrap:'anywhere'}}>{session.user.email}</p>
          </div>
        </div>
        <div style={{marginBottom:'14px'}}>
          <b style={{display:'block',marginBottom:'9px'}}>{lang==='ru'?'Выбери аватар':'Choose an avatar'}</b>
          <div style={{display:'grid',gridTemplateColumns:'repeat(6,1fr)',gap:'8px'}}>
            {['🏋️','🥑','🍓','🥗','⚡','🐼','🦊','🐸','🌿','🔥','💧','⭐'].map(avatar=><button key={avatar} type="button" className={profileAvatarDraft===avatar?'active':'secondary'} onClick={()=>setProfileAvatarDraft(avatar)} aria-label={avatar} style={{padding:'9px 2px',fontSize:'22px',minWidth:0}}>{avatar}</button>)}
          </div>
        </div>
        <label>{lang==='ru'?'Имя пользователя':'Display name'}
          <input maxLength={40} value={profileNameDraft} onChange={e=>setProfileNameDraft(e.target.value)} placeholder={lang==='ru'?'Как к тебе обращаться':'How should we call you'} />
        </label>
        <div style={{marginTop:'18px',paddingTop:'15px',borderTop:'1px solid var(--border)'}}>
          <h3 style={{margin:'0 0 8px'}}>{lang==='ru'?'Персональные настройки питания':'Personal nutrition preferences'}</h3>
          <p className="muted" style={{fontSize:'12px'}}>{lang==='ru'?'Выбери свою общую цель и продукты, которые предпочитаешь или хочешь исключить. Это заметки для удобства, а не медицинские рекомендации.':'Choose your general goal and note foods you prefer or want to avoid. These are personal notes, not medical advice.'}</p>
          <label>{lang==='ru'?'Моя цель':'My goal'}
            <select value={nutritionProfile.goal} onChange={e=>setNutritionProfile(prev=>({...prev,goal:e.target.value}))}>
              <option value="gain">{lang==='ru'?'Набор массы':'Build muscle'}</option>
              <option value="maintain">{lang==='ru'?'Поддержание':'Maintain'}</option>
              <option value="wellbeing">{lang==='ru'?'Общее самочувствие':'General wellbeing'}</option>
            </select>
          </label>
          <label>{lang==='ru'?'Предпочитаемые продукты':'Preferred foods'}
            <textarea rows="2" maxLength={500} value={nutritionProfile.preferredFoods} onChange={e=>setNutritionProfile(prev=>({...prev,preferredFoods:e.target.value}))} placeholder={lang==='ru'?'Например: рис, яйца, овощи':'For example: rice, eggs, vegetables'} />
          </label>
          <label>{lang==='ru'?'Продукты, которых избегаю':'Foods I avoid'}
            <textarea rows="2" maxLength={500} value={nutritionProfile.avoidFoods} onChange={e=>setNutritionProfile(prev=>({...prev,avoidFoods:e.target.value}))} placeholder={lang==='ru'?'Необязательно':'Optional'} />
          </label>
        </div>
        <div style={{padding:'13px',borderRadius:'12px',background:'var(--soft)',marginTop:'14px'}}>
          <b style={{display:'block',marginBottom:'7px'}}>{lang==='ru'?'Синхронизация аккаунта':'Account sync'}</b>
          <div style={{display:'flex',justifyContent:'space-between',gap:'10px',fontSize:'13px'}}>
            <span className="muted">{lang==='ru'?'Настройки профиля':'Profile preferences'}</span>
            <strong style={{color:profileSync==='synced'?'var(--primary)':profileSync==='error'?'var(--danger)':'inherit'}}>{profileSync==='synced'?(lang==='ru'?'Синхронизировано':'Synced'):profileSync==='syncing'?(lang==='ru'?'Синхронизация…':'Syncing…'):profileSync==='error'?(lang==='ru'?'Ошибка':'Error'):(lang==='ru'?'Ожидание':'Waiting')}</strong>
          </div>
          <div style={{display:'flex',justifyContent:'space-between',gap:'10px',fontSize:'13px',marginTop:'7px'}}>
            <span className="muted">{lang==='ru'?'Шаблоны приёмов пищи':'Meal templates'}</span>
            <strong style={{color:templatesSync==='synced'?'var(--primary)':templatesSync==='error'?'var(--danger)':'inherit'}}>{templatesSync==='synced'?(lang==='ru'?'Синхронизировано':'Synced'):templatesSync==='syncing'?(lang==='ru'?'Синхронизация…':'Syncing…'):templatesSync==='error'?(lang==='ru'?'Ошибка':'Error'):(lang==='ru'?'Ожидание':'Waiting')}</strong>
          </div>
        </div>
        <p className="muted" style={{fontSize:'12px'}}>{lang==='ru'?'Имя и настройки привязаны к аккаунту. Данные дневника, вода и избранное хранятся отдельно в облачной базе.':'Your name and preferences are linked to your account. Diary, water and favorites are stored separately in the cloud database.'}</p>
        <div style={{display:'flex',flexWrap:'wrap',gap:'8px',marginBottom:'14px'}}>
          {!appInstalled && <button type="button" className="ghost" onClick={()=>{setProfileOpen(false);handleInstallApp();}}>{t.installApp}</button>}
          <button type="button" className="ghost" onClick={()=>setLang(lang==='ru'?'en':'ru')}>{lang==='ru'?'Язык: English':'Language: Русский'}</button>
          <button type="button" className="ghost" onClick={()=>{setProfileOpen(false);supabase.auth.signOut();}}>{t.logout}</button>
        </div>
        <div className="buttons" style={{display:'flex',gap:'10px'}}>
          <button type="button" disabled={profileBusy || !profileNameDraft.trim()} onClick={saveProfileName} style={{flex:1}}>{profileBusy?(lang==='ru'?'Сохранение…':'Saving…'):(lang==='ru'?'Сохранить':'Save')}</button>
          <button type="button" className="secondary" disabled={profileBusy} onClick={()=>setProfileOpen(false)} style={{flex:1}}>{t.cancel}</button>
        </div>
      </section>
    </div>}

    {editingEntry && <div
      onClick={e=>{if(e.target===e.currentTarget && !editBusy) setEditingEntry(null);}}
      style={{
        position:'fixed',
        inset:0,
        zIndex:1000,
        background:'rgba(0,0,0,.78)',
        display:'flex',
        alignItems:'center',
        justifyContent:'center',
        padding:'16px',
        overflowY:'auto'
      }}
    >
      <section className="panel" style={{
        width:'100%',
        maxWidth:'520px',
        maxHeight:'90vh',
        overflowY:'auto',
        margin:'auto',
        border:'1px solid var(--border)',
        boxShadow:'0 20px 70px rgba(0,0,0,.5)'
      }}>
        <h2>{t.editTitle}</h2>

        <form onSubmit={saveEdit}>
          <label>{t.food}
            <input required value={editForm.food_name} onChange={e=>setEditForm({...editForm,food_name:e.target.value})} />
          </label>

          <label>{t.meal}
            <select value={editForm.meal_type} onChange={e=>setEditForm({...editForm,meal_type:e.target.value})}>
              {mealTypes.map(type=><option key={type} value={type}>{t[type]}</option>)}
            </select>
          </label>

          <div className="fields">
            {['amount_g','energy_kcal','protein_g','carbs_g','fat_g'].map((key,i)=>
              <label key={key}>
                {[t.grams,t.kcal,t.protein,t.carbs,t.fat][i]}
                <input type="number" min="0" step="0.1" required={i===0} value={editForm[key]} onChange={e=>setEditForm({...editForm,[key]:e.target.value})} />
              </label>
            )}
          </div>

          <div className="buttons" style={{display:'flex',gap:'10px',marginTop:'18px'}}>
            <button type="submit" disabled={editBusy} style={{flex:1}}>
              {editBusy?t.loading:t.save}
            </button>
            <button type="button" className="secondary" disabled={editBusy} onClick={()=>setEditingEntry(null)} style={{flex:1}}>
              {t.cancel}
            </button>
          </div>
        </form>
      </section>
    </div>}

    {quickMenuOpen && <div className="jf-fab-menu">
      <button type="button" onClick={()=>{setTab('search');setQuickMenuOpen(false);}}><span>⌕</span>{lang==='ru'?'Найти продукт':'Search food'}</button>
      <button type="button" onClick={()=>openSearchSection('jf-photo')}><span>▧</span>{lang==='ru'?'Добавить по фото':'Add from photo'}</button>
      <button type="button" onClick={()=>{setScannerMessage('');setBarcodeDraft(null);setScannerOpen(true);openSearchSection('jf-scanner');}}><span>▥</span>{lang==='ru'?'Сканировать штрихкод':'Scan barcode'}</button>
    </div>}
    {session && <button type="button" className={'jf-fab '+(quickMenuOpen?'is-open':'')} onClick={()=>setQuickMenuOpen(v=>!v)} aria-label={lang==='ru'?'Добавить':'Add'}>{quickMenuOpen?'×':'＋'}</button>}
    {message && <p className="message">{message}</p>}
    <footer>JURAFIT · NUTRITION & WELLBEING</footer>
  </main>;
}
