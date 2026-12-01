import { Category } from './types';

export const UZBEK_REGIONS = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Samarqand',
  'Fargʻona',
  'Andijon',
  'Namangan',
  'Buxoro',
  'Xorazm',
  'Qashqadaryo',
  'Surxondaryo',
  'Jizzax',
  'Sirdaryo',
  'Navoiy',
  'Qoraqalpogʻiston Resp.'
];

export const CATEGORIES: Category[] = [
  {
    id: 'phones',
    name: '📱 Telefonlar va Gadjetlar',
    icon: 'Smartphone',
    description: 'Smartfonlar, planshetlar, aqlli soatlar va aksessuarlar',
    defaultBanner: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=1000&q=80',
    fields: [
      {
        id: 'brand',
        label: 'Markasi / Ishlab chiqaruvchi',
        type: 'select',
        options: ['Apple iPhone', 'Samsung', 'Xiaomi / Redmi / Poco', 'Honor', 'Huawei', 'Google Pixel', 'Boshqa'],
        required: true,
        placeholder: 'Masalan: Apple iPhone'
      },
      {
        id: 'model',
        label: 'Modeli',
        type: 'text',
        required: true,
        placeholder: 'Masalan: 15 Pro Max, Galaxy S24 Ultra, Redmi Note 13'
      },
      {
        id: 'batteryHealth',
        label: 'Batareya holati (Yomkost %)',
        type: 'text',
        required: false,
        placeholder: 'Masalan: 100%, 88%, yoki almashtirilmagan',
        helpText: 'iPhone va smartfonlar uchun batareya foizi'
      },
      {
        id: 'storage',
        label: 'Xotira hajmi',
        type: 'select',
        options: ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB'],
        required: true
      },
      {
        id: 'condition',
        label: 'Holati (Sostoyaniya)',
        type: 'select',
        options: ['Yangi (Upakovka)', 'Ideal (Yangi kabi, qirilmagan)', 'Yaxshi (Usta koʻrmagan)', 'Oʻrtacha (Chizilgan joylari bor)', 'Taʼmir talab'],
        required: true
      },
      {
        id: 'boxDocs',
        label: 'Karobka va hujjatlari',
        type: 'select',
        options: ['Bor (Toʻliq komplekt)', 'Faqat telefonning oʻzi', 'Karobkasi bor, zaryadchik yoʻq'],
        required: true
      }
    ]
  },
  {
    id: 'cars',
    name: '🚗 Avtomobillar va Transport',
    icon: 'Car',
    description: 'Yengil avtomashinalar, elektrokar, yuk mashinalari va motolar',
    defaultBanner: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=1000&q=80',
    fields: [
      {
        id: 'brand',
        label: 'Avtomobil markasi',
        type: 'select',
        options: ['Chevrolet', 'BYD', 'Kia', 'Hyundai', 'Toyota', 'Mercedes-Benz', 'BMW', 'Lada / VAZ', 'Chery', 'Boshqa'],
        required: true
      },
      {
        id: 'model',
        label: 'Modeli',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Gentra, Cobalt, Tracker 2, Song Plus, Onix, Malibu 2'
      },
      {
        id: 'year',
        label: 'Ishlab chiqarilgan yili',
        type: 'number',
        required: true,
        placeholder: 'Masalan: 2022'
      },
      {
        id: 'mileage',
        label: 'Yurgan masofasi (Probeg)',
        type: 'text',
        required: true,
        placeholder: 'Masalan: 45 000 km'
      },
      {
        id: 'fuel',
        label: 'Yoqilgʻi turi',
        type: 'select',
        options: ['Benzin', 'Gaz (Metan)', 'Gaz (Propan)', 'Elektr (EV)', 'Gibrid', 'Dizel'],
        required: true
      },
      {
        id: 'transmission',
        label: 'Uzatmalar qutisi (Karobka)',
        type: 'select',
        options: ['Avtomat', 'Mexanika'],
        required: true
      },
      {
        id: 'paintCondition',
        label: 'Kraska holati',
        type: 'select',
        options: ['Toza (Kraskasi yoʻq)', 'Petno bor', 'Chap/oʻng qanot sepilgan', 'Toʻliq sepilgan'],
        required: true
      }
    ]
  },
  {
    id: 'appliances',
    name: '🧺 Maishiy texnika',
    icon: 'Refrigerator',
    description: 'Kir yuvish mashinalari, muzlatgichlar, gaz plitalar, konditsionerlar',
    defaultBanner: 'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?w=1000&q=80',
    fields: [
      {
        id: 'applianceType',
        label: 'Texnika turi',
        type: 'select',
        options: ['Kir yuvish mashinasi', 'Muzlatgich (Xolodilnik)', 'Gaz plita / Duxovka', 'Konditsioner', 'Changyutgich', 'Idish yuvish mashinasi', 'Mikrotoʻlqinli pech', 'Boshqa maishiy texnika'],
        required: true
      },
      {
        id: 'brand',
        label: 'Brend / Ishlab chiqaruvchi',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Artel, LG, Samsung, Bosch, Beko'
      },
      {
        id: 'condition',
        label: 'Holati',
        type: 'select',
        options: ['Yangi (Ishlatilmagan)', 'Aʼlo darajada', 'Yaxshi (Ishlab turibdi)', 'Usta koʻrgan / Taʼmirlangan'],
        required: true
      },
      {
        id: 'warranty',
        label: 'Kafolati (Garantiya)',
        type: 'select',
        options: ['Kafolati bor', 'Kafolat muddati tugagan', 'Kafolat beriladi'],
        required: false
      }
    ]
  },
  {
    id: 'furniture',
    name: '🛋 Uy jihozlari va Mebellar',
    icon: 'Armchair',
    description: 'Oshxona mebeli, yotoqxona, zal, divanlar va stol-stullar',
    defaultBanner: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=1000&q=80',
    fields: [
      {
        id: 'furnitureType',
        label: 'Mebel / Jihoz turi',
        type: 'select',
        options: ['Oshxona mebeli (Kuxonniy garnitur)', 'Yotoqxona mebeli (Spalniy)', 'Mehmonxona mebeli (Divan, kreslo)', 'Stol va stullar', 'Shkaf / Kupe', 'Bolalar xonasi mebeli', 'Boshqa jihoz'],
        required: true
      },
      {
        id: 'material',
        label: 'Materiali / Sifati',
        type: 'text',
        required: false,
        placeholder: 'Masalan: MDF, Akril, LDSP, Tabiiy yogʻoch'
      },
      {
        id: 'dimensions',
        label: 'Oʻlchamlari (Razmer)',
        type: 'text',
        required: false,
        placeholder: 'Masalan: 3 metr, 2x3 metr, standart'
      },
      {
        id: 'condition',
        label: 'Holati',
        type: 'select',
        options: ['Yangi (Buyurtma asosida / Doʻkondan)', 'Juda yaxshi saqlangan', 'Oʻrtacha holatda'],
        required: true
      }
    ]
  },
  {
    id: 'computers',
    name: '💻 Kompyuterlar va Noutbuklar',
    icon: 'Laptop',
    description: 'Noutbuklar, kompyuterlar, monitorlar va qismlar',
    defaultBanner: 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=1000&q=80',
    fields: [
      {
        id: 'deviceType',
        label: 'Qurilma turi',
        type: 'select',
        options: ['Noutbuk', 'Statsionar Kompyuter (Keys)', 'Monoblok', 'Monitor', 'Kompyuter qismlari'],
        required: true
      },
      {
        id: 'brand',
        label: 'Brend',
        type: 'text',
        required: true,
        placeholder: 'Masalan: ASUS, HP, Lenovo, Dell, Apple MacBook, Acer'
      },
      {
        id: 'processor',
        label: 'Protsessor (CPU)',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Core i5-12400F, Ryzen 5 5600, Apple M2'
      },
      {
        id: 'ram',
        label: 'Operativ xotira (RAM)',
        type: 'select',
        options: ['8 GB', '16 GB', '32 GB', '64 GB'],
        required: true
      },
      {
        id: 'storage',
        label: 'Doimiy xotira (SSD/HDD)',
        type: 'text',
        required: true,
        placeholder: 'Masalan: 512GB SSD NVMe'
      },
      {
        id: 'graphics',
        label: 'Videokarta (GPU)',
        type: 'text',
        required: false,
        placeholder: 'Masalan: RTX 3060 6GB, Intel Iris Xe'
      }
    ]
  },
  {
    id: 'jobs',
    name: '💼 Ish va Xodimlar',
    icon: 'Briefcase',
    description: 'Boʻsh ish oʻrinlari, xodim izlash va rezyumelar',
    defaultBanner: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?w=1000&q=80',
    fields: [
      {
        id: 'jobType',
        label: 'Eʼlon turi',
        type: 'select',
        options: ['Xodim kerak (Vakansiya)', 'Ish qidiryapman (Rezyume)'],
        required: true
      },
      {
        id: 'profession',
        label: 'Kasb / Mutaxassislik',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Sotuvchi-konsultant, Oshpaz, Haydovchi, Dasturchi, Kassir'
      },
      {
        id: 'salary',
        label: 'Maosh / Ish haqi',
        type: 'text',
        required: true,
        placeholder: 'Masalan: 4 000 000 - 6 000 000 soʻm yoki Kelishiladi'
      },
      {
        id: 'workSchedule',
        label: 'Ish tartibi',
        type: 'select',
        options: ['Toʻliq ish kuni (Full-time)', 'Yarim stavka (Part-time)', 'Smenali', 'Masofaviy (Online)', 'Erkin grafik'],
        required: true
      },
      {
        id: 'requirements',
        label: 'Asosiy talablar yoki tajriba',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Kamida 1 yil tajriba, rus tili, xushmuomalalik'
      }
    ]
  },
  {
    id: 'realestate',
    name: '🏠 Koʻchmas mulk',
    icon: 'Home',
    description: 'Kvartiralar, hovlilar, noturar joylar, ijaraga yoki sotuvga',
    defaultBanner: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=1000&q=80',
    fields: [
      {
        id: 'dealType',
        label: 'Bitim turi',
        type: 'select',
        options: ['Sotiladi', 'Ijaraga beriladi (Arenda)', 'Kunlik ijara'],
        required: true
      },
      {
        id: 'propertyType',
        label: 'Mulk turi',
        type: 'select',
        options: ['Kvartira (Dom)', 'Hovli (Uchastka)', 'Yangi bino (Novostroyka)', 'Tijorat binosi / Ofis', 'Yer uchastkasi'],
        required: true
      },
      {
        id: 'rooms',
        label: 'Xonalar soni',
        type: 'select',
        options: ['1 xona', '2 xona', '3 xona', '4 xona', '5+ xona'],
        required: true
      },
      {
        id: 'area',
        label: 'Umumiy maydoni',
        type: 'text',
        required: true,
        placeholder: 'Masalan: 65 m², 4 sotix'
      },
      {
        id: 'floor',
        label: 'Qavat / Qavatliligi',
        type: 'text',
        required: false,
        placeholder: 'Masalan: 4-qavat, 9 qavatli dom'
      },
      {
        id: 'renovation',
        label: 'Remonti',
        type: 'select',
        options: ['Evroremont', 'Oʻrtacha (Kosmetik)', 'Taʼmirsiz (Korobka)', 'Mualliflik dizayni'],
        required: true
      }
    ]
  },
  {
    id: 'beauty',
    name: '💄 Kosmetika va Goʻzallik',
    icon: 'Sparkles',
    description: 'Parfyumeriya, yuz va teri parvarishi, dekorativ kosmetika, soch va tirnoq vositalari',
    defaultBanner: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=1000&q=80',
    fields: [
      {
        id: 'productType',
        label: 'Mahsulot turi',
        type: 'select',
        options: [
          'Yuz va teri parvarishi',
          'Dekorativ kosmetika',
          'Atir-upa (Parfyumeriya)',
          'Soch parvarishi',
          'Manikyur va tirnoq vositalari',
          'Sumka va taqinchoqlar',
          'Boshqa goʻzallik vositasi'
        ],
        required: true
      },
      {
        id: 'brand',
        label: 'Brendi',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Dior, Chanel, L’Oréal, Maybelline, Oriflame, Koreya brendi'
      },
      {
        id: 'origin',
        label: 'Ishlab chiqarilgan / Sifati',
        type: 'select',
        options: ['Original', 'Lyuks kopiya', 'Koreya kosmetikasi', 'Turkiya / Yevropa', 'Boshqa'],
        required: true
      },
      {
        id: 'condition',
        label: 'Holati',
        type: 'select',
        options: ['Yangi (Upakovka, ochilmagan)', 'Ochilgan / Deyarli yangi'],
        required: true
      }
    ]
  },
  {
    id: 'women',
    name: '👗 Ayollar kiyimi va Aksessuarlar',
    icon: 'ShoppingBag',
    description: 'Ayollar va qizlar uchun koʻylaklar, ustki kiyimlar, poyabzallar, sumkalar, roʻmol va hijob liboslari',
    defaultBanner: 'https://images.unsplash.com/photo-1483985988655-763728e1935b?w=1000&q=80',
    fields: [
      {
        id: 'clothingType',
        label: 'Kiyim yoki buyum turi',
        type: 'select',
        options: [
          'Koʻylak (Kundalik / Bazm)',
          'Ustki kiyim (Kurtka, Palto)',
          'Oyoq kiyim (Tufli, Krossovka)',
          'Sumka va hamyonlar',
          'Roʻmol va hijob liboslari',
          'Sport kiyimi',
          'Boshqa ayollar buyumi'
        ],
        required: true
      },
      {
        id: 'size',
        label: 'Oʻlchami (Razmer)',
        type: 'text',
        required: true,
        placeholder: 'Masalan: S, M, L, XL yoki 36, 38, 40'
      },
      {
        id: 'season',
        label: 'Mavsumi',
        type: 'select',
        options: ['Yozgi', 'Bahor / Kuzgi', 'Qishki', 'Universal (Har faslga)'],
        required: false
      },
      {
        id: 'condition',
        label: 'Holati',
        type: 'select',
        options: ['Yangi (Etiketkali)', 'Ideal (1-2 marta kiyilgan)', 'Yaxshi holatda'],
        required: true
      }
    ]
  },
  {
    id: 'men',
    name: '👔 Erkaklar kiyimi va Aksessuarlar',
    icon: 'Shirt',
    description: 'Erkaklar kostyum-shimlari, kundalik va ustki kiyimlar, poyabzallar, soat va aksessuarlar',
    defaultBanner: 'https://images.unsplash.com/photo-1490578474895-699cd4e2cf59?w=1000&q=80',
    fields: [
      {
        id: 'clothingType',
        label: 'Kiyim yoki buyum turi',
        type: 'select',
        options: [
          'Kostyum va shimlar',
          'Kundalik kiyim (Futbolka, Jinsi, Tolstovka)',
          'Ustki kiyim (Kurtka, Palto)',
          'Oyoq kiyim (Tufli, Krossovka, Botinka)',
          'Soat va aksessuarlar (Kamar, Sumka)',
          'Sport kiyimi',
          'Boshqa erkaklar buyumi'
        ],
        required: true
      },
      {
        id: 'size',
        label: 'Oʻlchami (Razmer)',
        type: 'text',
        required: true,
        placeholder: 'Masalan: M, L, XL, XXL yoki 41, 42, 43'
      },
      {
        id: 'season',
        label: 'Mavsumi',
        type: 'select',
        options: ['Yozgi', 'Bahor / Kuzgi', 'Qishki', 'Universal (Har faslga)'],
        required: false
      },
      {
        id: 'condition',
        label: 'Holati',
        type: 'select',
        options: ['Yangi (Etiketkali)', 'Ideal (1-2 marta kiyilgan)', 'Yaxshi holatda'],
        required: true
      }
    ]
  },
  {
    id: 'other',
    name: '📦 Boshqa tovar va xizmatlar',
    icon: 'Package',
    description: 'Kiyim-kechak, sport anjomlari, xizmatlar va barcha turdagi mahsulotlar',
    defaultBanner: 'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=1000&q=80',
    fields: [
      {
        id: 'itemCategory',
        label: 'Mahsulot yoki xizmat sohasi',
        type: 'text',
        required: true,
        placeholder: 'Masalan: Erkaklar kiyimi, Velosiped, Qurilish xizmati'
      },
      {
        id: 'condition',
        label: 'Holati',
        type: 'select',
        options: ['Yangi', 'Ishlatilgan (Yaxshi holatda)', 'Xizmat turi'],
        required: true
      }
    ]
  }
];
