# 🛍 «Sot va Top» — Zamonaviy Savdo Ekotizimi

> **«Sot va Top»** — Oʻzbekistondagi eng qulay savdo platformasi boʻlib, u Telegram Kanal, Telegram Bot, Telegram Mini App hamda Internet Veb-saytini yagona ekotizimga birlashtiradi.

---

## 🌟 Asosiy Imkoniyatlar

1. **Telegram Kanal bilan toʻliq integratsiya**:
   - Bot yoki Sayt orqali qoʻshilgan har bir eʼlon darhol rasmiy Telegram kanalga chiqariladi.
   - Har bir eʼlon uchun kamida **3 ta**, koʻpi bilan **7 ta** sifatli fotosurat albom (media group) shaklida joylanadi.
   - Kanal postining ostida 2 ta majburiy tezkor tugma:
     - 📞 **Tel: +998...** (toʻgʻridan-toʻgʻri qoʻngʻiroq qilish)
     - 💬 **Telegram Lichka** (sotuvchining shaxsiy Telegram profiliga 1 klikda oʻtish)

2. **Keng qamrovli va Aqlli Telegram Bot**:
   - Har bir toifa uchun moslashuvchan savol-javob (wizard):
     - **📱 Telefonlar va Gadjetlar**: Markasi, Modeli, Batareya holati (**Yomkost %**), Xotirasi, Holati (ideal, yangi, usta koʻrmagan), Karobka-dokument.
     - **🚗 Avtomobillar**: Marka, Model, Ishlab chiqarilgan yili, Yurgan masofasi (probeg), Yoqilgʻi turi, Uzatmalar qutisi, Kraska holati.
     - **🧺 Maishiy texnika**: Texnika turi (Kir yuvish mashinasi, xolodilnik...), Brendi, Holati, Garantiya.
     - **🛋 Uy jihozlari & Mebellar**: Oshxona mebeli, yotoqxona, oʻlchamlari, materiali.
     - **💻 Kompyuter & Noutbuklar**: CPU, RAM, SSD/HDD, GPU.
     - **💼 Boʻsh ish oʻrinlari & Xodimlar**: Kasb, oylik maosh, grafik, talablar.
     - **🏠 Koʻchmas mulk**: Kvartira, hovli, ijara yoki sotuv, xonalar soni, maydoni.
   - **Qatʼiy qoidalar nazorati**: Video qabul qilinmaydi (faqat sifatli rasmlar), kamida 3 ta rasm talab qilinadi, telefon raqami va Telegram foydalanuvchi nomi kiritilishi majburiy.

3. **Telegram Mini App & Internet Veb-sayt**:
   - Internet brauzerlarida ham, Telegram ichidagi **Mini App (TMA)** sifatida ham birdek mukammal ishlaydi.
   - Dizayni brend logotipiga moslashtirilgan: iliq oq/ochiq sariq fon, zumrad yashil va iliq sariq/olovrang aksentlar.
   - Barcha eʼlonlar katalogi, qulay qidiruv, toifalar paneli, viloyatlar boʻyicha filter va narx boʻyicha saralash.
   - Eʼlon kartochkasida barcha asosiy xususiyatlar (Yomkost %, Probeg, Xotira va h.k.).
   - Har bir eʼlonning toʻliq fotogalereyasi (karusel) va sotuvchi bilan bogʻlanish tugmalari.
   - Sayt/Mini App orqali ham yangi eʼlon berish imkoniyati.

---

## 📁 Loyiha Tuzilmasi

```text
sot-va-top/
├── public/
│   └── logo.jpg              # Brend logotipi
├── src/
│   ├── shared/
│   │   ├── types.ts          # E'lonlar, toifalar va ma'lumotlar tiplari
│   │   └── categories.ts     # Barcha 8 ta toifa va ularning xususiyatlari
│   ├── backend/
│   │   ├── db.ts             # Tezyurar ma'lumotlar bazasi
│   │   ├── channelPublisher.ts # Kanalga post va inline tugmalar jo'natuvchi modul
│   │   ├── bot.ts            # GrammY Telegram Bot kodi (interaktiv wizard)
│   │   └── server.ts         # Express REST API va statik fayllar serveri
│   └── frontend/
│       ├── components/       # UI komponentlar (Navbar, Banner, AdCard, Modals)
│       ├── hooks/            # useTelegram hook (Telegram WebApp SDK)
│       ├── App.tsx           # Asosiy sahifa
│       ├── main.tsx
│       └── index.css         # Tailwind dizayn uslublari
├── uploads/                  # Yuklangan fotosuratlar
├── .env.example              # Sozlamalar namunasi
└── package.json
```

---

## 🚀 Ishga Tushirish Qoʻllanmasi

### 1. Bogʻliqliklarni oʻrnatish
```bash
npm install
```

### 2. Sozlamalarni kiritish (.env)
Loyihadagi `.env` faylini oching va qiymatlarni kiriting:
```env
PORT=5000

# Telegram @BotFather orqali olingan token
TELEGRAM_BOT_TOKEN=1234567890:ABCdefGhIJKlmNoPQRsTUVwxyZ

# E'lonlar chiqadigan Telegram kanal (Bot bu kanalga admin bo'lishi kerak!)
TELEGRAM_CHANNEL_ID=@SotVaTop

# Sayt / Mini App havolasi
WEBAPP_URL=http://localhost:3000
```

### 3. Loyihani bir vaqtning oʻzida (Backend + Frontend) ishga tushirish
```bash
npm run dev
```
- **Veb-sayt / Mini App:** `http://localhost:3000`
- **Backend API:** `http://localhost:5000`

---

## 🤖 Telegram Bot va Mini Appni ulash (Qadam-baqadam)

1. **Telegramda `@BotFather` ga kiring:**
   - Yangi bot yarating: `/newbot` -> Bot nomini `Sot va Top | Rasmiy Bot` deb qoʻying.
   - Olingan tokenni `.env` faylidagi `TELEGRAM_BOT_TOKEN` ga qoʻying.
2. **Kanalga ulash:**
   - Telegramda `@SotVaTop` kanalingizni oching.
   - Oʻsha kanalingizga yangi botingizni **Administrator** qilib qoʻshing (xabar yuborish huquqi bilan).
3. **Mini App tugmasini yoqish:**
   - `@BotFather` ga `/newapp` buyrugʻini bering.
   - Botingizni tanlang, nom va tavsif bering.
   - Veb-ilova havolasini kiriting (masalan, domen yoki ngrok havolasi).
   - Tayyor! Endi botingiz ichida Mini App toʻgʻridan-toʻgʻri ochiladi!
