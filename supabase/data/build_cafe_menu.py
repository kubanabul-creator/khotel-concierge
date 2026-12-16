# Меню кафе (по фото меню, 16.12.2026) с переводами для гостей. Запуск: python3 build_cafe_menu.py → cafe_menu.json
import json
def n(ru, en, zh, tr, ky): return {"ru": ru, "en": en, "zh": zh, "tr": tr, "ky": ky}
RICE = n("Рис", "Rice", "米饭", "Pilav", "Күрүч")
QUINOA = n("Киноа", "Quinoa", "藜麦", "Kinoa", "Киноа")
GARNISH = {"n": n("Гарнир", "Side dish", "配菜", "Garnitür", "Гарнир"), "c": [
  {"id": "potato", "n": n("Картофель по-деревенски с пармезаном", "Country potatoes with parmesan", "帕玛森乡村土豆", "Parmesanlı köy patatesi", "Пармезан кошулган айылча картошка")},
  {"id": "veg", "n": n("Овощи гриль", "Grilled vegetables", "烤蔬菜", "Izgara sebze", "Грилде бышкан жашылча")},
  {"id": "quinoa", "n": QUINOA}, {"id": "rice", "n": RICE}]}
BASE = {"n": n("Основа", "Base", "主食", "Taban", "Негизи"), "c": [{"id": "rice", "n": RICE}, {"id": "quinoa", "n": QUINOA}]}
TEA_V = [{"id": "pot", "n": n("Чайник", "Teapot", "一壶", "Demlik", "Чайнек"), "p": 350}, {"id": "cup", "n": n("Кружка", "Cup", "一杯", "Bardak", "Кружка"), "p": 150}]
LEM_V = [{"id": "jug", "n": n("Кувшин", "Jug", "一壶", "Sürahi", "Кумура"), "p": 550}, {"id": "glass", "n": n("Стакан", "Glass", "一杯", "Bardak", "Стакан"), "p": 200}]
def it(i, p, *names, **kw): d = {"id": i, "n": n(*names), "p": p}; d.update(kw); return d
S = [
 {"id": "breakfast", "n": n("Завтраки", "Breakfast", "早餐", "Kahvaltı", "Эртең мененки тамак"), "items": [
   it("author", 500, "Авторский завтрак", "Chef's breakfast", "主厨特色早餐", "Şefin kahvaltısı", "Автордук эртең мененки тамак"),
   it("semolina", 300, "Манная каша", "Semolina porridge", "粗麦粉粥", "İrmik lapası", "Манна ботко"),
   it("syrniki", 300, "Сырники", "Syrniki (cottage cheese pancakes)", "俄式奶酪煎饼", "Syrniki (lor peyniri pankeki)", "Сырниктер"),
   it("oatmeal", 300, "Овсяная каша", "Oatmeal", "燕麦粥", "Yulaf lapası", "Сулу ботко")]},
 {"id": "salads", "n": n("Салаты", "Salads", "沙拉", "Salatalar", "Салаттар"), "items": [
   it("veal", 700, "Салат с телятиной", "Veal salad", "小牛肉沙拉", "Dana etli salata", "Музоо этинен салат"),
   it("duck", 600, "Салат с уткой", "Duck salad", "鸭肉沙拉", "Ördekli salata", "Өрдөк этинен салат"),
   it("salmon_burrata", 700, "Салат с лососем и бурратой", "Salmon and burrata salad", "三文鱼布拉塔沙拉", "Somonlu ve burratalı salata", "Лосось жана буррата салаты"),
   it("veg_chicken", 500, "Овощной салат с курицей", "Vegetable salad with chicken", "鸡肉蔬菜沙拉", "Tavuklu sebze salatası", "Тоок эти кошулган жашылча салаты")]},
 {"id": "bowls", "n": n("Боулы", "Bowls", "能量碗", "Bowl'lar", "Боулдар"), "items": [
   it("bowl_chicken", 450, "Боул с курицей", "Chicken bowl", "鸡肉碗", "Tavuklu bowl", "Тоок эти менен боул", o=BASE),
   it("bowl_salmon", 550, "Боул с лососем", "Salmon bowl", "三文鱼碗", "Somonlu bowl", "Лосось менен боул", o=BASE)]},
 {"id": "soups", "n": n("Супы", "Soups", "汤", "Çorbalar", "Шорполор"), "items": [
   it("rassolnik", 550, "Рассольник", "Rassolnik (pickle soup)", "俄式酸黄瓜汤", "Rassolnik (turşulu çorba)", "Рассольник"),
   it("noodle", 550, "Суп-лапша по-домашнему", "Homemade chicken noodle soup", "家常鸡汤面", "Ev yapımı erişte çorbası", "Үй кесмеси шорпосу"),
   it("tomyam", 700, "Том-ям с морепродуктами", "Tom yum with seafood", "海鲜冬阴功汤", "Deniz ürünlü tom yum", "Деңиз азыктары менен том-ям")]},
 {"id": "sandwiches", "n": n("Сэндвичи", "Sandwiches", "三明治", "Sandviçler", "Сэндвичтер"), "items": [
   it("brioche_chicken", 500, "Бриошь с курицей", "Brioche with chicken", "鸡肉布里欧修", "Tavuklu brioş", "Тоок эти менен бриошь"),
   it("brioche_salmon", 600, "Бриошь с сёмгой", "Brioche with salmon", "三文鱼布里欧修", "Somonlu brioş", "Сёмга менен бриошь"),
   it("croissant_salmon", 600, "Круассан с сёмгой", "Croissant with salmon", "三文鱼可颂", "Somonlu kruvasan", "Сёмга менен круассан"),
   it("croissant_chicken", 500, "Круассан с курицей", "Croissant with chicken", "鸡肉可颂", "Tavuklu kruvasan", "Тоок эти менен круассан")]},
 {"id": "mains", "n": n("Основные блюда", "Main dishes", "主菜", "Ana yemekler", "Негизги тамактар"), "items": [
   it("pasta_sea", 800, "Паста с морепродуктами в сливочном соусе", "Seafood pasta in cream sauce", "奶油海鲜意面", "Kremalı deniz ürünlü makarna", "Каймак соусундагы деңиз азыктары менен паста"),
   it("pasta_chicken", 600, "Паста с курицей в сливочном соусе", "Chicken pasta in cream sauce", "奶油鸡肉意面", "Kremalı tavuklu makarna", "Каймак соусундагы тоок эти менен паста"),
   it("udon", 600, "Удон с курицей", "Udon with chicken", "鸡肉乌冬面", "Tavuklu udon", "Тоок эти менен удон"),
   it("teppan", 550, "Тепан с курицей", "Teppan chicken", "铁板鸡肉", "Tavuklu teppan", "Тоок эти менен тепан"),
   it("medallions", 1300, "Медальоны с картофелем по-деревенски", "Beef medallions with country potatoes", "牛肉菲力配乡村土豆", "Köy patatesli madalyon", "Айылча картошка менен медальондор"),
   it("ribeye", 1600, "Стейк рибай", "Ribeye steak", "肉眼牛排", "Antrikot (ribeye)", "Рибай стейк", o=GARNISH),
   it("tbone", 1600, "Стейк тибон", "T-bone steak", "T骨牛排", "T-bone biftek", "Тибон стейк", o=GARNISH),
   it("trout", 1500, "Стейк из форели", "Trout steak", "鳟鱼排", "Alabalık steak", "Форель стейк", o=GARNISH)]},
 {"id": "desserts", "n": n("Десерты", "Desserts", "甜点", "Tatlılar", "Десерттер"), "items": [
   it("tiramisu", 350, "Тирамису", "Tiramisu", "提拉米苏", "Tiramisu", "Тирамису"),
   it("cheesecake", 350, "Чизкейк", "Cheesecake", "芝士蛋糕", "Cheesecake", "Чизкейк"),
   it("nut_pie", 350, "Ореховый пирог с карамелизированным яблоком", "Nut pie with caramelized apple", "焦糖苹果坚果派", "Karamelize elmalı cevizli turta", "Карамелдештирилген алма менен жаңгак пирогу"),
   it("napoleon", 350, "Наполеон", "Napoleon cake", "拿破仑蛋糕", "Napolyon pastası", "Наполеон")]},
 {"id": "coffee", "n": n("Кофе и горячие напитки", "Coffee and hot drinks", "咖啡和热饮", "Kahve ve sıcak içecekler", "Кофе жана ысык суусундуктар"), "items": [
   it("espresso", 250, "Эспрессо", "Espresso", "意式浓缩", "Espresso", "Эспрессо"),
   it("americano", 250, "Американо", "Americano", "美式咖啡", "Americano", "Американо"),
   it("cappuccino", 250, "Капучино", "Cappuccino", "卡布奇诺", "Cappuccino", "Капучино"),
   it("latte", 250, "Латте", "Latte", "拿铁", "Latte", "Латте"),
   it("flatwhite", 250, "Флэт уайт", "Flat white", "澳白", "Flat white", "Флэт уайт"),
   it("raf", 250, "Раф", "Raf coffee", "拉夫咖啡", "Raf kahve", "Раф"),
   it("mocha", 250, "Мокко", "Mocha", "摩卡", "Mocha", "Мокко"),
   it("cocoa", 250, "Какао", "Cocoa", "可可", "Kakao", "Какао"),
   it("hot_choc", 250, "Горячий шоколад", "Hot chocolate", "热巧克力", "Sıcak çikolata", "Ысык шоколад"),
   it("bumble", 250, "Бамбл-кофе", "Bumble coffee", "橙汁咖啡", "Bumble kahve", "Бамбл-кофе")]},
 {"id": "tea", "n": n("Чай", "Tea", "茶", "Çay", "Чай"), "items": [
   it("tashkent", 350, "Ташкентский чай", "Tashkent tea", "塔什干茶", "Taşkent çayı", "Ташкент чайы", v=TEA_V),
   it("buckthorn", 350, "Облепиховый чай", "Sea buckthorn tea", "沙棘茶", "Yaban mersini (iğde) çayı", "Чычырканак чайы", v=TEA_V),
   it("berry_tea", 350, "Ягодный чай", "Berry tea", "莓果茶", "Meyve çayı", "Жемиш чайы", v=TEA_V),
   it("arabian", 350, "Арабская ночь", "Arabian night tea", "阿拉伯之夜茶", "Arap gecesi çayı", "Араб түнү чайы", v=TEA_V),
   it("spiced", 350, "Пряный чай", "Spiced tea", "香料茶", "Baharatlı çay", "Татымал чай", v=TEA_V),
   it("apple_cinnamon", 350, "Яблоко с корицей", "Apple and cinnamon tea", "苹果肉桂茶", "Elma tarçın çayı", "Алма жана корица чайы", v=TEA_V)]},
 {"id": "lemonades", "n": n("Лимонады", "Lemonades", "柠檬水", "Limonatalar", "Лимонаддар"), "items": [
   it("mojito", 550, "Мохито", "Mojito (non-alcoholic)", "莫吉托（无酒精）", "Mojito (alkolsüz)", "Мохито", v=LEM_V),
   it("mango", 550, "Манго-маракуйя", "Mango-passion fruit", "芒果百香果", "Mango-çarkıfelek", "Манго-маракуйя", v=LEM_V),
   it("berry_lem", 550, "Ягодный", "Berry", "莓果", "Meyveli", "Жемиштүү", v=LEM_V),
   it("currant", 550, "Смородиновый", "Blackcurrant", "黑加仑", "Frenk üzümü", "Карагат", v=LEM_V)]},
]
MENU = {"name": n("Кофейня-пекарня «Хлеб»", "“Hleb” bakery café", "“Hleb”咖啡面包坊", "“Hleb” fırın-kafe", "«Хлеб» кофейня-наабайканасы"),
  "note": n("Хлеб собственного приготовления — комплимент к каждому блюду. Свежая выпечка — на витрине кафе.",
            "Homemade bread comes free with every dish. Fresh pastries are on display in the café.",
            "每道菜均赠送自制面包。新鲜糕点请到咖啡厅橱窗选购。",
            "Her yemeğe ev yapımı ekmek ikramdır. Taze hamur işleri kafenin vitrinindedir.",
            "Ар бир тамакка үйдө бышкан нан белек. Жаңы бышырылган токочтор кафенин витринасында."),
  "sections": S}
json.dump(MENU, open("cafe_menu.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(sum(len(s["items"]) for s in S), "items")
