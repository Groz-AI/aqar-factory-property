/* ============================================================
   REALTEEK — i18n (English / Arabic + RTL)
   ------------------------------------------------------------
   Static text: mark elements with data-i18n (plain text content),
   data-i18n-html="key" (content containing nested markup, looked
   up by an explicit key), data-i18n-placeholder / data-i18n-aria /
   data-i18n-title (attribute translation). The dictionary is keyed
   by the exact trimmed English source string (or, for -html, by
   the explicit key), so most elements need no key of their own.

   Dynamic JS-rendered strings: call t('English string') from any
   script loaded after this one; window.t is a shorthand alias.

   Switching language persists the choice and reloads the page —
   this keeps every dynamically-rendered section (search facets,
   admin tables, AI widget, project cards, etc.) trivially correct
   without needing a live re-render hook for each one.
   ============================================================ */
(function () {
  'use strict';
  const STORAGE_KEY = 'realteek_lang';
  // separate from the admin-only key above — this remembers a PUBLIC-site
  // visitor's explicit language choice (see setLang()/the redirect block
  // further down), distinct from the admin dashboard's own toggle
  const PUBLIC_LANG_KEY = 'realteek_public_lang';

  // ---------- dictionary: English source -> Arabic ----------
  const AR = {
    // ---------- global nav / header ----------
    'Home': 'الرئيسية',
    'Projects': 'المشاريع',
    'Blog': 'المدونة',
    'About Us': 'من نحن',
    'Contact': 'تواصل معنا',
    'Open menu': 'فتح القائمة',
    'Aqar Factory home': 'الصفحة الرئيسية لـ Aqar Factory',
    'Aqar Factory': 'Aqar Factory',

    // ---------- <title> / <meta description> per page (drives /ar/ SEO) ----------
    'Aqar Factory — Real Estate Done Right': 'Aqar Factory — العقارات كما ينبغي',
    "Aqar Factory — browse apartments, villas and offices for sale in New Cairo, New Capital, Sheikh Zayed and the North Coast, with developer payment plans.": 'Aqar Factory — تصفح شقق وفيلات ومكاتب للبيع في القاهرة الجديدة والعاصمة الإدارية والشيخ زايد والساحل الشمالي، مع أنظمة تقسيط من كبرى الشركات العقارية.',
    'About Us — Aqar Factory': 'من نحن — Aqar Factory',
    "Aqar Factory is a boutique real-estate house curating homes, offices and luxury spaces. Meet the team and the philosophy behind the work.": 'Aqar Factory بيت عقاري متخصص يختار المنازل والمكاتب والمساحات الفاخرة. تعرّف على الفريق والفلسفة وراء العمل.',
    'Contact — Aqar Factory': 'تواصل معنا — Aqar Factory',
    'Get in touch with Aqar Factory. Book a viewing, ask about a listing, or talk to an advisor — our team replies within one business day.': 'تواصل مع Aqar Factory. احجز معاينة، اسأل عن عقار، أو تحدث مع مستشار — يرد فريقنا خلال يوم عمل واحد.',
    'Blog — Aqar Factory': 'المدونة — Aqar Factory',
    'Market insight, buying guides and stories from the Aqar Factory team — real estate, done right.': 'رؤى السوق وأدلة الشراء وقصص من فريق Aqar Factory — العقارات كما ينبغي.',
    'Projects — Aqar Factory': 'المشاريع — Aqar Factory',
    'Browse Aqar Factory developments by category and city — residential, offices, luxury villas, retail and mixed-use projects.': 'تصفح مشاريع Aqar Factory حسب الفئة والمدينة — سكني، مكاتب، فلل فاخرة، تجزئة، ومشاريع متعددة الاستخدامات.',
    'Units — Aqar Factory': 'الوحدات — Aqar Factory',
    'Browse Aqar Factory units by type and city — villas, apartments, duplexes, townhouses, studios, offices and retail spaces for sale.': 'تصفح وحدات Aqar Factory حسب النوع والمدينة — فلل، شقق، دوبلكس، تاون هاوس، استوديوهات، مكاتب ومساحات تجزئة للبيع.',
    'Project — Aqar Factory': 'مشروع — Aqar Factory',
    'Aqar Factory project detail — gallery, key facts, amenities and location.': 'تفاصيل مشروع Aqar Factory — معرض صور، معلومات أساسية، مرافق والموقع.',
    'Unit — Aqar Factory': 'وحدة — Aqar Factory',
    'Aqar Factory unit detail — gallery, price, specs and location.': 'تفاصيل وحدة Aqar Factory — معرض صور، السعر، المواصفات والموقع.',
    'Article — Aqar Factory': 'مقال — Aqar Factory',
    'Aqar Factory blog — market insight, buying guides and stories from our team.': 'مدونة Aqar Factory — رؤى السوق وأدلة الشراء وقصص من فريقنا.',

    // ---------- home hero ----------
    'Curated Homes For Sale.': 'منازل مختارة بعناية للبيع.',
    "This site is powered by AI — tell us what you need, we'll find your perfect match.": 'هذا الموقع مدعوم بالذكاء الاصطناعي — أخبرنا بما تحتاجه وسنجد لك الخيار الأنسب.',
    'All locations': 'كل المواقع',
    'All project types': 'كل أنواع المشاريع',
    'All unit types': 'كل أنواع الوحدات',
    'Find Projects': 'ابحث عن مشاريع',
    'Find Units': 'ابحث عن وحدات',

    // ---------- home: unified smart search + advanced filters ----------
    'Search projects, units, cities…': 'ابحث عن مشاريع أو وحدات أو مدن…',
    'Advanced': 'بحث متقدم',
    'Search properties': 'ابحث',
    'Looking for': 'أبحث عن',
    'Price range': 'النطاق السعري',
    'Area (m²)': 'المساحة (م²)',
    'Sort by': 'ترتيب حسب',
    'Reset filters': 'إعادة تعيين الفلاتر',
    'Any': 'أي عدد',
    'result': 'نتيجة',
    'results': 'نتائج',
    'No projects or units match those filters': 'لا توجد مشاريع أو وحدات مطابقة لهذه الفلاتر',
    'No exact matches — recommended for you': 'لا توجد نتائج مطابقة تمامًا — مقترحة لك',

    // ---------- home: cities ----------
    "Where you'll live": 'أين ستعيش',
    '1 Project': 'مشروع واحد',
    'Projects': 'مشاريع',
    'View projects in': 'عرض المشاريع في',
    "From skyline penthouses to beachfront estates — browse our most sought-after destinations and the homes waiting there.": 'من البنتهاوس المطل على الأفق إلى العقارات الساحلية — تصفح أكثر الوجهات طلبًا والمنازل التي تنتظرك هناك.',

    // ---------- home: journey/stats ----------
    'With a proven track record and in-depth market knowledge, we\'re here to make your real estate journey smooth and stress-free. Whether buying, selling, or investing, you can count on our team to deliver results with integrity.': 'بخبرة مثبتة ومعرفة عميقة بالسوق، نحن هنا لنجعل رحلتك العقارية سلسة وخالية من التوتر. سواء كنت تشتري أو تبيع أو تستثمر، يمكنك الاعتماد على فريقنا لتحقيق نتائج بنزاهة تامة.',
    'Total properties sold, helping families find their dream homes for over a decade.': 'إجمالي العقارات المباعة، حيث نساعد العائلات على إيجاد منازل أحلامها منذ أكثر من عقد.',
    'Strong partnerships with local businesses to enhance and extend our services.': 'شراكات قوية مع الشركات المحلية لتعزيز خدماتنا وتوسيع نطاقها.',
    'Client satisfaction rate, reflecting our commitment to exceptional service.': 'معدل رضا العملاء، مما يعكس التزامنا بتقديم خدمة استثنائية.',

    // ---------- home: recent projects ----------
    'Newly listed': 'أضيف حديثًا',
    'The latest developments available through Aqar Factory — compare locations, prices and payment plans.': 'أحدث المشاريع المتاحة لدينا — قارن بين المواقع والأسعار وأنظمة السداد.',
    'Immediate Delivery': 'تسليم فوري', 'Ready for Delivery': 'جاهز للتسليم',
    'View all projects': 'عرض جميع المشاريع',

    // ---------- home: units ----------
    'Ready to move into': 'جاهزة للسكن الفوري',
    'Cities — Aqar Factory': 'المدن — Aqar Factory',
    'Explore our cities': 'استكشف مدننا',
    'cities.hero.title': 'مدننا <em>العقارية</em>',
    'Every city we sell in — what makes each one special, and the projects waiting there.': 'كل مدينة نبيع فيها — ما الذي يميز كل واحدة منها، والمشروعات التي تنتظرك فيها.',
    'Browse real-estate projects and units by city — read about each area and see what we have for sale there.': 'تصفح المشروعات والوحدات العقارية حسب المدينة — اقرأ عن كل منطقة وتعرف على ما نعرضه للبيع فيها.',
    'Developers — Aqar Factory': 'المطورون — Aqar Factory',
    'Explore our developers': 'استكشف مطورينا',
    'developers.hero.title': 'مطورونا <em>العقاريون</em>',
    'Every developer we work with — and the projects each one is building.': 'كل مطور نتعامل معه — والمشروعات التي يبنيها كل واحد منهم.',
    "Browse the real-estate developers we work with — see each developer's projects, prices and payment plans on Aqar Factory.": 'تصفح شركات التطوير العقاري التي نتعامل معها — شاهد مشروعات كل مطور وأسعارها وخطط السداد على Aqar Factory.',
    'View projects': 'عرض المشروعات',
    'About this city (English)': 'عن هذه المدينة (بالإنجليزية)',
    'About this city (Arabic)': 'عن هذه المدينة (بالعربية)',
    'About this developer (English)': 'عن هذا المطور (بالإنجليزية)',
    'About this developer (Arabic)': 'عن هذا المطور (بالعربية)',
    'A short paragraph shown on the Cities page and above the projects when visitors filter by this city. Each language shows only its own text.': 'فقرة قصيرة تظهر في صفحة المدن وأعلى المشروعات عند تصفية الزائر بهذه المدينة. كل لغة تعرض نصها فقط.',
    'A short paragraph shown above the projects when visitors click this developer on the homepage. Each language shows only its own text.': 'فقرة قصيرة تظهر أعلى المشروعات عندما يضغط الزائر على هذا المطور في الصفحة الرئيسية. كل لغة تعرض نصها فقط.',
    'Shown on the city\'s own page, beside its projects (not on the Cities list). Each language shows only its own text.': 'يظهر في صفحة المدينة نفسها بجوار مشروعاتها (وليس في قائمة المدن). كل لغة تعرض نصها فقط.',
    'Shown on the developer\'s own page, beside its projects. Each language shows only its own text.': 'يظهر في صفحة المطور نفسه بجوار مشروعاته. كل لغة تعرض نصها فقط.',
    'Add link': 'إضافة رابط',
    'Select some words, press Add link and paste the address: the words become a link. Click inside a link and press Add link to change it (leave the address empty to remove it).': 'حدّد الكلمات، اضغط إضافة رابط والصق العنوان: تتحول الكلمات إلى رابط. اضغط داخل الرابط ثم إضافة رابط لتغييره (اترك العنوان فارغاً لحذفه).',
    'Select the words first': 'حدّد الكلمات أولاً',
    'Link address (https://…)': 'عنوان الرابط (https://…)',
    'Link text': 'نص الرابط',
    'Use an address that starts with https://': 'استخدم عنواناً يبدأ بـ https://',
    'City and developer paragraphs are hidden: run supabase/add-city-developer-text.sql once in the Supabase SQL editor to enable them': 'فقرات المدن والمطورين مخفية: شغّل supabase/add-city-developer-text.sql مرة واحدة في Supabase SQL editor لتفعيلها',
    'units.heading': 'استكشف <em>وحداتنا</em>',
    'featured.heading': 'أبرز <em>المشروعات</em>',
    'ready.heading': 'مشروعات <em>استلام فوري</em>',
    'Hand-picked for you': 'مختارة لك',
    'Move in without the wait': 'انتقل بدون انتظار',
    'Our top picks right now — standout developments and homes worth a closer look.': 'أفضل اختياراتنا حاليًا — مشروعات ووحدات مميزة تستحق أن تتعرف عليها.',
    'Projects and homes available for immediate delivery — keys in hand, no waiting for construction.': 'مشروعات ووحدات جاهزة للاستلام الفوري — استلم مفتاحك دون انتظار للبناء.',
    'Show in “Featured Projects” (homepage)': 'إظهار في قسم «أبرز المشروعات» بالصفحة الرئيسية',
    'Show in “Ready to Move” (homepage)': 'إظهار في قسم «استلام فوري» بالصفحة الرئيسية',
    'Shows this on the homepage under “Featured Projects”, above “Explore Our Units”.': 'يظهر في الصفحة الرئيسية ضمن «أبرز المشروعات» قبل «استكشف وحداتنا».',
    'Shows this on the homepage under “Ready to Move”, above “Explore Our Units”.': 'يظهر في الصفحة الرئيسية ضمن «استلام فوري» قبل «استكشف وحداتنا».',
    'Homepage section switches are hidden: run supabase/add-home-flags.sql once in the Supabase SQL editor to enable them': 'مفاتيح أقسام الصفحة الرئيسية مخفية: شغّل supabase/add-home-flags.sql مرة واحدة في Supabase SQL editor لتفعيلها',
    'Individual homes and offices for sale — whether part of one of our developments or a standalone find.': 'منازل ومكاتب فردية للبيع — سواء كانت ضمن أحد مشاريعنا أو وحدة قائمة بذاتها.',
    'View all units': 'عرض جميع الوحدات',
    'No units published yet — check back soon!': 'لا توجد وحدات منشورة بعد — تحقق مرة أخرى قريبًا!',

    // ---------- home: developers ----------
    'Trusted partners': 'شركاء موثوقون',
    "We list and sell on behalf of the region's most respected developers. These are a few of the names that put their flagship projects in our hands.": 'نعرض ونبيع نيابة عن أبرز المطورين الموثوقين في المنطقة. هذه بعض الأسماء التي وثقت بنا في تسويق مشاريعها الرائدة.',

    // ---------- home: testimonials ----------
    'Previous reviews': 'التقييمات السابقة',
    'Next reviews': 'التقييمات التالية',

    // ---------- home: CTA ----------
    'Partner with us to create stunning, innovative spaces that match your vision. Let\'s build something extraordinary together.': 'تعاون معنا لإنشاء مساحات مبتكرة وآسرة تتناسب مع رؤيتك. لنبنِ معًا شيئًا استثنائيًا.',
    'Get Started': 'ابدأ الآن',
    'Get in touch': 'تواصل معنا',

    // ---------- cities that have no Arabic name in the database ----------
    'Sixth Settlement, New Cairo': 'التجمع السادس، القاهرة الجديدة', 'New Alamein, North Coast': 'العلمين الجديدة، الساحل الشمالي',
    'North Coast': 'الساحل الشمالي', 'Cairo': 'القاهرة', 'Red Sea': 'البحر الأحمر', 'El Shorouk City': 'مدينة الشروق', 'رأس البر – Ras El Bar': 'رأس البر',

    'blog.relatedProjects': 'مشاريع <em>ذات صلة</em>',

    // ---------- footer ----------
    "Real estate done right — handpicked homes, offices and luxury units.": 'العقارات كما ينبغي — منازل ومكاتب ووحدات فاخرة مختارة بعناية.',
    'Instagram': 'إنستغرام', 'X': 'إكس', 'LinkedIn': 'لينكدإن', 'Facebook': 'فيسبوك', 'TikTok': 'تيك توك',
    'Explore': 'استكشف',
    'Cities': 'المدن',
    'Company': 'الشركة',
    'Partners': 'الشركاء',
    'Login': 'تسجيل الدخول',
    'Stay in the loop': 'ابقَ على اطلاع',
    'New listings, market notes and quiet off-market deals — once a month.': 'أحدث المشاريع، ملاحظات السوق، وصفقات حصرية — مرة كل شهر.',
    'Your email': 'بريدك الإلكتروني',
    'Join': 'اشترك',
    '© 2026 Aqar Factory. All rights reserved.': '© 2026 Aqar Factory. جميع الحقوق محفوظة.',
    'Privacy · Terms · Cookies': 'الخصوصية · الشروط · ملفات تعريف الارتباط',

    // ---------- follow a project ("تابع مشروعك") + project progress timeline ----------
    'Track Your Project': 'تابع مشروعك',
    'Follow projects and see how construction is progressing': 'تابع المشاريع وشاهد تطور العمل بها',
    'My projects': 'مشاريعي',
    'Follow a project': 'تابع مشروعًا',
    'Search projects…': 'ابحث عن مشروع…',
    'Loading…': 'جارٍ التحميل…',
    'Continue': 'متابعة',
    'Back': 'رجوع',
    'Follow': 'تابع',
    'photo': 'صورة',
    'View project': 'عرض المشروع',
    'Following': 'تتابعه',
    'No projects found': 'لا توجد مشاريع مطابقة',
    'selected': 'محدد',
    'Choose one or more projects to follow.': 'اختر مشروعًا أو أكثر لمتابعته.',
    'Phone / WhatsApp': 'رقم الهاتف / واتساب',
    'We only use your number to share updates about these projects.': 'نستخدم رقمك فقط لمشاركتك تحديثات هذه المشاريع.',
    'Please enter your name.': 'من فضلك اكتب اسمك.',
    'Please enter a valid phone number.': 'من فضلك اكتب رقم هاتف صحيحًا.',
    "Sorry, we couldn't save that just now. Please try again.": 'عذرًا، لم نتمكن من الحفظ الآن. حاول مرة أخرى.',
    'You are now following these projects': 'أنت الآن تتابع هذه المشاريع',
    'Find them anytime under "My projects".': 'ستجدها دائمًا ضمن "مشاريعي".',
    'You are not following any project yet.': 'أنت لا تتابع أي مشروع بعد.',
    'No updates yet': 'لا توجد تحديثات بعد',
    'Latest update': 'آخر تحديث',
    'Project Progress': 'مراحل تنفيذ المشروع',
    'Follow updates': 'تابع التحديثات',
    'Unfollow': 'إلغاء المتابعة',
    'Enter the phone number you follow with to see your projects.': 'أدخل رقم الهاتف الذي تتابع به لعرض مشاريعك.',
    'Show my projects': 'اعرض مشاريعي',
    'Market updates': 'تحديثات السوق',
    'City (optional)': 'المدينة (اختياري)',
    '— No linked city —': '— بدون مدينة —',
    'Market update': 'تحديث السوق',
    'Tracked project': 'مشروع للمتابعة',
    'Filled in automatically from the English title (spaces become dashes) — you can change it. The page will be at /market_update/<this address>. Changing it later changes the address, so old links stop working.': 'يُملأ تلقائيًا من العنوان الإنجليزي (المسافات تتحول إلى شرطات) — ويمكنك تعديله. ستكون الصفحة على /market_update/<هذا العنوان>. تغييره لاحقًا يغيّر الرابط فتتوقف الروابط القديمة.',
    'The page text. Press Enter twice between paragraphs.': 'نص الصفحة. اضغط Enter مرتين بين الفقرات.',
    'The page shows a button to this project\'s own page.': 'تعرض الصفحة زرًا يفتح صفحة هذا المشروع.',
    'The city picker for market updates is hidden: run supabase/add-market-updates-city.sql once on the database to enable it': 'اختيار المدينة مخفي: شغّل ملف supabase/add-market-updates-city.sql مرة واحدة على قاعدة البيانات لتفعيله',
    'The linked-project picker for market updates is hidden: run supabase/add-market-updates-project.sql once on the database to enable it': 'اختيار المشروع المرتبط مخفي: شغّل ملف supabase/add-market-updates-project.sql مرة واحدة على قاعدة البيانات لتفعيله',
    'Page address (after /market_update/)': 'عنوان الصفحة (بعد /market_update/)',
    'Short summary': 'ملخص قصير',
    'Short summary (Arabic)': 'ملخص قصير (بالعربية)',
    'Description (Arabic)': 'الوصف (بالعربية)',
    'Photos': 'الصور',
    'Links': 'الروابط',
    'WhatsApp number': 'رقم واتساب',
    'WhatsApp message': 'رسالة واتساب',
    'Use a different number': 'استخدم رقمًا آخر',
    "Sorry, we couldn't look that up just now. Please try again.": 'عذرًا، لم نتمكن من البحث الآن. حاول مرة أخرى.',
    'No projects are followed with this number yet. Pick a project to follow it.': 'لا توجد مشاريع متابَعة بهذا الرقم بعد. اختر مشروعًا لمتابعته.',
    'Tap again to confirm': 'اضغط مرة أخرى للتأكيد',
    'Removing…': 'جارٍ الإزالة…',
    "Couldn't remove that just now. Please try again.": 'تعذّر الإلغاء الآن. حاول مرة أخرى.',
    'A project without an Unfollow button was followed earlier or from another device. Contact us to stop following it.': 'المشروع الذي بلا زر إلغاء المتابعة تمت متابعته سابقًا أو من جهاز آخر. تواصل معنا لإيقاف متابعته.',
    // admin: followers + progress timeline editor
    'Followers': 'المتابعون',
    'People who follow your projects': 'العملاء الذين يتابعون مشاريعك',
    'All projects': 'كل المشاريع',
    'Followed': 'تاريخ المتابعة',
    'Copy all phones': 'نسخ كل الأرقام',
    'Phone numbers copied to clipboard': 'تم نسخ الأرقام',
    'No followers yet': 'لا يوجد متابعون بعد',
    'No followers yet. People who follow a project from the website will appear here.': 'لا يوجد متابعون بعد. سيظهر هنا من يتابع مشروعًا من الموقع.',
    'Couldn’t load followers:': 'تعذّر تحميل المتابعين:',
    'Run supabase/add-project-follow-and-timeline.sql on the database first.': 'شغّل ملف supabase/add-project-follow-and-timeline.sql على قاعدة البيانات أولًا.',
    'Remove this follower? This can’t be undone.': 'حذف هذا المتابع؟ لا يمكن التراجع عن هذا.',
    'Follower removed': 'تم حذف المتابع',
    'follower(s) of this project will be removed with it.': 'متابع لهذا المشروع سيُحذفون معه.',
    'Progress timeline': 'مراحل تنفيذ المشروع',
    'Checkpoints shown on the project page as a progress line, newest first. Add one each time there is news: a status, a few words and photos. Visitors who follow the project see it there straight away.': 'مراحل تظهر في صفحة المشروع كخط تقدّم، الأحدث أولًا. أضف مرحلة مع كل جديد: حالة وكلمات قليلة وصور. يراها الزوار فور الحفظ.',
    'Add checkpoint': 'إضافة مرحلة',
    'Checkpoint': 'مرحلة',
    'No checkpoints yet': 'لا توجد مراحل بعد',
    'Title (English)': 'العنوان (بالإنجليزية)',
    'Title (Arabic)': 'العنوان (بالعربية)',
    'Status label (English)': 'وصف الحالة (بالإنجليزية)',
    'Status label (Arabic)': 'وصف الحالة (بالعربية)',
    'Description (English)': 'الوصف (بالإنجليزية)',
    'Description (Arabic)': 'الوصف (بالعربية)',
    'e.g. Foundations completed': 'مثال: Foundations completed',
    'e.g. On schedule': 'مثال: On schedule',
    'Date': 'التاريخ',
    'Photos': 'الصور',
    'Photos added — remember to Save': 'تمت إضافة الصور — لا تنسَ الحفظ',
    'Each checkpoint needs a title (English or Arabic) — fill it in or remove the row': 'كل مرحلة تحتاج عنوانًا (بالإنجليزية أو العربية) — اكتبه أو احذف الصف',
    'The progress timeline is hidden: run supabase/add-project-follow-and-timeline.sql once on the database to enable it': 'خط التقدّم مخفي: شغّل ملف supabase/add-project-follow-and-timeline.sql مرة واحدة على قاعدة البيانات لتفعيله',

    // ---------- projects listing page ----------
    "Our developments": 'مشاريعنا',
    'From skyline residences to grade-A offices and beachfront villas — explore the developments available through us, ready to move in or under construction. Filter by category or city to find yours.': 'من الوحدات السكنية المطلة على الأفق إلى المكاتب الفاخرة والفلل الساحلية — استكشف المشاريع المتاحة لدينا، الجاهزة منها وقيد التنفيذ. صفِّ حسب الفئة أو المدينة لتجد مشروعك.',
    'Search by name, city or location…': 'ابحث بالاسم أو المدينة أو الموقع…',
    'Search projects': 'ابحث في المشاريع',
    'Clear search': 'مسح البحث',
    'Sort projects': 'ترتيب المشاريع',
    'Featured': 'مميز',
    'Price: High to Low': 'السعر: من الأعلى إلى الأقل',
    'Price: Low to High': 'السعر: من الأقل إلى الأعلى',
    'Area: Largest': 'المساحة: الأكبر',
    'Area: Smallest': 'المساحة: الأصغر',
    'Newest first': 'الأحدث أولاً',
    'Name: A–Z': 'الاسم: أ–ي',
    'Category': 'الفئة',
    // ---------- project category values (fixed admin enum + legacy demo-data variants) ----------
    'Residential': 'سكني',
    'Vacation Homes': 'منازل العطلات',
    'Medical': 'طبي',
    'Off-plan': 'على الخريطة',
    'Ongoing': 'قيد التنفيذ',
    'Completed': 'مكتمل',
    'Penthouse': 'بنتهاوس',
    'Chalet': 'شاليه',
    'Bank': 'بنك',
    'Pharmacy': 'صيدلية',
    'Hotel Room': 'غرفة فندقية',
    'Commercial': 'تجاري',
    'Mixed-use': 'متعدد الاستخدامات',
    'Mixed-Use': 'متعدد الاستخدامات',
    'Hospitality': 'ضيافة',
    'Retail': 'تجزئة',
    'Office': 'مكتبي',
    'Offices': 'مكاتب',
    'Luxury Villas': 'فلل فاخرة',
    'Apartments': 'شقق',
    'All': 'الكل',
    'All cities': 'كل المدن',
    'projects': 'مشاريع',
    'Reset': 'إعادة تعيين',
    'No projects match those filters': 'لا توجد مشاريع مطابقة لهذه الفلاتر',
    'Try a different search, category or city.': 'جرّب بحثًا أو فئة أو مدينة مختلفة.',
    'Clear filters': 'مسح الفلاتر',

    // ---------- units listing page ----------
    'Individual homes and offices for sale': 'منازل ومكاتب فردية للبيع',
    'units.hero.title': '<em>وحداتنا</em>',
    'Whether part of one of our developments or a standalone find — browse every unit currently for sale. Filter by type or city to find yours.': 'سواء كانت ضمن أحد مشاريعنا أو وحدة قائمة بذاتها — تصفح كل وحدة معروضة للبيع حاليًا. صفِّ حسب النوع أو المدينة لتجد وحدتك.',
    'Search by name, type or location…': 'ابحث بالاسم أو النوع أو الموقع…',
    'Search units': 'ابحث في الوحدات',
    'Sort units': 'ترتيب الوحدات',
    'Type': 'النوع',
    'units': 'وحدات',
    'No units match those filters': 'لا توجد وحدات مطابقة لهذه الفلاتر',
    'Try a different search, type or city.': 'جرّب بحثًا أو نوعًا أو مدينة مختلفة.',

    // ---------- unit detail page ----------
    'About this unit': 'عن هذه الوحدة',
    'unit.more': 'المزيد من <em>الوحدات</em>',
    'Part of': 'جزء من',
    'No description yet.': 'لا يوجد وصف بعد.',
    'Unit not found': 'الوحدة غير موجودة',
    'Project not found': 'المشروع غير موجود',
    'Price': 'السعر',
    'Bedrooms': 'غرف النوم',
    'Bathrooms': 'دورات المياه',
    'Area': 'المساحة',
    'Beds': 'غرف نوم',
    'Baths': 'حمامات',

    // ---------- unit type / badge values ----------
    'Villa': 'فيلا',
    'Apartment': 'شقة',
    'Townhouse': 'تاون هاوس',
    'Studio': 'استوديو',
    'Duplex': 'دوبلكس',
    'For Sale': 'للبيع',
    'New Listing': 'عرض جديد',
    'Exclusive': 'حصري',

    // ---------- blog pages ----------
    'Insight, guides and stories': 'رؤى وأدلة وقصص',
    "Market analysis, buying guides and the occasional opinion — written by the advisors who work these markets every day.": 'تحليلات السوق وأدلة الشراء وآراء بين الحين والآخر — بقلم المستشارين الذين يعملون في هذه الأسواق يوميًا.',
    'No articles published yet': 'لا توجد مقالات منشورة بعد',
    "Check back soon — we're working on it.": 'تحقق مرة أخرى قريبًا — نحن نعمل على ذلك.',
    'blog.hero.title': 'من <em>مكتبنا</em>',
    'blog.more': 'المزيد من المقالات <em>المرشحة</em>',
    'Article': 'مقال',

    // ---------- FAQs (project + unit pages, and their admin editor) ----------
    'Frequently Asked Questions': 'الأسئلة الشائعة',
    'FAQs': 'الأسئلة الشائعة',
    'Add question': 'إضافة سؤال',
    'Question (English)': 'السؤال (بالإنجليزية)',
    'Answer (English)': 'الإجابة (بالإنجليزية)',
    'Question (Arabic)': 'السؤال (بالعربية)',
    'Answer (Arabic)': 'الإجابة (بالعربية)',
    'Question': 'سؤال',
    'No questions yet': 'لا توجد أسئلة بعد',
    'Click-to-open questions and answers shown at the end of the page, before “More”. Write each in both languages — a page shows only its own language. Questions also feed the FAQ schema for Google.': 'أسئلة وأجوبة قابلة للفتح بالنقر تظهر في نهاية الصفحة قبل «المزيد». اكتب كل سؤال بالعربية والإنجليزية — كل صفحة تعرض لغتها فقط. تُستخدم الأسئلة أيضًا في بيانات FAQ لمحركات البحث.',
    'Some FAQs have a question without an answer (or the other way round) — fill both or remove the row': 'بعض الأسئلة الشائعة بها سؤال بدون إجابة (أو العكس) — أكمل الاثنين أو احذف الصف',
    'FAQ fields are hidden: run supabase/add-faqs.sql once in the Supabase SQL editor to enable them': 'حقول الأسئلة الشائعة مخفية: شغّل ملف supabase/add-faqs.sql مرة واحدة في محرر SQL على Supabase لتفعيلها',

    // ---------- project detail page ----------
    'About this development': 'عن هذا المشروع',
    'Units in this project': 'الوحدات في هذا المشروع',
    'Amenities': 'المرافق',
    'Gallery': 'معرض الصور',
    'Starting from': 'يبدأ من',
    'Request details': 'اطلب التفاصيل',
    'Book a viewing': 'احجز موعد معاينة',
    'Download brochure (PDF)': 'تحميل الكتيب (PDF)',
    'Developed by': 'طوّره',
    'Executive Consultants': 'المستشارون التنفيذيون',
    'More Projects': 'مزيد من المشاريع',
    'More from': 'المزيد من',
    'Close': 'إغلاق', 'Previous': 'السابق', 'Next': 'التالي',
    'Status': 'الحالة', 'Handover': 'التسليم', 'Units': 'الوحدات', 'Floors': 'الطوابق',
    'Unit size': 'مساحة الوحدة', 'City': 'المدينة', 'Location': 'الموقع',

    // ---------- about page ----------
    'Est. 2014 · A boutique real-estate house': 'تأسست عام 2014 · بيت عقاري متخصص',
    'Real estate, done': 'العقارات، كما ينبغي',
    'with intention': 'بوعي وهدف',
    "We're a small team with a long memory and high standards — curating homes, offices and luxury spaces for people who refuse to settle.": 'نحن فريق صغير بذاكرة طويلة ومعايير عالية — نختار المنازل والمكاتب والمساحات الفاخرة لمن يرفضون التنازل.',
    'Who we are': 'من نحن',
    'A handpicked approach to a': 'نهج مختار بعناية في',
    'noisy market': 'سوق صاخب',
    'Egypt': 'مصر',
    "Aqar Factory began with a simple frustration: great properties were being sold like commodities. We set out to do the opposite — to treat every listing as a story, every client as a long-term relationship, and every transaction as something worth getting right.": 'بدأت Aqar Factory من إحباط بسيط: كانت العقارات المميزة تُباع وكأنها سلع. فقررنا فعل العكس — أن نتعامل مع كل عقار كقصة، وكل عميل كعلاقة طويلة الأمد، وكل صفقة كأمر يستحق أن يُنجز بإتقان.',
    "Today we operate across Egypt's most dynamic cities, partnering with the developers and owners we believe in, and quietly turning down the ones we don't. The result is a smaller, sharper portfolio — and clients who come back.": 'اليوم نعمل في أكثر مدن مصر حيوية، بشراكة مع المطورين والملّاك الذين نثق بهم، ونعتذر بهدوء عن التعامل مع من لا نثق بهم. والنتيجة محفظة أصغر وأكثر تميزًا — وعملاء يعودون إلينا دائمًا.',
    'Talk to our team': 'تحدث مع فريقنا',
    'yrs': 'سنة',
    'curating spaces people are proud to call their own': 'نختار مساحات يفخر أصحابها بامتلاكها',
    'Properties placed': 'عقارات تم تسويقها',
    'Cities worldwide': 'مدينة حول العالم',
    'Developer partners': 'شريك تطوير',
    'Client satisfaction': 'رضا العملاء',
    'What we stand for': 'ما نؤمن به',
    "Principles we": 'مبادئ',
    "don't bend": 'لا نساوم عليها',
    'Integrity first': 'النزاهة أولاً',
    "We tell you what we'd tell our own family — including when a deal isn't right. Trust compounds.": 'نخبرك بما كنا سنخبر به عائلتنا — حتى عندما لا تكون الصفقة مناسبة. الثقة تُبنى مع الوقت.',
    'Ruthless curation': 'انتقاء صارم',
    'A short, considered list beats an endless feed. Every property earns its place with us.': 'قائمة قصيرة ومدروسة أفضل من عرض لا ينتهي. كل عقار يكسب مكانه معنا باستحقاق.',
    'Local expertise': 'خبرة محلية',
    'Boots on the ground in every market. We know the streets, the schools and the off-market whispers.': 'حضور ميداني في كل سوق. نعرف الشوارع والمدارس والفرص غير المعلنة.',
    'Client for life': 'عميل مدى الحياة',
    'The keys are the start, not the finish. We stay in your corner long after the sale closes.': 'استلام المفاتيح هو البداية لا النهاية. نبقى إلى جانبك بعد إتمام الصفقة بوقت طويل.',
    'The road so far': 'المسيرة حتى الآن',
    'Milestones that': 'محطات',
    'shaped us': 'شكّلت مسيرتنا',
    "From a single desk to a global boutique — a brief history of the moments that defined how we work.": 'من مكتب واحد إلى بيت عقاري عالمي — نبذة عن اللحظات التي شكّلت أسلوب عملنا.',
    'The first desk': 'المكتب الأول',
    'Founded with one principle: sell fewer homes, better. Our first listing sold in eleven days.': 'تأسسنا على مبدأ واحد: بيع عقارات أقل، بجودة أعلى. بيع أول عقار لنا خلال أحد عشر يومًا.',
    'Crossing borders': 'عبور الحدود',
    'Opened our second market and began representing developers beyond our home city.': 'افتتحنا سوقنا الثاني وبدأنا تمثيل مطورين خارج مدينتنا الأم.',
    'Digital-first': 'الرقمنة أولاً',
    'Launched immersive virtual tours and an online portfolio that now powers every search.': 'أطلقنا جولات افتراضية غامرة ومحفظة إلكترونية تدعم كل عملية بحث اليوم.',
    'The boutique network': 'شبكة متخصصة',
    'Grew a network of trusted developer partners across Egypt while staying deliberately small.': 'وسّعنا شبكة شركاء التطوير الموثوقين في أنحاء مصر مع الحفاظ على حجمنا الصغير عن قصد.',
    'Today': 'اليوم',
    'Still curating': 'ما زلنا نختار بعناية',
    'Still holding ourselves to the same standards we started with.': 'ما زلنا نلتزم بالمعايير نفسها التي بدأنا بها.',
    "Let's find your": 'دعنا نجد',
    'next address': 'عنوانك القادم',
    "Whether you're buying, selling or simply curious about the market, our team is ready when you are.": 'سواء كنت تشتري أو تبيع أو تستكشف السوق فقط، فريقنا جاهز عندما تكون مستعدًا.',

    // ---------- contact page ----------
    'We reply within one business day': 'نرد خلال يوم عمل واحد',
    "Let's start a": 'لنبدأ',
    'conversation': 'حديثًا',
    "Book a viewing, ask about a listing, or just tell us what you're looking for — a real advisor will get back to you, not a bot.": 'احجز معاينة، اسأل عن مشروع، أو أخبرنا فقط بما تبحث عنه — سيتواصل معك مستشار حقيقي، لا روبوت آلي.',
    'Reach us directly': 'تواصل معنا مباشرة',
    'Prefer to skip': 'تفضل تخطي',
    'the form?': 'النموذج؟',
    "Our advisors are reachable however suits you best. We're happiest on a call, but we read every message.": 'مستشارونا متاحون بالطريقة التي تناسبك أكثر. نفضّل المكالمات، لكننا نقرأ كل رسالة تصلنا.',
    'Visit us': 'زُرنا',
    'Call or WhatsApp': 'اتصل أو راسلنا عبر واتساب',
    'Sun–Thu, 9:00 – 18:00 GST': 'الأحد–الخميس، 9:00 صباحًا – 6:00 مساءً بتوقيت الخليج',
    'Email us': 'راسلنا عبر البريد الإلكتروني',
    'Office hours': 'ساعات العمل',
    'Prefer talking right now?': 'تفضل التحدث الآن؟',
    'Call us now': 'اتصل بنا الآن',
    'Speak to an advisor directly': 'تحدث مباشرة مع مستشار',
    'WhatsApp us': 'راسلنا عبر واتساب',
    'Usually replies in minutes': 'عادة ما يتم الرد خلال دقائق',

    // ---------- header contact popup (WhatsApp / Call) ----------
    'Get a Price Quote': 'احصل على عرض سعر',
    // header "ask about a unit or project" button (WhatsApp, with the name the visitor types)
    'Ask about a unit or project': 'استفسر عن وحدة أو مشروع',
    'Write its name and we will continue on WhatsApp': 'اكتب اسمه وسنكمل معك على واتساب',
    'Name of the unit or project': 'اسم الوحدة أو المشروع',
    'For example: Waterway North Coast': 'مثال: ووتر واي الساحل الشمالي',
    'Hello, I would like to ask about "{name}" listed on the Aqar Factory website.': 'مرحبًا، أود الاستفسار عن «{name}» الموجود على موقع Aqar Factory.',
    "Choose how you'd like to reach us": 'اختر الطريقة التي تفضلها للتواصل معنا',
    'Contact us': 'تواصل معنا',
    'WhatsApp': 'واتساب',
    'Chat with us': 'تحدث معنا',
    'Call us': 'اتصل بنا',
    'Speak to our team': 'تحدث مع فريقنا',
    'Chat on WhatsApp': 'الدردشة عبر واتساب',
    'Chat with us on WhatsApp': 'تحدث معنا عبر واتساب',
    'Your name': 'اسمك',
    'Your message (optional)': 'رسالتك (اختياري)',
    'Continue on WhatsApp': 'المتابعة عبر واتساب',
    "Hi! I'm": 'مرحبًا! أنا',
    "Hi! I'm interested in": 'مرحبًا! أنا مهتم بـ',
    "Hi! I'm interested in your listings": 'مرحبًا! أنا مهتم بعقاراتكم',
    'could you share more details?': 'هل يمكنك مشاركة المزيد من التفاصيل؟',
    'or send us a message': 'أو أرسل لنا رسالة',
    'Send us a message': 'أرسل لنا رسالة',
    'First name': 'الاسم الأول',
    'Last name': 'اسم العائلة',
    'Email': 'البريد الإلكتروني',
    'Activity Log': 'سجل النشاط',
    'Who did what, and when': 'من فعل ماذا، ومتى',
    'No activity yet.': 'لا يوجد نشاط بعد.',
    'Action': 'الإجراء',
    'Page': 'الصفحة',
    'Item': 'العنصر',
    'Time': 'الوقت',
    'Created': 'تم الإنشاء',
    'Updated': 'تم التعديل',
    'Deleted': 'تم الحذف',
    'Updated permissions': 'تم تحديث الصلاحيات',
    'Deactivated': 'تم التعطيل',
    'Reactivated': 'تمت إعادة التفعيل',
    'Promoted to Owner': 'تمت الترقية إلى مالك',
    'Demoted to Staff': 'تم الخفض إلى موظف',
    'Phone': 'الهاتف',
    '(optional)': '(اختياري)',
    "I'm interested in": 'مهتم بـ',
    'Buying a property': 'شراء عقار',
    'Investment advice': 'استشارة استثمارية',
    'Press & partnerships': 'الإعلام والشراكات',
    'Something else': 'أمر آخر',
    'Budget range': 'النطاق السعري',
    'Message': 'الرسالة',
    'Tell us about the home, office or space you have in mind…': 'أخبرنا عن المنزل أو المكتب أو المساحة التي تفكر بها…',
    'I agree to be contacted about my enquiry and have read the privacy policy.': 'أوافق على التواصل معي بخصوص استفساري، وأنني قرأت سياسة الخصوصية.',
    'Send message': 'إرسال الرسالة',
    "Thanks — your message is on its way. We'll be in touch within one business day.": 'شكرًا — رسالتك في طريقها إلينا. سنتواصل معك خلال يوم عمل واحد.',
    "Sorry, we couldn't send your message just now. Please try again, or email us directly.": 'عذرًا، تعذر إرسال رسالتك الآن. يرجى المحاولة مرة أخرى أو مراسلتنا مباشرة عبر البريد الإلكتروني.',
    'Sending…': 'جارٍ الإرسال…',
    'Sent ✓': 'تم الإرسال ✓',

    // ---------- AI widget ----------
    'Let AI Choose For You': 'دع الذكاء الاصطناعي يختار لك',
    'Let AI choose for you': 'دع الذكاء الاصطناعي يختار لك',
    'Aqar Factory AI project matchmaker': 'مساعد الذكاء الاصطناعي لاختيار المشاريع في Aqar Factory',
    'Aqar Factory AI': 'الذكاء الاصطناعي لـ Aqar Factory',
    'Your project matchmaker': 'مساعدك في اختيار المشروع المناسب',
    'Or just ask me anything…': 'أو اسألني أي شيء…',
    'Send': 'إرسال',
    "Hi! I'm Aqar Factory AI — answer a few quick questions and I'll match you with the best-fit projects, or just type your own question below anytime.": 'مرحبًا! أنا الذكاء الاصطناعي لـ Aqar Factory — أجب عن بضعة أسئلة سريعة وسأقترح عليك أنسب المشاريع، أو اكتب سؤالك الخاص أدناه في أي وقت.',
    'What type of project are you looking for?': 'ما نوع المشروع الذي تبحث عنه؟',
    'Any type': 'أي نوع',
    'Got it. Any particular unit type — villas, apartments, duplex…?': 'تمام. هل تفضل نوع وحدة معين — فلل، شقق، دوبلكس…؟',
    'Any unit type': 'أي نوع وحدة',
    'Nice choice. Any particular location in mind?': 'اختيار جميل. هل لديك موقع معين في ذهنك؟',
    'Anywhere': 'أي مكان',
    "Got it. What's your budget range?": 'تمام. ما هو نطاقك السعري؟',
    'Let me find your best matches…': 'دعني أجد لك أفضل الخيارات المناسبة…',
    "Here's what I found for you ✨": 'إليك ما وجدته لك ✨',
    "I don't have an exact match for that combination, but here are some projects you might love:": 'لا يوجد لدي تطابق دقيق لهذا المزيج، لكن إليك بعض المشاريع التي قد تعجبك:',
    "I don't have an exact match for that combination, but here are some properties you might love:": 'لا يوجد لدي تطابق دقيق لهذا المزيج، لكن إليك بعض العقارات التي قد تعجبك:',
    'No projects are published yet — check back soon!': 'لا توجد مشاريع منشورة بعد — تحقق مرة أخرى قريبًا!',
    'No matches are published yet — check back soon!': 'لا توجد نتائج منشورة بعد — تحقق مرة أخرى قريبًا!',
    'Start over': 'ابدأ من جديد',
    'Talk to an advisor': 'تحدث مع مستشار',
    "Sorry, I'm having trouble connecting right now. Please try again shortly.": 'عذرًا، أواجه مشكلة في الاتصال حاليًا. يرجى المحاولة مرة أخرى خلال قليل.',
    "Hi! I'm Aqar Factory AI — what can I help you find?": 'مرحبًا! أنا الذكاء الاصطناعي لـ Aqar Factory — بماذا يمكنني مساعدتك؟',

    // ---------- data-i18n-html keys (mixed markup) ----------
    'cities.heading': 'استكشف العقارات <em>حسب المدن</em>',
    'devs.heading': 'مطورون <em>يثقون بنا</em>',
    'recent.heading': 'أحدث <em>المشاريع</em>',
    'journey.heading': 'رحلتك نحو المنزل المثالي<br/>تبدأ <em>معنا</em>',
    'testi.heading': 'آراء عملائنا<br/><em>الرائعون والراضون</em>',
    'about.heading1': 'نهج مختار بعناية في <em>سوق صاخب</em>',
    'about.heading2': 'مبادئ <em>لا نساوم عليها</em>',
    'about.heading3': 'محطات <em>شكّلت مسيرتنا</em>',
    'about.hero.title': 'العقارات، كما ينبغي<br/>بوعي <em>وهدف</em>',
    'about.cta.title': 'دعنا نجد<br/>عنوانك <em>القادم</em>',
    'contact.hero.title': 'لنبدأ <em>حديثًا</em>',
    'contact.form.title': 'تفضل تخطي<br/>النموذج<em>؟</em>',
    'projects.hero.title': '<em>مشاريعنا</em>',
    'project.more': 'المزيد من <em>المشاريع</em>',

    // ---------- language switch ----------
    'العربية': 'العربية',
    'English': 'English',

    // ---------- admin: sidebar / topbar ----------
    'Overview': 'نظرة عامة',
    'Dashboard': 'لوحة التحكم',
    'Content': 'المحتوى',
    'Cities': 'المدن',
    'Categories': 'الفئات',
    'Turn off to remove it from the Projects form’s Category dropdown without deleting projects that already use it': 'أوقف هذا الخيار لإزالتها من قائمة الفئات في نموذج المشاريع، دون حذف المشاريع التي تستخدمها بالفعل',
    'Turn off to remove it from that dropdown without deleting projects/units that already use it': 'أوقف هذا الخيار لإزالتها من تلك القائمة، دون حذف المشاريع أو الوحدات التي تستخدمها بالفعل',
    'Used for': 'تُستخدم في',
    'Project categories': 'فئات المشاريع',
    'Unit types': 'أنواع الوحدات',
    "Which form's dropdown this entry shows up in — the Projects form's Category, or the Units form's Unit type.": 'القائمة التي تظهر فيها هذه الفئة — قائمة الفئة في نموذج المشاريع، أو قائمة نوع الوحدة في نموذج الوحدات.',
    'Manage this list under Categories → “Used for: Unit types”.': 'أدر هذه القائمة من قسم الفئات ← «تُستخدم في: أنواع الوحدات».',
    'Testimonials': 'آراء العملاء',
    'Developers': 'المطورون',
    'Post': 'مقال',
    'Title': 'العنوان',
    'Title (Arabic)': 'العنوان (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English title above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض العنوان الإنجليزي أعلاه بدلاً منه.',
    'Tags': 'الوسوم',
    'Excerpt': 'المقتطف',
    'Excerpt (Arabic)': 'المقتطف (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English excerpt above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض المقتطف الإنجليزي أعلاه بدلاً منه.',
    'Short summary shown on the blog listing card and search previews': 'ملخص قصير يظهر في بطاقة المدونة ومعاينات البحث',
    'Author name': 'اسم الكاتب',
    'Author avatar': 'صورة الكاتب',
    'Tag keywords': 'كلمات الوسم',
    'Tag keywords (Arabic)': 'كلمات الوسم (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English tags above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض الوسوم الإنجليزية أعلاه بدلاً منها.',
    'Article content': 'محتوى المقال',
    'Article content (Arabic)': 'محتوى المقال (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English content above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض المحتوى الإنجليزي أعلاه بدلاً منه.',
    'Build the article from heading, paragraph, image, quote, list and video blocks, in the order they should appear. Paragraphs and quotes support bold, italic and links.': 'أنشئ المقال من عناصر عناوين وفقرات وصور واقتباسات وقوائم وفيديوهات، بالترتيب الذي يجب أن تظهر به. تدعم الفقرات والاقتباسات النص العريض والمائل والروابط.',
    'Published date': 'تاريخ النشر',
    'Heading': 'عنوان فرعي',
    'Paragraph': 'فقرة',
    'List': 'قائمة',
    'Video': 'فيديو',
    'Heading text': 'نص العنوان الفرعي',
    'Paragraph text': 'نص الفقرة',
    'Quote text': 'نص الاقتباس',
    'One item per line': 'عنصر واحد في كل سطر',
    'Each line becomes one bullet point': 'يتحول كل سطر إلى نقطة في القائمة',
    'YouTube or Vimeo URL': 'رابط يوتيوب أو فيميو',
    'Paste a normal YouTube or Vimeo link — it is embedded automatically': 'الصق رابط يوتيوب أو فيميو عاديًا — سيتم تضمينه تلقائيًا',
    'About': 'نبذة',
    'About (Arabic)': 'نبذة (عربي)',
    'Build the description from any mix of blocks below — paragraphs and quotes support bold, italic, links, color, size and alignment.': 'أنشئ الوصف من أي مزيج من العناصر أدناه — تدعم الفقرات والاقتباسات النص العريض والمائل والروابط واللون والحجم والمحاذاة.',
    'Table': 'جدول',
    'Icon row': 'صف أيقونات',
    'Divider': 'فاصل',
    'Callout': 'صندوق تمييز',
    'Columns': 'أعمدة',
    'Button': 'زر',
    'No blocks yet — add one from the buttons below.': 'لا توجد عناصر بعد — أضف واحدًا من الأزرار أدناه.',
    'Font color': 'لون الخط',
    'Font size': 'حجم الخط',
    'Font size (px)': 'حجم الخط (بكسل)',
    'Align left': 'محاذاة لليسار',
    'Align center': 'محاذاة للوسط',
    'Align right': 'محاذاة لليمين',
    'Insert icon': 'إدراج أيقونة',
    'Select text first, then apply formatting': 'حدد النص أولاً ثم طبّق التنسيق',
    'Color': 'اللون',
    'Thickness (px)': 'السُّمك (بكسل)',
    'Width (%)': 'العرض (%)',
    'URL (https://…)': 'رابط (https://…)',
    'Background color': 'لون الخلفية',
    'Cell color': 'لون الخلية',
    'Rows': 'صفوف',
    'Apply size': 'تطبيق الحجم',
    'Choose icon': 'اختر أيقونة',
    'Add item': 'إضافة عنصر',
    'Drag to reorder': 'اسحب لإعادة الترتيب',
    'Bold': 'عريض',
    'Italic': 'مائل',
    'Link': 'رابط',
    'Link URL (https://…)': 'رابط (https://…)',
    'link text': 'نص الرابط',
    'italic text': 'نص مائل',
    'bold text': 'نص عريض',
    'Move up': 'تحريك لأعلى',
    'Move down': 'تحريك لأسفل',
    'No blocks yet — add a heading, paragraph, image, quote, list or video below.': 'لا توجد عناصر بعد — أضف عنوانًا فرعيًا أو فقرة أو صورة أو اقتباسًا أو قائمة أو فيديو أدناه.',
    'Add block': 'إضافة عنصر',
    'No blocks yet — click “+ Add block” to start.': 'لا توجد عناصر بعد — اضغط "+ إضافة عنصر" للبدء.',
    'Done': 'تم',
    'Text': 'نص',
    '(empty)': '(فارغ)',
    'Image selected': 'تم اختيار صورة',
    'No image chosen': 'لم يتم اختيار صورة',
    'Alignment': 'المحاذاة',
    'Open editor': 'فتح المحرر',
    'Delete content': 'حذف المحتوى',
    'There is no content to delete': 'لا يوجد محتوى لحذفه',
    'Delete all content in this field? This can’t be undone.': 'حذف كل محتوى هذا الحقل؟ لا يمكن التراجع عن هذا.',
    'Could not delete content': 'تعذّر حذف المحتوى',
    'Content deleted': 'تم حذف المحتوى',
    'No content yet': 'لا يوجد محتوى بعد',
    'blocks (English)': 'عنصر (إنجليزي)',
    'blocks (Arabic)': 'عنصر (عربي)',
    'Preview': 'معاينة',
    'Add a block': 'إضافة عنصر',
    'No blocks yet — pick a type from the list to start.': 'لا توجد عناصر بعد — اختر نوعًا من القائمة للبدء.',
    'Nothing to preview yet — add a block first.': 'لا يوجد شيء لمعاينته بعد — أضف عنصرًا أولاً.',
    'Preview failed:': 'فشلت المعاينة:',
    'Click to choose an existing image': 'اضغط لاختيار صورة موجودة',
    'Leads': 'العملاء المحتملون',
    'Inquiries': 'الاستفسارات',
    'Newsletter': 'النشرة البريدية',
    'Site': 'الموقع',
    'Site content': 'محتوى الموقع',
    'Account & settings': 'الحساب والإعدادات',
    'Team': 'الفريق',
    'Users': 'المستخدمون',
    'Manage who can sign in to this dashboard and what they can access': 'إدارة من يمكنه تسجيل الدخول إلى لوحة التحكم وما الذي يمكنه الوصول إليه',
    'Couldn’t load users:': 'تعذّر تحميل المستخدمين:',
    'If you haven’t yet, run the updated': 'إذا لم تفعل ذلك بعد، شغّل النسخة المحدّثة من',
    'No users yet.': 'لا يوجد مستخدمون بعد.',
    'You': 'أنت',
    'All pages': 'كل الصفحات',
    'Active': 'نشط',
    'Deactivated': 'معطّل',
    'Edit permissions': 'تعديل الصلاحيات',
    'Reset password': 'إعادة تعيين كلمة المرور',
    'Deactivate': 'تعطيل',
    'Reactivate': 'إعادة التفعيل',
    'Promote to Owner': 'ترقية إلى مالك',
    'Demote to Staff': 'خفض إلى موظف',
    'Edit access': 'صلاحية التعديل',
    'Can edit': 'يمكنه التعديل',
    'Create only': 'الإنشاء فقط',
    'Access': 'الوصول',
    'Access lets them view and create new items. Can edit additionally lets them update or delete existing ones — grant it per page, for as many or as few pages as you like.': 'الوصول يتيح له عرض العناصر وإنشاء عناصر جديدة. صلاحية التعديل تضيف إمكانية تحديث أو حذف العناصر الموجودة — امنحها لكل صفحة على حدة، لأي عدد من الصفحات تريده.',
    'View only — ask an Owner for edit access': 'عرض فقط — اطلب من المالك صلاحية التعديل',
    'Role': 'الدور',
    'Pages': 'الصفحات',
    'Owner': 'مالك',
    'Staff': 'موظف',
    'user': 'مستخدم',
    'At least 6 characters. They can sign in immediately with this email + password.': 'ست خانات على الأقل. يمكنهم تسجيل الدخول فورًا بهذا البريد الإلكتروني وكلمة المرور.',
    'Pages this user can access': 'الصفحات التي يمكن لهذا المستخدم الوصول إليها',
    'Enter a valid email': 'أدخل بريدًا إلكترونيًا صحيحًا',
    'Saving…': 'جارٍ الحفظ…',
    'User accounts aren’t fully set up yet — ask the site owner to finish the server setup.': 'حسابات المستخدمين لم تُعدّ بالكامل بعد — اطلب من مالك الموقع إكمال إعداد الخادم.',
    'Could not create user': 'تعذّر إنشاء المستخدم',
    'User created': 'تم إنشاء المستخدم',
    'Network error — please try again': 'خطأ في الشبكة — يرجى المحاولة مرة أخرى',
    'Enter a new password for this user (at least 6 characters):': 'أدخل كلمة مرور جديدة لهذا المستخدم (6 خانات على الأقل):',
    'Could not reset password': 'تعذّرت إعادة تعيين كلمة المرور',
    'Deactivate this user? They will be signed out immediately and can’t log in until reactivated.': 'تعطيل هذا المستخدم؟ سيتم تسجيل خروجه فورًا ولن يتمكن من الدخول حتى تتم إعادة تفعيله.',
    'User reactivated': 'تمت إعادة تفعيل المستخدم',
    'User deactivated': 'تم تعطيل المستخدم',
    'Promote this user to Owner? They will gain full, unrestricted access to everything, including managing other users.': 'ترقية هذا المستخدم إلى مالك؟ سيحصل على وصول كامل غير مقيّد لكل شيء، بما في ذلك إدارة المستخدمين الآخرين.',
    'User promoted to Owner': 'تمت ترقية المستخدم إلى مالك',
    'Demote this Owner to Staff? They will lose all access until you assign specific pages.': 'خفض هذا المالك إلى موظف؟ سيفقد كل الصلاحيات حتى تحدد له صفحات معينة.',
    'User demoted to Staff': 'تم خفض المستخدم إلى موظف',
    'Permanently delete this user? This can’t be undone.': 'حذف هذا المستخدم نهائيًا؟ لا يمكن التراجع عن هذا الإجراء.',
    'You can’t delete your own account': 'لا يمكنك حذف حسابك الخاص',
    'Can’t delete the last remaining Owner': 'لا يمكن حذف آخر مالك متبقٍ',
    'Could not delete user': 'تعذّر حذف المستخدم',
    'User deleted': 'تم حذف المستخدم',
    'You don’t have access to that section': 'ليس لديك صلاحية الوصول إلى هذا القسم',
    'Permissions updated': 'تم تحديث الصلاحيات',
    'Sign out': 'تسجيل الخروج',
    'Publish now': 'انشر الآن',
    'Changes waiting to be published': 'تعديلات في انتظار النشر',
    'Publishing — the site updates in about 5 minutes': 'جارٍ النشر — يتحدّث الموقع خلال حوالي 5 دقائق',
    'Publishing started — the site updates in about 5 minutes': 'بدأ النشر — يتحدّث الموقع خلال حوالي 5 دقائق',
    'Publishing was already requested — please wait a few minutes': 'تم طلب النشر بالفعل — انتظر بضع دقائق',
    'Publishing is not set up yet': 'النشر لم يتم إعداده بعد',
    'Please sign in again to publish': 'سجّل الدخول مرة أخرى للنشر',
    'Could not start publishing — please try again': 'تعذّر بدء النشر — حاول مرة أخرى',
    'Admin': 'المسؤول',
    'Add': 'إضافة',
    'An overview of your content': 'نظرة عامة على محتوى موقعك',
    'Edit': 'تعديل',
    'Delete': 'حذف',
    'Published': 'منشور',
    'Published in English': 'منشور بالإنجليزي',
    'Off: the page is on the Arabic site only.': 'لو مقفول: الصفحة بتظهر على الموقع العربي بس.',
    'Hidden': 'مخفي',
    'Cancel': 'إلغاء',
    'Save': 'حفظ',
    'Quick actions': 'إجراءات سريعة',
    'Manage projects': 'إدارة المشاريع',
    'Manage cities': 'إدارة المدن',
    'Edit site content': 'تعديل محتوى الموقع',
    'Manage your': 'إدارة',
    'Search': 'بحث في',
    'Couldn’t load:': 'تعذّر التحميل:',
    'No': 'لا توجد',
    'yet. Click': 'بعد. اضغط',
    'to create one.': 'لإنشاء واحدة.',
    'New': 'جديد',
    'Remove': 'إزالة',
    'Homepage sections': 'أقسام الصفحة الرئيسية',
    'Show the reviews section': 'إظهار قسم آراء العملاء',
    'Turn off to hide the whole "Hear From Our Awesome Satisfied Clients" section from the homepage — individual reviews are still managed under Testimonials.': 'أوقف هذا الخيار لإخفاء قسم "آراء عملائنا الرائعون والراضون" بالكامل من الصفحة الرئيسية — يبقى بإمكانك إدارة كل رأي على حدة من قسم آراء العملاء.',
    'Company / Brand': 'الشركة / العلامة التجارية',
    'Company name': 'اسم الشركة',
    'Logo': 'الشعار',
    'shown in the header & footer — leave empty to use the default mark': 'يظهر في الترويسة والتذييل — اتركه فارغًا لاستخدام الشعار الافتراضي',
    'Footer tagline': 'شعار التذييل',
    'Primary email': 'البريد الإلكتروني الأساسي',
    'Secondary email': 'البريد الإلكتروني الثانوي',
    'Primary phone': 'الهاتف الأساسي',
    'Secondary phone / WhatsApp': 'الهاتف الثانوي / واتساب',
    'Address / HQ (one line per row)': 'العنوان / المقر الرئيسي (سطر لكل صف)',
    'Office hours (one line per row)': 'ساعات العمل (سطر لكل صف)',
    'Show Instagram icon': 'إظهار أيقونة إنستغرام',
    'Instagram URL': 'رابط إنستغرام',
    'Show X icon': 'إظهار أيقونة إكس',
    'X (Twitter) URL': 'رابط إكس (تويتر)',
    'Show LinkedIn icon': 'إظهار أيقونة لينكدإن',
    'LinkedIn URL': 'رابط لينكدإن',
    'Show Facebook icon': 'إظهار أيقونة فيسبوك',
    'Show TikTok icon': 'إظهار أيقونة تيك توك',
    'Facebook URL': 'رابط فيسبوك',
    'TikTok URL': 'رابط تيك توك',
    'Copyright line': 'سطر حقوق النشر',
    'Add office': 'إضافة مكتب',
    'Office name / city': 'اسم المكتب / المدينة',
    'Address (one line per row)': 'العنوان (سطر لكل صف)',
    'Hero': 'القسم الرئيسي',
    'Eyebrow': 'النص العلوي',
    'Eyebrow (Arabic)': 'النص العلوي (عربي)',
    'Title line 1': 'السطر الأول من العنوان',
    'Title line 1 (Arabic)': 'السطر الأول من العنوان (عربي)',
    'Title line 2': 'السطر الثاني من العنوان',
    'Title line 2 (Arabic)': 'السطر الثاني من العنوان (عربي)',
    'Subtext': 'النص الفرعي',
    'Subtext (Arabic)': 'النص الفرعي (عربي)',
    'Hero background images (slideshow)': 'صور خلفية القسم الرئيسي (عرض شرائح)',
    'shown behind the hero — cross-fades every few seconds': 'تظهر خلف القسم الرئيسي — تتلاشى وتتبدل كل بضع ثوانٍ',
    'Journey / Stats': 'الرحلة / الإحصائيات',
    'Lead paragraph': 'الفقرة التمهيدية',
    'Lead paragraph (Arabic)': 'الفقرة التمهيدية (عربي)',
    'Value': 'القيمة',
    'Suffix': 'اللاحقة',
    'Label': 'التسمية',
    'Label (Arabic)': 'التسمية (عربي)',
    'Call to action': 'دعوة لاتخاذ إجراء',
    'Text': 'النص',
    'Text (Arabic)': 'النص (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English text above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض النص الإنجليزي أعلاه بدلاً منه.',
    'Button label': 'نص الزر',
    'Button label (Arabic)': 'نص الزر (عربي)',
    'Edit hero, stats and call-to-action copy': 'تعديل نصوص القسم الرئيسي والإحصائيات ودعوة اتخاذ إجراء',
    'offices': 'المكاتب',
    'items': 'العناصر',
    'Add row': 'إضافة صف',
    'Setup': 'الإعداد',
    'Local demo mode — everything saves in this browser': 'وضع تجريبي محلي — كل شيء يُحفظ في هذا المتصفح',
    'Connection status': 'حالة الاتصال',
    'Mode': 'الوضع',
    'Backend:': 'الخادم:',
    'Local (this browser)': 'محلي (هذا المتصفح)',
    "All content you create here is saved in this browser's storage and shown live on the public site. Uploaded images are stored inline (resized), so keep them reasonably sized. To publish to the cloud and share across devices, add your Supabase keys in": 'كل المحتوى الذي تنشئه هنا يُحفظ في تخزين هذا المتصفح ويظهر مباشرة على الموقع العام. الصور المرفوعة تُخزَّن مضمنة (بعد تصغيرها)، لذا احرص أن تبقى بحجم معقول. لنشر المحتوى على السحابة ومشاركته بين الأجهزة، أضف مفاتيح Supabase في',
    'and run': 'وشغّل',
    'Admin login — email & password': 'دخول المسؤول — البريد الإلكتروني وكلمة المرور',
    'Save changes': 'حفظ التغييرات',
    "Takes effect immediately — you'll use these the next time you sign in.": 'يسري فورًا — ستستخدم هذه البيانات في المرة القادمة لتسجيل الدخول.',
    'Danger zone': 'منطقة الخطر',
    "Reset all content back to the bundled demo data. This wipes every change you've made in this browser.": 'إعادة تعيين كل المحتوى إلى البيانات التجريبية المرفقة. هذا يمسح كل تغيير أجريته في هذا المتصفح.',
    'Reset demo data': 'إعادة تعيين البيانات التجريبية',
    'Email and password are required': 'البريد الإلكتروني وكلمة المرور مطلوبان',
    'Login updated': 'تم تحديث بيانات الدخول',
    'Reset all content to the demo data? This cannot be undone.': 'إعادة تعيين كل المحتوى إلى البيانات التجريبية؟ لا يمكن التراجع عن هذا.',
    'Demo data restored': 'تمت استعادة البيانات التجريبية',
    'Connection': 'الاتصال',
    'Connected': 'متصل',
    'Not configured': 'غير مُهيَّأ',
    'Project URL:': 'رابط المشروع:',
    'Account — email & password': 'الحساب — البريد الإلكتروني وكلمة المرور',
    'Update email': 'تحديث البريد الإلكتروني',
    'Changing your email sends a confirmation link to the new address.': 'تغيير بريدك الإلكتروني يرسل رابط تأكيد إلى العنوان الجديد.',
    'New password': 'كلمة المرور الجديدة',
    'At least 6 characters': 'ستة أحرف على الأقل',
    'Update password': 'تحديث كلمة المرور',
    'Email is required': 'البريد الإلكتروني مطلوب',
    'Confirmation email sent to the new address': 'تم إرسال رسالة تأكيد إلى العنوان الجديد',
    'Password must be at least 6 characters': 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل',
    'Password updated': 'تم تحديث كلمة المرور',
    'Messages submitted through your contact form': 'الرسائل المُرسلة عبر نموذج التواصل',
    'Couldn’t load inquiries:': 'تعذّر تحميل الاستفسارات:',
    'If you haven’t yet, run the inquiries section of': 'إن لم تفعل ذلك بعد، شغّل قسم الاستفسارات من',
    'in your Supabase SQL editor.': 'في محرر SQL الخاص بـ Supabase.',
    'New': 'جديد', 'Read': 'مقروء', 'Handled': 'تمت معالجته',
    'No inquiries yet. Submissions from the contact page will appear here.': 'لا توجد استفسارات بعد. ستظهر هنا الرسائل المُرسلة من صفحة التواصل.',
    'From': 'من', 'Interest': 'الاهتمام',
    'Status updated': 'تم تحديث الحالة',
    'Delete this inquiry? This can’t be undone.': 'حذف هذا الاستفسار؟ لا يمكن التراجع عن هذا.',
    'Inquiry deleted': 'تم حذف الاستفسار',
    'Emails collected from the footer signup form': 'البريد الإلكتروني المُجمَّع من نموذج الاشتراك في التذييل',
    'Copy all emails': 'نسخ كل رسائل البريد الإلكتروني',
    'Couldn’t load subscribers:': 'تعذّر تحميل المشتركين:',
    'If you haven’t yet, run the newsletter section of': 'إن لم تفعل ذلك بعد، شغّل قسم النشرة البريدية من',
    'No subscribers yet': 'لا يوجد مشتركون بعد',
    'Emails copied to clipboard': 'تم نسخ رسائل البريد الإلكتروني',
    'Could not copy — select and copy manually': 'تعذّر النسخ — حدد وانسخ يدويًا',
    "No subscribers yet. Signups from any page's footer will appear here.": 'لا يوجد مشتركون بعد. ستظهر هنا الاشتراكات من تذييل أي صفحة.',
    'Subscribed': 'تاريخ الاشتراك',
    'Remove this subscriber? This can’t be undone.': 'إزالة هذا المشترك؟ لا يمكن التراجع عن هذا.',
    'Subscriber removed': 'تمت إزالة المشترك',

    // ---------- admin: resource fields (projects/cities/testimonials/developers) ----------
    'Project': 'مشروع',
    'Name': 'الاسم',
    'Slug (URL id)': 'المعرّف (رابط URL)',
    'Page address (slug)': 'عنوان الصفحة (slug)',
    'Fixed after it is created: renaming the city does not change it. If you change it by hand, the old address redirects to the new one automatically. Leave empty to create it from the name.': 'يثبت بعد إنشائه: تغيير اسم المدينة لا يغيّره. إن غيّرته يدوياً فالعنوان القديم يحوّل إلى الجديد تلقائياً. اتركه فارغاً ليُنشأ من الاسم.',
    'Fixed after it is created: renaming the developer does not change it. If you change it by hand, the old address redirects to the new one automatically. Leave empty to create it from the name.': 'يثبت بعد إنشائه: تغيير اسم المطور لا يغيّره. إن غيّرته يدوياً فالعنوان القديم يحوّل إلى الجديد تلقائياً. اتركه فارغاً ليُنشأ من الاسم.',
    'Page title (English)': 'عنوان الصفحة (إنجليزي)',
    'Page title (Arabic)': 'عنوان الصفحة (عربي)',
    'The title shown in Google. Empty = standard wording. Aim for under 60 characters.': 'العنوان الذي يظهر في جوجل. فارغ = الصيغة الثابتة. يفضّل أقل من 60 حرفاً.',
    'Main heading (English)': 'العنوان الكبير (إنجليزي)',
    'Main heading (Arabic)': 'العنوان الكبير (عربي)',
    'The big heading at the top of the page. Empty = standard wording.': 'العنوان الكبير أعلى الصفحة. فارغ = الصيغة الثابتة.',
    'Search description (English)': 'وصف نتائج البحث (إنجليزي)',
    'Search description (Arabic)': 'وصف نتائج البحث (عربي)',
    'The short text under the title in Google. Empty = standard wording. Aim for under 160 characters.': 'النص القصير تحت العنوان في جوجل. فارغ = الصيغة الثابتة. يفضّل أقل من 160 حرفاً.',
    'The page is offered to Google only when its text is about 300 characters or more and it has 3 or more projects. English and Arabic are decided separately.': 'تُرسل الصفحة إلى جوجل فقط إذا كان نصها 300 حرف أو أكثر وفيها 3 مشاريع أو أكثر. العربي والإنجليزي كل واحد على حدة.',
    'lowercase, dashes — e.g. azure-residences': 'أحرف صغيرة وشرطات — مثال: azure-residences',
    'Slug (Arabic URL)': 'المعرّف (رابط URL عربي)',
    'Used on the /ar/ version — Arabic words allowed, e.g. مشروع-ازور. Leave empty to reuse the English slug above.': 'يُستخدم في نسخة /ar/ — يمكن استخدام كلمات عربية، مثال: مشروع-ازور. اتركه فارغًا لاستخدام المعرّف الإنجليزي أعلاه.',
    'Used on the /ar/ version — Arabic words allowed, e.g. فيلا-مارينا. Leave empty to reuse the English slug above.': 'يُستخدم في نسخة /ar/ — يمكن استخدام كلمات عربية، مثال: فيلا-مارينا. اتركه فارغًا لاستخدام المعرّف الإنجليزي أعلاه.',
    'Unit types available': 'أنواع الوحدات المتاحة',
    'e.g. Villas, Apartments, Duplex, Townhouses, Studio — powers the hero search and the AI matchmaker': 'مثال: فلل، شقق، دوبلكس، تاون هاوس، استوديو — يُستخدم في بحث القسم الرئيسي ومطابقة الذكاء الاصطناعي',
    '— No linked city —': '— لا توجد مدينة مرتبطة —',
    "Add cities under the Cities section first. This also fills the project's display city name.": 'أضف المدن ضمن قسم المدن أولاً. هذا يملأ أيضًا اسم المدينة المعروض للمشروع.',
    'Country': 'الدولة',
    'Location / address': 'الموقع / العنوان',
    'Tagline': 'الشعار الترويجي',
    'Developer': 'المطوّر',
    '— No linked developer —': '— لا يوجد مطوّر مرتبط —',
    'Add developers under the Developers section first. Linking (instead of free text) is what lets "more from this developer" recommendations match reliably.': 'أضف المطورين ضمن قسم المطورين أولاً. الربط (بدلاً من كتابة نص حر) هو ما يجعل توصيات "المزيد من هذا المطوّر" تتطابق بدقة.',
    'Developer (optional)': 'المطوّر (اختياري)',
    'Set this directly for a standalone unit with no linked project — used to match "more from this developer" recommendations.': 'حدد هذا مباشرة للوحدة المستقلة التي لا ترتبط بمشروع — يُستخدم لمطابقة توصيات "المزيد من هذا المطوّر".',
    'Developer logo': 'شعار المطوّر',
    'Shown on the project card and sidebar': 'يظهر في بطاقة المشروع والشريط الجانبي',
    'Year': 'السنة',
    'Cover image': 'صورة الغلاف',
    'About (one paragraph per line)': 'نبذة (فقرة في كل سطر)',
    'Price (display)': 'السعر (للعرض)',
    'e.g. EGP 3.2M': 'مثال: 3.2 مليون جنيه',
    'Price value (number)': 'قيمة السعر (رقم)',
    'Area (display)': 'المساحة (للعرض)',
    'Area value (number)': 'قيمة المساحة (رقم)',
    'Rental listing': 'عرض إيجار',
    'Latitude': 'خط العرض',
    'Longitude': 'خط الطول',
    'Brochure (PDF)': 'الكتيب (PDF)',
    'Shown as a "Download brochure" button on the project page — leave empty to hide it': 'يظهر كزر "تحميل الكتيب" في صفحة المشروع — اتركه فارغًا لإخفائه',
    'Shown in the project page sidebar — leave empty to hide the section': 'يظهر في الشريط الجانبي لصفحة المشروع — اتركه فارغًا لإخفاء القسم',
    'Sort order': 'ترتيب العرض',
    'Tile': 'الحجم',
    'Image': 'الصورة',
    'Tile size': 'حجم البطاقة',
    'controls the tile size in the homepage “By Cities” grid': 'يتحكم في حجم البطاقة ضمن شبكة «حسب المدن» في الصفحة الرئيسية',
    'Manage units': 'إدارة الوحدات',
    'Unit': 'وحدة',
    'Badge': 'الشارة',
    'Unit type': 'نوع الوحدة',
    'Name (Arabic)': 'الاسم (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English name above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض الاسم الإنجليزي أعلاه بدلاً منه.',
    'lowercase, dashes — e.g. marina-sky-villa': 'أحرف صغيرة وشرطات — مثال: marina-sky-villa',
    '— No linked project —': '— لا يوجد مشروع مرتبط —',
    "This unit's page links back to the project, and it counts toward the project's city.": 'تربط صفحة هذه الوحدة رجوعًا إلى المشروع، وتُحتسب ضمن مدينة المشروع.',
    'Linked project (optional)': 'المشروع المرتبط (اختياري)',
    'City (optional)': 'المدينة (اختياري)',
    'Only used when there\'s no linked project above. Powers the homepage "By Cities" unit counts.': 'يُستخدم فقط عند عدم وجود مشروع مرتبط أعلاه. يُستخدم في حساب عدد الوحدات ضمن قسم "حسب المدن" في الصفحة الرئيسية.',
    'e.g. 185 m²': 'مثال: 185 م²',
    'e.g. EGP 3,200,000': 'مثال: 3,200,000 جنيه',
    'Description': 'الوصف',
    'Description (Arabic)': 'الوصف (عربي)',
    'Shown when the site is set to Arabic — leave empty to fall back to the English description above.': 'يظهر عندما يكون الموقع بالعربية — اتركه فارغًا لعرض الوصف الإنجليزي أعلاه بدلاً منه.',

    // ---------- admin: SEO title/meta description overrides ----------
    'SEO title': 'عنوان SEO',
    'SEO title (Arabic)': 'عنوان SEO (عربي)',
    'SEO meta description': 'وصف ميتا SEO',
    'SEO meta description (Arabic)': 'وصف ميتا SEO (عربي)',
    "Overrides the page's <title> tag — leave empty to use the project name. Aim for under 60 characters.": 'يستبدل وسم <title> الخاص بالصفحة — اتركه فارغًا لاستخدام اسم المشروع. يُفضّل ألا يتجاوز 60 حرفًا.',
    "Overrides the page's <title> tag — leave empty to use the unit name. Aim for under 60 characters.": 'يستبدل وسم <title> الخاص بالصفحة — اتركه فارغًا لاستخدام اسم الوحدة. يُفضّل ألا يتجاوز 60 حرفًا.',
    "Overrides the page's <title> tag — leave empty to use the article title. Aim for under 60 characters.": 'يستبدل وسم <title> الخاص بالصفحة — اتركه فارغًا لاستخدام عنوان المقال. يُفضّل ألا يتجاوز 60 حرفًا.',
    "Used on the /ar/ version — leave empty to fall back to the English SEO title above.": 'يُستخدم في نسخة /ar/ — اتركه فارغًا لعرض عنوان SEO الإنجليزي أعلاه بدلاً منه.',
    "Overrides the page's search-result snippet — leave empty to use the tagline/about text. Aim for under 160 characters.": 'يستبدل مقتطف نتيجة البحث الخاص بالصفحة — اتركه فارغًا لاستخدام الشعار الترويجي / نص النبذة. يُفضّل ألا يتجاوز 160 حرفًا.',
    "Overrides the page's search-result snippet — leave empty to use the description text. Aim for under 160 characters.": 'يستبدل مقتطف نتيجة البحث الخاص بالصفحة — اتركه فارغًا لاستخدام نص الوصف. يُفضّل ألا يتجاوز 160 حرفًا.',
    "Overrides the page's search-result snippet — leave empty to use the excerpt. Aim for under 160 characters.": 'يستبدل مقتطف نتيجة البحث الخاص بالصفحة — اتركه فارغًا لاستخدام المقتطف. يُفضّل ألا يتجاوز 160 حرفًا.',
    "Used on the /ar/ version — leave empty to fall back to the English meta description above.": 'يُستخدم في نسخة /ar/ — اتركه فارغًا لعرض وصف الميتا الإنجليزي أعلاه بدلاً منه.',

    'Testimonial': 'رأي عميل',
    'Quote': 'الاقتباس',
    'Rating': 'التقييم',
    'Avatar': 'الصورة الرمزية',
    'Rating (1–5)': 'التقييم (1–5)',
    'Logo (optional)': 'الشعار (اختياري)',
    'leave empty to render the name as a wordmark': 'اتركه فارغًا لعرض الاسم ككلمة شعار',

    // ---------- admin: setup screen (Supabase not configured) ----------
    'Setup required': 'الإعداد مطلوب',
    'Connect Supabase to start managing content': 'اربط Supabase لبدء إدارة المحتوى',
    'Supabase isn’t configured': 'لم يتم إعداد Supabase',
    'Your public site is running on bundled demo data. To enable the admin and live editing:': 'موقعك العام يعمل حاليًا ببيانات تجريبية مرفقة. لتفعيل لوحة الإدارة والتعديل المباشر:',
    'Create a project at': 'أنشئ مشروعًا على',
    'Run': 'شغّل',
    'in the SQL editor': 'في محرر SQL',
    'Paste your Project URL + anon key into': 'ألصق رابط المشروع (Project URL) والمفتاح العام (anon key) في',
    'Add yourself to the': 'أضف نفسك إلى',
    'table, then reload': 'الجدول، ثم أعد تحميل الصفحة',

    // ---------- admin: upload / media picker ----------
    'comma, separated, values': 'قيم، مفصولة، بفواصل',
    'Unsplash id or image URL': 'معرّف Unsplash أو رابط صورة',
    'Upload…': 'رفع…',
    'Choose existing…': 'اختر من الموجود…',
    'View current PDF': 'عرض ملف PDF الحالي',
    'No file uploaded': 'لم يتم رفع أي ملف',
    'PDF URL': 'رابط PDF',
    'Add consultant': 'إضافة مستشار',
    'Image selected — remember to Save': 'تم اختيار الصورة — لا تنسَ الحفظ',
    'Image uploaded — remember to Save': 'تم رفع الصورة — لا تنسَ الحفظ',
    'Upload new': 'رفع جديد',
    'Choose an existing file': 'اختر ملفًا موجودًا',
    'Choose': 'اختيار',
    'Uploading': 'جارٍ الرفع',
    'image(s)…': 'صورة/صور…',
    'Gallery updated — remember to Save': 'تم تحديث المعرض — لا تنسَ الحفظ',
    'PDF selected — remember to Save': 'تم اختيار ملف PDF — لا تنسَ الحفظ',
    'PDF uploaded — remember to Save': 'تم رفع ملف PDF — لا تنسَ الحفظ',
    'Click to choose an existing logo': 'اضغط لاختيار شعار موجود',
    'Consultant name': 'اسم المستشار',
    'Logo uploaded — remember to Save': 'تم رفع الشعار — لا تنسَ الحفظ',
    'Please choose an image file': 'يرجى اختيار ملف صورة',
    'Please choose a PDF file': 'يرجى اختيار ملف PDF',
    'File is larger than': 'حجم الملف أكبر من',
    'please pick a smaller one': 'يرجى اختيار ملف أصغر',
    'Upload timed out — the file may be too large for your connection, or the storage bucket may have a lower size limit than this form allows.': 'انتهت مهلة الرفع — قد يكون الملف كبيرًا جدًا بالنسبة لاتصالك، أو أن سعة التخزين المسموحة أقل مما يتيحه هذا النموذج.',
    'Upload failed': 'فشل الرفع',
    'Storage bucket "media" is missing. In Supabase → Storage, create a public bucket named "media" (or run supabase/fix-storage-and-admin.sql).': 'حاوية التخزين "media" غير موجودة. في Supabase ← Storage، أنشئ حاوية عامة باسم "media" (أو شغّل supabase/fix-storage-and-admin.sql).',
    'Upload blocked — your account is not an admin yet. Add your user to the admins table (see supabase/fix-storage-and-admin.sql).': 'تم حظر الرفع — حسابك ليس مسؤولاً بعد. أضف مستخدمك إلى جدول admins (راجع supabase/fix-storage-and-admin.sql).',
    'Uploaded, but could not resolve the public URL': 'تم الرفع، لكن تعذّر الحصول على الرابط العام',
    'Upload failed:': 'فشل الرفع:',
    'Search filenames…': 'ابحث بأسماء الملفات…',
    'Couldn’t load files:': 'تعذّر تحميل الملفات:',
    "No PDFs uploaded yet — upload one first, then it'll show up here to reuse.": 'لا توجد ملفات PDF مرفوعة بعد — ارفع ملفًا أولاً ليظهر هنا لإعادة استخدامه.',
    "No images uploaded yet — upload one first, then it'll show up here to reuse.": 'لا توجد صور مرفوعة بعد — ارفع صورة أولاً لتظهر هنا لإعادة استخدامها.',
    'An image is still uploading — please wait a moment': 'لا تزال هناك صورة قيد الرفع — يرجى الانتظار قليلاً',

    // ---------- admin: form/save/delete messages ----------
    'is required': 'مطلوب',
    'Saved': 'تم الحفظ',
    'created': 'تم الإنشاء',
    "project(s) are linked to this city — they'll be kept, just unlinked from it.": 'مشروع/مشاريع مرتبطة بهذه المدينة — ستبقى، وسيُزال الربط فقط بينها وبين هذه المدينة.',
    'Delete this': 'حذف هذا',
    'This can’t be undone.': 'لا يمكن التراجع عن هذا.',
    'deleted': 'تم الحذف',
    'Content saved': 'تم حفظ المحتوى',

    // ---------- admin login ----------
    'Sign in · Aqar Factory Admin': 'تسجيل الدخول · إدارة Aqar Factory',
    'Welcome back': 'مرحبًا بعودتك',
    'Sign in to manage your listings, projects and site content.': 'سجّل الدخول لإدارة مشاريعك ومحتوى موقعك.',
    'Email address': 'البريد الإلكتروني',
    'Password': 'كلمة المرور',
    'Sign in': 'تسجيل الدخول',
    'Supabase isn’t configured yet. Add your project URL and anon key in config.js, then run supabase/schema.sql.': 'لم يتم إعداد Supabase بعد. أضف رابط المشروع والمفتاح العام في config.js، ثم شغّل supabase/schema.sql.',
    'Demo mode (no server). Sign in with': 'وضع تجريبي (بدون خادم). سجّل الدخول باستخدام',
    'Sign in failed. Check your credentials.': 'فشل تسجيل الدخول. تحقق من بيانات الدخول.',
    'This account doesn’t have admin access.': 'هذا الحساب لا يملك صلاحية الإدارة.',
    'Signed in. Redirecting…': 'تم تسجيل الدخول. جارٍ التحويل…',
    // legal pages (privacy.html, terms.html)
    "Privacy Policy — Aqar Factory": "سياسة الخصوصية — Aqar Factory",
    "How Aqar Factory collects, uses and protects your personal data, what cookies the website uses, and how to exercise your rights.": "كيف تجمع Aqar Factory بياناتك الشخصية وتستخدمها وتحميها، وما ملفات الارتباط التي يستخدمها الموقع، وكيف تمارس حقوقك.",
    "Privacy Policy": "سياسة الخصوصية",
    "Legal": "قانوني",
    "How we collect, use and protect your information.": "كيف نجمع معلوماتك ونستخدمها ونحميها.",
    "Last updated: 22 November 2026": "آخر تحديث: 22 نوفمبر 2026",
    "Aqar Factory (\"we\", \"us\") is a real-estate marketing and advisory business based in Cairo, Egypt. This policy explains what personal data we collect through aqar-factory.com, why we collect it and the choices you have.": "Aqar Factory (\"نحن\") شركة تسويق واستشارات عقارية مقرها القاهرة، مصر. توضح هذه السياسة ما البيانات الشخصية التي نجمعها عبر موقع aqar-factory.com ولماذا نجمعها وما الخيارات المتاحة لك.",
    "What we collect": "ما الذي نجمعه",
    "We collect what you choose to give us, plus basic technical data when you browse the site.": "نجمع ما تقدمه لنا باختيارك، إضافة إلى بيانات تقنية أساسية أثناء تصفحك للموقع.",
    "Enquiry and price-quote forms: your name, email address, phone number (if you add it) and the message you write.": "نماذج الاستفسار وطلب عرض السعر: اسمك وبريدك الإلكتروني ورقم هاتفك (إن أضفته) والرسالة التي تكتبها.",
    "Newsletter: your email address.": "النشرة البريدية: بريدك الإلكتروني.",
    "AI assistant: the messages you type into the chat, so that it can answer you.": "المساعد الذكي: الرسائل التي تكتبها في المحادثة حتى يتمكن من الرد عليك.",
    "WhatsApp and phone buttons: if you choose to message or call us, the conversation takes place in WhatsApp or on your phone, under their own terms.": "أزرار واتساب والاتصال: إذا اخترت مراسلتنا أو الاتصال بنا، تتم المحادثة عبر واتساب أو هاتفك وفق شروطهما الخاصة.",
    "Browsing data: pages visited, device and browser type and approximate location, collected through Google Analytics.": "بيانات التصفح: الصفحات التي زرتها ونوع الجهاز والمتصفح والموقع التقريبي، وتُجمع عبر Google Analytics.",
    "How we use it": "كيف نستخدمها",
    "To reply to your enquiries and arrange viewings.": "للرد على استفساراتك وترتيب المعاينات.",
    "To send the newsletter you asked for.": "لإرسال النشرة البريدية التي طلبتها.",
    "To understand how the site is used and to improve it.": "لفهم كيفية استخدام الموقع وتحسينه.",
    "To keep the site secure and to prevent spam and abuse.": "للحفاظ على أمان الموقع ومنع الرسائل المزعجة وإساءة الاستخدام.",
    "We do not sell your personal data.": "نحن لا نبيع بياناتك الشخصية.",
    "Who we share it with": "مع من نشاركها",
    "We share data only with service providers that help us run the site, and only as far as needed: website hosting and delivery (Vercel), our database server, image storage (Cloudflare), analytics (Google) and the AI service that powers the assistant. We may also disclose information where the law requires it.": "لا نشارك البيانات إلا مع مزودي الخدمات الذين يساعدوننا في تشغيل الموقع، وبالقدر اللازم فقط: استضافة الموقع وتوصيله (Vercel)، وخادم قاعدة البيانات لدينا، وتخزين الصور (Cloudflare)، والتحليلات (Google)، وخدمة الذكاء الاصطناعي التي تشغّل المساعد. وقد نفصح عن المعلومات عندما يقتضي القانون ذلك.",
    "Cookies and browser storage": "ملفات الارتباط وتخزين المتصفح",
    "Google Analytics sets cookies to measure traffic. Your browser also stores your language choice and a saved copy of our logo and name so pages load faster. We do not use cookies to show you advertising. You can block or delete cookies in your browser settings; the site keeps working, but your visit will not be counted in our analytics.": "يضع Google Analytics ملفات ارتباط لقياس الزيارات. كما يحفظ متصفحك اختيارك للغة ونسخة محفوظة من شعارنا واسمنا لتسريع تحميل الصفحات. لا نستخدم ملفات الارتباط لعرض إعلانات عليك. يمكنك حظر ملفات الارتباط أو حذفها من إعدادات المتصفح؛ سيستمر الموقع في العمل لكن زيارتك لن تُحتسب في التحليلات.",
    "How long we keep it": "مدة الاحتفاظ بالبيانات",
    "We keep enquiries and subscriber details for as long as we need them to deal with your request, and for a reasonable period afterwards, then we delete or anonymise them. Analytics data is kept according to the Google Analytics retention settings.": "نحتفظ بالاستفسارات وبيانات المشتركين طالما نحتاجها للتعامل مع طلبك ولمدة معقولة بعد ذلك، ثم نحذفها أو نجعلها مجهولة الهوية. وتُحفظ بيانات التحليلات وفق إعدادات الاحتفاظ في Google Analytics.",
    "Security": "الأمان",
    "Data is sent over encrypted connections (HTTPS) and stored on servers we control. Access to our admin tools is limited to our team. No online service is perfectly secure, so we cannot guarantee absolute security.": "تُرسل البيانات عبر اتصالات مشفّرة (HTTPS) وتُخزّن على خوادم نتحكم بها. والدخول إلى أدوات الإدارة لدينا مقصور على فريقنا. ولا توجد خدمة إلكترونية آمنة تمامًا، لذلك لا يمكننا ضمان الأمان المطلق.",
    "Your rights": "حقوقك",
    "You can ask us what personal data we hold about you, to correct it, to delete it, or to stop contacting you, and you can ask to be removed from the newsletter at any time. Egyptian law, including the Personal Data Protection Law (Law No. 151 of 2020), gives you rights over your personal data. To use them, contact us with the details below.": "يمكنك أن تطلب منا معرفة البيانات الشخصية التي نحتفظ بها عنك أو تصحيحها أو حذفها أو التوقف عن التواصل معك، ويمكنك طلب إزالتك من النشرة البريدية في أي وقت. ويمنحك القانون المصري، ومنه قانون حماية البيانات الشخصية (القانون رقم 151 لسنة 2020)، حقوقًا على بياناتك الشخصية. لممارسة هذه الحقوق تواصل معنا عبر البيانات أدناه.",
    "Changes to this policy": "تغييرات هذه السياسة",
    "We may update this policy from time to time. The date at the top shows when it last changed.": "قد نحدّث هذه السياسة من وقت لآخر. ويوضح التاريخ في أعلى الصفحة آخر موعد لتغييرها.",
    "Questions about this policy or your data? Reach us at:": "هل لديك أسئلة حول هذه السياسة أو بياناتك؟ تواصل معنا عبر:",
    "Email: hello@aqar-factory.com": "البريد الإلكتروني: hello@aqar-factory.com",
    "Phone: +20 106 481 1113": "الهاتف: ‎+20 106 481 1113",
    "Address: 1 Ibrahim Aboul Naga st., Emtedad near ENNPI, Abbas El-Akkad, Cairo, Egypt": "العنوان: 1 شارع إبراهيم أبو النجا، امتداد بالقرب من ENNPI، عباس العقاد، القاهرة، مصر",
    "Terms of Use — Aqar Factory": "شروط الاستخدام — Aqar Factory",
    "The terms that apply when you use the Aqar Factory website: listings and prices, acceptable use, intellectual property and liability.": "الشروط التي تسري عند استخدامك موقع Aqar Factory: العقارات والأسعار والاستخدام المقبول والملكية الفكرية والمسؤولية.",
    "Terms of Use": "شروط الاستخدام",
    "The rules for using the Aqar Factory website.": "القواعد التي تحكم استخدام موقع Aqar Factory.",
    "Agreement": "الموافقة",
    "By using aqar-factory.com you agree to these terms. If you do not agree, please do not use the site.": "باستخدامك موقع aqar-factory.com فإنك توافق على هذه الشروط. وإذا كنت لا توافق عليها، فيرجى عدم استخدام الموقع.",
    "What the site is": "طبيعة الموقع",
    "Aqar Factory presents real-estate projects and units offered by developers and owners, and helps you get in touch about them. The site is for information only. It is not an offer and does not create a binding contract.": "تعرض Aqar Factory مشروعات ووحدات عقارية يطرحها مطورون وملاك، وتساعدك على التواصل بشأنها. الموقع للمعلومات فقط، وهو ليس عرضًا ولا ينشئ عقدًا ملزمًا.",
    "Listings, prices and availability": "العقارات والأسعار والتوافر",
    "Prices, payment plans, areas, delivery dates, images and specifications come from developers and owners and can change without notice. Photos and renders are illustrative. Always confirm the current details with us and in your signed contract before you pay anything.": "تأتي الأسعار وخطط السداد والمساحات ومواعيد الاستلام والصور والمواصفات من المطورين والملاك وقد تتغير دون إشعار. والصور والتصاميم توضيحية. تأكد دائمًا من التفاصيل الحالية معنا وفي عقدك الموقّع قبل دفع أي مبلغ.",
    "No professional advice": "لا يُعد استشارة مهنية",
    "Content on the site, including blog articles and the AI assistant's answers, is general information. It is not legal, financial or investment advice.": "المحتوى المنشور على الموقع، ومنه مقالات المدونة وإجابات المساعد الذكي، معلومات عامة، وليس استشارة قانونية أو مالية أو استثمارية.",
    "Using the site": "استخدام الموقع",
    "Do not misuse the site, try to break or overload it, or copy its data in bulk by automated means.": "لا تُسئ استخدام الموقع، ولا تحاول تعطيله أو إرهاقه، ولا تنسخ بياناته بكميات كبيرة بوسائل آلية.",
    "Give accurate details in our forms and do not submit anything unlawful or misleading.": "قدّم بيانات صحيحة في نماذجنا ولا ترسل أي محتوى غير قانوني أو مضلل.",
    "Do not use our content to suggest that you represent Aqar Factory.": "لا تستخدم محتوانا للإيحاء بأنك تمثل Aqar Factory.",
    "Intellectual property": "الملكية الفكرية",
    "The site design, text, logo and our own photographs belong to Aqar Factory or its licensors. Project names, logos and images belong to their developers. You may view the site and share links to its pages for personal, non-commercial use. Any other use needs our written permission.": "تصميم الموقع ونصوصه وشعاره وصورنا الخاصة مملوكة لـ Aqar Factory أو لمرخّصيها. وأسماء المشروعات وشعاراتها وصورها مملوكة للمطورين. يمكنك تصفح الموقع ومشاركة روابط صفحاته للاستخدام الشخصي غير التجاري. وأي استخدام آخر يتطلب إذنًا كتابيًا منا.",
    "Other websites and services": "مواقع وخدمات أخرى",
    "The site links to services such as WhatsApp, Facebook and TikTok. We are not responsible for their content or practices.": "يتضمن الموقع روابط لخدمات مثل واتساب وفيسبوك وتيك توك. ولسنا مسؤولين عن محتواها أو ممارساتها.",
    "Liability": "المسؤولية",
    "We work to keep the site accurate and available, but it is provided \"as is\". To the extent the law allows, Aqar Factory is not liable for losses that come from relying on the site's content or from interruptions to it, and is not a party to any contract between you and a developer or owner.": "نعمل على أن يكون الموقع دقيقًا ومتاحًا، لكنه يُقدَّم \"كما هو\". وبالقدر الذي يسمح به القانون، لا تتحمل Aqar Factory مسؤولية الخسائر الناتجة عن الاعتماد على محتوى الموقع أو عن انقطاعه، وليست طرفًا في أي عقد بينك وبين مطور أو مالك.",
    "Changes": "التعديلات",
    "We may update these terms and the site at any time. The date at the top shows when the terms last changed, and continuing to use the site means you accept the update.": "قد نحدّث هذه الشروط والموقع في أي وقت. ويوضح التاريخ في أعلى الصفحة آخر موعد لتغيير الشروط، واستمرارك في استخدام الموقع يعني قبولك للتحديث.",
    "Governing law": "القانون الواجب التطبيق",
    "These terms are governed by the laws of the Arab Republic of Egypt, and the courts of Cairo have jurisdiction over any dispute.": "تخضع هذه الشروط لقوانين جمهورية مصر العربية، وتختص محاكم القاهرة بأي نزاع.",
    "Questions about these terms? Reach us at:": "هل لديك أسئلة حول هذه الشروط؟ تواصل معنا عبر:",
    // developers search + developer page without projects
    "developer": "مطور",
    "Search developers by name…": "ابحث عن مطور بالاسم…",
    "Search developers": "ابحث في المطورين",
    "developers": "مطورون",
    "No developers match your search": "لا يوجد مطور يطابق بحثك",
    "Try a different name.": "جرّب اسمًا آخر.",
    "No projects yet": "لا توجد مشاريع بعد",
    "View developer": "عرض المطور",
    "No projects published yet for this developer": "لا توجد مشاريع منشورة لهذا المطور بعد",
    "New projects are added regularly. Browse everything we have in the meantime.": "تُضاف مشاريع جديدة باستمرار. تصفّح كل ما لدينا في الوقت الحالي.",
    "Browse all projects": "تصفح كل المشاريع",
  };

  function normalize(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // The admin dashboard has no public /ar/ counterpart (it's not indexed —
  // see robots.txt) and keeps the old localStorage-only toggle. Every public
  // page instead derives its language from the URL itself (/ar/... vs the
  // bare path), so Google can crawl and index the Arabic version as real,
  // separately-addressable content instead of a client-only preference.
  function isAdminPath() { return /^\/admin(\/|$)/.test(location.pathname); }
  function isArPath(path) { return path === '/ar' || path.startsWith('/ar/'); }

  function getLang() {
    if (isAdminPath()) {
      try { return localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en'; }
      catch (_) { return 'en'; }
    }
    return isArPath(location.pathname) ? 'ar' : 'en';
  }
  // the toggled counterpart of the current path for the given language —
  // shared by setLang() (an explicit switcher click) and the sticky-
  // preference redirect below (an automatic one), so both produce the same
  // URL shape for the same input
  function toggledPath(lang, path) {
    const ar = isArPath(path);
    if (lang === 'ar' && !ar) return path === '/' ? '/ar' : '/ar' + path;
    if (lang === 'en' && ar) return path.replace(/^\/ar/, '') || '/';
    return path;
  }
  function setLang(lang) {
    if (isAdminPath()) {
      try { localStorage.setItem(STORAGE_KEY, lang === 'ar' ? 'ar' : 'en'); } catch (_) { /* ignore */ }
      location.reload();
      return;
    }
    // remembered site-wide so this choice "sticks" across pages and future
    // visits — see the redirect block below
    try { localStorage.setItem(PUBLIC_LANG_KEY, lang === 'ar' ? 'ar' : 'en'); } catch (_) { /* ignore */ }
    location.href = toggledPath(lang, location.pathname) + location.search + location.hash;
  }

  // Public-site default is Arabic, and once a visitor explicitly picks a
  // language via the switcher (setLang() above), that choice follows them
  // to every page and every future visit — via localStorage, checked here
  // on every page load before anything paints. Doesn't touch /admin (its
  // own separate, already-existing localStorage toggle, untouched above).
  //
  // This can NEVER affect indexing/SEO: every bot-classified request
  // (Googlebot, Bingbot, GPTBot, WhatsApp's link-unfurl, an unnamed crawler
  // missing Sec-Fetch-Mode, …) is intercepted by middleware.js and answered
  // by api/bot-render.js instead of this page — a bare HTML document with
  // zero <script> tags, so this file never even loads for a bot, regardless
  // of what it does here. Google's own JS-rendering pass matches the exact
  // same "googlebot" pattern and gets the identical bot-render.js response,
  // never this client-rendered page. Language for a crawler is decided
  // entirely by the literal URL it requested, exactly as before.
  if (!isAdminPath()) {
    let storedPref = null;
    try { storedPref = localStorage.getItem(PUBLIC_LANG_KEY); } catch (_) { /* ignore */ }
    // The URL decides the language. The remembered choice (made earlier with
    // the language switch) is used for one thing only: a returning visitor who
    // opens the bare home address "/" lands on the Arabic home if that is the
    // language they picked. A link to any other page — one a friend sent, or a
    // search result — always opens in the language of its own address, so
    // nobody is bounced to a different page than the one they clicked.
    if (storedPref === 'ar' && location.pathname === '/') {
      location.replace('/ar' + location.search + location.hash);
      return;
    }
  }

  const lang = getLang();

  // translate a plain-text string; unknown strings pass through untouched
  function t(str) {
    if (lang !== 'ar' || str == null) return str;
    // admin-managed project categories / unit types aren't in the static
    // dictionary below (a custom one has no fixed translation) — store.js's
    // getCategories() fills this map in at runtime from each category's own
    // Arabic name, so any t(project.category)/t(unit.type) call picks it up
    // with no per-call-site change needed
    return AR[normalize(str)] || AR[str] || (window.CATEGORY_NAMES_AR && window.CATEGORY_NAMES_AR[str]) || str;
  }

  // set direction/lang as early as possible (before body paints) to avoid
  // a flash of the wrong writing direction
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const src = el.dataset.i18nSrc != null ? el.dataset.i18nSrc : el.textContent;
      el.dataset.i18nSrc = src;
      el.textContent = t(src);
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      const key = el.getAttribute('data-i18n-html');
      const src = el.dataset.i18nSrc != null ? el.dataset.i18nSrc : el.innerHTML;
      el.dataset.i18nSrc = src;
      el.innerHTML = (lang === 'ar' && AR[key]) ? AR[key] : src;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const src = el.dataset.i18nPh != null ? el.dataset.i18nPh : (el.getAttribute('placeholder') || '');
      el.dataset.i18nPh = src;
      el.setAttribute('placeholder', t(src));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const src = el.dataset.i18nAriaSrc != null ? el.dataset.i18nAriaSrc : (el.getAttribute('aria-label') || '');
      el.dataset.i18nAriaSrc = src;
      el.setAttribute('aria-label', t(src));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const src = el.dataset.i18nTitleSrc != null ? el.dataset.i18nTitleSrc : (el.getAttribute('title') || '');
      el.dataset.i18nTitleSrc = src;
      el.setAttribute('title', t(src));
    });
    // <meta name="description" content="..."> — same idea as placeholder/aria/
    // title above, but the translatable text lives in `content`, not text
    document.querySelectorAll('[data-i18n-content]').forEach(el => {
      const src = el.dataset.i18nContentSrc != null ? el.dataset.i18nContentSrc : (el.getAttribute('content') || '');
      el.dataset.i18nContentSrc = src;
      el.setAttribute('content', t(src));
    });
  }

  // self-referencing canonical + hreflang alternates, derived purely from the
  // current URL — correct automatically for both /page.html and /ar/page.html,
  // and for the query-string-addressed project/unit/blog-post pages, with no
  // per-page code needed. Skipped on /admin/ (not public, not indexed).
  function injectSeoLinks() {
    if (isAdminPath()) return;
    const origin = 'https://www.aqar-factory.com';
    const path = location.pathname;
    // deliberately NOT location.search. The query string used to be part of a
    // page's identity (detail pages were project.html?id=<slug>), but those
    // now live at clean paths and middleware.js 301s the old form before this
    // ever runs. What's left in the query string is only ever a listing filter
    // (?city=/?cat=/?type=) or a tracking tag (?utm_source=…) — appending
    // either made every such link declare ITSELF canonical, turning one page
    // into an unbounded set of near-duplicate indexable URLs. Dropping it
    // consolidates all of them onto the clean path, which is what we want.
    const ar = isArPath(path);
    const enPath = ar ? (path.replace(/^\/ar/, '') || '/') : path;
    // avoid an unnecessary redirect hop for the homepage: "/ar" + "/" would
    // be "/ar/", which the site's trailingSlash:false config 308s to "/ar"
    const arPath = ar ? path : (enPath === '/' ? '/ar' : '/ar' + enPath);
    const currentPath = ar ? arPath : enPath;

    function upsertLink(selector, attrs) {
      let el = document.querySelector(selector);
      if (!el) {
        el = document.createElement('link');
        Object.keys(attrs).forEach(k => { if (k !== 'href') el.setAttribute(k, attrs[k]); });
        document.head.appendChild(el);
      }
      el.setAttribute('href', attrs.href);
      return el;
    }

    upsertLink('link[rel="canonical"]', { rel: 'canonical', href: origin + currentPath });
    // a page that exists in one language only (not translated yet) announces no language pair
    if (document.querySelector('meta[name="aqar:alternates"][content="none"]')) return;
    upsertLink('link[rel="alternate"][hreflang="en"]', { rel: 'alternate', hreflang: 'en', href: origin + enPath });
    upsertLink('link[rel="alternate"][hreflang="ar"]', { rel: 'alternate', hreflang: 'ar', href: origin + arPath });
    upsertLink('link[rel="alternate"][hreflang="x-default"]', { rel: 'alternate', hreflang: 'x-default', href: origin + enPath });
  }

  // project/unit detail pages can have a DIFFERENT slug per language (see
  // slug_ar in the admin) — injectSeoLinks() above only knows the *current*
  // URL, so it self-references the same path for both hreflang variants,
  // which is wrong once the two languages diverge (the slug lives inside
  // the path itself, e.g. /project/<slug> vs /ar/project/<slug_ar>). The
  // detail page's own script calls this once it knows both slugs, passing
  // the OTHER language's raw slug — this swaps out just the last path
  // segment (own-language canonical/hreflang and x-default, already
  // correct, are untouched).
  function setCrossLangSlug(ownSlug, otherSlug) {
    if (isAdminPath()) return;
    const origin = 'https://www.aqar-factory.com';
    const path = location.pathname;
    const ar = isArPath(path);
    // path with /ar stripped and the trailing slug segment dropped, e.g.
    // "/ar/project/Wadi-Yemm-..." -> "/project"
    const basePath = (ar ? path.replace(/^\/ar/, '') : path).replace(/\/[^/]+\/?$/, '');
    const currentSeg = decodeURIComponent((path.match(/\/([^/]+)\/?$/) || [])[1] || '');

    // A project/unit with a distinct Arabic slug is ALSO reachable through
    // its English slug under /ar/ (and vice versa) — middleware.js 301s bots
    // off of that combination now, but a real browser's own client-side
    // lookup matches either slug without ever correcting anything, so a
    // visitor (or an old link/bookmark) can land here with the wrong slug
    // still sitting in the address bar. Silently fix it via replaceState (no
    // reload, no flicker) before rebuilding every tag below from the
    // corrected URL, so the address bar and every SEO signal on the page
    // agree on the one true URL instead of the one that was requested.
    if (ownSlug && ownSlug !== currentSeg) {
      history.replaceState(null, '', (ar ? '/ar' : '') + basePath + '/' + encodeURIComponent(ownSlug) + location.search);
    }

    const ownSeg = encodeURIComponent(ownSlug || currentSeg);
    const otherSeg = encodeURIComponent(otherSlug);
    const ownHref = origin + (ar ? '/ar' : '') + basePath + '/' + ownSeg;
    // x-default mirrors "en" by convention (injectSeoLinks() sets them
    // identically for the no-divergence case) — an invalid self-referencing
    // value here previously confused which URL Google treats as canonical
    const enHref = ar ? origin + basePath + '/' + otherSeg : ownHref;
    const arHref = ar ? ownHref : origin + '/ar' + basePath + '/' + otherSeg;
    document.querySelectorAll('a.lang-switch').forEach(a => a.setAttribute('href', (ar ? enHref : arHref).replace(origin, '') + location.search));

    const setTag = (sel, href) => { const el = document.querySelector(sel); if (el) el.setAttribute('href', href); };
    setTag('link[rel="canonical"]', ownHref);
    setTag('link[rel="alternate"][hreflang="en"]', enHref);
    setTag('link[rel="alternate"][hreflang="ar"]', arHref);
    setTag('link[rel="alternate"][hreflang="x-default"]', enHref);
  }

  // an Arabic page with no English version: the language switch leads to the English list, and the
  // page announces no English address
  function setNoEnglish(listPath) {
    if (isAdminPath() || !isArPath(location.pathname)) return;
    document.querySelectorAll('a.lang-switch').forEach(a => a.setAttribute('href', listPath));
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(el => el.remove());
  }

  function initSwitchers() {
    document.querySelectorAll('.lang-switch').forEach(btn => {
      btn.dataset.lang = lang;
      btn.innerHTML = '<span class="ls-thumb"></span><span class="ls-opt ls-en">EN</span><span class="ls-opt ls-ar">AR</span>';
      btn.setAttribute('aria-label', lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية');
      btn.setAttribute('aria-pressed', lang === 'ar' ? 'true' : 'false');
      // a real link: the target is the same page in the other language
      // (setCrossLangSlug() refines it on project/unit/blog pages whose slug
      // differs per language); the click still records the visitor's choice
      btn.setAttribute('href', toggledPath(lang === 'ar' ? 'en' : 'ar', location.pathname) + location.search);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const other = lang === 'ar' ? 'en' : 'ar';
        if (isAdminPath()) { setLang(other); return; }
        try { localStorage.setItem(PUBLIC_LANG_KEY, other); } catch (_) { /* ignore */ }
        location.href = btn.getAttribute('href') + location.hash;
      });
    });
  }

  // The pages are written with language-neutral internal links ("/", relative
  // "projects.html", and detail pages use <base href="/">), which on an Arabic
  // page would lead to the English site. On /ar/ pages every internal link,
  // present or added later by a script, is pointed at its /ar/ version.
  // (The language switch itself links to the other language and is left alone.)
  function arHref(href) {
    try {
      const u = new URL(href, document.baseURI);
      if (u.origin !== location.origin) return null;
      const p = u.pathname;
      if (isArPath(p) || /^\/(admin|api)(\/|$)/.test(p)) return null;
      if (!(p === '/' || /\.html$/.test(p) || /^\/(project|unit|blog|city|developer)\//.test(p) || /^\/market_update(\/|$)/.test(p))) return null;
      return (p === '/' ? '/ar' : '/ar' + p) + u.search + u.hash;
    } catch (_) { return null; }
  }
  function localizeLinks(root) {
    (root.matches && root.matches('a[href]') ? [root] : []).concat([...root.querySelectorAll ? root.querySelectorAll('a[href]') : []]).forEach(a => {
      if (a.classList.contains('lang-switch') || a.hasAttribute('hreflang')) return;
      const to = arHref(a.getAttribute('href'));
      if (to) a.setAttribute('href', to);
    });
  }
  function localizeLinksOnArabicPages() {
    if (isAdminPath() || !isArPath(location.pathname)) return;
    localizeLinks(document);
    new MutationObserver(muts => muts.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) localizeLinks(n); })))
      .observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener('DOMContentLoaded', () => { applyStatic(); initSwitchers(); localizeLinksOnArabicPages(); injectSeoLinks(); });

  window.i18n = { lang, t, setLang, getLang, applyStatic, setCrossLangSlug, setNoEnglish };
  window.t = t;
})();
