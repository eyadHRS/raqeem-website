/* ==========================================================================
   Single source of truth for the Raqeem site's routes and Arabic content.
   Used by tools/build.mjs (static page generation) and tools/generate-og.mjs.
   Business facts come only from the existing website content.
   ========================================================================== */

/* Production origin: override with SITE_URL at build time (Cloudflare Pages env var).
   Never hardcode the origin in build modules; import SITE_URL from here instead. */
export const DEFAULT_SITE_URL = 'https://raqeem-website.pages.dev';
export const SITE_URL = (process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
if (!/^https?:\/\/[^/\s]+$/i.test(SITE_URL)) {
  throw new Error(`Invalid SITE_URL: ${SITE_URL}`);
}

/* Google Search Console HTML meta-tag verification token supplied for this property.
   Committed as the default so it is always present in production HTML; can still be
   overridden by the GOOGLE_SITE_VERIFICATION environment variable if the property changes. */
export const DEFAULT_GOOGLE_SITE_VERIFICATION = 'C3pV8if1it5KzyFinuqG50T2gYOEA0jRk71_yGywzP8';
export const GOOGLE_SITE_VERIFICATION = (process.env.GOOGLE_SITE_VERIFICATION || DEFAULT_GOOGLE_SITE_VERIFICATION).trim();

export const BRAND = {
  name: 'رقيم | Raqeem',
  shortName: 'رقيم',
  alternateNames: [
    'رقيم',
    'Raqeem',
    'Raqeem Agency',
    'Raqeem Marketing Agency',
    'شركة رقيم للتسويق الرقمي',
    'وكالة رقيم للتسويق'
  ],
  title: 'رقيم | Raqeem — التصميم والتسويق الرقمي',
  description: 'رقيم (Raqeem) شركة متخصصة في التصميم والتسويق الرقمي، تقدم حلولًا إبداعية لتصميم محتوى التواصل الاجتماعي، والتصاميم الإعلانية والحملات الرقمية، والمطبوعات، لبناء حضور بصري احترافي للعلامات التجارية.',
  orgDescription: 'وكالة تسويق رقمي متخصصة في الهوية البصرية، التصميم الجرافيكي، تصميم السوشيال ميديا، مونتاج الفيديو واستراتيجيات التسويق.',
  email: 'raqeem.agency@gmail.com',
  phoneDisplay: '+20 122 584 2774',
  phoneIntl: '201225842774',
  telephone: '+201225842774',
  whatsapp: 'https://wa.me/201225842774',
  /* Social profiles linked from the live website footer/menu. */
  socials: [
    { label: 'Instagram', url: 'https://www.instagram.com/raqeem.agency/' },
    { label: 'TikTok', url: 'https://www.tiktok.com/@raqeem.marketing.agency' },
    { label: 'Facebook', url: 'https://www.facebook.com/raqeem.agency' },
    { label: 'LinkedIn', url: 'https://www.linkedin.com/company/raqeem-agency' }
  ],
  areaServed: ['SA', 'AE'],
  logoUrl: SITE_URL + '/assets/images/' + encodeURIComponent('لوجو-01.png')
};

export const OG = {
  width: 1200,
  height: 630,
  type: 'image/jpeg'
};

/* Central SEO defaults used by tools/seo.mjs for every generated or static page. */
export const SEO = {
  language: 'ar',
  direction: 'rtl',
  locale: 'ar_SA',
  themeColor: '#0F5132',
  defaultOgImage: '/assets/og/home.jpg',
  defaultOgAlt: BRAND.title,
  twitterCard: 'summary_large_image',
  indexRobots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  noindexRobots: 'noindex, follow',
  nofollowRobots: 'noindex, nofollow',
  verification: GOOGLE_SITE_VERIFICATION
};

/* Paths that must never be indexed or included in the sitemap. */
export const PRIVATE_PATH_PREFIXES = [
  '/admin/',
  '/private/',
  '/drafts/',
  '/draft/',
  '/preview/',
  '/internal/',
  '/test/',
  '/tmp/',
  '/staging/'
];

/* Portfolio category copy (intros mirror assets/js/main.js SECTOR_META). */
export const WORK_META = {
  law: {
    title: 'رقيم | تصميم وتسويق للمحامين والمكاتب القانونية',
    description: 'نصنع حضورًا بصريًا احترافيًا للمحامين والمكاتب القانونية من خلال التصميم والهويات البصرية والتسويق الرقمي.',
    ogAlt: 'رقيم | تصميم وتسويق للمحامين والمكاتب القانونية',
    intro: 'الاتصال البصري القانوني يحتاج إلى هيبة بلا مبالغة، ووضوح بلا جمود. نضبط الـArt Direction والـVisual Hierarchy واختيار الصورة بما يعكس الثقة والخبرة، مع الحفاظ على شخصية المكتب وطبيعة خطابه القانوني.',
    imageAlt: 'نماذج من تصاميم رقيم لقطاع المحاماة والمكاتب القانونية'
  },
  ads: {
    title: 'رقيم | أعمال التصاميم الإعلانية والحملات الرقمية',
    description: 'نحوّل الرسالة التسويقية إلى فكرة بصرية قادرة على لفت الانتباه وتوصيل المعنى، باختيار الـConcept والتكوين والأسلوب وفق الجمهور والمنصة وهدف الحملة.',
    ogAlt: 'رقيم | أعمال التصاميم الإعلانية والحملات الرقمية',
    intro: 'الإعلان الجيد ليس تكوينًا جميلًا حول المنتج. نبدأ من الرسالة والجمهور والـPositioning، ثم نبني الـConcept والـArt Direction ونوجّه الصورة والـTypography لصناعة Key Visual يلفت الانتباه ويقود العين نحو ما نريد قوله.',
    imageAlt: 'نماذج من التصاميم الإعلانية والحملات الرقمية من أعمال رقيم'
  },
  reels: {
    title: 'رقيم | أعمال صور مصغرة الريلز',
    description: 'نبني الصورة المصغرة للريلز حول الـVisual Hook ونضبط الـHierarchy والتباين والتعبير البصري لتُفهم الفكرة في لحظة وتنافس في بيئة المحتوى المزدحمة.',
    ogAlt: 'رقيم | أعمال صور مصغرة الريلز',
    intro: 'الثواني الأولى تبدأ قبل تشغيل الفيديو. نبني الصورة المصغرة حول الـVisual Hook، ونضبط الـHierarchy والتباين والتعبير البصري لتُفهم الفكرة في لحظة وتنافس داخل بيئة مزدحمة بالمحتوى.',
    imageAlt: 'نماذج من صور مصغرة للريلز من تصميم رقيم'
  },
  medical: {
    title: 'رقيم | أعمال التصميم للقطاع الطبي',
    description: 'في القطاع الطبي تسبق الثقة الجمال؛ نبني حضورًا مهنيًا يوازن بين المصداقية والوضوح والصورة والـTypography والـVisual Hierarchy.',
    ogAlt: 'رقيم | أعمال التصميم للقطاع الطبي',
    intro: 'في القطاع الطبي، الثقة تسبق الجمال. نبني الـArt Direction حول المصداقية والوضوح، ونوازن بين الصورة والـTypography والـVisual Hierarchy لصناعة حضور مهني يحافظ على هوية الطبيب أو المنشأة ويجعل المعلومة أسهل في الفهم.',
    imageAlt: 'نماذج من تصاميم القطاع الطبي من أعمال رقيم'
  },
  personal: {
    title: 'رقيم | أعمال البراند الشخصي',
    description: 'نترجم الشخصية والخبرة والجمهور إلى لغة بصرية متّسقة تجعل المحتوى معروفًا بصاحبه حتى قبل قراءة الاسم.',
    ogAlt: 'رقيم | أعمال البراند الشخصي',
    intro: 'البراند الشخصي لا يُبنى بقالب جاهز؛ بل من الشخصية والخبرة والجمهور الذي نخاطبه. نترجم ذلك إلى Visual Language متّسقة تجعل المحتوى معروفًا بصاحبه حتى قبل قراءة الاسم.',
    imageAlt: 'نماذج من أعمال البراند الشخصي من تصميم رقيم'
  },
  carousels: {
    title: 'رقيم | أعمال تصميم الكاروسيلات',
    description: 'نتعامل مع الكاروسيل كتجربة بصرية متسلسلة تبدأ من Hook واضح وتستخدم الـVisual Hierarchy والإيقاع والـArt Direction لقيادة العين بين السلايدات.',
    ogAlt: 'رقيم | أعمال تصميم الكاروسيلات',
    intro: 'نتعامل مع الكاروسيل كتجربة بصرية متسلسلة، لا كصفحات منفصلة. يبدأ من Hook واضح، ثم نستخدم الـVisual Hierarchy والإيقاع والـArt Direction لقيادة العين وخلق دافع طبيعي للانتقال من سلايد إلى آخر.',
    imageAlt: 'نماذج من تصميم الكاروسيلات من أعمال رقيم'
  }
};

export const WORK_ORDER = ['law', 'ads', 'reels', 'medical', 'personal', 'carousels'];

/* Service pages — content derived strictly from copy already on the website. */
export const SERVICES = [
  {
    slug: 'social-media-content',
    name: 'تصميم المحتوى والسوشيال ميديا',
    title: 'تصميم المحتوى والسوشيال ميديا | رقيم',
    description: 'نبني لعلامتك نظامًا بصريًا متّسقًا للمحتوى على السوشيال ميديا، من الـArt Direction والـVisual Hierarchy إلى الصورة والـTypography، بحضور واضح وقابل للتذكّر.',
    ogAlt: 'رقيم | تصميم المحتوى والسوشيال ميديا',
    lead: 'نبني نظامًا بصريًا للمحتوى، لا مجموعة منشورات منفصلة. من الـArt Direction والـVisual Hierarchy إلى الصورة والـTypography؛ ليبقى حضور العلامة متّسقًا، واضحًا وقابلًا للتذكّر.',
    sections: [
      {
        heading: 'ما يتضمّنه العمل',
        paragraphs: ['نبدأ من الرسالة والجمهور، ثم نضبط العناصر البصرية التي تصنع اتساق المحتوى:'],
        list: [
          'الاتجاه الفني (Art Direction) للمحتوى',
          'التسلسل البصري (Visual Hierarchy)',
          'معالجة الصورة والـTypography',
          'نظام بصري يحافظ على حضور العلامة عبر المنشورات'
        ]
      },
      {
        heading: 'من الفهم إلى التنفيذ',
        paragraphs: [
          'نفهم المشروع من الداخل: أهدافه، جمهوره، سوقه والمنافسين؛ لنحدد أين يقف وأين يجب أن يتجه، ثم نحوّل ذلك إلى اتجاه واضح يخدم الرسالة والجمهور.'
        ]
      }
    ],
    relatedWorks: ['personal', 'carousels', 'reels'],
    ogArtwork: { category: 'carousels', type: 'project', index: 0 }
  },
  {
    slug: 'advertising-design',
    name: 'التصاميم الإعلانية والحملات الرقمية',
    title: 'التصاميم الإعلانية والحملات الرقمية | رقيم',
    description: 'تصاميم إعلانية وحملات رقمية من رقيم: نبني الـConcept والتكوين والأسلوب البصري وفق الجمهور والمنصة وهدف الحملة لتوصيل الرسالة بوضوح.',
    ogAlt: 'رقيم | التصاميم الإعلانية والحملات الرقمية',
    lead: 'نحوّل الرسالة التسويقية إلى فكرة بصرية قادرة على لفت الانتباه وتوصيل المعنى. نختار الـConcept والتكوين والأسلوب وفق الجمهور والمنصة وهدف الحملة، لا وفق ما يبدو جميلًا فقط.',
    sections: [
      {
        heading: 'الفكرة قبل الشكل',
        paragraphs: [
          'الجمال وحده لا يكفي. كل قرار بصري يجب أن يكون له سبب: من اختيار الصورة والخط والتكوين، إلى الأسلوب الذي تظهر به العلامة. ندرس المشروع وسوقه وجمهوره ومنافسيه، ثم نختار الاتجاه الذي يخدم الهدف ويمنح المنتج النهائي قيمته.'
        ]
      },
      {
        heading: 'ما نراعيه في التصميم',
        paragraphs: [],
        list: [
          'الجمهور والمنصة وهدف الحملة',
          'الـConcept والتكوين والأسلوب البصري',
          'وضوح الرسالة وقوة الانتباه',
          'اتساق التصميم مع هوية العلامة'
        ]
      }
    ],
    relatedWorks: ['ads', 'reels', 'carousels'],
    ogArtwork: { category: 'ads', type: 'work', index: 1 }
  },
  {
    slug: 'print-design',
    name: 'تصميم المطبوعات',
    title: 'تصميم المطبوعات | رقيم',
    description: 'ننقل هوية علامتك من الشاشة إلى المطبوع بعناية بالتفاصيل والـGrid والتسلسل البصري والخامات ومتطلبات الإنتاج، ليبقى المنتج النهائي بمستوى العلامة.',
    ogAlt: 'رقيم | تصميم المطبوعات',
    lead: 'نقل الهوية من الشاشة إلى المطبوع بجودة تحافظ على مستوى العلامة.',
    sections: [
      {
        heading: 'تفاصيل تصنع الفرق',
        paragraphs: [
          'ننقل الهوية من الشاشة إلى المطبوع مع عناية بالتفاصيل، الـGrid، التسلسل البصري والخامات ومتطلبات الإنتاج؛ ليبقى المنتج النهائي بنفس مستوى العلامة.'
        ],
        list: [
          'عناية بالتفاصيل والـGrid',
          'التسلسل البصري',
          'الخامات ومتطلبات الإنتاج',
          'اتساق المنتج النهائي مع هوية العلامة'
        ]
      }
    ],
    relatedWorks: ['law', 'medical', 'personal'],
    ogArtwork: { category: 'ads', type: 'work', index: 3 }
  },
  {
    slug: 'visual-identity',
    name: 'الهوية البصرية',
    title: 'الهوية البصرية | رقيم',
    description: 'نصوغ الهوية البصرية لعلامتك انطلاقًا من فهم العلامة وجمهورها وسوقها، ونبني الاتجاه البصري والمحتوى الذي يجعل علامتك تُرى وتُتذكّر.',
    ogAlt: 'رقيم | الهوية البصرية',
    lead: 'نُصمّم الهوية والمحتوى الذي يجعل علامتك تُرى وتُتذكّر.',
    sections: [
      {
        heading: 'هوية تنبع من فهم العلامة',
        paragraphs: [
          'نبدأ من فهم العلامة وجمهورها، ثم نصوغ الهوية والمحتوى والتصاميم التي تحمل رسالتها في كل نقطة تواصل.'
        ]
      },
      {
        heading: 'اتجاه بصري مدروس',
        paragraphs: [
          'نحوّل أهداف العلامة إلى اتجاه بصري مدروس؛ نفهم السوق والجمهور والمنافسين، ثم نبني الـArt Direction ونصمّم المحتوى الذي يجمع بين وضوح الرسالة، قوة الحضور، وجودة التنفيذ.'
        ]
      }
    ],
    relatedWorks: ['personal', 'law', 'medical'],
    ogArtwork: { category: 'personal', type: 'work', index: 0 }
  },
  {
    slug: 'social-media-management',
    name: 'إدارة صفحات التواصل',
    title: 'إدارة صفحات التواصل | رقيم',
    description: 'إدارة صفحات التواصل الاجتماعي ضمن قدرات رقيم الإضافية إلى جانب التصميم والتسويق الرقمي، للحفاظ على حضور بصري متّسق وواضح للعلامة.',
    ogAlt: 'رقيم | إدارة صفحات التواصل',
    lead: 'إدارة صفحات التواصل ضمن قدرات رقيم الإضافية إلى جانب التصميم والتسويق الرقمي.',
    sections: [
      {
        heading: 'حضور متّسق على القنوات',
        paragraphs: [
          'نعمل مع الأعمال والشركات في السعودية والإمارات لبناء حضور بصري متّسق يساعدها على الظهور بوضوح أمام جمهورها.',
          'نبدأ من فهم العلامة وجمهورها، ثم نبني نظامًا بصريًا للمحتوى يبقي حضور العلامة متّسقًا، واضحًا وقابلًا للتذكّر.'
        ],
        list: [
          'إدارة صفحات التواصل',
          'تصميم المحتوى والسوشيال ميديا',
          'التصاميم الإعلانية والحملات الرقمية'
        ]
      },
      {
        heading: 'ضمن منظومة رقيم',
        paragraphs: [
          'إدارة صفحات التواصل إحدى القدرات الإضافية التي يقدّمها رقيم إلى جانب خدمات التصميم والتسويق الرقمي، والهوية البصرية، والمونتاج.'
        ],
        list: [
          'التصميم والتسويق الرقمي',
          'الهوية البصرية',
          'المونتاج'
        ]
      }
    ],
    relatedWorks: ['personal', 'carousels', 'ads'],
    ogArtwork: { category: 'reels', type: 'work', index: 0 }
  },
  {
    slug: 'video-editing',
    name: 'المونتاج',
    title: 'المونتاج | رقيم',
    description: 'المونتاج ضمن قدرات رقيم الإضافية إلى جانب التصميم والتسويق الرقمي، لتجهيز المحتوى بصورته النهائية وتكييفه مع القنوات المناسبة.',
    ogAlt: 'رقيم | المونتاج',
    lead: 'المونتاج ضمن قدرات رقيم الإضافية إلى جانب التصميم والتسويق الرقمي.',
    sections: [
      {
        heading: 'المحتوى بصورته النهائية',
        paragraphs: [
          'نجهّز العمل بصورته النهائية ونكيّفه مع القنوات المناسبة، مع الحفاظ على الاتساق والجودة في كل نقطة ظهور.'
        ]
      },
      {
        heading: 'ضمن قدرات رقيم',
        paragraphs: [
          'المونتاج إحدى القدرات الإضافية التي يقدّمها رقيم إلى جانب التصميم والتسويق الرقمي، وإدارة صفحات التواصل، والهوية البصرية.'
        ],
        list: [
          'التصميم والتسويق الرقمي',
          'إدارة صفحات التواصل',
          'الهوية البصرية'
        ]
      }
    ],
    relatedWorks: ['reels', 'ads', 'carousels'],
    ogArtwork: { category: 'reels', type: 'work', index: 2 }
  }
];

export const PRIVACY_META = {
  title: 'سياسة الخصوصية | رقيم',
  description: 'سياسة الخصوصية لموقع رقيم: نوضّح كيف نتعامل مع المعلومات التي يقدّمها الزائر بمحض إرادته، والمعلومات التقنية، والخدمات الخارجية، وحقوقك المتعلقة بالخصوصية.',
  ogTitle: 'سياسة الخصوصية | رقيم',
  ogDescription: 'نوضّح في هذه الصفحة كيف يتعامل موقع رقيم مع المعلومات، والخدمات الخارجية، وحقوق الزائر المتعلقة بالخصوصية.',
  ogAlt: 'سياسة الخصوصية | رقيم'
};

/* Hand-written HTML pages managed by the build.
   Their metadata, JSON-LD and footer service links are regenerated from this config. */
export const STATIC_PAGES = [
  {
    path: '/',
    source: 'index.html',
    output: 'index.html',
    title: BRAND.title,
    description: BRAND.description,
    ogImage: SEO.defaultOgImage,
    ogAlt: BRAND.title,
    ogType: 'website',
    webPageType: 'WebPage',
    sourceFiles: ['index.html', 'tools/site-data.mjs']
  },
  {
    path: '/privacy/',
    source: 'privacy/index.html',
    output: 'privacy/index.html',
    title: PRIVACY_META.title,
    description: PRIVACY_META.description,
    ogImage: '/assets/og/privacy.jpg',
    ogAlt: PRIVACY_META.ogAlt,
    ogType: 'website',
    webPageType: 'WebPage',
    sourceFiles: ['privacy/index.html']
  }
];

export function getRouteList(workCategories) {
  const routes = [
    { url: '/', title: BRAND.title, description: BRAND.description, changefreq: 'monthly', priority: '1.0' },
    ...SERVICES.map((s) => ({
      url: `/services/${s.slug}/`,
      title: s.title,
      description: s.description,
      changefreq: 'monthly',
      priority: '0.8'
    })),
    ...WORK_ORDER.filter((id) => workCategories.some((c) => c.id === id)).map((id) => ({
      url: `/work/${id}/`,
      title: WORK_META[id].title,
      description: WORK_META[id].description,
      changefreq: 'monthly',
      priority: '0.7'
    })),
    { url: '/privacy/', title: PRIVACY_META.title, description: PRIVACY_META.description, changefreq: 'yearly', priority: '0.3' }
  ];
  return routes;
}
